-- TennisWe Migration: Custom Guest Recruitment Alerts (Radius + Region + Keyword + Weekday/TimeSlot + NTRP)
-- 1) Extend public.notifications.type check constraint with 'guest_recruit_match'
-- 2) Add public.notification_preferences.notify_guest_recruit_alerts
-- 3) Create public.guest_alert_subscriptions (max 5 rules per user, RLS enabled)
-- 4) Add private.haversine_km() immutable distance helper
-- 5) Add AFTER INSERT OR UPDATE trigger on public.sessions for matching guest alerts

-- ---------------------------------------------------------------------------
-- 1. Extend notifications.type constraint
-- ---------------------------------------------------------------------------

do $$
declare
  v_conname text;
begin
  select c.conname into v_conname
  from pg_constraint c
  join pg_class t on t.oid = c.conrelid
  join pg_namespace n on n.oid = t.relnamespace
  where n.nspname = 'public'
    and t.relname = 'notifications'
    and c.contype = 'c'
    and pg_get_constraintdef(c.oid) like '%session_pre_cancel_reminder%';

  if v_conname is not null then
    execute format('alter table public.notifications drop constraint %I', v_conname);
  end if;
end;
$$;

alter table public.notifications
  add constraint notifications_type_check check (
    type in (
      'guest_request_created',
      'guest_request_approved',
      'guest_request_rejected',
      'waitlist_promoted',
      'session_canceled',
      'session_updated',
      'session_created',
      'session_pre_cancel_reminder',
      'post_cancel_notice',
      'guest_recruit_match'
    )
  );

-- ---------------------------------------------------------------------------
-- 2. Add notify_guest_recruit_alerts preference column
-- ---------------------------------------------------------------------------

alter table public.notification_preferences
  add column if not exists notify_guest_recruit_alerts boolean not null default true;

-- ---------------------------------------------------------------------------
-- 3. public.guest_alert_subscriptions
-- ---------------------------------------------------------------------------

create table if not exists public.guest_alert_subscriptions (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  label text not null default '',
  is_active boolean not null default true,
  region text not null default '',
  court_keyword text not null default '',
  center_name text not null default '',
  center_address text not null default '',
  center_lat double precision check (center_lat is null or (center_lat >= -90 and center_lat <= 90)),
  center_lng double precision check (center_lng is null or (center_lng >= -180 and center_lng <= 180)),
  radius_km integer not null default 5 check (radius_km between 1 and 50),
  days_of_week integer[] not null default '{0,1,2,3,4,5,6}'::integer[],
  time_slots text[] not null default '{am,pm,eve}'::text[],
  match_my_ntrp boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint guest_alert_has_location_chk check (
    nullif(trim(region), '') is not null
    or nullif(trim(court_keyword), '') is not null
    or (center_lat is not null and center_lng is not null)
  )
);

create index if not exists guest_alert_subscriptions_user_idx
  on public.guest_alert_subscriptions (user_id, created_at desc);

create index if not exists guest_alert_subscriptions_active_geo_idx
  on public.guest_alert_subscriptions (center_lat, center_lng)
  where is_active = true and center_lat is not null and center_lng is not null;

create index if not exists guest_alert_subscriptions_active_region_idx
  on public.guest_alert_subscriptions (region)
  where is_active = true and region <> '';

alter table public.guest_alert_subscriptions enable row level security;

drop policy if exists guest_alert_subscriptions_select_own on public.guest_alert_subscriptions;
create policy guest_alert_subscriptions_select_own on public.guest_alert_subscriptions
  for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists guest_alert_subscriptions_insert_own on public.guest_alert_subscriptions;
create policy guest_alert_subscriptions_insert_own on public.guest_alert_subscriptions
  for insert to authenticated
  with check (user_id = (select auth.uid()));

drop policy if exists guest_alert_subscriptions_update_own on public.guest_alert_subscriptions;
create policy guest_alert_subscriptions_update_own on public.guest_alert_subscriptions
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists guest_alert_subscriptions_delete_own on public.guest_alert_subscriptions;
create policy guest_alert_subscriptions_delete_own on public.guest_alert_subscriptions
  for delete to authenticated
  using (user_id = (select auth.uid()));

grant select, insert, update, delete on public.guest_alert_subscriptions to authenticated;

create or replace function private.enforce_guest_alert_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  select count(*)::integer into v_count
  from public.guest_alert_subscriptions
  where user_id = new.user_id;

  if v_count >= 5 then
    raise exception '맞춤 게스트 알림 조건은 최대 5개까지 등록할 수 있습니다.';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_guest_alert_max_per_user on public.guest_alert_subscriptions;
create trigger trg_guest_alert_max_per_user
  before insert on public.guest_alert_subscriptions
  for each row execute procedure private.enforce_guest_alert_limit();

-- ---------------------------------------------------------------------------
-- 4. Distance helper (Haversine, km)
-- ---------------------------------------------------------------------------

create or replace function private.haversine_km(
  lat1 double precision,
  lng1 double precision,
  lat2 double precision,
  lng2 double precision
)
returns double precision
language sql
immutable
set search_path = ''
as $$
  select 6371.0 * 2.0 * asin(
    sqrt(
      least(
        1.0,
        greatest(
          0.0,
          power(sin(radians((lat2 - lat1) / 2.0)), 2)
          + cos(radians(lat1)) * cos(radians(lat2))
            * power(sin(radians((lng2 - lng1) / 2.0)), 2)
        )
      )
    )
  );
$$;

-- ---------------------------------------------------------------------------
-- 5. Trigger: match open guest-recruitment sessions against active alert rules
-- ---------------------------------------------------------------------------

create or replace function private.notify_matching_guest_alerts()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_club public.clubs%rowtype;
  v_kst_ts timestamp;
  v_kst_dow integer;
  v_kst_hour integer;
  v_kst_slot text;
  v_url text;
  v_match record;
  v_dist_label text;
begin
  if new.status <> 'open'
     or coalesce(new.guest_recruit, false) = false
     or new.starts_at <= now() then
    return new;
  end if;

  if tg_op = 'UPDATE'
     and coalesce(old.guest_recruit, false) = true
     and old.status = 'open' then
    return new;
  end if;

  select * into v_club from public.clubs where id = new.club_id;
  if not found then
    return new;
  end if;

  v_kst_ts := new.starts_at at time zone 'Asia/Seoul';
  v_kst_dow := extract(dow from v_kst_ts)::integer;
  v_kst_hour := extract(hour from v_kst_ts)::integer;
  v_kst_slot := case
    when v_kst_hour < 12 then 'am'
    when v_kst_hour < 18 then 'pm'
    else 'eve'
  end;

  v_url := '/c/' || v_club.slug || '/sessions/' || new.id;

  for v_match in
    select distinct on (ga.user_id)
      ga.user_id,
      ga.id as rule_id,
      ga.label as rule_label,
      case
        when ga.center_lat is not null
          and ga.center_lng is not null
          and new.location_lat is not null
          and new.location_lng is not null
        then private.haversine_km(ga.center_lat, ga.center_lng, new.location_lat, new.location_lng)
        else null
      end as distance_km
    from public.guest_alert_subscriptions ga
    left join public.profiles p on p.id = ga.user_id
    left join public.notification_preferences np on np.user_id = ga.user_id
    where ga.is_active = true
      and ga.user_id is distinct from new.created_by
      and coalesce(np.notify_guest_recruit_alerts, true) = true
      and not exists (
        select 1
        from public.club_members cm
        where cm.club_id = new.club_id
          and cm.user_id = ga.user_id
          and cm.status = 'active'
      )
      -- Day of week filter (empty matches all)
      and (
        coalesce(array_length(ga.days_of_week, 1), 0) = 0
        or v_kst_dow = any(ga.days_of_week)
      )
      -- Time slot filter (empty matches all)
      and (
        coalesce(array_length(ga.time_slots, 1), 0) = 0
        or v_kst_slot = any(ga.time_slots)
      )
      -- Optional NTRP range matching
      and (
        not ga.match_my_ntrp
        or p.ntrp is null
        or (
          (new.min_ntrp is null or p.ntrp >= new.min_ntrp)
          and (new.max_ntrp is null or p.ntrp <= new.max_ntrp)
        )
      )
      -- Location matching: Radius (bounding box + Haversine) OR Region/Keyword fallback
      and (
        (
          ga.center_lat is not null and ga.center_lng is not null
          and (
            (
              new.location_lat is not null and new.location_lng is not null
              and abs(ga.center_lat - new.location_lat) <= (ga.radius_km / 111.0 + 0.02)
              and abs(ga.center_lng - new.location_lng) <= (ga.radius_km / 85.0 + 0.02)
              and private.haversine_km(ga.center_lat, ga.center_lng, new.location_lat, new.location_lng) <= ga.radius_km
            )
            or (
              (new.location_lat is null or new.location_lng is null)
              and (
                (
                  nullif(trim(ga.region), '') is not null
                  and (
                    coalesce(v_club.region, '') = trim(ga.region)
                    or coalesce(new.location_address, '') ilike '%' || trim(ga.region) || '%'
                  )
                )
                or (
                  nullif(trim(ga.court_keyword), '') is not null
                  and (
                    new.location ilike '%' || trim(ga.court_keyword) || '%'
                    or coalesce(new.location_address, '') ilike '%' || trim(ga.court_keyword) || '%'
                  )
                )
              )
            )
          )
        )
        or (
          (ga.center_lat is null or ga.center_lng is null)
          and (
            nullif(trim(ga.region), '') is null
            or coalesce(v_club.region, '') = trim(ga.region)
            or coalesce(new.location_address, '') ilike '%' || trim(ga.region) || '%'
          )
          and (
            nullif(trim(ga.court_keyword), '') is null
            or new.location ilike '%' || trim(ga.court_keyword) || '%'
            or coalesce(new.location_address, '') ilike '%' || trim(ga.court_keyword) || '%'
          )
        )
      )
    order by ga.user_id, distance_km asc nulls last, ga.id asc
  loop
    v_dist_label := case
      when v_match.distance_km is not null
        then ' · 약 ' || trim(to_char(round(v_match.distance_km::numeric, 1), 'FM990.0')) || 'km'
      else ''
    end;

    perform private.enqueue_notification(
      v_match.user_id,
      new.club_id,
      new.id,
      'guest_recruit_match',
      '맞춤 게스트 모집 · ' || v_club.name,
      '"' || new.title || '"(' || private.format_kst_session_time(new.starts_at) ||
        ', ' || new.location || v_dist_label || ') 게스트 모집이 열렸습니다.',
      v_url,
      jsonb_build_object(
        'rule_id', v_match.rule_id,
        'distance_km', case when v_match.distance_km is not null then round(v_match.distance_km::numeric, 1) else null end
      ),
      'guest_recruit_match:' || new.id || ':' || v_match.user_id
    );
  end loop;

  return new;
end;
$$;

drop trigger if exists trg_notify_matching_guest_alerts on public.sessions;
create trigger trg_notify_matching_guest_alerts
  after insert or update of guest_recruit, status, starts_at, location, location_lat, location_lng
  on public.sessions
  for each row execute procedure private.notify_matching_guest_alerts();

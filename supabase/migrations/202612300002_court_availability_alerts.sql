-- TennisWe Migration: Court Vacancy (Cancellation) Push Alerts (Authorized Members Only)
-- 1) Extend public.notifications.type check constraint with 'court_slot_opened'
-- 2) Add public.notification_preferences.notify_court_alerts
-- 3) Create public.court_alert_subscriptions (max 5 rules per user, RLS enforces has_court_availability_access)
-- 4) Create public.court_availability_snapshots (baseline diffing, service_role only)
-- 5) Create public.enqueue_court_alert_notifications() RPC (service_role only)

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
      'guest_recruit_match',
      'court_slot_opened'
    )
  );

-- ---------------------------------------------------------------------------
-- 2. Add notify_court_alerts preference column
-- ---------------------------------------------------------------------------

alter table public.notification_preferences
  add column if not exists notify_court_alerts boolean not null default true;

-- ---------------------------------------------------------------------------
-- 3. public.court_alert_subscriptions (authorized users only)
-- ---------------------------------------------------------------------------

create table if not exists public.court_alert_subscriptions (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  label text not null default '',
  is_active boolean not null default true,
  facility_ids text[] not null default '{}'::text[],
  indoor_only boolean not null default false,
  target_dates date[] not null default '{}'::date[],
  days_of_week integer[] not null default '{0,1,2,3,4,5,6}'::integer[],
  lookahead_days integer not null default 7 check (lookahead_days between 1 and 14),
  periods text[] not null default '{morning,afternoon,evening}'::text[],
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists court_alert_subscriptions_user_idx
  on public.court_alert_subscriptions (user_id, created_at desc);

create index if not exists court_alert_subscriptions_active_idx
  on public.court_alert_subscriptions (is_active)
  where is_active = true;

alter table public.court_alert_subscriptions enable row level security;

drop policy if exists court_alert_subscriptions_select_own on public.court_alert_subscriptions;
create policy court_alert_subscriptions_select_own on public.court_alert_subscriptions
  for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists court_alert_subscriptions_insert_own on public.court_alert_subscriptions;
create policy court_alert_subscriptions_insert_own on public.court_alert_subscriptions
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and (select private.has_court_availability_access())
  );

drop policy if exists court_alert_subscriptions_update_own on public.court_alert_subscriptions;
create policy court_alert_subscriptions_update_own on public.court_alert_subscriptions
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and (select private.has_court_availability_access())
  );

drop policy if exists court_alert_subscriptions_delete_own on public.court_alert_subscriptions;
create policy court_alert_subscriptions_delete_own on public.court_alert_subscriptions
  for delete to authenticated
  using (user_id = (select auth.uid()));

grant select, insert, update, delete on public.court_alert_subscriptions to authenticated;

create or replace function private.enforce_court_alert_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  select count(*)::integer into v_count
  from public.court_alert_subscriptions
  where user_id = new.user_id;

  if v_count >= 5 then
    raise exception '코트 빈자리 알림 조건은 최대 5개까지 등록할 수 있습니다.';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_court_alert_max_per_user on public.court_alert_subscriptions;
create trigger trg_court_alert_max_per_user
  before insert on public.court_alert_subscriptions
  for each row execute procedure private.enforce_court_alert_limit();

-- ---------------------------------------------------------------------------
-- 4. public.court_availability_snapshots (service_role only)
-- ---------------------------------------------------------------------------

create table if not exists public.court_availability_snapshots (
  facility_id text not null,
  target_date date not null,
  court_id text not null,
  session_num integer not null,
  is_available boolean not null,
  checked_at timestamptz not null default now(),
  primary key (facility_id, target_date, court_id, session_num)
);

create index if not exists court_availability_snapshots_date_idx
  on public.court_availability_snapshots (target_date);

alter table public.court_availability_snapshots enable row level security;
-- No anon/authenticated policies: managed strictly via service_role cron route.

-- ---------------------------------------------------------------------------
-- 5. Bulk enqueue RPC (service_role only)
-- ---------------------------------------------------------------------------

create or replace function public.enqueue_court_alert_notifications(
  p_items jsonb
)
returns bigint[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item jsonb;
  v_id bigint;
  v_ids bigint[] := '{}'::bigint[];
begin
  if jsonb_typeof(coalesce(p_items, '[]'::jsonb)) <> 'array' then
    return v_ids;
  end if;

  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_id := private.enqueue_notification(
      (v_item->>'user_id')::uuid,
      null,
      null,
      'court_slot_opened',
      coalesce(v_item->>'title', '코트 빈자리 알림'),
      coalesce(v_item->>'body', ''),
      coalesce(nullif(trim(v_item->>'url'), ''), '/courts'),
      coalesce(v_item->'payload', '{}'::jsonb),
      nullif(trim(coalesce(v_item->>'dedupe_key', '')), '')
    );

    if v_id is not null then
      v_ids := array_append(v_ids, v_id);
    end if;
  end loop;

  return v_ids;
end;
$$;

revoke execute on function public.enqueue_court_alert_notifications(jsonb) from public, anon, authenticated;
grant execute on function public.enqueue_court_alert_notifications(jsonb) to service_role;

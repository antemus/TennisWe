-- TennisWe Migration: In-App Notification Center, Web Push Subscriptions, Preferences & Pre-Cancel Deadline Reminders
-- 1) Track proxy guest requester via guest_requests.requested_by
-- 2) Create public.notifications (in-app inbox + push dispatch ledger) with Realtime enabled
-- 3) Create public.push_subscriptions (multi-device Web Push endpoints) + upsert_push_subscription RPC
-- 4) Create public.notification_preferences (category toggles + KST quiet hours)
-- 5) Add private notification helpers and transactional AFTER INSERT/UPDATE triggers
-- 6) Add public.enqueue_pre_cancel_reminders() (1 hour before club pre_notice_am_hours / pre_notice_pm_hours deadline)
-- 7) Add public.mark_all_notifications_read() convenience RPC

-- ---------------------------------------------------------------------------
-- 1. guest_requests.requested_by (for member-proxy guest approval/promotion alerts)
-- ---------------------------------------------------------------------------

alter table public.guest_requests
  add column if not exists requested_by uuid references auth.users(id) on delete set null;

create index if not exists guest_requests_requested_by_idx
  on public.guest_requests (requested_by)
  where requested_by is not null;

create or replace function private.set_guest_request_requested_by()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.requested_by is null then
    new.requested_by := coalesce(new.user_id, auth.uid());
  end if;
  return new;
end;
$$;

drop trigger if exists trg_guest_requests_set_requested_by on public.guest_requests;
create trigger trg_guest_requests_set_requested_by
  before insert on public.guest_requests
  for each row execute procedure private.set_guest_request_requested_by();

-- ---------------------------------------------------------------------------
-- 2. public.notifications
-- ---------------------------------------------------------------------------

create table if not exists public.notifications (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  club_id bigint references public.clubs(id) on delete cascade,
  session_id bigint references public.sessions(id) on delete cascade,
  type text not null check (
    type in (
      'guest_request_created',
      'guest_request_approved',
      'guest_request_rejected',
      'waitlist_promoted',
      'session_canceled',
      'session_updated',
      'session_created',
      'session_pre_cancel_reminder',
      'post_cancel_notice'
    )
  ),
  title text not null,
  body text not null,
  url text not null default '/',
  payload jsonb not null default '{}'::jsonb,
  dedupe_key text,
  read_at timestamptz,
  push_dispatched_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists notifications_user_created_idx
  on public.notifications (user_id, created_at desc);

create index if not exists notifications_user_unread_idx
  on public.notifications (user_id, created_at desc)
  where read_at is null;

create unique index if not exists notifications_dedupe_key_unique_idx
  on public.notifications (dedupe_key)
  where dedupe_key is not null;

create index if not exists notifications_club_id_idx
  on public.notifications (club_id)
  where club_id is not null;

create index if not exists notifications_session_id_idx
  on public.notifications (session_id)
  where session_id is not null;

create index if not exists notifications_undispatched_idx
  on public.notifications (created_at desc)
  where push_dispatched_at is null;

alter table public.notifications enable row level security;

drop policy if exists notifications_select_own on public.notifications;
create policy notifications_select_own on public.notifications
  for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists notifications_update_own on public.notifications;
create policy notifications_update_own on public.notifications
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

revoke insert, delete on public.notifications from anon, authenticated;
grant select, update on public.notifications to authenticated;

create or replace function private.guard_notification_user_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user = 'authenticated' and auth.uid() is not null then
    new.id := old.id;
    new.user_id := old.user_id;
    new.club_id := old.club_id;
    new.session_id := old.session_id;
    new.type := old.type;
    new.title := old.title;
    new.body := old.body;
    new.url := old.url;
    new.payload := old.payload;
    new.dedupe_key := old.dedupe_key;
    new.push_dispatched_at := old.push_dispatched_at;
    new.created_at := old.created_at;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_notifications_guard_user_update on public.notifications;
create trigger trg_notifications_guard_user_update
  before update on public.notifications
  for each row execute procedure private.guard_notification_user_update();

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1
       from pg_publication_tables
       where pubname = 'supabase_realtime'
         and schemaname = 'public'
         and tablename = 'notifications'
     ) then
    alter publication supabase_realtime add table public.notifications;
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. public.push_subscriptions
-- ---------------------------------------------------------------------------

create table if not exists public.push_subscriptions (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text not null default '',
  is_active boolean not null default true,
  last_used_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists push_subscriptions_user_active_idx
  on public.push_subscriptions (user_id)
  where is_active = true;

alter table public.push_subscriptions enable row level security;

drop policy if exists push_subscriptions_select_own on public.push_subscriptions;
create policy push_subscriptions_select_own on public.push_subscriptions
  for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists push_subscriptions_insert_own on public.push_subscriptions;
create policy push_subscriptions_insert_own on public.push_subscriptions
  for insert to authenticated
  with check (user_id = (select auth.uid()));

drop policy if exists push_subscriptions_update_own on public.push_subscriptions;
create policy push_subscriptions_update_own on public.push_subscriptions
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists push_subscriptions_delete_own on public.push_subscriptions;
create policy push_subscriptions_delete_own on public.push_subscriptions
  for delete to authenticated
  using (user_id = (select auth.uid()));

grant select, insert, update, delete on public.push_subscriptions to authenticated;

create or replace function public.upsert_push_subscription(
  p_endpoint text,
  p_p256dh text,
  p_auth text,
  p_user_agent text default ''
)
returns public.push_subscriptions
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_row public.push_subscriptions;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if nullif(trim(coalesce(p_endpoint, '')), '') is null
     or nullif(trim(coalesce(p_p256dh, '')), '') is null
     or nullif(trim(coalesce(p_auth, '')), '') is null then
    raise exception 'Invalid push subscription payload';
  end if;

  insert into public.push_subscriptions (
    user_id, endpoint, p256dh, auth, user_agent, is_active, last_used_at, updated_at
  )
  values (
    v_uid,
    trim(p_endpoint),
    trim(p_p256dh),
    trim(p_auth),
    left(coalesce(p_user_agent, ''), 500),
    true,
    now(),
    now()
  )
  on conflict (endpoint) do update
  set user_id = v_uid,
      p256dh = excluded.p256dh,
      auth = excluded.auth,
      user_agent = excluded.user_agent,
      is_active = true,
      last_used_at = now(),
      updated_at = now()
  returning * into v_row;

  return v_row;
end;
$$;

revoke execute on function public.upsert_push_subscription(text, text, text, text) from public, anon;
grant execute on function public.upsert_push_subscription(text, text, text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. public.notification_preferences
-- ---------------------------------------------------------------------------

create table if not exists public.notification_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  push_enabled boolean not null default true,
  notify_guest_events boolean not null default true,
  notify_waitlist_promoted boolean not null default true,
  notify_session_changes boolean not null default true,
  notify_session_reminders boolean not null default true,
  notify_session_created boolean not null default true,
  quiet_hours_enabled boolean not null default false,
  quiet_hours_start integer not null default 22 check (quiet_hours_start between 0 and 23),
  quiet_hours_end integer not null default 8 check (quiet_hours_end between 0 and 23),
  updated_at timestamptz not null default now()
);

alter table public.notification_preferences enable row level security;

drop policy if exists notification_preferences_select_own on public.notification_preferences;
create policy notification_preferences_select_own on public.notification_preferences
  for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists notification_preferences_insert_own on public.notification_preferences;
create policy notification_preferences_insert_own on public.notification_preferences
  for insert to authenticated
  with check (user_id = (select auth.uid()));

drop policy if exists notification_preferences_update_own on public.notification_preferences;
create policy notification_preferences_update_own on public.notification_preferences
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

grant select, insert, update on public.notification_preferences to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Private helpers & triggers
-- ---------------------------------------------------------------------------

create or replace function private.format_kst_session_time(p_ts timestamptz)
returns text
language sql
immutable
set search_path = ''
as $$
  select to_char(p_ts at time zone 'Asia/Seoul', 'MM/DD HH24:MI');
$$;

create or replace function private.enqueue_notification(
  p_user_id uuid,
  p_club_id bigint,
  p_session_id bigint,
  p_type text,
  p_title text,
  p_body text,
  p_url text default '/',
  p_payload jsonb default '{}'::jsonb,
  p_dedupe_key text default null
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id bigint;
begin
  if p_user_id is null then
    return null;
  end if;

  insert into public.notifications (
    user_id, club_id, session_id, type, title, body, url, payload, dedupe_key
  )
  values (
    p_user_id,
    p_club_id,
    p_session_id,
    p_type,
    p_title,
    p_body,
    coalesce(nullif(trim(p_url), ''), '/'),
    coalesce(p_payload, '{}'::jsonb),
    p_dedupe_key
  )
  on conflict (dedupe_key) where dedupe_key is not null do nothing
  returning id into v_id;

  return v_id;
end;
$$;

-- Trigger: guest_requests INSERT -> notify club admins + flash creator
create or replace function private.notify_guest_request_created()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session public.sessions%rowtype;
  v_club public.clubs%rowtype;
  v_actor_id uuid := coalesce(new.requested_by, new.user_id);
  v_url text;
  v_title text;
  v_body text;
  v_recipient uuid;
begin
  select * into v_session from public.sessions where id = new.session_id;
  if not found then
    return new;
  end if;

  select * into v_club from public.clubs where id = new.club_id;
  if not found then
    return new;
  end if;

  v_url := '/c/' || v_club.slug || '/sessions/' || v_session.id;
  v_title := '새 게스트 신청 · ' || v_club.name;
  v_body :=
    new.name || ' 님(NTRP ' || trim(to_char(new.ntrp, 'FM9.0')) || ')이 "' ||
    v_session.title || '"(' || private.format_kst_session_time(v_session.starts_at) ||
    ')에 ' || case when new.user_id is null then '지인 대리 ' else '' end || '게스트 신청했습니다.';

  for v_recipient in
    select distinct r.user_id
    from (
      select cm.user_id
      from public.club_members cm
      where cm.club_id = new.club_id
        and cm.status = 'active'
        and cm.role in ('owner', 'admin')
        and cm.user_id is not null
      union
      select v_session.created_by
      where v_session.type = 'flash'
        and v_session.created_by is not null
    ) r
    where r.user_id is not null
      and r.user_id is distinct from v_actor_id
  loop
    perform private.enqueue_notification(
      v_recipient,
      new.club_id,
      new.session_id,
      'guest_request_created',
      v_title,
      v_body,
      v_url,
      jsonb_build_object(
        'guest_request_id', new.id,
        'applicant_name', new.name,
        'is_proxy', new.user_id is null
      ),
      'guest_req_created:' || new.id || ':' || v_recipient
    );
  end loop;

  return new;
end;
$$;

drop trigger if exists trg_notify_guest_request_created on public.guest_requests;
create trigger trg_notify_guest_request_created
  after insert on public.guest_requests
  for each row execute procedure private.notify_guest_request_created();

-- Trigger: guest_requests status change pending -> approved/rejected
create or replace function private.notify_guest_request_reviewed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session public.sessions%rowtype;
  v_club public.clubs%rowtype;
  v_recipient uuid := coalesce(new.user_id, new.requested_by);
  v_is_proxy boolean := (new.user_id is null);
  v_url text;
  v_type text;
  v_title text;
  v_body text;
begin
  if old.status <> 'pending' or new.status not in ('approved', 'rejected') then
    return new;
  end if;

  if v_recipient is null or v_recipient is not distinct from new.reviewed_by then
    return new;
  end if;

  select * into v_session from public.sessions where id = new.session_id;
  if not found then
    return new;
  end if;

  select * into v_club from public.clubs where id = new.club_id;
  if not found then
    return new;
  end if;

  v_url := '/c/' || v_club.slug || '/sessions/' || v_session.id;

  if new.status = 'approved' then
    v_type := 'guest_request_approved';
    v_title := '게스트 승인 완료 · ' || v_club.name;
    v_body := case
      when v_is_proxy then
        '초대한 ' || new.name || ' 님이 "' || v_session.title || '"(' ||
        private.format_kst_session_time(v_session.starts_at) || ')에 승인되었습니다.'
      else
        '"' || v_session.title || '"(' ||
        private.format_kst_session_time(v_session.starts_at) || ') 게스트 신청이 승인되었습니다.'
    end;
  else
    v_type := 'guest_request_rejected';
    v_title := '게스트 신청 반려 · ' || v_club.name;
    v_body := case
      when v_is_proxy then
        '초대한 ' || new.name || ' 님의 "' || v_session.title || '" 게스트 신청이 반려되었습니다.'
      else
        '"' || v_session.title || '" 게스트 신청이 마감 또는 사정으로 반려되었습니다.'
    end;
  end if;

  perform private.enqueue_notification(
    v_recipient,
    new.club_id,
    new.session_id,
    v_type,
    v_title,
    v_body,
    v_url,
    jsonb_build_object(
      'guest_request_id', new.id,
      'decision', new.status,
      'is_proxy', v_is_proxy
    ),
    'guest_req_reviewed:' || new.id || ':' || new.status || ':' || v_recipient
  );

  return new;
end;
$$;

drop trigger if exists trg_notify_guest_request_reviewed on public.guest_requests;
create trigger trg_notify_guest_request_reviewed
  after update of status on public.guest_requests
  for each row execute procedure private.notify_guest_request_reviewed();

-- Trigger: session_participants waitlist promotion & post-cutoff cancellation notice
create or replace function private.notify_participant_changes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session public.sessions%rowtype;
  v_club public.clubs%rowtype;
  v_url text;
  v_recipient uuid;
  v_admin_uid uuid;
begin
  select * into v_session from public.sessions where id = new.session_id;
  if not found then
    return new;
  end if;

  select * into v_club from public.clubs where id = v_session.club_id;
  if not found then
    return new;
  end if;

  v_url := '/c/' || v_club.slug || '/sessions/' || v_session.id;

  -- Case 1: waitlisted -> confirmed auto-promotion
  if old.status = 'waitlisted' and new.status = 'confirmed' then
    if new.member_id is not null then
      select cm.user_id into v_recipient
      from public.club_members cm
      where cm.id = new.member_id;
    elsif new.guest_request_id is not null then
      select coalesce(gr.user_id, gr.requested_by) into v_recipient
      from public.guest_requests gr
      where gr.id = new.guest_request_id;
    end if;

    if v_recipient is not null then
      perform private.enqueue_notification(
        v_recipient,
        v_session.club_id,
        v_session.id,
        'waitlist_promoted',
        '대기열 자동 승격 · ' || v_club.name,
        '"' || v_session.title || '"(' || private.format_kst_session_time(v_session.starts_at) ||
          ') 빈자리가 발생해 참석 확정되었습니다!',
        v_url,
        jsonb_build_object('participant_id', new.id),
        'waitlist_promoted:' || new.id || ':' || extract(epoch from now())::bigint
      );
    end if;
  end if;

  -- Case 2: confirmed -> canceled after pre-notice cutoff ('post')
  if old.status = 'confirmed'
     and new.status = 'canceled'
     and new.cancel_notice_status = 'post' then
    for v_admin_uid in
      select distinct r.user_id
      from (
        select cm.user_id
        from public.club_members cm
        where cm.club_id = v_session.club_id
          and cm.status = 'active'
          and cm.role in ('owner', 'admin')
          and cm.user_id is not null
        union
        select v_session.created_by
        where v_session.type = 'flash'
          and v_session.created_by is not null
      ) r
      where r.user_id is not null
        and r.user_id is distinct from auth.uid()
    loop
      perform private.enqueue_notification(
        v_admin_uid,
        v_session.club_id,
        v_session.id,
        'post_cancel_notice',
        '사전취소 마감 후 취소 · ' || v_club.name,
        new.display_name || ' 님이 "' || v_session.title || '"(' ||
          private.format_kst_session_time(v_session.starts_at) || ') 참석을 마감 후 취소했습니다.',
        v_url,
        jsonb_build_object('participant_id', new.id, 'display_name', new.display_name),
        'post_cancel:' || new.id || ':' || v_admin_uid || ':' || extract(epoch from now())::bigint
      );
    end loop;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_notify_participant_changes on public.session_participants;
create trigger trg_notify_participant_changes
  after update on public.session_participants
  for each row execute procedure private.notify_participant_changes();

-- Trigger: sessions INSERT -> notify active club members who opted into new sessions
create or replace function private.notify_session_created()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_club public.clubs%rowtype;
  v_url text;
  v_member_uid uuid;
begin
  if new.status <> 'open' or new.starts_at <= now() then
    return new;
  end if;

  select * into v_club from public.clubs where id = new.club_id;
  if not found then
    return new;
  end if;

  v_url := '/c/' || v_club.slug || '/sessions/' || new.id;

  for v_member_uid in
    select distinct cm.user_id
    from public.club_members cm
    left join public.notification_preferences np on np.user_id = cm.user_id
    where cm.club_id = new.club_id
      and cm.status = 'active'
      and cm.user_id is not null
      and cm.user_id is distinct from new.created_by
      and coalesce(np.notify_session_created, true) = true
  loop
    perform private.enqueue_notification(
      v_member_uid,
      new.club_id,
      new.id,
      'session_created',
      '새 모임 오픈 · ' || v_club.name,
      '"' || new.title || '"(' || private.format_kst_session_time(new.starts_at) ||
        ', ' || new.location || ') 모집이 열렸습니다.',
      v_url,
      jsonb_build_object('session_type', new.type),
      'session_created:' || new.id || ':' || v_member_uid
    );
  end loop;

  return new;
end;
$$;

drop trigger if exists trg_notify_session_created on public.sessions;
create trigger trg_notify_session_created
  after insert on public.sessions
  for each row execute procedure private.notify_session_created();

-- Trigger: sessions UPDATE -> canceled OR schedule/location/court changed
create or replace function private.notify_session_updated()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_club public.clubs%rowtype;
  v_url text;
  v_recipient uuid;
  v_type text;
  v_title text;
  v_body text;
  v_reason text;
  v_dedupe_tag text;
  v_changed_fields text[] := '{}'::text[];
begin
  select * into v_club from public.clubs where id = new.club_id;
  if not found then
    return new;
  end if;

  v_url := '/c/' || v_club.slug || '/sessions/' || new.id;

  if old.status <> 'canceled' and new.status = 'canceled' then
    v_type := 'session_canceled';
    v_title := '모임 취소 안내 · ' || v_club.name;
    v_reason := nullif(trim(coalesce(new.cancel_reason, '')), '');
    v_body := '"' || new.title || '"(' || private.format_kst_session_time(new.starts_at) ||
      ') 모임이 취소되었습니다.' || case when v_reason is not null then ' (사유: ' || v_reason || ')' else '' end;
    v_dedupe_tag := 'canceled:' || extract(epoch from now())::bigint;
  elsif new.status in ('open', 'closed') and new.starts_at > now() then
    if new.starts_at is distinct from old.starts_at or new.ends_at is distinct from old.ends_at then
      v_changed_fields := array_append(v_changed_fields, '시간');
    end if;
    if new.location is distinct from old.location then
      v_changed_fields := array_append(v_changed_fields, '장소');
    end if;
    if coalesce(new.court_info, '') is distinct from coalesce(old.court_info, '') then
      v_changed_fields := array_append(v_changed_fields, '코트');
    end if;

    if array_length(v_changed_fields, 1) is null then
      return new;
    end if;

    v_type := 'session_updated';
    v_title := '모임 일정 변경 · ' || v_club.name;
    v_body := '"' || new.title || '" 모임의 ' || array_to_string(v_changed_fields, '·') ||
      ' 정보가 변경되었습니다. (' || private.format_kst_session_time(new.starts_at) ||
      ', ' || new.location || coalesce(nullif(' ' || trim(coalesce(new.court_info, '')), ' '), '') || ')';
    v_dedupe_tag := 'updated:' || extract(epoch from now())::bigint;
  else
    return new;
  end if;

  for v_recipient in
    select distinct r.user_id
    from (
      select cm.user_id
      from public.session_participants sp
      join public.club_members cm on cm.id = sp.member_id
      where sp.session_id = new.id
        and sp.status in ('confirmed', 'waitlisted')
        and cm.user_id is not null
      union
      select coalesce(gr.user_id, gr.requested_by) as user_id
      from public.session_participants sp
      join public.guest_requests gr on gr.id = sp.guest_request_id
      where sp.session_id = new.id
        and sp.status in ('confirmed', 'waitlisted')
        and coalesce(gr.user_id, gr.requested_by) is not null
    ) r
    where r.user_id is not null
      and r.user_id is distinct from auth.uid()
  loop
    perform private.enqueue_notification(
      v_recipient,
      new.club_id,
      new.id,
      v_type,
      v_title,
      v_body,
      v_url,
      jsonb_build_object(
        'changed_fields', v_changed_fields,
        'cancel_reason', coalesce(new.cancel_reason, '')
      ),
      'session_evt:' || new.id || ':' || v_dedupe_tag || ':' || v_recipient
    );
  end loop;

  return new;
end;
$$;

drop trigger if exists trg_notify_session_updated on public.sessions;
create trigger trg_notify_session_updated
  after update on public.sessions
  for each row execute procedure private.notify_session_updated();

-- ---------------------------------------------------------------------------
-- 6. Scheduled Reminder RPC: 1 hour before club pre_notice_*_hours deadline
-- ---------------------------------------------------------------------------

create or replace function public.enqueue_pre_cancel_reminders()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row record;
  v_inserted_id bigint;
  v_ids bigint[] := '{}'::bigint[];
  v_enqueued integer := 0;
begin
  for v_row in
    with due_sessions as (
      select
        s.id as session_id,
        s.club_id,
        c.slug as club_slug,
        c.name as club_name,
        s.title as session_title,
        s.starts_at,
        s.location,
        (
          s.starts_at - make_interval(
            hours => case
              when extract(hour from (s.starts_at at time zone 'Asia/Seoul'))::integer < 12
                then greatest(0, least(48, coalesce(c.pre_notice_am_hours, 12)))
              else greatest(0, least(48, coalesce(c.pre_notice_pm_hours, 2)))
            end
          )
        ) as deadline_at
      from public.sessions s
      join public.clubs c on c.id = s.club_id
      where s.status in ('open', 'closed')
        and s.starts_at > now()
    )
    select distinct
      ds.session_id,
      ds.club_id,
      ds.club_slug,
      ds.club_name,
      ds.session_title,
      ds.starts_at,
      ds.location,
      ds.deadline_at,
      recipients.user_id
    from due_sessions ds
    join (
      select sp.session_id, cm.user_id
      from public.session_participants sp
      join public.club_members cm on cm.id = sp.member_id
      where sp.status = 'confirmed'
        and cm.user_id is not null
      union
      select sp.session_id, coalesce(gr.user_id, gr.requested_by) as user_id
      from public.session_participants sp
      join public.guest_requests gr on gr.id = sp.guest_request_id
      where sp.status = 'confirmed'
        and coalesce(gr.user_id, gr.requested_by) is not null
    ) recipients on recipients.session_id = ds.session_id
    left join public.notification_preferences np on np.user_id = recipients.user_id
    where now() >= (ds.deadline_at - interval '1 hour')
      and now() < ds.deadline_at
      and coalesce(np.notify_session_reminders, true) = true
  loop
    v_inserted_id := private.enqueue_notification(
      v_row.user_id,
      v_row.club_id,
      v_row.session_id,
      'session_pre_cancel_reminder',
      '사전취소 마감 1시간 전 · ' || v_row.club_name,
      '"' || v_row.session_title || '"(' || private.format_kst_session_time(v_row.starts_at) ||
        ') 사전취소·지참/조퇴 통보 마감이 ' ||
        private.format_kst_session_time(v_row.deadline_at) || '입니다.',
      '/c/' || v_row.club_slug || '/sessions/' || v_row.session_id,
      jsonb_build_object(
        'deadline_at', v_row.deadline_at,
        'starts_at', v_row.starts_at
      ),
      'pre_cancel_reminder:' || v_row.session_id || ':' || v_row.user_id || ':' || extract(epoch from v_row.deadline_at)::bigint
    );

    if v_inserted_id is not null then
      v_enqueued := v_enqueued + 1;
      v_ids := array_append(v_ids, v_inserted_id);
    end if;
  end loop;

  return jsonb_build_object(
    'enqueued_count', v_enqueued,
    'notification_ids', coalesce(to_jsonb(v_ids), '[]'::jsonb)
  );
end;
$$;

revoke execute on function public.enqueue_pre_cancel_reminders() from public, anon, authenticated;
grant execute on function public.enqueue_pre_cancel_reminders() to service_role;

-- ---------------------------------------------------------------------------
-- 7. Convenience RPC: mark all notifications read
-- ---------------------------------------------------------------------------

create or replace function public.mark_all_notifications_read()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_updated integer := 0;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  update public.notifications
  set read_at = now()
  where user_id = v_uid
    and read_at is null;

  get diagnostics v_updated = row_count;
  return v_updated;
end;
$$;

revoke execute on function public.mark_all_notifications_read() from public, anon;
grant execute on function public.mark_all_notifications_read() to authenticated;

-- ---------------------------------------------------------------------------
-- Optional pg_cron schedule (run manually in Supabase SQL Editor if using pg_cron):
--
-- create extension if not exists pg_cron;
-- create extension if not exists pg_net;
-- select cron.schedule(
--   'tenniswe-pre-cancel-reminders',
--   '*/10 * * * *',
--   $$
--   select net.http_post(
--     url := 'https://YOUR_DOMAIN/api/cron/session-reminders',
--     headers := jsonb_build_object(
--       'Content-Type', 'application/json',
--       'Authorization', 'Bearer YOUR_CRON_SECRET'
--     ),
--     body := '{}'::jsonb
--   );
--   $$
-- );
-- ---------------------------------------------------------------------------

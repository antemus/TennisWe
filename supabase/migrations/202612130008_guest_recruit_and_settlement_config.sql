-- TennisWe Migration: Per-Session Guest Recruitment (Public/Private) & Unified Settlement Config
-- 1) sessions.guest_recruit, sessions.guest_slots, sessions.settlement_config
-- 2) Allow guest_requests insert when club is public OR session has guest_recruit = true
-- 3) list_guest_recruit_sessions() RPC for Home Hub guest recruitment feed
-- 4) get_public_guest_session(p_slug, p_session_id) RPC for private club shared guest session URLs

alter table public.sessions
  add column if not exists guest_recruit boolean not null default false;

alter table public.sessions
  add column if not exists guest_slots integer check (guest_slots is null or guest_slots >= 1);

alter table public.sessions
  add column if not exists settlement_config jsonb not null default '{}'::jsonb;

create index if not exists sessions_guest_recruit_open_idx
  on public.sessions (starts_at asc)
  where guest_recruit = true and status = 'open';

drop policy if exists guest_requests_insert_public on public.guest_requests;
create policy guest_requests_insert_public on public.guest_requests
  for insert to anon, authenticated
  with check (
    exists (
      select 1
      from public.sessions s
      join public.clubs c on c.id = s.club_id
      where s.id = guest_requests.session_id
        and s.club_id = guest_requests.club_id
        and s.status = 'open'
        and (c.is_public = true or s.guest_recruit = true)
    )
  );

create or replace function public.list_guest_recruit_sessions()
returns jsonb
language sql
security definer
set search_path = ''
as $$
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', row_data.id,
        'club_id', row_data.club_id,
        'club_slug', row_data.club_slug,
        'club_name', row_data.club_name,
        'club_region', row_data.club_region,
        'club_is_public', row_data.club_is_public,
        'type', row_data.type,
        'title', row_data.title,
        'starts_at', row_data.starts_at,
        'ends_at', row_data.ends_at,
        'location', row_data.location,
        'court_info', row_data.court_info,
        'court_count', row_data.court_count,
        'capacity', row_data.capacity,
        'guest_slots', row_data.guest_slots,
        'min_ntrp', row_data.min_ntrp,
        'max_ntrp', row_data.max_ntrp,
        'fee_type', row_data.fee_type,
        'member_fee', row_data.member_fee,
        'guest_fee', row_data.guest_fee,
        'notice', row_data.notice,
        'confirmed_count', row_data.confirmed_count
      )
      order by row_data.starts_at asc
    ),
    '[]'::jsonb
  )
  from (
    select
      s.id,
      s.club_id,
      c.slug as club_slug,
      c.name as club_name,
      coalesce(c.region, '') as club_region,
      c.is_public as club_is_public,
      s.type,
      s.title,
      s.starts_at,
      s.ends_at,
      s.location,
      coalesce(s.court_info, '') as court_info,
      s.court_count,
      s.capacity,
      s.guest_slots,
      s.min_ntrp,
      s.max_ntrp,
      coalesce(s.fee_type, 'fixed') as fee_type,
      s.member_fee,
      s.guest_fee,
      coalesce(s.notice, '') as notice,
      (
        select count(*)::integer
        from public.session_participants sp
        where sp.session_id = s.id
          and sp.status = 'confirmed'
      ) as confirmed_count
    from public.sessions s
    join public.clubs c on c.id = s.club_id
    where s.status = 'open'
      and s.guest_recruit = true
  ) as row_data;
$$;

revoke execute on function public.list_guest_recruit_sessions() from public;
grant execute on function public.list_guest_recruit_sessions() to anon, authenticated;

create or replace function public.get_public_guest_session(
  p_slug text,
  p_session_id bigint
)
returns jsonb
language sql
security definer
set search_path = ''
as $$
  select (
    select jsonb_build_object(
      'id', s.id,
      'club_id', s.club_id,
      'club_slug', c.slug,
      'club_name', c.name,
      'club_region', coalesce(c.region, ''),
      'club_is_public', c.is_public,
      'type', s.type,
      'title', s.title,
      'starts_at', s.starts_at,
      'ends_at', s.ends_at,
      'location', s.location,
      'court_info', coalesce(s.court_info, ''),
      'court_count', s.court_count,
      'capacity', s.capacity,
      'guest_slots', s.guest_slots,
      'min_ntrp', s.min_ntrp,
      'max_ntrp', s.max_ntrp,
      'fee_type', coalesce(s.fee_type, 'fixed'),
      'member_fee', s.member_fee,
      'guest_fee', s.guest_fee,
      'notice', coalesce(s.notice, ''),
      'confirmed_count', (
        select count(*)::integer
        from public.session_participants sp
        where sp.session_id = s.id
          and sp.status = 'confirmed'
      )
    )
    from public.sessions s
    join public.clubs c on c.id = s.club_id
    where lower(c.slug) = lower(trim(coalesce(p_slug, '')))
      and s.id = p_session_id
      and s.status = 'open'
      and s.guest_recruit = true
    limit 1
  );
$$;

revoke execute on function public.get_public_guest_session(text, bigint) from public;
grant execute on function public.get_public_guest_session(text, bigint) to anon, authenticated;

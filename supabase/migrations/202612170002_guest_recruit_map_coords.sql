-- 게스트 모집 지도 보기: 모임 위치 좌표/주소를 게스트 모집 RPC에 포함
alter table public.sessions
  add column if not exists location_address text not null default '',
  add column if not exists location_lat double precision,
  add column if not exists location_lng double precision,
  add column if not exists location_map_url text not null default '';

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
        'location_address', row_data.location_address,
        'location_lat', row_data.location_lat,
        'location_lng', row_data.location_lng,
        'location_map_url', row_data.location_map_url,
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
      coalesce(s.location_address, '') as location_address,
      s.location_lat,
      s.location_lng,
      coalesce(s.location_map_url, '') as location_map_url,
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
      and s.ends_at > now()
      and s.guest_recruit = true
      and (
        select count(*)::integer
        from public.session_participants sp
        where sp.session_id = s.id
          and sp.status = 'confirmed'
      ) < s.capacity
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
      'location_address', coalesce(s.location_address, ''),
      'location_lat', s.location_lat,
      'location_lng', s.location_lng,
      'location_map_url', coalesce(s.location_map_url, ''),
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
      and s.ends_at > now()
      and s.guest_recruit = true
    limit 1
  );
$$;

revoke execute on function public.get_public_guest_session(text, bigint) from public;
grant execute on function public.get_public_guest_session(text, bigint) to anon, authenticated;

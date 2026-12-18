-- TennisWe Migration: Post/Pre Cancellation Tracking & Session Start/End Lifecycle
-- 1) Add cancel_notice_status ('none' | 'pre' | 'post') & canceled_at on public.session_participants
-- 2) Auto-close open sessions once starts_at <= now(), and auto-complete once ends_at <= now()
-- 3) Track pre vs post cancellation on cancel_session & new admin_cancel_participant RPC
-- 4) Allow active club members to submit proxy (invited friend) guest requests even when session is 'closed'

alter table public.session_participants
  add column if not exists cancel_notice_status text not null default 'none'
    check (cancel_notice_status in ('none', 'pre', 'post')),
  add column if not exists canceled_at timestamptz;

create or replace function public.sync_club_session_statuses(p_club_id bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.sessions
  set status = 'completed',
      updated_at = now()
  where club_id = p_club_id
    and status in ('open', 'closed')
    and ends_at <= now();

  update public.sessions s
  set status = 'closed',
      updated_at = now()
  where s.club_id = p_club_id
    and s.status = 'open'
    and s.ends_at > now()
    and (
      s.starts_at <= now()
      or (
        select count(*)::integer
        from public.session_participants sp
        where sp.session_id = s.id
          and sp.status = 'confirmed'
      ) >= s.capacity
    );
end;
$$;

revoke execute on function public.sync_club_session_statuses(bigint) from public;
grant execute on function public.sync_club_session_statuses(bigint) to anon, authenticated;

create or replace function public.join_session(p_session_id bigint)
returns public.session_participants
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_session public.sessions%rowtype;
  v_member public.club_members%rowtype;
  v_existing public.session_participants%rowtype;
  v_has_existing boolean := false;
  v_confirmed_count integer;
  v_next_waitlist integer;
  v_result public.session_participants%rowtype;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  select * into v_session
  from public.sessions
  where id = p_session_id
  for update;

  if not found then
    raise exception 'Session not found';
  end if;

  if v_session.ends_at <= now() then
    if v_session.status in ('open', 'closed') then
      update public.sessions
      set status = 'completed',
          updated_at = now()
      where id = p_session_id;
    end if;
    raise exception 'Session has already ended';
  end if;

  if v_session.status = 'open' and v_session.starts_at <= now() then
    update public.sessions
    set status = 'closed',
        updated_at = now()
    where id = p_session_id
    returning * into v_session;
  end if;

  select count(*)::integer into v_confirmed_count
  from public.session_participants
  where session_id = p_session_id
    and status = 'confirmed';

  if not (
    v_session.status = 'open'
    or (v_session.status = 'closed' and v_confirmed_count >= v_session.capacity)
  ) then
    raise exception 'Session is not open for registration';
  end if;

  select * into v_member
  from public.club_members
  where club_id = v_session.club_id
    and user_id = v_uid
    and status = 'active';

  if not found then
    raise exception 'Active club membership required';
  end if;

  select * into v_existing
  from public.session_participants
  where session_id = p_session_id
    and member_id = v_member.id;

  v_has_existing := found;

  if v_has_existing and v_existing.status in ('confirmed', 'waitlisted') then
    return v_existing;
  end if;

  if v_confirmed_count < v_session.capacity then
    if v_has_existing then
      update public.session_participants
      set status = 'confirmed',
          waitlist_order = null,
          cancel_notice_status = 'none',
          canceled_at = null,
          updated_at = now()
      where id = v_existing.id
      returning * into v_result;
    else
      insert into public.session_participants (
        session_id, member_id, display_name, gender, ntrp, status, waitlist_order
      )
      values (
        p_session_id, v_member.id, v_member.nickname, v_member.gender, v_member.ntrp, 'confirmed', null
      )
      returning * into v_result;
    end if;

    if v_confirmed_count + 1 >= v_session.capacity then
      update public.sessions
      set status = 'closed',
          updated_at = now()
      where id = p_session_id
        and status = 'open';
    end if;
  else
    select coalesce(max(waitlist_order), 0) + 1 into v_next_waitlist
    from public.session_participants
    where session_id = p_session_id
      and status = 'waitlisted';

    if v_has_existing then
      update public.session_participants
      set status = 'waitlisted',
          waitlist_order = v_next_waitlist,
          cancel_notice_status = 'none',
          canceled_at = null,
          updated_at = now()
      where id = v_existing.id
      returning * into v_result;
    else
      insert into public.session_participants (
        session_id, member_id, display_name, gender, ntrp, status, waitlist_order
      )
      values (
        p_session_id, v_member.id, v_member.nickname, v_member.gender, v_member.ntrp, 'waitlisted', v_next_waitlist
      )
      returning * into v_result;
    end if;
  end if;

  if v_result.id is null then
    raise exception 'Failed to persist session participation';
  end if;

  return v_result;
end;
$$;

revoke execute on function public.join_session(bigint) from public, anon;
grant execute on function public.join_session(bigint) to authenticated;

create or replace function public.cancel_session(p_session_id bigint)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_session public.sessions%rowtype;
  v_club public.clubs%rowtype;
  v_member public.club_members%rowtype;
  v_participant public.session_participants%rowtype;
  v_promoted public.session_participants%rowtype;
  v_confirmed_after integer;
  v_kst_hour integer;
  v_cutoff_hours integer;
  v_deadline timestamptz;
  v_cancel_notice text := 'none';
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  select * into v_session
  from public.sessions
  where id = p_session_id
  for update;

  if not found then
    raise exception 'Session not found';
  end if;

  select * into v_club
  from public.clubs
  where id = v_session.club_id;

  select * into v_member
  from public.club_members
  where club_id = v_session.club_id
    and user_id = v_uid
    and status = 'active';

  if not found then
    raise exception 'Active club membership required';
  end if;

  select * into v_participant
  from public.session_participants
  where session_id = p_session_id
    and member_id = v_member.id
    and status in ('confirmed', 'waitlisted');

  if not found then
    raise exception 'Active participation not found';
  end if;

  if v_participant.status = 'confirmed' and v_session.status <> 'canceled' then
    v_kst_hour := extract(hour from (v_session.starts_at at time zone 'Asia/Seoul'))::integer;
    v_cutoff_hours := case
      when v_kst_hour < 12 then coalesce(v_club.pre_notice_am_hours, 12)
      else coalesce(v_club.pre_notice_pm_hours, 2)
    end;
    v_deadline := v_session.starts_at - make_interval(hours => greatest(0, least(48, v_cutoff_hours)));
    v_cancel_notice := case when now() < v_deadline then 'pre' else 'post' end;
  end if;

  update public.session_participants
  set status = 'canceled',
      waitlist_order = null,
      cancel_notice_status = v_cancel_notice,
      canceled_at = now(),
      updated_at = now()
  where id = v_participant.id;

  if v_participant.status = 'confirmed' then
    select * into v_promoted
    from public.session_participants
    where session_id = p_session_id
      and status = 'waitlisted'
    order by waitlist_order asc nulls last, joined_at asc
    limit 1
    for update;

    if found then
      update public.session_participants
      set status = 'confirmed',
          waitlist_order = null,
          cancel_notice_status = 'none',
          canceled_at = null,
          updated_at = now()
      where id = v_promoted.id
      returning * into v_promoted;
    end if;
  end if;

  select count(*)::integer into v_confirmed_after
  from public.session_participants
  where session_id = p_session_id
    and status = 'confirmed';

  if v_session.status = 'closed'
     and v_confirmed_after < v_session.capacity
     and v_session.starts_at > now()
     and v_session.ends_at > now() then
    update public.sessions
    set status = 'open',
        updated_at = now()
    where id = p_session_id;
  end if;

  return jsonb_build_object(
    'canceled_participant_id', v_participant.id,
    'promoted_participant_id', v_promoted.id,
    'promoted_display_name', v_promoted.display_name,
    'cancel_notice_status', v_cancel_notice
  );
end;
$$;

revoke execute on function public.cancel_session(bigint) from public, anon;
grant execute on function public.cancel_session(bigint) to authenticated;

create or replace function public.admin_cancel_participant(
  p_session_id bigint,
  p_participant_id bigint
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_session public.sessions%rowtype;
  v_club public.clubs%rowtype;
  v_participant public.session_participants%rowtype;
  v_promoted public.session_participants%rowtype;
  v_confirmed_after integer;
  v_kst_hour integer;
  v_cutoff_hours integer;
  v_deadline timestamptz;
  v_cancel_notice text := 'none';
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  select * into v_session
  from public.sessions
  where id = p_session_id
  for update;

  if not found then
    raise exception 'Session not found';
  end if;

  if not (select private.is_club_admin(v_session.club_id)) then
    raise exception 'Club admin permission required';
  end if;

  select * into v_club
  from public.clubs
  where id = v_session.club_id;

  select * into v_participant
  from public.session_participants
  where id = p_participant_id
    and session_id = p_session_id
    and status in ('confirmed', 'waitlisted');

  if not found then
    raise exception 'Active participation not found';
  end if;

  if v_participant.status = 'confirmed' and v_session.status <> 'canceled' then
    v_kst_hour := extract(hour from (v_session.starts_at at time zone 'Asia/Seoul'))::integer;
    v_cutoff_hours := case
      when v_kst_hour < 12 then coalesce(v_club.pre_notice_am_hours, 12)
      else coalesce(v_club.pre_notice_pm_hours, 2)
    end;
    v_deadline := v_session.starts_at - make_interval(hours => greatest(0, least(48, v_cutoff_hours)));
    v_cancel_notice := case when now() < v_deadline then 'pre' else 'post' end;
  end if;

  update public.session_participants
  set status = 'canceled',
      waitlist_order = null,
      cancel_notice_status = v_cancel_notice,
      canceled_at = now(),
      updated_at = now()
  where id = v_participant.id;

  if v_participant.status = 'confirmed' then
    select * into v_promoted
    from public.session_participants
    where session_id = p_session_id
      and status = 'waitlisted'
    order by waitlist_order asc nulls last, joined_at asc
    limit 1
    for update;

    if found then
      update public.session_participants
      set status = 'confirmed',
          waitlist_order = null,
          cancel_notice_status = 'none',
          canceled_at = null,
          updated_at = now()
      where id = v_promoted.id
      returning * into v_promoted;
    end if;
  end if;

  select count(*)::integer into v_confirmed_after
  from public.session_participants
  where session_id = p_session_id
    and status = 'confirmed';

  if v_session.status = 'closed'
     and v_confirmed_after < v_session.capacity
     and v_session.starts_at > now()
     and v_session.ends_at > now() then
    update public.sessions
    set status = 'open',
        updated_at = now()
    where id = p_session_id;
  end if;

  return jsonb_build_object(
    'canceled_participant_id', v_participant.id,
    'promoted_participant_id', v_promoted.id,
    'promoted_display_name', v_promoted.display_name,
    'cancel_notice_status', v_cancel_notice
  );
end;
$$;

revoke execute on function public.admin_cancel_participant(bigint, bigint) from public, anon;
grant execute on function public.admin_cancel_participant(bigint, bigint) to authenticated;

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
      and s.starts_at > now()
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
      and s.starts_at > now()
      and s.ends_at > now()
      and s.guest_recruit = true
    limit 1
  );
$$;

revoke execute on function public.get_public_guest_session(text, bigint) from public;
grant execute on function public.get_public_guest_session(text, bigint) to anon, authenticated;

drop policy if exists guest_requests_insert_public on public.guest_requests;
create policy guest_requests_insert_public on public.guest_requests
  for insert to authenticated
  with check (
    (
      user_id = (select auth.uid())
      and exists (
        select 1
        from public.sessions s
        join public.clubs c on c.id = s.club_id
        where s.id = guest_requests.session_id
          and s.club_id = guest_requests.club_id
          and s.status = 'open'
          and s.starts_at > now()
          and s.ends_at > now()
          and (c.is_public = true or coalesce(s.guest_recruit, false) = true)
      )
    )
    or (
      user_id is null
      and (select private.is_club_member(guest_requests.club_id))
      and exists (
        select 1
        from public.sessions s
        where s.id = guest_requests.session_id
          and s.club_id = guest_requests.club_id
          and s.status in ('open', 'closed')
          and s.ends_at > now()
      )
    )
  );

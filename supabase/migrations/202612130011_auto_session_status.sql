-- TennisWe Migration: Automatic Session Status Transitions
-- 1) ends_at <= now() -> 'completed' (종료)
-- 2) confirmed participants >= capacity -> 'closed' (마감), and reopen to 'open' if a spot frees up before ends_at
-- 3) exclude ended or full sessions from guest recruitment RPCs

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
      select count(*)::integer
      from public.session_participants sp
      where sp.session_id = s.id
        and sp.status = 'confirmed'
    ) >= s.capacity;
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
  v_member public.club_members%rowtype;
  v_participant public.session_participants%rowtype;
  v_promoted public.session_participants%rowtype;
  v_confirmed_after integer;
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

  update public.session_participants
  set status = 'canceled',
      waitlist_order = null,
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
     and v_session.ends_at > now() then
    update public.sessions
    set status = 'open',
        updated_at = now()
    where id = p_session_id;
  end if;

  return jsonb_build_object(
    'canceled_participant_id', v_participant.id,
    'promoted_participant_id', v_promoted.id,
    'promoted_display_name', v_promoted.display_name
  );
end;
$$;

revoke execute on function public.cancel_session(bigint) from public, anon;
grant execute on function public.cancel_session(bigint) to authenticated;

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

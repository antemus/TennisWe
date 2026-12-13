-- TennisWe Fix: Preserve FOUND flag before aggregate queries in join_session RPC
-- In PL/pgSQL, `select count(*) into ...` overwrites `FOUND` to true,
-- causing first-time session applicants to hit the `UPDATE ... WHERE id = NULL`
-- branch instead of `INSERT`, returning an all-NULL composite record.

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

  if v_session.status <> 'open' then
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

  select count(*)::integer into v_confirmed_count
  from public.session_participants
  where session_id = p_session_id
    and status = 'confirmed';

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

-- TennisWe Migration: Track pre/post late arrival and early leave on session_participants
-- 1) Add late_status, early_leave_status, available_from_round, available_until_round to public.session_participants
-- 2) SECURITY DEFINER RPC public.update_participant_attendance(...) gated by private.can_manage_session_bracket(session_id)

alter table public.session_participants
  add column if not exists late_status text not null default 'none'
    check (late_status in ('none', 'pre', 'post')),
  add column if not exists early_leave_status text not null default 'none'
    check (early_leave_status in ('none', 'pre', 'post')),
  add column if not exists available_from_round integer
    check (available_from_round is null or (available_from_round >= 1 and available_from_round <= 10)),
  add column if not exists available_until_round integer
    check (available_until_round is null or (available_until_round >= 1 and available_until_round <= 10));

create or replace function public.update_participant_attendance(
  p_participant_id bigint,
  p_late_status text,
  p_early_leave_status text,
  p_available_from_round integer default null,
  p_available_until_round integer default null
)
returns public.session_participants
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_session_id bigint;
  v_from integer;
  v_until integer;
  v_updated public.session_participants;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  select sp.session_id
  into v_session_id
  from public.session_participants sp
  where sp.id = p_participant_id;

  if v_session_id is null then
    raise exception 'Participant not found';
  end if;

  if not (select private.can_manage_session_bracket(v_session_id)) then
    raise exception 'Permission denied for session bracket management';
  end if;

  if p_late_status not in ('none', 'pre', 'post') then
    raise exception 'Invalid late_status';
  end if;

  if p_early_leave_status not in ('none', 'pre', 'post') then
    raise exception 'Invalid early_leave_status';
  end if;

  v_from := case
    when p_late_status = 'none' then null
    else coalesce(p_available_from_round, 2)
  end;

  v_until := case
    when p_early_leave_status = 'none' then null
    else p_available_until_round
  end;

  if v_from is not null and (v_from < 1 or v_from > 10) then
    raise exception 'available_from_round must be between 1 and 10';
  end if;

  if v_until is not null and (v_until < 1 or v_until > 10) then
    raise exception 'available_until_round must be between 1 and 10';
  end if;

  if v_from is not null and v_until is not null and v_from > v_until then
    raise exception 'available_from_round cannot exceed available_until_round';
  end if;

  update public.session_participants
  set late_status = p_late_status,
      early_leave_status = p_early_leave_status,
      available_from_round = v_from,
      available_until_round = v_until
  where id = p_participant_id
  returning * into v_updated;

  return v_updated;
end;
$$;

revoke execute on function public.update_participant_attendance(bigint, text, text, integer, integer) from public, anon;
grant execute on function public.update_participant_attendance(bigint, text, text, integer, integer) to authenticated;

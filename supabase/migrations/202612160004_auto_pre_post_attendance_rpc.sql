-- TennisWe Migration: Auto-classify pre/post late arrival & early leave based on session.starts_at
-- 1) Ensure attendance columns exist on public.session_participants
-- 2) Add SECURITY DEFINER RPC public.set_participant_attendance_notice(...)
--    - Bracket managers can toggle anytime; confirmed participants can pre-register before session starts
--    - Automatically tags 'pre' if newly enabled before starts_at, 'post' if newly enabled at/after starts_at,
--      and preserves existing 'pre'/'post' when adjusting rounds.

alter table public.session_participants
  add column if not exists late_status text not null default 'none'
    check (late_status in ('none', 'pre', 'post')),
  add column if not exists early_leave_status text not null default 'none'
    check (early_leave_status in ('none', 'pre', 'post')),
  add column if not exists available_from_round integer
    check (available_from_round is null or (available_from_round >= 1 and available_from_round <= 10)),
  add column if not exists available_until_round integer
    check (available_until_round is null or (available_until_round >= 1 and available_until_round <= 10));

create or replace function public.set_participant_attendance_notice(
  p_participant_id bigint,
  p_is_late boolean,
  p_is_early_leave boolean,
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
  v_existing public.session_participants%rowtype;
  v_session public.sessions%rowtype;
  v_can_manage boolean;
  v_is_before_start boolean;
  v_is_self boolean := false;
  v_late_status text;
  v_early_status text;
  v_from integer;
  v_until integer;
  v_updated public.session_participants;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  select *
  into v_existing
  from public.session_participants sp
  where sp.id = p_participant_id;

  if not found then
    raise exception 'Participant not found';
  end if;

  select *
  into v_session
  from public.sessions s
  where s.id = v_existing.session_id;

  if not found then
    raise exception 'Session not found';
  end if;

  if v_session.status = 'canceled' then
    raise exception '취소된 모임은 지참·조퇴를 변경할 수 없습니다.';
  end if;

  v_can_manage := (select private.can_manage_session_bracket(v_existing.session_id));
  v_is_before_start := now() < v_session.starts_at;

  if not v_can_manage then
    if v_existing.status = 'confirmed' then
      if v_existing.member_id is not null then
        select exists (
          select 1
          from public.club_members cm
          where cm.id = v_existing.member_id
            and cm.user_id = v_uid
            and cm.status = 'active'
        )
        into v_is_self;
      elsif v_existing.guest_request_id is not null then
        select exists (
          select 1
          from public.guest_requests gr
          where gr.id = v_existing.guest_request_id
            and gr.user_id = v_uid
            and gr.status = 'approved'
        )
        into v_is_self;
      end if;
    end if;

    if not (v_is_self and v_is_before_start) then
      raise exception '모임 시작 전 본인만 사전 지참/조퇴 예정을 등록할 수 있습니다.';
    end if;
  end if;

  v_late_status := case
    when not coalesce(p_is_late, false) then 'none'
    when v_existing.late_status in ('pre', 'post') then v_existing.late_status
    when v_is_before_start then 'pre'
    else 'post'
  end;

  v_early_status := case
    when not coalesce(p_is_early_leave, false) then 'none'
    when v_existing.early_leave_status in ('pre', 'post') then v_existing.early_leave_status
    when v_is_before_start then 'pre'
    else 'post'
  end;

  v_from := case
    when v_late_status = 'none' then null
    else coalesce(p_available_from_round, 2)
  end;

  v_until := case
    when v_early_status = 'none' then null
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
  set late_status = v_late_status,
      early_leave_status = v_early_status,
      available_from_round = v_from,
      available_until_round = v_until
  where id = p_participant_id
  returning * into v_updated;

  return v_updated;
end;
$$;

revoke execute on function public.set_participant_attendance_notice(bigint, boolean, boolean, integer, integer) from public, anon;
grant execute on function public.set_participant_attendance_notice(bigint, boolean, boolean, integer, integer) to authenticated;

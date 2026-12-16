-- TennisWe Migration: Per-club configurable AM/PM pre-notice cutoff hours for late arrival & early leave
-- 1) Add pre_notice_am_hours (default 12) and pre_notice_pm_hours (default 2) on public.clubs
-- 2) Update public.set_participant_attendance_notice(...) to evaluate KST morning (<12h) vs afternoon/evening (>=12h)
--    against the club's configured hours before starts_at.

alter table public.clubs
  add column if not exists pre_notice_am_hours integer not null default 12
    check (pre_notice_am_hours >= 0 and pre_notice_am_hours <= 48),
  add column if not exists pre_notice_pm_hours integer not null default 2
    check (pre_notice_pm_hours >= 0 and pre_notice_pm_hours <= 48);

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
  v_club public.clubs%rowtype;
  v_can_manage boolean;
  v_kst_hour integer;
  v_cutoff_hours integer;
  v_deadline timestamptz;
  v_is_before_deadline boolean;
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

  select *
  into v_club
  from public.clubs c
  where c.id = v_session.club_id;

  v_can_manage := (select private.can_manage_session_bracket(v_existing.session_id));
  v_kst_hour := extract(hour from (v_session.starts_at at time zone 'Asia/Seoul'))::integer;
  v_cutoff_hours := case
    when v_kst_hour < 12 then coalesce(v_club.pre_notice_am_hours, 12)
    else coalesce(v_club.pre_notice_pm_hours, 2)
  end;
  v_deadline := v_session.starts_at - make_interval(hours => greatest(0, least(48, v_cutoff_hours)));
  v_is_before_deadline := now() < v_deadline;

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

    if not (v_is_self and v_is_before_deadline) then
      raise exception '사전 지참·조퇴 마감 시간 전 본인만 예정을 등록할 수 있습니다.';
    end if;
  end if;

  v_late_status := case
    when not coalesce(p_is_late, false) then 'none'
    when v_existing.late_status in ('pre', 'post') then v_existing.late_status
    when v_is_before_deadline then 'pre'
    else 'post'
  end;

  v_early_status := case
    when not coalesce(p_is_early_leave, false) then 'none'
    when v_existing.early_leave_status in ('pre', 'post') then v_existing.early_leave_status
    when v_is_before_deadline then 'pre'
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

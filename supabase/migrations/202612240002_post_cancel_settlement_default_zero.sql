-- TennisWe Migration: Default post-cancel settlement amount to 0 (remove unpaid settlement item on both pre- and post-cancel)
-- Paid items remain untouched for refund tracking; admins can still add post-cancel participants manually if needed.
-- Updates public.cancel_session and public.admin_cancel_participant based on 202612240001_post_cancel_settlement_keep.sql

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
  v_settlement_id bigint;
  v_has_paid_item boolean := false;
  v_remaining_items integer := 0;
  v_unpaid_items integer := 0;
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

  if v_session.status in ('completed', 'canceled') or v_session.ends_at <= now() then
    raise exception '종료되거나 취소된 모임은 참석 취소를 할 수 없습니다.';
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

  select st.id into v_settlement_id
  from public.settlements st
  where st.session_id = p_session_id
  limit 1;

  if v_settlement_id is not null then
    select exists (
      select 1
      from public.settlement_items si
      where si.settlement_id = v_settlement_id
        and si.participant_id = v_participant.id
        and si.is_paid = true
    ) into v_has_paid_item;

    if v_has_paid_item then
      raise exception '이미 입금 완료된 정산 내역이 있어 직접 취소할 수 없습니다. 운영진 또는 모임 등록자에게 문의해 주세요.';
    end if;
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

  if v_settlement_id is not null then
    delete from public.settlement_items
    where settlement_id = v_settlement_id
      and participant_id = v_participant.id
      and is_paid = false;

    select count(*)::integer, count(*) filter (where is_paid = false)::integer
    into v_remaining_items, v_unpaid_items
    from public.settlement_items
    where settlement_id = v_settlement_id;

    update public.settlements
    set status = case when v_remaining_items > 0 and v_unpaid_items = 0 then 'settled' else 'open' end,
        updated_at = now()
    where id = v_settlement_id;
  end if;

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
  v_settlement_id bigint;
  v_remaining_items integer := 0;
  v_unpaid_items integer := 0;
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

  if v_session.status in ('completed', 'canceled') or v_session.ends_at <= now() then
    raise exception '종료되거나 취소된 모임은 참석 취소를 할 수 없습니다.';
  end if;

  if not (
    (select private.is_club_admin(v_session.club_id))
    or (
      v_session.created_by = v_uid
      and (select private.is_club_member(v_session.club_id))
    )
  ) then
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

  select st.id into v_settlement_id
  from public.settlements st
  where st.session_id = p_session_id
  limit 1;

  if v_settlement_id is not null then
    delete from public.settlement_items
    where settlement_id = v_settlement_id
      and participant_id = v_participant.id
      and is_paid = false;

    select count(*)::integer, count(*) filter (where is_paid = false)::integer
    into v_remaining_items, v_unpaid_items
    from public.settlement_items
    where settlement_id = v_settlement_id;

    update public.settlements
    set status = case when v_remaining_items > 0 and v_unpaid_items = 0 then 'settled' else 'open' end,
        updated_at = now()
    where id = v_settlement_id;
  end if;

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

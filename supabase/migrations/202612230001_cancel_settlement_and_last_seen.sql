-- TennisWe Migration: Cancellation Guards, Settlement Cleanup/Permissions, and Lightweight Last-Seen Tracking
-- 1) Adds profiles.last_seen_at + public.touch_my_last_seen() RPC (30-min throttled, zero churn)
-- 2) Blocks cancel_session & admin_cancel_participant on completed/canceled/ended sessions
-- 3) Blocks self-cancel when settlement item is already paid; auto-removes unpaid settlement item on cancel
-- 4) Allows session creators (any session type) to manage sessions & settlements; adds DELETE policy on settlement_items
-- 5) Updates platform admin dashboard & users RPCs to report greatest(last_sign_in_at, last_seen_at) as effective last seen

-- ---------------------------------------------------------------------------
-- 1. Lightweight last-seen tracking on public.profiles
-- ---------------------------------------------------------------------------

alter table public.profiles
  add column if not exists last_seen_at timestamptz;

create index if not exists profiles_last_seen_at_idx
  on public.profiles (last_seen_at desc)
  where last_seen_at is not null;

create or replace function public.touch_my_last_seen()
returns void
language sql
security definer
set search_path = ''
as $$
  update public.profiles
  set last_seen_at = now()
  where id = (select auth.uid())
    and (
      last_seen_at is null
      or last_seen_at < now() - interval '30 minutes'
    );
$$;

revoke execute on function public.touch_my_last_seen() from public, anon;
grant execute on function public.touch_my_last_seen() to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Guarded cancel_session & admin_cancel_participant with unpaid settlement cleanup
-- ---------------------------------------------------------------------------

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

-- ---------------------------------------------------------------------------
-- 3. Session creator permissions (any session type) + settlement_items DELETE RLS
-- ---------------------------------------------------------------------------

drop policy if exists sessions_update_admin on public.sessions;
drop policy if exists sessions_update_admin_or_creator on public.sessions;
create policy sessions_update_admin_or_creator on public.sessions
  for update to authenticated
  using (
    (select private.is_club_admin(club_id))
    or (
      (select private.is_club_member(club_id))
      and (select auth.uid()) = created_by
    )
  )
  with check (
    (select private.is_club_admin(club_id))
    or (
      (select private.is_club_member(club_id))
      and (select auth.uid()) = created_by
    )
  );

drop policy if exists settlements_insert_admin on public.settlements;
create policy settlements_insert_admin on public.settlements
  for insert to authenticated
  with check (
    (select private.is_club_admin(club_id))
    or exists (
      select 1
      from public.sessions s
      where s.id = session_id
        and s.club_id = settlements.club_id
        and s.created_by = (select auth.uid())
        and (select private.is_club_member(s.club_id))
    )
  );

drop policy if exists settlements_update_admin on public.settlements;
create policy settlements_update_admin on public.settlements
  for update to authenticated
  using (
    (select private.is_club_admin(club_id))
    or exists (
      select 1
      from public.sessions s
      where s.id = session_id
        and s.club_id = settlements.club_id
        and s.created_by = (select auth.uid())
        and (select private.is_club_member(s.club_id))
    )
  )
  with check (
    (select private.is_club_admin(club_id))
    or exists (
      select 1
      from public.sessions s
      where s.id = session_id
        and s.club_id = settlements.club_id
        and s.created_by = (select auth.uid())
        and (select private.is_club_member(s.club_id))
    )
  );

drop policy if exists settlement_items_insert_admin on public.settlement_items;
create policy settlement_items_insert_admin on public.settlement_items
  for insert to authenticated
  with check (
    exists (
      select 1
      from public.settlements st
      where st.id = settlement_id
        and (
          (select private.is_club_admin(st.club_id))
          or exists (
            select 1
            from public.sessions s
            where s.id = st.session_id
              and s.created_by = (select auth.uid())
              and (select private.is_club_member(s.club_id))
          )
        )
    )
  );

drop policy if exists settlement_items_update_admin on public.settlement_items;
create policy settlement_items_update_admin on public.settlement_items
  for update to authenticated
  using (
    exists (
      select 1
      from public.settlements st
      where st.id = settlement_id
        and (
          (select private.is_club_admin(st.club_id))
          or exists (
            select 1
            from public.sessions s
            where s.id = st.session_id
              and s.created_by = (select auth.uid())
              and (select private.is_club_member(s.club_id))
          )
        )
    )
  )
  with check (
    exists (
      select 1
      from public.settlements st
      where st.id = settlement_id
        and (
          (select private.is_club_admin(st.club_id))
          or exists (
            select 1
            from public.sessions s
            where s.id = st.session_id
              and s.created_by = (select auth.uid())
              and (select private.is_club_member(s.club_id))
          )
        )
    )
  );

drop policy if exists settlement_items_delete_admin on public.settlement_items;
create policy settlement_items_delete_admin on public.settlement_items
  for delete to authenticated
  using (
    exists (
      select 1
      from public.settlements st
      where st.id = settlement_id
        and (
          (select private.is_club_admin(st.club_id))
          or exists (
            select 1
            from public.sessions s
            where s.id = st.session_id
              and s.created_by = (select auth.uid())
              and (select private.is_club_member(s.club_id))
          )
        )
    )
  );

-- ---------------------------------------------------------------------------
-- 4. Update platform admin RPCs to use greatest(last_sign_in_at, last_seen_at)
-- ---------------------------------------------------------------------------

create or replace function public.get_platform_admin_dashboard(p_days integer default 14)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_days integer := greatest(7, least(60, coalesce(p_days, 14)));
  v_today_start timestamptz := (date_trunc('day', now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul');
  v_7d_start timestamptz := v_today_start - interval '6 days';
  v_30d_start timestamptz := v_today_start - interval '29 days';
  v_trend_start timestamptz := v_today_start - make_interval(days => v_days - 1);

  v_users jsonb;
  v_clubs jsonb;
  v_sessions jsonb;
  v_matches jsonb;
  v_guests jsonb;
  v_settlements jsonb;
  v_daily_trend jsonb;
  v_club_health jsonb;
  v_recent_sessions jsonb;
begin
  if v_uid is null or not (select private.is_platform_admin()) then
    raise exception 'Platform admin permission required';
  end if;

  -- Users (Auth metadata + throttled profiles.last_seen_at)
  select jsonb_build_object(
    'total', count(*)::integer,
    'new_today', count(*) filter (where u.created_at >= v_today_start)::integer,
    'new_7d', count(*) filter (where u.created_at >= v_7d_start)::integer,
    'new_30d', count(*) filter (where u.created_at >= v_30d_start)::integer,
    'active_login_today', count(*) filter (where greatest(u.last_sign_in_at, p.last_seen_at) >= v_today_start)::integer,
    'active_login_7d', count(*) filter (where greatest(u.last_sign_in_at, p.last_seen_at) >= v_7d_start)::integer,
    'active_login_30d', count(*) filter (where greatest(u.last_sign_in_at, p.last_seen_at) >= v_30d_start)::integer
  )
  into v_users
  from auth.users u
  left join public.profiles p on p.id = u.id;

  -- Clubs
  with club_activity as (
    select
      c.id,
      c.is_public,
      c.created_at,
      exists (
        select 1
        from public.sessions s
        where s.club_id = c.id
          and s.status <> 'canceled'
          and (s.starts_at >= v_30d_start or s.created_at >= v_30d_start)
      ) as is_active_30d
    from public.clubs c
  )
  select jsonb_build_object(
    'total', count(*)::integer,
    'public_count', count(*) filter (where is_public = true)::integer,
    'private_count', count(*) filter (where is_public = false)::integer,
    'active_30d', count(*) filter (where is_active_30d = true)::integer,
    'dormant_count', count(*) filter (where is_active_30d = false)::integer,
    'new_30d', count(*) filter (where created_at >= v_30d_start)::integer
  )
  into v_clubs
  from club_activity;

  -- Sessions
  with session_counts as (
    select
      s.id,
      s.status,
      s.ends_at,
      s.created_at,
      (
        select count(*)::integer
        from public.session_participants sp
        where sp.session_id = s.id
          and sp.status = 'confirmed'
      ) as confirmed_count
    from public.sessions s
  )
  select jsonb_build_object(
    'total', count(*)::integer,
    'upcoming_active', count(*) filter (
      where status in ('open', 'closed') and ends_at > now()
    )::integer,
    'completed', count(*) filter (
      where status = 'completed' or (status in ('open', 'closed') and ends_at <= now())
    )::integer,
    'canceled', count(*) filter (where status = 'canceled')::integer,
    'created_7d', count(*) filter (where created_at >= v_7d_start)::integer,
    'created_30d', count(*) filter (where created_at >= v_30d_start)::integer,
    'avg_confirmed_per_session', coalesce(
      round(avg(confirmed_count) filter (where status <> 'canceled')::numeric, 1),
      0
    )
  )
  into v_sessions
  from session_counts;

  -- Matches
  select jsonb_build_object(
    'total', count(*)::integer,
    'scored', count(*) filter (
      where m.status = 'completed'
        and m.team_a_score is not null
        and m.team_b_score is not null
    )::integer,
    'scored_7d', count(*) filter (
      where m.status = 'completed'
        and m.team_a_score is not null
        and m.team_b_score is not null
        and coalesce(m.updated_at, m.created_at) >= v_7d_start
    )::integer
  )
  into v_matches
  from public.matches m;

  -- Guest Requests
  select jsonb_build_object(
    'total', count(*)::integer,
    'pending', count(*) filter (where gr.status = 'pending')::integer,
    'approved', count(*) filter (where gr.status = 'approved')::integer,
    'rejected', count(*) filter (where gr.status = 'rejected')::integer,
    'created_30d', count(*) filter (where gr.created_at >= v_30d_start)::integer
  )
  into v_guests
  from public.guest_requests gr;

  -- Settlements
  select jsonb_build_object(
    'total', count(*)::integer,
    'settled', count(*) filter (where st.status = 'settled')::integer,
    'open', count(*) filter (where st.status = 'open')::integer,
    'total_amount', coalesce(sum(st.total_amount), 0)::bigint
  )
  into v_settlements
  from public.settlements st;

  -- Daily Trend (KST)
  with day_series as (
    select generate_series(0, v_days - 1) as day_offset
  ),
  days as (
    select to_char((v_trend_start + make_interval(days => day_offset)) at time zone 'Asia/Seoul', 'YYYY-MM-DD') as date_key
    from day_series
  ),
  users_by_day as (
    select
      to_char(u.created_at at time zone 'Asia/Seoul', 'YYYY-MM-DD') as date_key,
      count(*)::integer as cnt
    from auth.users u
    where u.created_at >= v_trend_start
    group by 1
  ),
  sessions_by_day as (
    select
      to_char(s.created_at at time zone 'Asia/Seoul', 'YYYY-MM-DD') as date_key,
      count(*)::integer as cnt
    from public.sessions s
    where s.created_at >= v_trend_start
    group by 1
  ),
  matches_by_day as (
    select
      to_char(coalesce(m.updated_at, m.created_at) at time zone 'Asia/Seoul', 'YYYY-MM-DD') as date_key,
      count(*)::integer as cnt
    from public.matches m
    where m.status = 'completed'
      and m.team_a_score is not null
      and m.team_b_score is not null
      and coalesce(m.updated_at, m.created_at) >= v_trend_start
    group by 1
  )
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'date', d.date_key,
        'new_users', coalesce(ubd.cnt, 0),
        'new_sessions', coalesce(sbd.cnt, 0),
        'scored_matches', coalesce(mbd.cnt, 0)
      )
      order by d.date_key asc
    ),
    '[]'::jsonb
  )
  into v_daily_trend
  from days d
  left join users_by_day ubd on ubd.date_key = d.date_key
  left join sessions_by_day sbd on sbd.date_key = d.date_key
  left join matches_by_day mbd on mbd.date_key = d.date_key;

  -- Club Health (Top 100 by latest activity)
  with club_rows as (
    select
      c.id,
      c.slug,
      c.name,
      coalesce(c.region, '') as region,
      c.is_public,
      coalesce(
        (
          select cm.nickname
          from public.club_members cm
          where cm.club_id = c.id
            and cm.role = 'owner'
            and cm.status = 'active'
          order by cm.id asc
          limit 1
        ),
        ''
      ) as owner_nickname,
      (
        select count(*)::integer
        from public.club_members cm
        where cm.club_id = c.id
          and cm.status = 'active'
      ) as active_member_count,
      (
        select count(*)::integer
        from public.sessions s
        where s.club_id = c.id
      ) as total_session_count,
      (
        select count(*)::integer
        from public.sessions s
        where s.club_id = c.id
          and s.status in ('open', 'closed')
          and s.ends_at > now()
      ) as upcoming_session_count,
      (
        select count(*)::integer
        from public.matches m
        join public.sessions s on s.id = m.session_id
        where s.club_id = c.id
          and m.status = 'completed'
          and m.team_a_score is not null
          and m.team_b_score is not null
      ) as scored_match_count,
      (
        select max(s.starts_at)
        from public.sessions s
        where s.club_id = c.id
          and s.status <> 'canceled'
      ) as last_session_at,
      c.created_at
    from public.clubs c
    order by coalesce(
      (
        select max(s.starts_at)
        from public.sessions s
        where s.club_id = c.id
          and s.status <> 'canceled'
      ),
      c.created_at
    ) desc
    limit 100
  )
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', r.id,
        'slug', r.slug,
        'name', r.name,
        'region', r.region,
        'is_public', r.is_public,
        'owner_nickname', r.owner_nickname,
        'active_member_count', r.active_member_count,
        'total_session_count', r.total_session_count,
        'upcoming_session_count', r.upcoming_session_count,
        'scored_match_count', r.scored_match_count,
        'last_session_at', r.last_session_at,
        'created_at', r.created_at
      )
      order by coalesce(r.last_session_at, r.created_at) desc
    ),
    '[]'::jsonb
  )
  into v_club_health
  from club_rows r;

  -- Recent Sessions (Latest 10)
  with recent as (
    select
      s.id,
      c.slug as club_slug,
      c.name as club_name,
      s.title,
      s.type,
      s.status,
      s.starts_at,
      s.ends_at,
      s.capacity,
      (
        select count(*)::integer
        from public.session_participants sp
        where sp.session_id = s.id
          and sp.status = 'confirmed'
      ) as confirmed_count,
      coalesce(
        (
          select nullif(trim(cm.nickname), '')
          from public.club_members cm
          where cm.club_id = s.club_id
            and cm.user_id = s.created_by
          order by
            case when cm.status = 'active' then 0 else 1 end,
            cm.id asc
          limit 1
        ),
        (
          select nullif(trim(p.nickname), '')
          from public.profiles p
          where p.id = s.created_by
        ),
        (
          select coalesce(
            nullif(trim(u.raw_user_meta_data ->> 'nickname'), ''),
            nullif(trim(u.raw_user_meta_data ->> 'name'), '')
          )
          from auth.users u
          where u.id = s.created_by
        ),
        ''
      ) as creator_name,
      s.created_at
    from public.sessions s
    join public.clubs c on c.id = s.club_id
    order by s.created_at desc
    limit 10
  )
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', r.id,
        'club_slug', r.club_slug,
        'club_name', r.club_name,
        'title', r.title,
        'type', r.type,
        'status', r.status,
        'starts_at', r.starts_at,
        'ends_at', r.ends_at,
        'capacity', r.capacity,
        'confirmed_count', r.confirmed_count,
        'creator_name', r.creator_name,
        'created_at', r.created_at
      )
      order by r.created_at desc
    ),
    '[]'::jsonb
  )
  into v_recent_sessions
  from recent r;

  return jsonb_build_object(
    'generated_at', now(),
    'days', v_days,
    'users', v_users,
    'clubs', v_clubs,
    'sessions', v_sessions,
    'matches', v_matches,
    'guests', v_guests,
    'settlements', v_settlements,
    'daily_trend', v_daily_trend,
    'club_health', v_club_health,
    'recent_sessions', v_recent_sessions
  );
end;
$$;

revoke execute on function public.get_platform_admin_dashboard(integer) from public, anon;
grant execute on function public.get_platform_admin_dashboard(integer) to authenticated;

create or replace function public.get_platform_admin_users(
  p_filter text default 'all',
  p_query text default '',
  p_limit integer default 30,
  p_offset integer default 0
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_filter text := case
    when lower(coalesce(p_filter, 'all')) in (
      'all',
      'login_today',
      'login_7d',
      'login_30d',
      'new_today',
      'new_7d',
      'new_30d'
    ) then lower(coalesce(p_filter, 'all'))
    else 'all'
  end;
  v_query text := lower(trim(coalesce(p_query, '')));
  v_limit integer := greatest(1, least(100, coalesce(p_limit, 30)));
  v_offset integer := greatest(0, coalesce(p_offset, 0));
  v_today_start timestamptz := (date_trunc('day', now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul');
  v_7d_start timestamptz := v_today_start - interval '6 days';
  v_30d_start timestamptz := v_today_start - interval '29 days';
  v_total_count integer := 0;
  v_items jsonb := '[]'::jsonb;
begin
  if v_uid is null or not (select private.is_platform_admin()) then
    raise exception 'Platform admin permission required';
  end if;

  with base_users as (
    select
      u.id,
      coalesce(
        nullif(trim(p.nickname), ''),
        nullif(trim(u.raw_user_meta_data ->> 'nickname'), ''),
        nullif(trim(u.raw_user_meta_data ->> 'name'), ''),
        nullif(trim(u.raw_user_meta_data ->> 'full_name'), ''),
        nullif(split_part(coalesce(u.email, ''), '@', 1), ''),
        '테니스 플레이어'
      ) as nickname,
      coalesce(
        nullif(trim(u.raw_user_meta_data ->> 'nickname'), ''),
        nullif(trim(u.raw_user_meta_data ->> 'name'), ''),
        nullif(trim(u.raw_user_meta_data ->> 'full_name'), ''),
        ''
      ) as kakao_name,
      coalesce(u.email, '') as email,
      p.gender,
      p.ntrp,
      coalesce(p.region, '') as region,
      u.created_at,
      greatest(u.last_sign_in_at, p.last_seen_at) as effective_last_seen_at,
      coalesce(
        (
          select jsonb_agg(
            jsonb_build_object(
              'slug', c.slug,
              'name', c.name,
              'role', cm.role,
              'nickname', cm.nickname
            )
            order by
              case cm.role
                when 'owner' then 0
                when 'admin' then 1
                when 'member' then 2
                else 3
              end,
              cm.joined_at desc
          )
          from public.club_members cm
          join public.clubs c on c.id = cm.club_id
          where cm.user_id = u.id
            and cm.status = 'active'
        ),
        '[]'::jsonb
      ) as clubs,
      coalesce(
        (
          select string_agg(c.name || ' ' || coalesce(cm.nickname, ''), ' ')
          from public.club_members cm
          join public.clubs c on c.id = cm.club_id
          where cm.user_id = u.id
            and cm.status = 'active'
        ),
        ''
      ) as club_search_text
    from auth.users u
    left join public.profiles p on p.id = u.id
    where (
      v_filter = 'all'
      or (v_filter = 'login_today' and greatest(u.last_sign_in_at, p.last_seen_at) >= v_today_start)
      or (v_filter = 'login_7d' and greatest(u.last_sign_in_at, p.last_seen_at) >= v_7d_start)
      or (v_filter = 'login_30d' and greatest(u.last_sign_in_at, p.last_seen_at) >= v_30d_start)
      or (v_filter = 'new_today' and u.created_at >= v_today_start)
      or (v_filter = 'new_7d' and u.created_at >= v_7d_start)
      or (v_filter = 'new_30d' and u.created_at >= v_30d_start)
    )
  ),
  filtered_users as (
    select bu.*
    from base_users bu
    where v_query = ''
      or strpos(lower(bu.nickname), v_query) > 0
      or strpos(lower(bu.kakao_name), v_query) > 0
      or strpos(lower(bu.email), v_query) > 0
      or strpos(lower(bu.region), v_query) > 0
      or strpos(lower(bu.club_search_text), v_query) > 0
  ),
  counted as (
    select count(*)::integer as total_count
    from filtered_users
  ),
  paged as (
    select fu.*
    from filtered_users fu
    order by
      case when v_filter like 'login_%' then fu.effective_last_seen_at else null end desc nulls last,
      fu.created_at desc,
      fu.effective_last_seen_at desc nulls last,
      fu.id asc
    limit v_limit
    offset v_offset
  )
  select
    (select total_count from counted),
    coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'id', pg.id,
            'nickname', pg.nickname,
            'kakao_name', pg.kakao_name,
            'email', pg.email,
            'gender', pg.gender,
            'ntrp', pg.ntrp,
            'region', pg.region,
            'created_at', pg.created_at,
            'last_sign_in_at', pg.effective_last_seen_at,
            'clubs', pg.clubs
          )
          order by
            case when v_filter like 'login_%' then pg.effective_last_seen_at else null end desc nulls last,
            pg.created_at desc,
            pg.effective_last_seen_at desc nulls last,
            pg.id asc
        )
        from paged pg
      ),
      '[]'::jsonb
    )
  into v_total_count, v_items;

  return jsonb_build_object(
    'filter', v_filter,
    'query', v_query,
    'total_count', v_total_count,
    'limit', v_limit,
    'offset', v_offset,
    'has_more', (v_offset + v_limit) < v_total_count,
    'items', v_items
  );
end;
$$;

revoke execute on function public.get_platform_admin_users(text, text, integer, integer) from public, anon;
grant execute on function public.get_platform_admin_users(text, text, integer, integer) to authenticated;

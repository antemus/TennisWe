-- TennisWe Migration: Expose Session Creators Safely
-- 1) Adds public.list_club_session_creators(p_club_id) returning (session_id, creator_member_id, creator_name)
--    without exposing user_id or depositor_name (preserving 202612130013 privacy rules).
-- 2) Updates public.get_platform_admin_dashboard(p_days) to include creator_name in recent_sessions.

create or replace function public.list_club_session_creators(p_club_id bigint)
returns table (
  session_id bigint,
  creator_member_id bigint,
  creator_name text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_is_public boolean := false;
  v_is_member boolean := false;
  v_is_admin boolean := false;
begin
  select c.is_public
  into v_is_public
  from public.clubs c
  where c.id = p_club_id;

  if not found then
    return;
  end if;

  if v_uid is not null then
    v_is_admin := (select private.is_club_admin(p_club_id));
    v_is_member := v_is_admin or (select private.is_club_member(p_club_id));
  end if;

  if not (v_is_public or v_is_member) then
    return;
  end if;

  return query
  select
    s.id as session_id,
    cm.id as creator_member_id,
    coalesce(
      nullif(trim(cm.nickname), ''),
      nullif(trim(p.nickname), ''),
      ''
    ) as creator_name
  from public.sessions s
  left join lateral (
    select m.id, m.nickname
    from public.club_members m
    where m.club_id = s.club_id
      and m.user_id = s.created_by
    order by
      case when m.status = 'active' then 0 else 1 end,
      m.id asc
    limit 1
  ) cm on true
  left join public.profiles p on p.id = s.created_by
  where s.club_id = p_club_id
    and s.created_by is not null;
end;
$$;

revoke execute on function public.list_club_session_creators(bigint) from public;
grant execute on function public.list_club_session_creators(bigint) to anon, authenticated;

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

  -- Users (from Supabase Auth metadata: zero extra tracking tables)
  select jsonb_build_object(
    'total', count(*)::integer,
    'new_today', count(*) filter (where u.created_at >= v_today_start)::integer,
    'new_7d', count(*) filter (where u.created_at >= v_7d_start)::integer,
    'new_30d', count(*) filter (where u.created_at >= v_30d_start)::integer,
    'active_login_today', count(*) filter (where u.last_sign_in_at >= v_today_start)::integer,
    'active_login_7d', count(*) filter (where u.last_sign_in_at >= v_7d_start)::integer,
    'active_login_30d', count(*) filter (where u.last_sign_in_at >= v_30d_start)::integer
  )
  into v_users
  from auth.users u;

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
    select
      generate_series(0, v_days - 1) as day_offset
  ),
  days as (
    select
      to_char((v_trend_start + make_interval(days => day_offset)) at time zone 'Asia/Seoul', 'YYYY-MM-DD') as date_key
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

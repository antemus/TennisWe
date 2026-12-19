-- TennisWe Migration: Platform Admin Users Directory RPC (Read-Only)
-- Provides paginated registered user list with KST signup/login filters matching
-- public.get_platform_admin_dashboard() cutoffs. Zero write load for regular users.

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
      u.last_sign_in_at,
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
      or (v_filter = 'login_today' and u.last_sign_in_at >= v_today_start)
      or (v_filter = 'login_7d' and u.last_sign_in_at >= v_7d_start)
      or (v_filter = 'login_30d' and u.last_sign_in_at >= v_30d_start)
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
      case when v_filter like 'login_%' then fu.last_sign_in_at else null end desc nulls last,
      fu.created_at desc,
      fu.last_sign_in_at desc nulls last,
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
            'last_sign_in_at', pg.last_sign_in_at,
            'clubs', pg.clubs
          )
          order by
            case when v_filter like 'login_%' then pg.last_sign_in_at else null end desc nulls last,
            pg.created_at desc,
            pg.last_sign_in_at desc nulls last,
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

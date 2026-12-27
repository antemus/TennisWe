-- TennisWe Migration: Mask member_count in list_clubs_directory() for anonymous users and non-members of private clubs
-- Internal is_directory_hidden computation and sorting continue using cs.member_count; only the returned JSON field is masked.

create or replace function public.list_clubs_directory()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_result jsonb;
begin
  with club_stats as (
    select
      c.id,
      c.slug,
      c.name,
      coalesce(c.description, '') as description,
      coalesce(c.region, '') as region,
      c.is_public,
      coalesce(c.require_join_approval, false) as require_join_approval,
      coalesce(c.allow_join_without_invite, false) as allow_join_without_invite,
      coalesce(c.is_recruiting_members, false) as is_recruiting_members,
      coalesce(c.recruitment_note, '') as recruitment_note,
      c.created_at,
      member_stats.member_count,
      coalesce(sess_stats.session_count, 0) as session_count,
      sess_stats.last_session_at,
      my_cm.role as my_role,
      my_cm.status as my_status,
      (
        (
          c.created_at < now() - interval '14 days'
          and member_stats.member_count <= 1
          and coalesce(sess_stats.session_count, 0) = 0
        )
        or (
          c.created_at < now() - interval '90 days'
          and coalesce(sess_stats.last_session_at, c.created_at) < now() - interval '90 days'
        )
      ) as is_directory_hidden
    from public.clubs c
    cross join lateral (
      select count(*)::integer as member_count
      from public.club_members cm_cnt
      where cm_cnt.club_id = c.id
        and cm_cnt.status = 'active'
    ) member_stats
    left join lateral (
      select
        count(*)::integer as session_count,
        max(greatest(s.starts_at, s.created_at)) as last_session_at
      from public.sessions s
      where s.club_id = c.id
        and s.status <> 'canceled'
    ) sess_stats on true
    left join lateral (
      select cm.role, cm.status
      from public.club_members cm
      where v_uid is not null
        and cm.club_id = c.id
        and cm.user_id = v_uid
        and cm.status in ('active', 'pending')
      limit 1
    ) my_cm on true
  )
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', cs.id,
        'slug', cs.slug,
        'name', cs.name,
        'description', cs.description,
        'region', cs.region,
        'is_public', cs.is_public,
        'require_join_approval', cs.require_join_approval,
        'allow_join_without_invite', cs.allow_join_without_invite,
        'is_recruiting_members', cs.is_recruiting_members,
        'recruitment_note', cs.recruitment_note,
        'member_count', case
          when v_uid is null then null
          when not cs.is_public and cs.my_status is distinct from 'active' then null
          else cs.member_count
        end,
        'my_role', cs.my_role,
        'my_status', cs.my_status,
        'created_at', cs.created_at,
        'session_count', cs.session_count,
        'last_session_at', cs.last_session_at,
        'is_directory_hidden', cs.is_directory_hidden
      )
      order by
        cs.is_directory_hidden asc,
        (cs.session_count > 0) desc,
        coalesce(cs.last_session_at, cs.created_at) desc,
        cs.member_count desc,
        cs.created_at desc
    ),
    '[]'::jsonb
  )
  into v_result
  from club_stats cs
  where (not cs.is_directory_hidden)
     or (cs.my_status in ('active', 'pending'));

  return v_result;
end;
$$;

revoke execute on function public.list_clubs_directory() from public;
grant execute on function public.list_clubs_directory() to anon, authenticated;

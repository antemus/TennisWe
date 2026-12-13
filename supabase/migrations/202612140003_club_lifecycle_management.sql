-- TennisWe Migration: Club Lifecycle Management
-- 1) Limit each user to owning at most 3 active clubs (enforce via BEFORE INSERT trigger)
-- 2) Allow club owners to delete their clubs (RLS DELETE policy + SECURITY DEFINER RPC)
-- 3) Upgrade list_clubs_directory() to sort by activity and hide stale/dormant clubs from public directory while keeping them accessible to their members

create or replace function private.enforce_owner_club_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owned_count integer;
begin
  if new.created_by is null then
    return new;
  end if;

  select count(*)::integer
  into v_owned_count
  from public.club_members cm
  where cm.user_id = new.created_by
    and cm.role = 'owner'
    and cm.status = 'active';

  if v_owned_count >= 3 then
    raise exception '한 계정당 방장으로 운영할 수 있는 클럽은 최대 3개까지입니다. 기존 클럽을 삭제하거나 방장을 위임한 뒤 새로 만들어 주세요.'
      using errcode = 'P0001';
  end if;

  return new;
end;
$$;

revoke execute on function private.enforce_owner_club_limit() from public, anon, authenticated;

drop trigger if exists clubs_enforce_owner_limit_trg on public.clubs;
create trigger clubs_enforce_owner_limit_trg
  before insert on public.clubs
  for each row
  execute function private.enforce_owner_club_limit();

drop policy if exists clubs_delete_owner on public.clubs;
create policy clubs_delete_owner on public.clubs
  for delete to authenticated
  using (
    exists (
      select 1
      from public.club_members cm
      where cm.club_id = id
        and cm.user_id = (select auth.uid())
        and cm.role = 'owner'
        and cm.status = 'active'
    )
  );

create or replace function public.delete_club_as_owner(p_club_id bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_is_owner boolean := false;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  select exists (
    select 1
    from public.club_members cm
    where cm.club_id = p_club_id
      and cm.user_id = v_uid
      and cm.role = 'owner'
      and cm.status = 'active'
  ) into v_is_owner;

  if not v_is_owner then
    raise exception '방장만 클럽을 삭제할 수 있습니다.';
  end if;

  delete from public.clubs
  where id = p_club_id;
end;
$$;

revoke execute on function public.delete_club_as_owner(bigint) from public, anon;
grant execute on function public.delete_club_as_owner(bigint) to authenticated;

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
        'member_count', cs.member_count,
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

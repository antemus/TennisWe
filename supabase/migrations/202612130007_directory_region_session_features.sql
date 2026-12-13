-- TennisWe Migration: Club Directory RPC, Region, Session Fee Types & Member Flash Sessions
-- 1) clubs.region for regional filtering
-- 2) sessions.fee_type ('free' | 'split_n' | 'fixed')
-- 3) list_clubs_directory() RPC: lists all clubs (including private) safely without leaking invite_code or bank_account
-- 4) Allow active club members to create and edit their own flash ('번개') sessions

alter table public.clubs
  add column if not exists region text not null default '';

alter table public.sessions
  add column if not exists fee_type text not null default 'fixed';

alter table public.sessions
  drop constraint if exists sessions_fee_type_check;

alter table public.sessions
  add constraint sessions_fee_type_check
  check (fee_type in ('free', 'split_n', 'fixed'));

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
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', row_data.id,
        'slug', row_data.slug,
        'name', row_data.name,
        'description', row_data.description,
        'region', row_data.region,
        'is_public', row_data.is_public,
        'require_join_approval', row_data.require_join_approval,
        'member_count', row_data.member_count,
        'my_role', row_data.my_role,
        'my_status', row_data.my_status
      )
      order by row_data.created_at desc
    ),
    '[]'::jsonb
  )
  into v_result
  from (
    select
      c.id,
      c.slug,
      c.name,
      coalesce(c.description, '') as description,
      coalesce(c.region, '') as region,
      c.is_public,
      coalesce(c.require_join_approval, false) as require_join_approval,
      c.created_at,
      (
        select count(*)::integer
        from public.club_members cm_cnt
        where cm_cnt.club_id = c.id
          and cm_cnt.status = 'active'
      ) as member_count,
      my_cm.role as my_role,
      my_cm.status as my_status
    from public.clubs c
    left join lateral (
      select cm.role, cm.status
      from public.club_members cm
      where v_uid is not null
        and cm.club_id = c.id
        and cm.user_id = v_uid
        and cm.status in ('active', 'pending')
      limit 1
    ) my_cm on true
  ) as row_data;

  return v_result;
end;
$$;

revoke execute on function public.list_clubs_directory() from public;
grant execute on function public.list_clubs_directory() to anon, authenticated;

drop policy if exists sessions_insert_admin on public.sessions;
drop policy if exists sessions_insert_admin_or_member_flash on public.sessions;
create policy sessions_insert_admin_or_member_flash on public.sessions
  for insert to authenticated
  with check (
    (select private.is_club_admin(club_id))
    or (
      (select private.is_club_member(club_id))
      and type = 'flash'
      and (select auth.uid()) = created_by
    )
  );

drop policy if exists sessions_update_admin on public.sessions;
drop policy if exists sessions_update_admin_or_creator on public.sessions;
create policy sessions_update_admin_or_creator on public.sessions
  for update to authenticated
  using (
    (select private.is_club_admin(club_id))
    or (
      (select private.is_club_member(club_id))
      and type = 'flash'
      and (select auth.uid()) = created_by
    )
  )
  with check (
    (select private.is_club_admin(club_id))
    or (
      (select private.is_club_member(club_id))
      and type = 'flash'
      and (select auth.uid()) = created_by
    )
  );

-- TennisWe Migration: Staff Management & Member Lifecycle RPCs
-- 1) set_club_member_role(p_member_id, p_role): owner-only admin appointment/dismissal
-- 2) transfer_club_owner(p_target_member_id): owner-only ownership transfer (old owner becomes admin)
-- 3) set_club_member_status(p_member_id, p_status): owner (for non-owners) / admin (for regular members)

create or replace function public.set_club_member_role(
  p_member_id bigint,
  p_role text
)
returns public.club_members
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_target public.club_members%rowtype;
  v_is_owner boolean := false;
  v_updated public.club_members%rowtype;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if p_role not in ('admin', 'member') then
    raise exception 'Role must be admin or member';
  end if;

  select * into v_target
  from public.club_members
  where id = p_member_id
  for update;

  if not found then
    raise exception 'Club member not found';
  end if;

  if v_target.status <> 'active' then
    raise exception 'Only active members can change role';
  end if;

  if v_target.role = 'owner' then
    raise exception 'Cannot demote the club owner directly';
  end if;

  select exists (
    select 1
    from public.club_members cm
    where cm.club_id = v_target.club_id
      and cm.user_id = v_uid
      and cm.status = 'active'
      and cm.role = 'owner'
  ) into v_is_owner;

  if not v_is_owner then
    raise exception 'Only the club owner can appoint or remove admins';
  end if;

  update public.club_members
  set role = p_role
  where id = p_member_id
  returning * into v_updated;

  return v_updated;
end;
$$;

revoke execute on function public.set_club_member_role(bigint, text) from public, anon;
grant execute on function public.set_club_member_role(bigint, text) to authenticated;

create or replace function public.transfer_club_owner(
  p_target_member_id bigint
)
returns public.club_members
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_target public.club_members%rowtype;
  v_caller public.club_members%rowtype;
  v_updated public.club_members%rowtype;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  select * into v_target
  from public.club_members
  where id = p_target_member_id
  for update;

  if not found then
    raise exception 'Target member not found';
  end if;

  if v_target.status <> 'active' then
    raise exception 'Target member must be active to receive ownership';
  end if;

  if v_target.role = 'owner' then
    raise exception 'Target member is already the owner';
  end if;

  select * into v_caller
  from public.club_members
  where club_id = v_target.club_id
    and user_id = v_uid
    and status = 'active'
    and role = 'owner'
  for update;

  if not found then
    raise exception 'Only the current active club owner can transfer ownership';
  end if;

  if v_caller.id = v_target.id then
    raise exception 'Cannot transfer ownership to yourself';
  end if;

  update public.club_members
  set role = 'admin'
  where id = v_caller.id;

  update public.club_members
  set role = 'owner'
  where id = v_target.id
  returning * into v_updated;

  return v_updated;
end;
$$;

revoke execute on function public.transfer_club_owner(bigint) from public, anon;
grant execute on function public.transfer_club_owner(bigint) to authenticated;

create or replace function public.set_club_member_status(
  p_member_id bigint,
  p_status text
)
returns public.club_members
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_target public.club_members%rowtype;
  v_caller public.club_members%rowtype;
  v_updated public.club_members%rowtype;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if p_status not in ('active', 'inactive') then
    raise exception 'Status must be active or inactive';
  end if;

  select * into v_target
  from public.club_members
  where id = p_member_id
  for update;

  if not found then
    raise exception 'Club member not found';
  end if;

  if v_target.role = 'owner' then
    raise exception 'Cannot change the club owner status';
  end if;

  select * into v_caller
  from public.club_members
  where club_id = v_target.club_id
    and user_id = v_uid
    and status = 'active'
    and role in ('owner', 'admin');

  if not found then
    raise exception 'Only club admins or owner can change member status';
  end if;

  if v_caller.role <> 'owner' and v_target.role = 'admin' then
    raise exception 'Only the club owner can change an admin status';
  end if;

  update public.club_members
  set status = p_status,
      role = case when p_status = 'inactive' then 'member' else role end
  where id = p_member_id
  returning * into v_updated;

  return v_updated;
end;
$$;

revoke execute on function public.set_club_member_status(bigint, text) from public, anon;
grant execute on function public.set_club_member_status(bigint, text) to authenticated;

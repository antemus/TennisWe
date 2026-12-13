-- TennisWe Migration: Database-level protection for member real names and PII
-- 1) Ensure clubs.show_real_name exists
-- 2) Revoke direct SELECT on club_members.depositor_name from anon/authenticated
-- 3) Tighten club_members SELECT RLS so pending/inactive rows stay restricted
-- 4) Provide SECURITY DEFINER RPC list_club_members(p_club_id) enforcing server-side privacy rules:
--    - Admins: see user_id and depositor_name for all club members (including pending/inactive)
--    - Active members: see depositor_name only for themselves or when clubs.show_real_name = true; user_id masked for others
--    - Anonymous / guests on public clubs: never see depositor_name or other users' user_id
-- 5) Restrict profiles SELECT to row owner and guest_requests SELECT to admins (plus applicant's own policy)

alter table public.clubs
  add column if not exists show_real_name boolean not null default false;

-- Lock down direct column SELECT on club_members so depositor_name cannot be queried via PostgREST
revoke select on public.club_members from public, anon, authenticated;
grant select (
  id,
  club_id,
  user_id,
  nickname,
  role,
  gender,
  ntrp,
  career_months,
  hand,
  elo_rating,
  status,
  joined_at
) on public.club_members to anon, authenticated;

drop policy if exists club_members_select_public on public.club_members;
create policy club_members_select_public on public.club_members
  for select to anon
  using (
    (select private.is_club_public(club_id))
    and status = 'active'
  );

drop policy if exists club_members_select_authenticated on public.club_members;
create policy club_members_select_authenticated on public.club_members
  for select to authenticated
  using (
    ((select private.is_club_public(club_id)) or (select private.is_club_member(club_id)))
    and (
      status = 'active'
      or user_id = (select auth.uid())
      or (select private.is_club_admin(club_id))
    )
  );

create or replace function public.list_club_members(p_club_id bigint)
returns table (
  id bigint,
  club_id bigint,
  user_id uuid,
  nickname text,
  depositor_name text,
  role text,
  gender text,
  ntrp numeric(2,1),
  career_months integer,
  hand text,
  elo_rating integer,
  status text,
  joined_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_is_public boolean := false;
  v_show_real_name boolean := false;
  v_is_member boolean := false;
  v_is_admin boolean := false;
begin
  select c.is_public, c.show_real_name
  into v_is_public, v_show_real_name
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
    cm.id,
    cm.club_id,
    case
      when v_is_admin or (v_uid is not null and cm.user_id = v_uid)
        then cm.user_id
      else null::uuid
    end as user_id,
    cm.nickname,
    case
      when v_is_admin
        or (v_uid is not null and cm.user_id = v_uid)
        or (v_is_member and v_show_real_name)
        then cm.depositor_name
      else null::text
    end as depositor_name,
    cm.role,
    cm.gender,
    cm.ntrp,
    cm.career_months,
    cm.hand,
    cm.elo_rating,
    cm.status,
    cm.joined_at
  from public.club_members cm
  where cm.club_id = p_club_id
    and (
      cm.status = 'active'
      or v_is_admin
      or (v_uid is not null and cm.user_id = v_uid)
    )
  order by cm.elo_rating desc, cm.id asc;
end;
$$;

revoke execute on function public.list_club_members(bigint) from public;
grant execute on function public.list_club_members(bigint) to anon, authenticated;

-- Restrict profiles SELECT to row owner only (protects phone_last4, region, nickname)
drop policy if exists profiles_select_authenticated on public.profiles;
drop policy if exists profiles_select_own on public.profiles;
create policy profiles_select_own on public.profiles
  for select to authenticated
  using ((select auth.uid()) = id);

-- Restrict guest_requests SELECT to club admins (plus guest_requests_select_own from migration 0010)
drop policy if exists guest_requests_select_member on public.guest_requests;
drop policy if exists guest_requests_select_admin on public.guest_requests;
create policy guest_requests_select_admin on public.guest_requests
  for select to authenticated
  using ((select private.is_club_admin(club_id)));

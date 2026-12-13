-- TennisWe Migration: Open-Chat Identity, Depositor Name, Profile Sync & Join Approval
-- 1) Clubs: nickname_rule & require_join_approval
-- 2) Club Members: depositor_name & 'pending' status
-- 3) Tightened RLS policies + security definer RPCs:
--    - join_club(...)
--    - update_club_member_profile(...) (syncs upcoming session_participants & open settlement_items)
--    - review_club_member_join(...)

alter table public.clubs
  add column if not exists nickname_rule text not null default '';

alter table public.clubs
  add column if not exists require_join_approval boolean not null default false;

alter table public.club_members
  add column if not exists depositor_name text;

alter table public.club_members
  drop constraint if exists club_members_status_check;

alter table public.club_members
  add constraint club_members_status_check
  check (status in ('active', 'pending', 'inactive'));

drop policy if exists club_members_insert_admin on public.club_members;
create policy club_members_insert_admin on public.club_members
  for insert to authenticated
  with check (
    (select private.is_club_admin(club_id))
    or (
      (select auth.uid()) = user_id
      and role = 'owner'
      and exists (
        select 1 from public.clubs c
        where c.id = club_id and c.created_by = (select auth.uid())
      )
    )
    or (
      (select auth.uid()) = user_id
      and role = 'member'
      and exists (
        select 1 from public.clubs c
        where c.id = club_id
          and (c.require_join_approval = false or status = 'pending')
      )
    )
  );

drop policy if exists club_members_update_admin_or_self on public.club_members;
drop policy if exists club_members_update_admin on public.club_members;
create policy club_members_update_admin on public.club_members
  for update to authenticated
  using ((select private.is_club_admin(club_id)))
  with check ((select private.is_club_admin(club_id)));

create or replace function public.join_club(
  p_club_id bigint,
  p_nickname text,
  p_depositor_name text default null,
  p_gender text default 'O',
  p_ntrp numeric default 3.0,
  p_career_months integer default 24,
  p_hand text default 'R'
)
returns public.club_members
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_club public.clubs%rowtype;
  v_existing public.club_members%rowtype;
  v_has_existing boolean := false;
  v_target_status text;
  v_clean_nickname text := trim(coalesce(p_nickname, ''));
  v_clean_depositor text := nullif(trim(coalesce(p_depositor_name, '')), '');
  v_clean_gender text := case when p_gender in ('M', 'F', 'O') then p_gender else 'O' end;
  v_clean_ntrp numeric(2,1) := greatest(1.0, least(7.0, coalesce(p_ntrp, 3.0)));
  v_clean_career integer := greatest(0, coalesce(p_career_months, 24));
  v_clean_hand text := case when p_hand in ('R', 'L') then p_hand else 'R' end;
  v_elo integer;
  v_result public.club_members%rowtype;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if v_clean_nickname = '' then
    raise exception 'Open-chat nickname is required';
  end if;

  select * into v_club
  from public.clubs
  where id = p_club_id;

  if not found then
    raise exception 'Club not found';
  end if;

  select * into v_existing
  from public.club_members
  where club_id = p_club_id
    and user_id = v_uid;

  v_has_existing := found;

  if v_has_existing and v_existing.status in ('active', 'pending') then
    return v_existing;
  end if;

  v_target_status := case when v_club.require_join_approval then 'pending' else 'active' end;
  v_elo := greatest(900, least(1800, round(1000 + (v_clean_ntrp - 2.0) * 160)::integer));

  if v_has_existing then
    update public.club_members
    set nickname = v_clean_nickname,
        depositor_name = v_clean_depositor,
        gender = v_clean_gender,
        ntrp = v_clean_ntrp,
        career_months = v_clean_career,
        hand = v_clean_hand,
        elo_rating = v_elo,
        status = v_target_status
    where id = v_existing.id
    returning * into v_result;
  else
    insert into public.club_members (
      club_id, user_id, nickname, depositor_name, role, gender, ntrp, career_months, hand, elo_rating, status
    )
    values (
      p_club_id, v_uid, v_clean_nickname, v_clean_depositor, 'member',
      v_clean_gender, v_clean_ntrp, v_clean_career, v_clean_hand, v_elo, v_target_status
    )
    returning * into v_result;
  end if;

  if v_result.id is null then
    raise exception 'Failed to persist club membership';
  end if;

  return v_result;
end;
$$;

revoke execute on function public.join_club(bigint, text, text, text, numeric, integer, text) from public, anon;
grant execute on function public.join_club(bigint, text, text, text, numeric, integer, text) to authenticated;

create or replace function public.update_club_member_profile(
  p_member_id bigint,
  p_nickname text,
  p_depositor_name text default null,
  p_gender text default null,
  p_ntrp numeric default null,
  p_career_months integer default null,
  p_hand text default null
)
returns public.club_members
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_member public.club_members%rowtype;
  v_updated public.club_members%rowtype;
  v_clean_nickname text := trim(coalesce(p_nickname, ''));
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if v_clean_nickname = '' then
    raise exception 'Nickname cannot be empty';
  end if;

  select * into v_member
  from public.club_members
  where id = p_member_id
  for update;

  if not found then
    raise exception 'Club member not found';
  end if;

  if not (coalesce(v_member.user_id = v_uid, false) or (select private.is_club_admin(v_member.club_id))) then
    raise exception 'Permission denied to update member profile';
  end if;

  update public.club_members
  set nickname = v_clean_nickname,
      depositor_name = nullif(trim(coalesce(p_depositor_name, '')), ''),
      gender = case when p_gender in ('M', 'F', 'O') then p_gender else gender end,
      ntrp = case when p_ntrp is not null then greatest(1.0, least(7.0, p_ntrp)) else ntrp end,
      career_months = case when p_career_months is not null then greatest(0, p_career_months) else career_months end,
      hand = case when p_hand in ('R', 'L') then p_hand else hand end
  where id = p_member_id
  returning * into v_updated;

  -- Sync open/closed session participant snapshots
  update public.session_participants sp
  set display_name = v_updated.nickname,
      gender = v_updated.gender,
      ntrp = v_updated.ntrp,
      updated_at = now()
  where sp.member_id = p_member_id
    and exists (
      select 1 from public.sessions s
      where s.id = sp.session_id
        and s.status in ('open', 'closed')
    );

  -- Sync open settlement item labels
  update public.settlement_items si
  set display_name = v_updated.nickname
  where exists (
      select 1 from public.session_participants sp
      where sp.id = si.participant_id
        and sp.member_id = p_member_id
    )
    and exists (
      select 1 from public.settlements st
      where st.id = si.settlement_id
        and st.status = 'open'
    );

  return v_updated;
end;
$$;

revoke execute on function public.update_club_member_profile(bigint, text, text, text, numeric, integer, text) from public, anon;
grant execute on function public.update_club_member_profile(bigint, text, text, text, numeric, integer, text) to authenticated;

create or replace function public.review_club_member_join(
  p_member_id bigint,
  p_decision text
)
returns public.club_members
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_member public.club_members%rowtype;
  v_updated public.club_members%rowtype;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if p_decision not in ('approved', 'rejected') then
    raise exception 'Invalid decision';
  end if;

  select * into v_member
  from public.club_members
  where id = p_member_id
  for update;

  if not found then
    raise exception 'Club member not found';
  end if;

  if not (select private.is_club_admin(v_member.club_id)) then
    raise exception 'Only club admins can review membership applications';
  end if;

  update public.club_members
  set status = case when p_decision = 'approved' then 'active' else 'inactive' end
  where id = p_member_id
  returning * into v_updated;

  return v_updated;
end;
$$;

revoke execute on function public.review_club_member_join(bigint, text) from public, anon;
grant execute on function public.review_club_member_join(bigint, text) to authenticated;

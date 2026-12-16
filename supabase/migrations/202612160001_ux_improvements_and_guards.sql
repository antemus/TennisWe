-- TennisWe Migration: UX Improvements & Permission Guards
-- 1) Career start year-month (`career_start_ym`) on profiles, club_members, guest_requests
-- 2) Creator default settlement account (`bank_info`) on profiles
-- 3) Session cancellation reason (`cancel_reason`) on sessions
-- 4) Duplicate guest request guard trigger on guest_requests
-- 5) Profile sync RPCs supporting `p_career_start_ym`
-- 6) Restrict member bracket/score edits to within 24 hours after session ends (admins unrestricted)

alter table public.profiles
  add column if not exists career_start_ym text;

alter table public.profiles
  add column if not exists bank_info text not null default '';

alter table public.profiles
  drop constraint if exists profiles_career_start_ym_check;

alter table public.profiles
  add constraint profiles_career_start_ym_check
  check (career_start_ym is null or career_start_ym ~ '^\d{4}-(0[1-9]|1[0-2])$');

alter table public.club_members
  add column if not exists career_start_ym text;

alter table public.club_members
  drop constraint if exists club_members_career_start_ym_check;

alter table public.club_members
  add constraint club_members_career_start_ym_check
  check (career_start_ym is null or career_start_ym ~ '^\d{4}-(0[1-9]|1[0-2])$');

alter table public.guest_requests
  add column if not exists career_start_ym text;

alter table public.guest_requests
  drop constraint if exists guest_requests_career_start_ym_check;

alter table public.guest_requests
  add constraint guest_requests_career_start_ym_check
  check (career_start_ym is null or career_start_ym ~ '^\d{4}-(0[1-9]|1[0-2])$');

alter table public.sessions
  add column if not exists cancel_reason text not null default '';

-- Prevent a logged-in user from submitting duplicate active guest requests for the same session
create or replace function public.prevent_duplicate_guest_request()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.user_id is not null and new.status in ('pending', 'approved') then
    if exists (
      select 1
      from public.guest_requests gr
      where gr.session_id = new.session_id
        and gr.user_id = new.user_id
        and gr.status in ('pending', 'approved')
    ) then
      raise exception '이미 이 모임에 게스트 신청 내역이 있습니다.';
    end if;

    if exists (
      select 1
      from public.session_participants sp
      join public.club_members cm on cm.id = sp.member_id
      where sp.session_id = new.session_id
        and cm.user_id = new.user_id
        and sp.status in ('confirmed', 'waitlisted')
    ) then
      raise exception '이미 이 모임에 참가 신청되어 있습니다.';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_prevent_duplicate_guest_request on public.guest_requests;
create trigger trg_prevent_duplicate_guest_request
  before insert on public.guest_requests
  for each row
  execute function public.prevent_duplicate_guest_request();

-- Replace cross-club profile sync RPC with optional p_career_start_ym parameter
drop function if exists public.sync_my_tennis_profile_across_clubs(text, numeric, integer, text);
create or replace function public.sync_my_tennis_profile_across_clubs(
  p_gender text default null,
  p_ntrp numeric default null,
  p_career_months integer default null,
  p_hand text default null,
  p_career_start_ym text default null
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_updated_count integer := 0;
  v_clean_start_ym text := nullif(trim(coalesce(p_career_start_ym, '')), '');
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if v_clean_start_ym is not null and v_clean_start_ym !~ '^\d{4}-(0[1-9]|1[0-2])$' then
    v_clean_start_ym := null;
  end if;

  update public.club_members
  set
    gender = case when p_gender in ('M', 'F', 'O') then p_gender else gender end,
    ntrp = case
      when p_ntrp is not null then greatest(1.0, least(7.0, p_ntrp))
      else ntrp
    end,
    career_months = case
      when p_career_months is not null then greatest(0, p_career_months)
      else career_months
    end,
    career_start_ym = coalesce(v_clean_start_ym, career_start_ym),
    hand = case when p_hand in ('R', 'L') then p_hand else hand end
  where user_id = v_uid;

  get diagnostics v_updated_count = row_count;

  update public.session_participants sp
  set
    gender = cm.gender,
    ntrp = cm.ntrp,
    updated_at = now()
  from public.club_members cm
  where sp.member_id = cm.id
    and cm.user_id = v_uid
    and exists (
      select 1
      from public.sessions s
      where s.id = sp.session_id
        and s.status in ('open', 'closed')
    );

  return v_updated_count;
end;
$$;

revoke execute on function public.sync_my_tennis_profile_across_clubs(text, numeric, integer, text, text) from public, anon;
grant execute on function public.sync_my_tennis_profile_across_clubs(text, numeric, integer, text, text) to authenticated;

-- Replace club member profile update RPC to accept optional p_career_start_ym
drop function if exists public.update_club_member_profile(bigint, text, text, text, numeric, integer, text);
create or replace function public.update_club_member_profile(
  p_member_id bigint,
  p_nickname text,
  p_depositor_name text default null,
  p_gender text default null,
  p_ntrp numeric default null,
  p_career_months integer default null,
  p_hand text default null,
  p_career_start_ym text default null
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
  v_clean_start_ym text := nullif(trim(coalesce(p_career_start_ym, '')), '');
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if v_clean_nickname = '' then
    raise exception 'Nickname cannot be empty';
  end if;

  if v_clean_start_ym is not null and v_clean_start_ym !~ '^\d{4}-(0[1-9]|1[0-2])$' then
    v_clean_start_ym := null;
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
      career_start_ym = coalesce(v_clean_start_ym, career_start_ym),
      hand = case when p_hand in ('R', 'L') then p_hand else hand end
  where id = p_member_id
  returning * into v_updated;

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

revoke execute on function public.update_club_member_profile(bigint, text, text, text, numeric, integer, text, text) from public, anon;
grant execute on function public.update_club_member_profile(bigint, text, text, text, numeric, integer, text, text) to authenticated;

-- Restrict confirmed regular member bracket/score edits to within 24 hours after session ends
create or replace function private.can_manage_session_bracket(p_session_id bigint)
returns boolean
language sql
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.sessions s
    where s.id = p_session_id
      and (
        (select private.is_club_admin(s.club_id))
        or (
          s.status <> 'canceled'
          and now() <= s.ends_at + interval '1 day'
          and exists (
            select 1
            from public.session_participants sp
            join public.club_members cm on cm.id = sp.member_id
            where sp.session_id = s.id
              and sp.status = 'confirmed'
              and cm.club_id = s.club_id
              and cm.status = 'active'
              and cm.user_id = (select auth.uid())
          )
        )
      )
  );
$$;

revoke execute on function private.can_manage_session_bracket(bigint) from public, anon;
grant execute on function private.can_manage_session_bracket(bigint) to authenticated;

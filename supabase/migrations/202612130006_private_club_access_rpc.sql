-- TennisWe Migration: Private Club Gate Info & Invite Code Verification
-- 1) get_club_gate_info(p_slug_or_code): returns minimal safe metadata so private club URLs/invite codes
--    can prompt non-members to sign in and enter the invite code without exposing any private data.
-- 2) join_club(..., p_invite_code): verifies invite_code when club.is_public = false.

create or replace function public.get_club_gate_info(p_slug_or_code text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_club public.clubs%rowtype;
  v_my_status text := 'none';
  v_key text := lower(trim(coalesce(p_slug_or_code, '')));
begin
  if v_key = '' then
    return null;
  end if;

  select * into v_club
  from public.clubs c
  where lower(c.slug) = v_key
     or lower(c.invite_code) = v_key
  limit 1;

  if not found then
    return null;
  end if;

  if v_uid is not null then
    select cm.status into v_my_status
    from public.club_members cm
    where cm.club_id = v_club.id
      and cm.user_id = v_uid
    limit 1;

    if not found or v_my_status is null then
      v_my_status := 'none';
    end if;
  end if;

  return jsonb_build_object(
    'id', v_club.id,
    'slug', v_club.slug,
    'name', v_club.name,
    'is_public', v_club.is_public,
    'nickname_rule', coalesce(v_club.nickname_rule, ''),
    'require_join_approval', coalesce(v_club.require_join_approval, false),
    'my_status', v_my_status
  );
end;
$$;

revoke execute on function public.get_club_gate_info(text) from public;
grant execute on function public.get_club_gate_info(text) to anon, authenticated;

drop function if exists public.join_club(bigint, text, text, text, numeric, integer, text);

create or replace function public.join_club(
  p_club_id bigint,
  p_nickname text,
  p_depositor_name text default null,
  p_gender text default 'O',
  p_ntrp numeric default 3.0,
  p_career_months integer default 24,
  p_hand text default 'R',
  p_invite_code text default null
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

  if not v_club.is_public then
    if lower(trim(coalesce(p_invite_code, ''))) <> lower(v_club.invite_code) then
      raise exception '비공개 클럽은 올바른 초대코드가 필요합니다';
    end if;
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

revoke execute on function public.join_club(bigint, text, text, text, numeric, integer, text, text) from public, anon;
grant execute on function public.join_club(bigint, text, text, text, numeric, integer, text, text) to authenticated;

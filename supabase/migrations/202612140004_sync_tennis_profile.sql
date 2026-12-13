-- TennisWe Migration: Cross-club tennis profile sync (gender, NTRP, career, hand)
-- Syncs shared tennis attributes across all club memberships and upcoming/open sessions
-- while keeping each club's nickname, depositor_name, and user region independent.

create or replace function public.sync_my_tennis_profile_across_clubs(
  p_gender text default null,
  p_ntrp numeric default null,
  p_career_months integer default null,
  p_hand text default null
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_updated_count integer := 0;
begin
  if v_uid is null then
    raise exception 'Authentication required';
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

revoke execute on function public.sync_my_tennis_profile_across_clubs(text, numeric, integer, text) from public, anon;
grant execute on function public.sync_my_tennis_profile_across_clubs(text, numeric, integer, text) to authenticated;

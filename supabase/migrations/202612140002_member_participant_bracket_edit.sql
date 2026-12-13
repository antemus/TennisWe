-- TennisWe Migration: Allow confirmed regular members to edit/manage brackets for their sessions
-- 1) private.can_manage_session_bracket(p_session_id): club admins OR active confirmed members of that session
-- 2) Update matches & match_players write policies to allow bracket managers
-- 3) SECURITY DEFINER RPCs rollback_match_elo & apply_match_elo so confirmed members can update scores/lineups without broad club_members UPDATE permissions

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
        or exists (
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
  );
$$;

revoke execute on function private.can_manage_session_bracket(bigint) from public, anon;
grant execute on function private.can_manage_session_bracket(bigint) to authenticated;

drop policy if exists matches_insert_admin on public.matches;
drop policy if exists matches_insert_manager on public.matches;
create policy matches_insert_manager on public.matches
  for insert to authenticated
  with check ((select private.can_manage_session_bracket(session_id)));

drop policy if exists matches_update_admin on public.matches;
drop policy if exists matches_update_manager on public.matches;
create policy matches_update_manager on public.matches
  for update to authenticated
  using ((select private.can_manage_session_bracket(session_id)))
  with check ((select private.can_manage_session_bracket(session_id)));

drop policy if exists matches_delete_admin on public.matches;
drop policy if exists matches_delete_manager on public.matches;
create policy matches_delete_manager on public.matches
  for delete to authenticated
  using ((select private.can_manage_session_bracket(session_id)));

drop policy if exists match_players_insert_admin on public.match_players;
drop policy if exists match_players_insert_manager on public.match_players;
create policy match_players_insert_manager on public.match_players
  for insert to authenticated
  with check (
    exists (
      select 1
      from public.matches m
      where m.id = match_id
        and (select private.can_manage_session_bracket(m.session_id))
    )
  );

drop policy if exists match_players_delete_manager on public.match_players;
create policy match_players_delete_manager on public.match_players
  for delete to authenticated
  using (
    exists (
      select 1
      from public.matches m
      where m.id = match_id
        and (select private.can_manage_session_bracket(m.session_id))
    )
  );

create or replace function public.rollback_match_elo(
  p_session_id bigint,
  p_match_ids bigint[]
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if not (select private.can_manage_session_bracket(p_session_id)) then
    raise exception 'Permission denied for session bracket management';
  end if;

  if p_match_ids is null or coalesce(array_length(p_match_ids, 1), 0) = 0 then
    return;
  end if;

  update public.club_members cm
  set elo_rating = cm.elo_rating - agg.total_delta
  from (
    select rh.member_id, sum(rh.delta)::integer as total_delta
    from public.rating_history rh
    join public.matches m on m.id = rh.match_id
    where m.session_id = p_session_id
      and rh.match_id = any(p_match_ids)
    group by rh.member_id
    having sum(rh.delta) <> 0
  ) agg
  where cm.id = agg.member_id;

  delete from public.rating_history rh
  using public.matches m
  where rh.match_id = m.id
    and m.session_id = p_session_id
    and rh.match_id = any(p_match_ids);
end;
$$;

revoke execute on function public.rollback_match_elo(bigint, bigint[]) from public, anon;
grant execute on function public.rollback_match_elo(bigint, bigint[]) to authenticated;

create or replace function public.apply_match_elo(
  p_match_id bigint,
  p_impacts jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_session_id bigint;
  v_club_id bigint;
  v_elem jsonb;
  v_member_id bigint;
  v_delta integer;
  v_elo_before integer;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  select m.session_id, s.club_id
  into v_session_id, v_club_id
  from public.matches m
  join public.sessions s on s.id = m.session_id
  where m.id = p_match_id;

  if v_session_id is null then
    raise exception 'Match not found';
  end if;

  if not (select private.can_manage_session_bracket(v_session_id)) then
    raise exception 'Permission denied for session bracket management';
  end if;

  for v_elem in
    select value from jsonb_array_elements(coalesce(p_impacts, '[]'::jsonb))
  loop
    v_member_id := nullif(v_elem->>'memberId', '')::bigint;
    v_delta := nullif(v_elem->>'delta', '')::integer;
    if v_member_id is null or v_delta is null then
      continue;
    end if;

    select cm.elo_rating
    into v_elo_before
    from public.club_members cm
    where cm.id = v_member_id
      and cm.club_id = v_club_id
    for update;

    if not found then
      continue;
    end if;

    update public.club_members
    set elo_rating = v_elo_before + v_delta
    where id = v_member_id;

    insert into public.rating_history (
      club_id,
      member_id,
      match_id,
      elo_before,
      elo_after,
      delta
    )
    values (
      v_club_id,
      v_member_id,
      p_match_id,
      v_elo_before,
      v_elo_before + v_delta,
      v_delta
    );
  end loop;
end;
$$;

revoke execute on function public.apply_match_elo(bigint, jsonb) from public, anon;
grant execute on function public.apply_match_elo(bigint, jsonb) to authenticated;

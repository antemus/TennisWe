-- TennisWe Migration: Unify Settlement Storage, Login-Required Guest Requests, Private Session Guest Access & Profile Onboarding
-- 1) settlements single source of truth columns + flash creator write policies
-- 2) guest_requests.user_id + authenticated-only insert + private.is_session_guest() helper
-- 3) allow session guests to view their joined session roster/bracket/settlement and click "입금했어요"
-- 4) profiles.region, profiles.phone_last4, profiles.ntrp_onboarded

-- ---------------------------------------------------------------------------
-- 1. Settlements single source of truth (split_mode, guest_fixed_fee) + flash creator access
-- ---------------------------------------------------------------------------

alter table public.settlements
  add column if not exists split_mode text not null default 'equal'
    check (split_mode in ('equal', 'guest_fixed'));

alter table public.settlements
  add column if not exists guest_fixed_fee integer not null default 0
    check (guest_fixed_fee >= 0);

drop policy if exists settlements_insert_admin on public.settlements;
create policy settlements_insert_admin on public.settlements
  for insert to authenticated
  with check (
    (select private.is_club_admin(club_id))
    or exists (
      select 1
      from public.sessions s
      where s.id = session_id
        and s.club_id = settlements.club_id
        and s.type = 'flash'
        and s.created_by = (select auth.uid())
        and (select private.is_club_member(s.club_id))
    )
  );

drop policy if exists settlements_update_admin on public.settlements;
create policy settlements_update_admin on public.settlements
  for update to authenticated
  using (
    (select private.is_club_admin(club_id))
    or exists (
      select 1
      from public.sessions s
      where s.id = session_id
        and s.club_id = settlements.club_id
        and s.type = 'flash'
        and s.created_by = (select auth.uid())
        and (select private.is_club_member(s.club_id))
    )
  )
  with check (
    (select private.is_club_admin(club_id))
    or exists (
      select 1
      from public.sessions s
      where s.id = session_id
        and s.club_id = settlements.club_id
        and s.type = 'flash'
        and s.created_by = (select auth.uid())
        and (select private.is_club_member(s.club_id))
    )
  );

drop policy if exists settlement_items_insert_admin on public.settlement_items;
create policy settlement_items_insert_admin on public.settlement_items
  for insert to authenticated
  with check (
    exists (
      select 1
      from public.settlements st
      where st.id = settlement_id
        and (
          (select private.is_club_admin(st.club_id))
          or exists (
            select 1
            from public.sessions s
            where s.id = st.session_id
              and s.type = 'flash'
              and s.created_by = (select auth.uid())
              and (select private.is_club_member(s.club_id))
          )
        )
    )
  );

drop policy if exists settlement_items_update_admin on public.settlement_items;
create policy settlement_items_update_admin on public.settlement_items
  for update to authenticated
  using (
    exists (
      select 1
      from public.settlements st
      where st.id = settlement_id
        and (
          (select private.is_club_admin(st.club_id))
          or exists (
            select 1
            from public.sessions s
            where s.id = st.session_id
              and s.type = 'flash'
              and s.created_by = (select auth.uid())
              and (select private.is_club_member(s.club_id))
          )
        )
    )
  )
  with check (
    exists (
      select 1
      from public.settlements st
      where st.id = settlement_id
        and (
          (select private.is_club_admin(st.club_id))
          or exists (
            select 1
            from public.sessions s
            where s.id = st.session_id
              and s.type = 'flash'
              and s.created_by = (select auth.uid())
              and (select private.is_club_member(s.club_id))
          )
        )
    )
  );

-- ---------------------------------------------------------------------------
-- 2. Authenticated-only guest requests & private session guest access
-- ---------------------------------------------------------------------------

alter table public.guest_requests
  add column if not exists user_id uuid references auth.users(id) on delete set null;

create index if not exists guest_requests_user_id_idx
  on public.guest_requests (user_id);

drop policy if exists guest_requests_insert_public on public.guest_requests;
create policy guest_requests_insert_public on public.guest_requests
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1
      from public.sessions s
      join public.clubs c on c.id = s.club_id
      where s.id = guest_requests.session_id
        and s.club_id = guest_requests.club_id
        and s.status = 'open'
        and (c.is_public = true or s.guest_recruit = true)
    )
  );

drop policy if exists guest_requests_select_own on public.guest_requests;
create policy guest_requests_select_own on public.guest_requests
  for select to authenticated
  using (user_id = (select auth.uid()));

create or replace function private.is_session_guest(p_session_id bigint)
returns boolean
language sql
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.session_participants sp
    join public.guest_requests gr on gr.id = sp.guest_request_id
    where sp.session_id = p_session_id
      and gr.user_id = (select auth.uid())
      and sp.status in ('confirmed', 'waitlisted')
  );
$$;

revoke execute on function private.is_session_guest(bigint) from public, anon;
grant execute on function private.is_session_guest(bigint) to authenticated;

drop policy if exists session_participants_select_authenticated on public.session_participants;
create policy session_participants_select_authenticated on public.session_participants
  for select to authenticated
  using (
    exists (
      select 1
      from public.sessions s
      where s.id = session_id
        and (
          (select private.is_club_public(s.club_id))
          or (select private.is_club_member(s.club_id))
          or (select private.is_session_guest(s.id))
        )
    )
  );

drop policy if exists matches_select_authenticated on public.matches;
create policy matches_select_authenticated on public.matches
  for select to authenticated
  using (
    exists (
      select 1
      from public.sessions s
      where s.id = session_id
        and (
          (select private.is_club_public(s.club_id))
          or (select private.is_club_member(s.club_id))
          or (select private.is_session_guest(s.id))
        )
    )
  );

drop policy if exists match_players_select_authenticated on public.match_players;
create policy match_players_select_authenticated on public.match_players
  for select to authenticated
  using (
    exists (
      select 1
      from public.matches m
      join public.sessions s on s.id = m.session_id
      where m.id = match_id
        and (
          (select private.is_club_public(s.club_id))
          or (select private.is_club_member(s.club_id))
          or (select private.is_session_guest(s.id))
        )
    )
  );

drop policy if exists settlements_select_member on public.settlements;
create policy settlements_select_member on public.settlements
  for select to authenticated
  using (
    (select private.is_club_member(club_id))
    or (select private.is_session_guest(session_id))
  );

drop policy if exists settlement_items_select_member on public.settlement_items;
create policy settlement_items_select_member on public.settlement_items
  for select to authenticated
  using (
    exists (
      select 1
      from public.settlements st
      where st.id = settlement_id
        and (
          (select private.is_club_member(st.club_id))
          or (select private.is_session_guest(st.session_id))
        )
    )
  );

create or replace function public.request_settlement_payment(p_item_id bigint)
returns public.settlement_items
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_item public.settlement_items%rowtype;
  v_is_owner boolean := false;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  select si.* into v_item
  from public.settlement_items si
  where si.id = p_item_id
  for update;

  if not found then
    raise exception 'Settlement item not found';
  end if;

  select (
    exists (
      select 1
      from public.session_participants sp
      join public.club_members cm on cm.id = sp.member_id
      where sp.id = v_item.participant_id
        and cm.user_id = v_uid
        and cm.status = 'active'
    )
    or exists (
      select 1
      from public.session_participants sp
      join public.guest_requests gr on gr.id = sp.guest_request_id
      where sp.id = v_item.participant_id
        and gr.user_id = v_uid
    )
  ) into v_is_owner;

  if not v_is_owner then
    raise exception 'Only the participant can request payment confirmation';
  end if;

  if v_item.is_paid then
    return v_item;
  end if;

  update public.settlement_items
  set payment_requested = true
  where id = p_item_id
  returning * into v_item;

  return v_item;
end;
$$;

revoke execute on function public.request_settlement_payment(bigint) from public, anon;
grant execute on function public.request_settlement_payment(bigint) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Profile onboarding & auto-fill fields
-- ---------------------------------------------------------------------------

alter table public.profiles
  add column if not exists region text not null default '';

alter table public.profiles
  add column if not exists phone_last4 text not null default '';

alter table public.profiles
  add column if not exists ntrp_onboarded boolean not null default false;

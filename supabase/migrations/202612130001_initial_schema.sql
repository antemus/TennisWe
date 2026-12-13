-- TennisWe Initial Schema, RLS Policies, Indexes, and Atomic RPCs
-- Follows Supabase PostgreSQL best practices:
-- - bigint identity primary keys (uuid only for auth-linked profiles)
-- - every FK column indexed
-- - RLS enabled on all public tables with explicit TO anon / TO authenticated
-- - (select auth.uid()) subqueries for RLS plan caching
-- - private schema helpers for club authorization

create schema if not exists private;
grant usage on schema private to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 1. Core Tables
-- ---------------------------------------------------------------------------

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  nickname text not null default '테니스 플레이어',
  avatar_url text,
  gender text check (gender in ('M', 'F', 'O')),
  ntrp numeric(2,1) check (ntrp is null or (ntrp >= 1.0 and ntrp <= 7.0)),
  career_months integer check (career_months is null or career_months >= 0),
  hand text check (hand in ('R', 'L')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, nickname, avatar_url)
  values (
    new.id,
    coalesce(
      nullif(trim(new.raw_user_meta_data ->> 'nickname'), ''),
      nullif(trim(new.raw_user_meta_data ->> 'name'), ''),
      '테니스 플레이어'
    ),
    new.raw_user_meta_data ->> 'avatar_url'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

create table if not exists public.clubs (
  id bigint generated always as identity primary key,
  slug text not null unique,
  name text not null,
  description text,
  invite_code text not null unique,
  is_public boolean not null default true,
  bank_name text,
  bank_account text,
  bank_holder text,
  nickname_rule text not null default '',
  require_join_approval boolean not null default false,
  scoring_rules jsonb not null default '{"win": 3, "draw": 1, "loss": 0}'::jsonb,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.club_members (
  id bigint generated always as identity primary key,
  club_id bigint not null references public.clubs(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  nickname text not null,
  depositor_name text,
  role text not null default 'member' check (role in ('owner', 'admin', 'member', 'guest')),
  gender text not null default 'O' check (gender in ('M', 'F', 'O')),
  ntrp numeric(2,1) not null default 2.5 check (ntrp >= 1.0 and ntrp <= 7.0),
  career_months integer not null default 12 check (career_months >= 0),
  hand text not null default 'R' check (hand in ('R', 'L')),
  elo_rating integer not null default 1200,
  status text not null default 'active' check (status in ('active', 'pending', 'inactive')),
  joined_at timestamptz not null default now()
);

create unique index if not exists club_members_club_user_unique_idx
  on public.club_members (club_id, user_id)
  where user_id is not null;

create table if not exists public.sessions (
  id bigint generated always as identity primary key,
  club_id bigint not null references public.clubs(id) on delete cascade,
  type text not null default 'flash' check (type in ('regular', 'flash', 'friendly')),
  title text not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  location text not null,
  court_info text,
  court_count integer not null default 1 check (court_count >= 1),
  capacity integer not null default 8 check (capacity >= 2),
  male_limit integer check (male_limit is null or male_limit >= 0),
  female_limit integer check (female_limit is null or female_limit >= 0),
  min_ntrp numeric(2,1) check (min_ntrp is null or (min_ntrp >= 1.0 and min_ntrp <= 7.0)),
  max_ntrp numeric(2,1) check (max_ntrp is null or (max_ntrp >= 1.0 and max_ntrp <= 7.0)),
  member_fee integer not null default 0 check (member_fee >= 0),
  guest_fee integer not null default 0 check (guest_fee >= 0),
  notice text,
  status text not null default 'open' check (status in ('open', 'closed', 'completed', 'canceled')),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.guest_requests (
  id bigint generated always as identity primary key,
  club_id bigint not null references public.clubs(id) on delete cascade,
  session_id bigint not null references public.sessions(id) on delete cascade,
  name text not null,
  gender text not null default 'O' check (gender in ('M', 'F', 'O')),
  ntrp numeric(2,1) not null default 2.5 check (ntrp >= 1.0 and ntrp <= 7.0),
  career_months integer not null default 12 check (career_months >= 0),
  phone_last4 text,
  note text,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.session_participants (
  id bigint generated always as identity primary key,
  session_id bigint not null references public.sessions(id) on delete cascade,
  member_id bigint references public.club_members(id) on delete cascade,
  guest_request_id bigint references public.guest_requests(id) on delete cascade,
  display_name text not null,
  gender text not null default 'O' check (gender in ('M', 'F', 'O')),
  ntrp numeric(2,1) not null default 2.5 check (ntrp >= 1.0 and ntrp <= 7.0),
  status text not null default 'confirmed' check (status in ('confirmed', 'waitlisted', 'canceled')),
  waitlist_order integer,
  joined_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint session_participants_identity_chk check (member_id is not null or guest_request_id is not null)
);

create unique index if not exists session_participants_session_member_unique_idx
  on public.session_participants (session_id, member_id)
  where member_id is not null;

create unique index if not exists session_participants_session_guest_unique_idx
  on public.session_participants (session_id, guest_request_id)
  where guest_request_id is not null;

create table if not exists public.matches (
  id bigint generated always as identity primary key,
  session_id bigint not null references public.sessions(id) on delete cascade,
  round_no integer not null check (round_no >= 1),
  court_no integer not null check (court_no >= 1),
  format text not null default 'kdk' check (format in ('kdk', 'hanul', 'balanced', 'fixed_doubles', 'singles')),
  team_a_score integer check (team_a_score is null or team_a_score >= 0),
  team_b_score integer check (team_b_score is null or team_b_score >= 0),
  status text not null default 'scheduled' check (status in ('scheduled', 'in_progress', 'completed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.match_players (
  id bigint generated always as identity primary key,
  match_id bigint not null references public.matches(id) on delete cascade,
  participant_id bigint not null references public.session_participants(id) on delete cascade,
  team text not null check (team in ('A', 'B')),
  slot integer not null default 1 check (slot in (1, 2)),
  unique (match_id, participant_id)
);

create table if not exists public.rating_history (
  id bigint generated always as identity primary key,
  club_id bigint not null references public.clubs(id) on delete cascade,
  member_id bigint not null references public.club_members(id) on delete cascade,
  match_id bigint not null references public.matches(id) on delete cascade,
  elo_before integer not null,
  elo_after integer not null,
  delta integer not null,
  created_at timestamptz not null default now()
);

create table if not exists public.settlements (
  id bigint generated always as identity primary key,
  session_id bigint not null unique references public.sessions(id) on delete cascade,
  club_id bigint not null references public.clubs(id) on delete cascade,
  total_amount integer not null default 0 check (total_amount >= 0),
  breakdown_json jsonb not null default '[]'::jsonb,
  rounding_unit integer not null default 100 check (rounding_unit in (1, 10, 100, 1000)),
  bank_info text,
  status text not null default 'open' check (status in ('open', 'settled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.settlement_items (
  id bigint generated always as identity primary key,
  settlement_id bigint not null references public.settlements(id) on delete cascade,
  participant_id bigint not null references public.session_participants(id) on delete cascade,
  display_name text not null,
  weight numeric(3,2) not null default 1.00 check (weight > 0),
  amount integer not null default 0 check (amount >= 0),
  is_paid boolean not null default false,
  paid_at timestamptz,
  unique (settlement_id, participant_id)
);

create table if not exists public.membership_dues (
  id bigint generated always as identity primary key,
  club_id bigint not null references public.clubs(id) on delete cascade,
  period_key text not null,
  member_id bigint not null references public.club_members(id) on delete cascade,
  amount integer not null default 0 check (amount >= 0),
  is_paid boolean not null default false,
  paid_at timestamptz,
  unique (club_id, period_key, member_id)
);

-- ---------------------------------------------------------------------------
-- 2. Foreign Key & Hot Path Indexes
-- ---------------------------------------------------------------------------

create index if not exists clubs_created_by_idx on public.clubs (created_by);
create index if not exists clubs_slug_idx on public.clubs (slug);

create index if not exists club_members_club_id_idx on public.club_members (club_id);
create index if not exists club_members_user_id_idx on public.club_members (user_id);
create index if not exists club_members_club_role_idx on public.club_members (club_id, role);

create index if not exists sessions_club_starts_idx on public.sessions (club_id, starts_at desc);
create index if not exists sessions_created_by_idx on public.sessions (created_by);

create index if not exists guest_requests_club_id_idx on public.guest_requests (club_id);
create index if not exists guest_requests_session_status_idx on public.guest_requests (session_id, status);
create index if not exists guest_requests_reviewed_by_idx on public.guest_requests (reviewed_by);

create index if not exists session_participants_session_status_idx
  on public.session_participants (session_id, status, waitlist_order);
create index if not exists session_participants_member_id_idx on public.session_participants (member_id);
create index if not exists session_participants_guest_request_id_idx on public.session_participants (guest_request_id);

create index if not exists matches_session_round_court_idx
  on public.matches (session_id, round_no, court_no);

create index if not exists match_players_match_id_idx on public.match_players (match_id);
create index if not exists match_players_participant_id_idx on public.match_players (participant_id);

create index if not exists rating_history_club_member_idx
  on public.rating_history (club_id, member_id, created_at desc);
create index if not exists rating_history_member_id_idx on public.rating_history (member_id);
create index if not exists rating_history_match_id_idx on public.rating_history (match_id);

create index if not exists settlements_club_id_idx on public.settlements (club_id);

create index if not exists settlement_items_settlement_paid_idx
  on public.settlement_items (settlement_id, is_paid);
create index if not exists settlement_items_participant_id_idx on public.settlement_items (participant_id);

create index if not exists membership_dues_club_period_idx on public.membership_dues (club_id, period_key);
create index if not exists membership_dues_member_id_idx on public.membership_dues (member_id);

-- ---------------------------------------------------------------------------
-- 3. Private RLS Helper Functions
-- ---------------------------------------------------------------------------

create or replace function private.is_club_public(p_club_id bigint)
returns boolean
language sql
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.clubs c
    where c.id = p_club_id
      and c.is_public = true
  );
$$;

revoke execute on function private.is_club_public(bigint) from public;
grant execute on function private.is_club_public(bigint) to anon, authenticated;

create or replace function private.is_club_member(p_club_id bigint)
returns boolean
language sql
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.club_members cm
    where cm.club_id = p_club_id
      and cm.user_id = (select auth.uid())
      and cm.status = 'active'
  );
$$;

revoke execute on function private.is_club_member(bigint) from public, anon;
grant execute on function private.is_club_member(bigint) to authenticated;

create or replace function private.is_club_admin(p_club_id bigint)
returns boolean
language sql
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.club_members cm
    where cm.club_id = p_club_id
      and cm.user_id = (select auth.uid())
      and cm.status = 'active'
      and cm.role in ('owner', 'admin')
  );
$$;

revoke execute on function private.is_club_admin(bigint) from public, anon;
grant execute on function private.is_club_admin(bigint) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Row Level Security (RLS)
-- ---------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.clubs enable row level security;
alter table public.club_members enable row level security;
alter table public.sessions enable row level security;
alter table public.guest_requests enable row level security;
alter table public.session_participants enable row level security;
alter table public.matches enable row level security;
alter table public.match_players enable row level security;
alter table public.rating_history enable row level security;
alter table public.settlements enable row level security;
alter table public.settlement_items enable row level security;
alter table public.membership_dues enable row level security;

-- profiles
create policy profiles_select_authenticated on public.profiles
  for select to authenticated
  using (true);

create policy profiles_insert_own on public.profiles
  for insert to authenticated
  with check ((select auth.uid()) = id);

create policy profiles_update_own on public.profiles
  for update to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

-- clubs
create policy clubs_select_public on public.clubs
  for select to anon
  using (is_public = true);

create policy clubs_select_authenticated on public.clubs
  for select to authenticated
  using (is_public = true or (select private.is_club_member(id)));

create policy clubs_insert_authenticated on public.clubs
  for insert to authenticated
  with check ((select auth.uid()) = created_by);

create policy clubs_update_admin on public.clubs
  for update to authenticated
  using ((select private.is_club_admin(id)))
  with check ((select private.is_club_admin(id)));

-- club_members
create policy club_members_select_public on public.club_members
  for select to anon
  using ((select private.is_club_public(club_id)));

create policy club_members_select_authenticated on public.club_members
  for select to authenticated
  using ((select private.is_club_public(club_id)) or (select private.is_club_member(club_id)));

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

create policy club_members_update_admin on public.club_members
  for update to authenticated
  using ((select private.is_club_admin(club_id)))
  with check ((select private.is_club_admin(club_id)));

-- sessions
create policy sessions_select_public on public.sessions
  for select to anon
  using ((select private.is_club_public(club_id)));

create policy sessions_select_authenticated on public.sessions
  for select to authenticated
  using ((select private.is_club_public(club_id)) or (select private.is_club_member(club_id)));

create policy sessions_insert_admin on public.sessions
  for insert to authenticated
  with check ((select private.is_club_admin(club_id)));

create policy sessions_update_admin on public.sessions
  for update to authenticated
  using ((select private.is_club_admin(club_id)))
  with check ((select private.is_club_admin(club_id)));

-- guest_requests (open guest registration allowed on public clubs; review restricted to admin)
create policy guest_requests_insert_public on public.guest_requests
  for insert to anon, authenticated
  with check (
    exists (
      select 1
      from public.sessions s
      join public.clubs c on c.id = s.club_id
      where s.id = session_id
        and s.club_id = club_id
        and s.status = 'open'
        and c.is_public = true
    )
  );

create policy guest_requests_select_member on public.guest_requests
  for select to authenticated
  using ((select private.is_club_member(club_id)));

create policy guest_requests_update_admin on public.guest_requests
  for update to authenticated
  using ((select private.is_club_admin(club_id)))
  with check ((select private.is_club_admin(club_id)));

-- session_participants
create policy session_participants_select_public on public.session_participants
  for select to anon
  using (
    exists (
      select 1 from public.sessions s
      where s.id = session_id and (select private.is_club_public(s.club_id))
    )
  );

create policy session_participants_select_authenticated on public.session_participants
  for select to authenticated
  using (
    exists (
      select 1 from public.sessions s
      where s.id = session_id
        and ((select private.is_club_public(s.club_id)) or (select private.is_club_member(s.club_id)))
    )
  );

create policy session_participants_write_admin on public.session_participants
  for insert to authenticated
  with check (
    exists (
      select 1 from public.sessions s
      where s.id = session_id and (select private.is_club_admin(s.club_id))
    )
  );

create policy session_participants_update_admin on public.session_participants
  for update to authenticated
  using (
    exists (
      select 1 from public.sessions s
      where s.id = session_id and (select private.is_club_admin(s.club_id))
    )
  )
  with check (
    exists (
      select 1 from public.sessions s
      where s.id = session_id and (select private.is_club_admin(s.club_id))
    )
  );

-- matches & match_players
create policy matches_select_public on public.matches
  for select to anon
  using (
    exists (
      select 1 from public.sessions s
      where s.id = session_id and (select private.is_club_public(s.club_id))
    )
  );

create policy matches_select_authenticated on public.matches
  for select to authenticated
  using (
    exists (
      select 1 from public.sessions s
      where s.id = session_id
        and ((select private.is_club_public(s.club_id)) or (select private.is_club_member(s.club_id)))
    )
  );

create policy matches_insert_admin on public.matches
  for insert to authenticated
  with check (
    exists (
      select 1 from public.sessions s
      where s.id = session_id and (select private.is_club_admin(s.club_id))
    )
  );

create policy matches_update_admin on public.matches
  for update to authenticated
  using (
    exists (
      select 1 from public.sessions s
      where s.id = session_id and (select private.is_club_admin(s.club_id))
    )
  )
  with check (
    exists (
      select 1 from public.sessions s
      where s.id = session_id and (select private.is_club_admin(s.club_id))
    )
  );

create policy match_players_select_public on public.match_players
  for select to anon
  using (
    exists (
      select 1 from public.matches m
      join public.sessions s on s.id = m.session_id
      where m.id = match_id and (select private.is_club_public(s.club_id))
    )
  );

create policy match_players_select_authenticated on public.match_players
  for select to authenticated
  using (
    exists (
      select 1 from public.matches m
      join public.sessions s on s.id = m.session_id
      where m.id = match_id
        and ((select private.is_club_public(s.club_id)) or (select private.is_club_member(s.club_id)))
    )
  );

create policy match_players_insert_admin on public.match_players
  for insert to authenticated
  with check (
    exists (
      select 1 from public.matches m
      join public.sessions s on s.id = m.session_id
      where m.id = match_id and (select private.is_club_admin(s.club_id))
    )
  );

-- rating_history
create policy rating_history_select_public on public.rating_history
  for select to anon
  using ((select private.is_club_public(club_id)));

create policy rating_history_select_authenticated on public.rating_history
  for select to authenticated
  using ((select private.is_club_public(club_id)) or (select private.is_club_member(club_id)));

create policy rating_history_insert_admin on public.rating_history
  for insert to authenticated
  with check ((select private.is_club_admin(club_id)));

-- settlements, settlement_items, membership_dues (members can view, admins manage)
create policy settlements_select_member on public.settlements
  for select to authenticated
  using ((select private.is_club_member(club_id)));

create policy settlements_insert_admin on public.settlements
  for insert to authenticated
  with check ((select private.is_club_admin(club_id)));

create policy settlements_update_admin on public.settlements
  for update to authenticated
  using ((select private.is_club_admin(club_id)))
  with check ((select private.is_club_admin(club_id)));

create policy settlement_items_select_member on public.settlement_items
  for select to authenticated
  using (
    exists (
      select 1 from public.settlements st
      where st.id = settlement_id and (select private.is_club_member(st.club_id))
    )
  );

create policy settlement_items_insert_admin on public.settlement_items
  for insert to authenticated
  with check (
    exists (
      select 1 from public.settlements st
      where st.id = settlement_id and (select private.is_club_admin(st.club_id))
    )
  );

create policy settlement_items_update_admin on public.settlement_items
  for update to authenticated
  using (
    exists (
      select 1 from public.settlements st
      where st.id = settlement_id and (select private.is_club_admin(st.club_id))
    )
  )
  with check (
    exists (
      select 1 from public.settlements st
      where st.id = settlement_id and (select private.is_club_admin(st.club_id))
    )
  );

create policy membership_dues_select_member on public.membership_dues
  for select to authenticated
  using ((select private.is_club_member(club_id)));

create policy membership_dues_insert_admin on public.membership_dues
  for insert to authenticated
  with check ((select private.is_club_admin(club_id)));

create policy membership_dues_update_admin on public.membership_dues
  for update to authenticated
  using ((select private.is_club_admin(club_id)))
  with check ((select private.is_club_admin(club_id)));

-- ---------------------------------------------------------------------------
-- 5. Atomic Session Join & Cancel + Auto-Waitlist Promotion RPCs
-- ---------------------------------------------------------------------------

create or replace function public.join_session(p_session_id bigint)
returns public.session_participants
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_session public.sessions%rowtype;
  v_member public.club_members%rowtype;
  v_existing public.session_participants%rowtype;
  v_has_existing boolean := false;
  v_confirmed_count integer;
  v_next_waitlist integer;
  v_result public.session_participants%rowtype;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  select * into v_session
  from public.sessions
  where id = p_session_id
  for update;

  if not found then
    raise exception 'Session not found';
  end if;

  if v_session.status <> 'open' then
    raise exception 'Session is not open for registration';
  end if;

  select * into v_member
  from public.club_members
  where club_id = v_session.club_id
    and user_id = v_uid
    and status = 'active';

  if not found then
    raise exception 'Active club membership required';
  end if;

  select * into v_existing
  from public.session_participants
  where session_id = p_session_id
    and member_id = v_member.id;

  v_has_existing := found;

  if v_has_existing and v_existing.status in ('confirmed', 'waitlisted') then
    return v_existing;
  end if;

  select count(*)::integer into v_confirmed_count
  from public.session_participants
  where session_id = p_session_id
    and status = 'confirmed';

  if v_confirmed_count < v_session.capacity then
    if v_has_existing then
      update public.session_participants
      set status = 'confirmed',
          waitlist_order = null,
          updated_at = now()
      where id = v_existing.id
      returning * into v_result;
    else
      insert into public.session_participants (
        session_id, member_id, display_name, gender, ntrp, status, waitlist_order
      )
      values (
        p_session_id, v_member.id, v_member.nickname, v_member.gender, v_member.ntrp, 'confirmed', null
      )
      returning * into v_result;
    end if;
  else
    select coalesce(max(waitlist_order), 0) + 1 into v_next_waitlist
    from public.session_participants
    where session_id = p_session_id
      and status = 'waitlisted';

    if v_has_existing then
      update public.session_participants
      set status = 'waitlisted',
          waitlist_order = v_next_waitlist,
          updated_at = now()
      where id = v_existing.id
      returning * into v_result;
    else
      insert into public.session_participants (
        session_id, member_id, display_name, gender, ntrp, status, waitlist_order
      )
      values (
        p_session_id, v_member.id, v_member.nickname, v_member.gender, v_member.ntrp, 'waitlisted', v_next_waitlist
      )
      returning * into v_result;
    end if;
  end if;

  if v_result.id is null then
    raise exception 'Failed to persist session participation';
  end if;

  return v_result;
end;
$$;

revoke execute on function public.join_session(bigint) from public, anon;
grant execute on function public.join_session(bigint) to authenticated;

create or replace function public.cancel_session(p_session_id bigint)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_session public.sessions%rowtype;
  v_member public.club_members%rowtype;
  v_participant public.session_participants%rowtype;
  v_promoted public.session_participants%rowtype;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  select * into v_session
  from public.sessions
  where id = p_session_id
  for update;

  if not found then
    raise exception 'Session not found';
  end if;

  select * into v_member
  from public.club_members
  where club_id = v_session.club_id
    and user_id = v_uid
    and status = 'active';

  if not found then
    raise exception 'Active club membership required';
  end if;

  select * into v_participant
  from public.session_participants
  where session_id = p_session_id
    and member_id = v_member.id
    and status in ('confirmed', 'waitlisted');

  if not found then
    raise exception 'Active participation not found';
  end if;

  update public.session_participants
  set status = 'canceled',
      waitlist_order = null,
      updated_at = now()
  where id = v_participant.id;

  if v_participant.status = 'confirmed' then
    select * into v_promoted
    from public.session_participants
    where session_id = p_session_id
      and status = 'waitlisted'
    order by waitlist_order asc nulls last, joined_at asc
    limit 1
    for update;

    if found then
      update public.session_participants
      set status = 'confirmed',
          waitlist_order = null,
          updated_at = now()
      where id = v_promoted.id
      returning * into v_promoted;
    end if;
  end if;

  return jsonb_build_object(
    'canceled_participant_id', v_participant.id,
    'promoted_participant_id', v_promoted.id,
    'promoted_display_name', v_promoted.display_name
  );
end;
$$;

revoke execute on function public.cancel_session(bigint) from public, anon;
grant execute on function public.cancel_session(bigint) to authenticated;

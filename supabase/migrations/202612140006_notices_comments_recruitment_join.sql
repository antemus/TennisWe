-- TennisWe Migration: Club Notices, Session Comments, Recruitment Status & Flexible Private Join
-- 1) Add allow_join_without_invite, is_recruiting_members, recruitment_note to public.clubs
-- 2) Add public.club_notices table with admin write RLS
-- 3) Add public.session_comments table + private.can_access_session_comments helper
-- 4) Update get_club_gate_info, join_club, and list_clubs_directory RPCs

-- ---------------------------------------------------------------------------
-- 1. Club columns for recruitment & flexible private club join
-- ---------------------------------------------------------------------------

alter table public.clubs
  add column if not exists allow_join_without_invite boolean not null default false;

alter table public.clubs
  add column if not exists is_recruiting_members boolean not null default false;

alter table public.clubs
  add column if not exists recruitment_note text not null default '';

-- ---------------------------------------------------------------------------
-- 2. Club Notices table
-- ---------------------------------------------------------------------------

create table if not exists public.club_notices (
  id bigint generated always as identity primary key,
  club_id bigint not null references public.clubs(id) on delete cascade,
  author_user_id uuid references auth.users(id) on delete set null,
  author_member_id bigint references public.club_members(id) on delete set null,
  author_name text not null,
  title text not null check (length(trim(title)) between 1 and 120),
  content text not null check (length(trim(content)) between 1 and 2000),
  is_pinned boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists club_notices_club_pin_created_idx
  on public.club_notices (club_id, is_pinned desc, created_at desc);

alter table public.club_notices enable row level security;

drop policy if exists club_notices_select on public.club_notices;
create policy club_notices_select on public.club_notices
  for select to anon, authenticated
  using (
    private.is_club_public(club_id)
    or private.is_club_member(club_id)
  );

drop policy if exists club_notices_insert_admin on public.club_notices;
create policy club_notices_insert_admin on public.club_notices
  for insert to authenticated
  with check (private.is_club_admin(club_id));

drop policy if exists club_notices_update_admin on public.club_notices;
create policy club_notices_update_admin on public.club_notices
  for update to authenticated
  using (private.is_club_admin(club_id))
  with check (private.is_club_admin(club_id));

drop policy if exists club_notices_delete_admin on public.club_notices;
create policy club_notices_delete_admin on public.club_notices
  for delete to authenticated
  using (private.is_club_admin(club_id));

-- ---------------------------------------------------------------------------
-- 3. Session Comments table & access helper
-- ---------------------------------------------------------------------------

create table if not exists public.session_comments (
  id bigint generated always as identity primary key,
  session_id bigint not null references public.sessions(id) on delete cascade,
  club_id bigint not null references public.clubs(id) on delete cascade,
  author_user_id uuid references auth.users(id) on delete set null,
  author_member_id bigint references public.club_members(id) on delete set null,
  author_name text not null check (length(trim(author_name)) between 1 and 60),
  is_guest boolean not null default false,
  is_admin boolean not null default false,
  content text not null check (length(trim(content)) between 1 and 500),
  created_at timestamptz not null default now()
);

create index if not exists session_comments_session_created_idx
  on public.session_comments (session_id, created_at asc);

create index if not exists session_comments_club_idx
  on public.session_comments (club_id);

create or replace function private.can_access_session_comments(
  p_session_id bigint,
  p_club_id bigint
)
returns boolean
language sql
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.sessions s
    where s.id = p_session_id
      and s.club_id = p_club_id
      and (
        private.is_club_public(p_club_id)
        or private.is_club_member(p_club_id)
        or coalesce(s.guest_recruit, false) = true
        or (
          (select auth.uid()) is not null
          and exists (
            select 1
            from public.guest_requests gr
            where gr.session_id = s.id
              and gr.user_id = (select auth.uid())
          )
        )
      )
  );
$$;

revoke execute on function private.can_access_session_comments(bigint, bigint) from public;
grant execute on function private.can_access_session_comments(bigint, bigint) to anon, authenticated;

alter table public.session_comments enable row level security;

drop policy if exists session_comments_select on public.session_comments;
create policy session_comments_select on public.session_comments
  for select to anon, authenticated
  using (private.can_access_session_comments(session_id, club_id));

drop policy if exists session_comments_insert on public.session_comments;
create policy session_comments_insert on public.session_comments
  for insert to authenticated
  with check (
    (select auth.uid()) is not null
    and author_user_id = (select auth.uid())
    and is_admin = private.is_club_admin(club_id)
    and private.can_access_session_comments(session_id, club_id)
  );

drop policy if exists session_comments_delete on public.session_comments;
create policy session_comments_delete on public.session_comments
  for delete to authenticated
  using (
    author_user_id = (select auth.uid())
    or private.is_club_admin(club_id)
  );

-- ---------------------------------------------------------------------------
-- 4. Update get_club_gate_info, join_club, and list_clubs_directory RPCs
-- ---------------------------------------------------------------------------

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
    'description', coalesce(v_club.description, ''),
    'region', coalesce(v_club.region, ''),
    'is_public', v_club.is_public,
    'nickname_rule', coalesce(v_club.nickname_rule, ''),
    'require_join_approval', coalesce(v_club.require_join_approval, false),
    'allow_join_without_invite', coalesce(v_club.allow_join_without_invite, false),
    'is_recruiting_members', coalesce(v_club.is_recruiting_members, false),
    'recruitment_note', coalesce(v_club.recruitment_note, ''),
    'my_status', v_my_status
  );
end;
$$;

revoke execute on function public.get_club_gate_info(text) from public;
grant execute on function public.get_club_gate_info(text) to anon, authenticated;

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
  v_clean_code text := trim(coalesce(p_invite_code, ''));
  v_code_matches boolean := false;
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
    v_code_matches := lower(v_clean_code) = lower(v_club.invite_code);
    if not v_code_matches then
      if coalesce(v_club.allow_join_without_invite, false) and v_clean_code = '' then
        v_target_status := 'pending';
      elsif v_clean_code <> '' then
        raise exception '초대코드가 올바르지 않습니다';
      else
        raise exception '비공개 클럽은 올바른 초대코드가 필요합니다';
      end if;
    else
      v_target_status := case when v_club.require_join_approval then 'pending' else 'active' end;
    end if;
  else
    v_target_status := case when v_club.require_join_approval then 'pending' else 'active' end;
  end if;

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
  with club_stats as (
    select
      c.id,
      c.slug,
      c.name,
      coalesce(c.description, '') as description,
      coalesce(c.region, '') as region,
      c.is_public,
      coalesce(c.require_join_approval, false) as require_join_approval,
      coalesce(c.allow_join_without_invite, false) as allow_join_without_invite,
      coalesce(c.is_recruiting_members, false) as is_recruiting_members,
      coalesce(c.recruitment_note, '') as recruitment_note,
      c.created_at,
      member_stats.member_count,
      coalesce(sess_stats.session_count, 0) as session_count,
      sess_stats.last_session_at,
      my_cm.role as my_role,
      my_cm.status as my_status,
      (
        (
          c.created_at < now() - interval '14 days'
          and member_stats.member_count <= 1
          and coalesce(sess_stats.session_count, 0) = 0
        )
        or (
          c.created_at < now() - interval '90 days'
          and coalesce(sess_stats.last_session_at, c.created_at) < now() - interval '90 days'
        )
      ) as is_directory_hidden
    from public.clubs c
    cross join lateral (
      select count(*)::integer as member_count
      from public.club_members cm_cnt
      where cm_cnt.club_id = c.id
        and cm_cnt.status = 'active'
    ) member_stats
    left join lateral (
      select
        count(*)::integer as session_count,
        max(greatest(s.starts_at, s.created_at)) as last_session_at
      from public.sessions s
      where s.club_id = c.id
        and s.status <> 'canceled'
    ) sess_stats on true
    left join lateral (
      select cm.role, cm.status
      from public.club_members cm
      where v_uid is not null
        and cm.club_id = c.id
        and cm.user_id = v_uid
        and cm.status in ('active', 'pending')
      limit 1
    ) my_cm on true
  )
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', cs.id,
        'slug', cs.slug,
        'name', cs.name,
        'description', cs.description,
        'region', cs.region,
        'is_public', cs.is_public,
        'require_join_approval', cs.require_join_approval,
        'allow_join_without_invite', cs.allow_join_without_invite,
        'is_recruiting_members', cs.is_recruiting_members,
        'recruitment_note', cs.recruitment_note,
        'member_count', cs.member_count,
        'my_role', cs.my_role,
        'my_status', cs.my_status,
        'created_at', cs.created_at,
        'session_count', cs.session_count,
        'last_session_at', cs.last_session_at,
        'is_directory_hidden', cs.is_directory_hidden
      )
      order by
        cs.is_directory_hidden asc,
        (cs.session_count > 0) desc,
        coalesce(cs.last_session_at, cs.created_at) desc,
        cs.member_count desc,
        cs.created_at desc
    ),
    '[]'::jsonb
  )
  into v_result
  from club_stats cs
  where (not cs.is_directory_hidden)
     or (cs.my_status in ('active', 'pending'));

  return v_result;
end;
$$;

revoke execute on function public.list_clubs_directory() from public;
grant execute on function public.list_clubs_directory() to anon, authenticated;

-- TennisWe Migration: Play Store (TWA) Compliance
-- 1) public.comment_reports table + RLS for UGC reporting on session comments
-- 2) public.report_session_comment() authenticated RPC
-- 3) public.prepare_user_account_deletion() service_role-only RPC for in-app/web account deletion

-- ---------------------------------------------------------------------------
-- 1. Comment Reports Table (UGC Moderation)
-- ---------------------------------------------------------------------------

create table if not exists public.comment_reports (
  id bigint generated always as identity primary key,
  comment_id bigint not null references public.session_comments(id) on delete cascade,
  session_id bigint not null references public.sessions(id) on delete cascade,
  club_id bigint not null references public.clubs(id) on delete cascade,
  reporter_user_id uuid not null references auth.users(id) on delete cascade,
  reason text not null check (reason in ('spam', 'abuse', 'inappropriate', 'privacy', 'other')),
  detail text not null default '' check (length(detail) <= 300),
  status text not null default 'open' check (status in ('open', 'reviewed', 'dismissed', 'action_taken')),
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (comment_id, reporter_user_id)
);

create index if not exists comment_reports_comment_id_idx
  on public.comment_reports (comment_id);

create index if not exists comment_reports_club_status_created_idx
  on public.comment_reports (club_id, status, created_at desc);

create index if not exists comment_reports_reporter_user_id_idx
  on public.comment_reports (reporter_user_id);

create index if not exists comment_reports_session_id_idx
  on public.comment_reports (session_id);

create index if not exists comment_reports_reviewed_by_idx
  on public.comment_reports (reviewed_by);

alter table public.comment_reports enable row level security;

drop policy if exists comment_reports_select on public.comment_reports;
create policy comment_reports_select on public.comment_reports
  for select to authenticated
  using (
    reporter_user_id = (select auth.uid())
    or (select private.is_club_admin(club_id))
    or (select private.is_platform_admin())
  );

drop policy if exists comment_reports_insert on public.comment_reports;
create policy comment_reports_insert on public.comment_reports
  for insert to authenticated
  with check (
    (select auth.uid()) is not null
    and reporter_user_id = (select auth.uid())
    and exists (
      select 1
      from public.session_comments sc
      where sc.id = comment_id
        and sc.session_id = session_id
        and sc.club_id = club_id
        and sc.author_user_id is distinct from (select auth.uid())
        and (select private.can_access_session_comments(sc.session_id, sc.club_id))
    )
  );

drop policy if exists comment_reports_update_admin on public.comment_reports;
create policy comment_reports_update_admin on public.comment_reports
  for update to authenticated
  using (
    (select private.is_club_admin(club_id))
    or (select private.is_platform_admin())
  )
  with check (
    (select private.is_club_admin(club_id))
    or (select private.is_platform_admin())
  );

-- ---------------------------------------------------------------------------
-- 2. Authenticated RPC to Report a Session Comment
-- ---------------------------------------------------------------------------

create or replace function public.report_session_comment(
  p_comment_id bigint,
  p_reason text,
  p_detail text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_reason text := lower(trim(coalesce(p_reason, '')));
  v_detail text := left(trim(coalesce(p_detail, '')), 300);
  v_comment public.session_comments%rowtype;
  v_report_id bigint;
begin
  if v_uid is null then
    raise exception '로그인 후 신고할 수 있습니다.';
  end if;

  if v_reason not in ('spam', 'abuse', 'inappropriate', 'privacy', 'other') then
    raise exception '유효하지 않은 신고 사유입니다.';
  end if;

  select * into v_comment
  from public.session_comments sc
  where sc.id = p_comment_id;

  if not found then
    raise exception '댓글을 찾을 수 없습니다.';
  end if;

  if not (select private.can_access_session_comments(v_comment.session_id, v_comment.club_id)) then
    raise exception '신고 권한이 없습니다.';
  end if;

  if v_comment.author_user_id is not distinct from v_uid then
    raise exception '본인이 작성한 댓글은 신고할 수 없습니다.';
  end if;

  begin
    insert into public.comment_reports (
      comment_id,
      session_id,
      club_id,
      reporter_user_id,
      reason,
      detail,
      status
    )
    values (
      v_comment.id,
      v_comment.session_id,
      v_comment.club_id,
      v_uid,
      v_reason,
      v_detail,
      'open'
    )
    returning id into v_report_id;
  exception
    when unique_violation then
      raise exception '이미 신고한 댓글입니다.';
  end;

  return jsonb_build_object(
    'id', v_report_id,
    'comment_id', v_comment.id,
    'status', 'open'
  );
end;
$$;

revoke execute on function public.report_session_comment(bigint, text, text) from public, anon;
grant execute on function public.report_session_comment(bigint, text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Service-Role-Only RPC to Prepare Account Deletion
-- ---------------------------------------------------------------------------

create or replace function public.prepare_user_account_deletion(p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_blocking_clubs jsonb := '[]'::jsonb;
  v_solo_club_ids bigint[] := '{}'::bigint[];
  v_member_ids bigint[] := '{}'::bigint[];
  v_guest_request_ids bigint[] := '{}'::bigint[];
  v_participant_ids bigint[] := '{}'::bigint[];
begin
  if p_user_id is null then
    raise exception 'User ID is required';
  end if;

  -- 1. Check clubs where this user is an active owner
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', c.id,
        'slug', c.slug,
        'name', c.name
      )
      order by c.id asc
    ),
    '[]'::jsonb
  )
  into v_blocking_clubs
  from public.clubs c
  where exists (
      select 1
      from public.club_members own_cm
      where own_cm.club_id = c.id
        and own_cm.user_id = p_user_id
        and own_cm.role = 'owner'
        and own_cm.status = 'active'
    )
    and not exists (
      select 1
      from public.club_members other_owner
      where other_owner.club_id = c.id
        and other_owner.user_id is distinct from p_user_id
        and other_owner.role = 'owner'
        and other_owner.status = 'active'
    )
    and exists (
      select 1
      from public.club_members other_member
      where other_member.club_id = c.id
        and other_member.user_id is distinct from p_user_id
        and other_member.status = 'active'
    );

  if jsonb_array_length(v_blocking_clubs) > 0 then
    return jsonb_build_object(
      'ok', false,
      'code', 'OWNED_CLUBS_HAVE_MEMBERS',
      'owned_clubs', v_blocking_clubs
    );
  end if;

  -- 2. Collect solo-owned clubs (no other active members) and delete them
  select coalesce(array_agg(c.id), '{}'::bigint[])
  into v_solo_club_ids
  from public.clubs c
  where exists (
      select 1
      from public.club_members own_cm
      where own_cm.club_id = c.id
        and own_cm.user_id = p_user_id
        and own_cm.role = 'owner'
        and own_cm.status = 'active'
    )
    and not exists (
      select 1
      from public.club_members other_member
      where other_member.club_id = c.id
        and other_member.user_id is distinct from p_user_id
        and other_member.status = 'active'
    );

  if coalesce(array_length(v_solo_club_ids, 1), 0) > 0 then
    delete from public.clubs
    where id = any(v_solo_club_ids);
  end if;

  -- 3. Immediately delete pending requests, push subscriptions, and guest alert rules
  delete from public.club_members
  where user_id = p_user_id
    and status = 'pending';

  delete from public.guest_requests
  where user_id = p_user_id
    and status = 'pending';

  delete from public.push_subscriptions
  where user_id = p_user_id;

  delete from public.guest_alert_subscriptions
  where user_id = p_user_id;

  -- 4. Collect remaining member/guest/participant IDs for anonymization
  select coalesce(array_agg(cm.id), '{}'::bigint[])
  into v_member_ids
  from public.club_members cm
  where cm.user_id = p_user_id;

  select coalesce(array_agg(gr.id), '{}'::bigint[])
  into v_guest_request_ids
  from public.guest_requests gr
  where gr.user_id = p_user_id;

  select coalesce(array_agg(sp.id), '{}'::bigint[])
  into v_participant_ids
  from public.session_participants sp
  where (coalesce(array_length(v_member_ids, 1), 0) > 0 and sp.member_id = any(v_member_ids))
     or (coalesce(array_length(v_guest_request_ids, 1), 0) > 0 and sp.guest_request_id = any(v_guest_request_ids));

  -- 5. Anonymize historical records to preserve club match/settlement integrity
  if coalesce(array_length(v_participant_ids, 1), 0) > 0 then
    update public.settlement_items
    set display_name = '탈퇴회원'
    where participant_id = any(v_participant_ids);

    update public.session_participants
    set display_name = '탈퇴회원',
        updated_at = now()
    where id = any(v_participant_ids);
  end if;

  update public.club_members
  set user_id = null,
      nickname = '탈퇴회원',
      depositor_name = null,
      role = 'member',
      status = 'inactive'
  where user_id = p_user_id;

  update public.guest_requests
  set user_id = null,
      name = '탈퇴회원',
      depositor_name = null,
      phone_last4 = null,
      note = null
  where user_id = p_user_id;

  update public.session_comments
  set author_user_id = null,
      author_name = '탈퇴회원'
  where author_user_id = p_user_id;

  update public.club_notices
  set author_user_id = null,
      author_name = '탈퇴회원'
  where author_user_id = p_user_id;

  return jsonb_build_object(
    'ok', true,
    'deleted_solo_clubs', coalesce(array_length(v_solo_club_ids, 1), 0)
  );
end;
$$;

revoke execute on function public.prepare_user_account_deletion(uuid) from public, anon, authenticated;
grant execute on function public.prepare_user_account_deletion(uuid) to service_role;

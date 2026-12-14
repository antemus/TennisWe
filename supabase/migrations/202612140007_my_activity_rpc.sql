-- TennisWe Migration: Cross-Club My Activity RPC (/my)
-- 1) Indexes for user guest requests and member dues lookup
-- 2) SECURITY DEFINER RPC get_my_activity() returning authenticated user's
--    memberships, guest requests, session participations, 1/N settlement items, and membership dues

create index if not exists guest_requests_user_created_idx
  on public.guest_requests (user_id, created_at desc)
  where user_id is not null;

create index if not exists membership_dues_member_paid_idx
  on public.membership_dues (member_id, is_paid, period_key desc);

create or replace function public.get_my_activity()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_memberships jsonb;
  v_guest_requests jsonb;
  v_participations jsonb;
  v_settlement_items jsonb;
  v_membership_dues jsonb;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'member_id', cm.id,
        'club_id', c.id,
        'club_slug', c.slug,
        'club_name', c.name,
        'club_region', coalesce(c.region, ''),
        'club_is_public', c.is_public,
        'nickname', cm.nickname,
        'role', cm.role,
        'ntrp', cm.ntrp,
        'elo_rating', cm.elo_rating,
        'status', cm.status,
        'joined_at', cm.joined_at
      )
      order by
        (cm.status = 'pending') desc,
        (cm.status = 'active') desc,
        cm.joined_at desc
    ),
    '[]'::jsonb
  )
  into v_memberships
  from public.club_members cm
  join public.clubs c on c.id = cm.club_id
  where cm.user_id = v_uid;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', gr.id,
        'club_id', c.id,
        'club_slug', c.slug,
        'club_name', c.name,
        'session_id', s.id,
        'session_title', s.title,
        'session_starts_at', s.starts_at,
        'session_ends_at', s.ends_at,
        'session_location', s.location,
        'session_status', s.status,
        'name', gr.name,
        'status', gr.status,
        'note', coalesce(gr.note, ''),
        'created_at', gr.created_at
      )
      order by gr.created_at desc
    ),
    '[]'::jsonb
  )
  into v_guest_requests
  from public.guest_requests gr
  join public.sessions s on s.id = gr.session_id
  join public.clubs c on c.id = gr.club_id
  where gr.user_id = v_uid;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'participant_id', sp.id,
        'session_id', s.id,
        'club_id', c.id,
        'club_slug', c.slug,
        'club_name', c.name,
        'session_type', s.type,
        'session_title', s.title,
        'starts_at', s.starts_at,
        'ends_at', s.ends_at,
        'location', s.location,
        'court_info', coalesce(s.court_info, ''),
        'capacity', s.capacity,
        'session_status', s.status,
        'participant_status', sp.status,
        'waitlist_order', sp.waitlist_order,
        'is_guest', (sp.guest_request_id is not null and sp.member_id is null),
        'display_name', sp.display_name
      )
      order by s.starts_at desc
    ),
    '[]'::jsonb
  )
  into v_participations
  from public.session_participants sp
  join public.sessions s on s.id = sp.session_id
  join public.clubs c on c.id = s.club_id
  where sp.status <> 'canceled'
    and (
      sp.member_id in (
        select cm.id
        from public.club_members cm
        where cm.user_id = v_uid
          and cm.status = 'active'
      )
      or sp.guest_request_id in (
        select gr.id
        from public.guest_requests gr
        where gr.user_id = v_uid
      )
    );

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'item_id', si.id,
        'settlement_id', st.id,
        'session_id', s.id,
        'club_id', c.id,
        'club_slug', c.slug,
        'club_name', c.name,
        'session_title', s.title,
        'starts_at', s.starts_at,
        'amount', si.amount,
        'is_paid', si.is_paid,
        'payment_requested', coalesce(si.payment_requested, false),
        'bank_info', coalesce(st.bank_info, ''),
        'is_guest', (sp.guest_request_id is not null and sp.member_id is null)
      )
      order by si.is_paid asc, s.starts_at desc
    ),
    '[]'::jsonb
  )
  into v_settlement_items
  from public.settlement_items si
  join public.settlements st on st.id = si.settlement_id
  join public.sessions s on s.id = st.session_id
  join public.clubs c on c.id = st.club_id
  join public.session_participants sp on sp.id = si.participant_id
  where sp.member_id in (
      select cm.id
      from public.club_members cm
      where cm.user_id = v_uid
        and cm.status = 'active'
    )
    or sp.guest_request_id in (
      select gr.id
      from public.guest_requests gr
      where gr.user_id = v_uid
    );

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'due_id', md.id,
        'club_id', c.id,
        'club_slug', c.slug,
        'club_name', c.name,
        'period_key', md.period_key,
        'amount', md.amount,
        'is_paid', md.is_paid,
        'payment_requested', coalesce(md.payment_requested, false),
        'note', coalesce(md.note, ''),
        'bank_info', trim(
          concat_ws(
            ' ',
            nullif(trim(coalesce(c.bank_name, '')), ''),
            nullif(trim(coalesce(c.bank_account, '')), ''),
            case
              when nullif(trim(coalesce(c.bank_holder, '')), '') is not null
                then '(' || trim(c.bank_holder) || ')'
              else null
            end
          )
        )
      )
      order by md.is_paid asc, md.period_key desc
    ),
    '[]'::jsonb
  )
  into v_membership_dues
  from public.membership_dues md
  join public.club_members cm on cm.id = md.member_id
  join public.clubs c on c.id = md.club_id
  where cm.user_id = v_uid;

  return jsonb_build_object(
    'memberships', v_memberships,
    'guest_requests', v_guest_requests,
    'participations', v_participations,
    'settlement_items', v_settlement_items,
    'membership_dues', v_membership_dues
  );
end;
$$;

revoke execute on function public.get_my_activity() from public, anon;
grant execute on function public.get_my_activity() to authenticated;

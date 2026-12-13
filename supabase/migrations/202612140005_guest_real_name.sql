-- TennisWe Migration: Store and safely serve guest real names (depositor_name)
-- 1) Add depositor_name column to public.guest_requests
-- 2) list_club_guest_requests(p_club_id): respects admin vs show_real_name vs applicant privacy rules

alter table public.guest_requests
  add column if not exists depositor_name text;

create or replace function public.list_club_guest_requests(p_club_id bigint)
returns table (
  id bigint,
  club_id bigint,
  session_id bigint,
  user_id uuid,
  name text,
  depositor_name text,
  gender text,
  ntrp numeric(2,1),
  career_months integer,
  phone_last4 text,
  note text,
  status text,
  created_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_show_real_name boolean := false;
  v_is_admin boolean := false;
  v_is_member boolean := false;
begin
  select c.show_real_name
  into v_show_real_name
  from public.clubs c
  where c.id = p_club_id;

  if not found then
    return;
  end if;

  if v_uid is not null then
    v_is_admin := (select private.is_club_admin(p_club_id));
    v_is_member := v_is_admin or (select private.is_club_member(p_club_id));
  end if;

  if v_is_admin then
    return query
    select
      gr.id,
      gr.club_id,
      gr.session_id,
      gr.user_id,
      gr.name,
      gr.depositor_name,
      gr.gender,
      gr.ntrp,
      gr.career_months,
      gr.phone_last4,
      gr.note,
      gr.status,
      gr.created_at
    from public.guest_requests gr
    where gr.club_id = p_club_id
    order by gr.created_at desc;
    return;
  end if;

  if v_is_member then
    return query
    select
      gr.id,
      gr.club_id,
      gr.session_id,
      case when gr.user_id = v_uid then gr.user_id else null::uuid end as user_id,
      gr.name,
      case
        when gr.user_id = v_uid or (v_show_real_name and gr.status = 'approved')
          then gr.depositor_name
        else null::text
      end as depositor_name,
      gr.gender,
      gr.ntrp,
      gr.career_months,
      case when gr.user_id = v_uid then gr.phone_last4 else null::text end as phone_last4,
      case when gr.user_id = v_uid then gr.note else ''::text end as note,
      gr.status,
      gr.created_at
    from public.guest_requests gr
    where gr.club_id = p_club_id
      and (gr.user_id = v_uid or gr.status = 'approved')
    order by gr.created_at desc;
    return;
  end if;

  if v_uid is null then
    return;
  end if;

  return query
  select
    gr.id,
    gr.club_id,
    gr.session_id,
    gr.user_id,
    gr.name,
    gr.depositor_name,
    gr.gender,
    gr.ntrp,
    gr.career_months,
    gr.phone_last4,
    gr.note,
    gr.status,
    gr.created_at
  from public.guest_requests gr
  where gr.club_id = p_club_id
    and gr.user_id = v_uid
  order by gr.created_at desc;
end;
$$;

revoke execute on function public.list_club_guest_requests(bigint) from public;
grant execute on function public.list_club_guest_requests(bigint) to anon, authenticated;

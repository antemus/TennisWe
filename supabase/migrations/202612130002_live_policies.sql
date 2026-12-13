-- TennisWe Additive Migration for Live DB Operations
-- 1) Allow club admins to delete matches when regenerating a session bracket
-- 2) Add payment_requested flag on settlement_items
-- 3) Add request_settlement_payment(p_item_id) RPC so regular members can click "입금했어요"

alter table public.settlement_items
  add column if not exists payment_requested boolean not null default false;

drop policy if exists matches_delete_admin on public.matches;
create policy matches_delete_admin on public.matches
  for delete to authenticated
  using (
    exists (
      select 1 from public.sessions s
      where s.id = session_id and (select private.is_club_admin(s.club_id))
    )
  );

drop policy if exists settlement_items_delete_admin on public.settlement_items;
create policy settlement_items_delete_admin on public.settlement_items
  for delete to authenticated
  using (
    exists (
      select 1 from public.settlements st
      where st.id = settlement_id and (select private.is_club_admin(st.club_id))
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

  select exists (
    select 1
    from public.session_participants sp
    join public.club_members cm on cm.id = sp.member_id
    where sp.id = v_item.participant_id
      and cm.user_id = v_uid
      and cm.status = 'active'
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

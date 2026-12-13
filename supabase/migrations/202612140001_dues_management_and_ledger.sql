-- TennisWe Migration: Membership Dues Payment Request, Notes, Admin CRUD & Club Ledger
-- 1) Add payment_requested and note to public.membership_dues + admin DELETE policy
-- 2) SECURITY DEFINER RPC request_membership_due_payment(p_due_id) for members to notify treasurer
-- 3) New public.club_ledger_entries table (income/expense ledger) with member-read / admin-write RLS

alter table public.membership_dues
  add column if not exists payment_requested boolean not null default false;

alter table public.membership_dues
  add column if not exists note text not null default '';

drop policy if exists membership_dues_delete_admin on public.membership_dues;
create policy membership_dues_delete_admin on public.membership_dues
  for delete to authenticated
  using ((select private.is_club_admin(club_id)));

create or replace function public.request_membership_due_payment(p_due_id bigint)
returns public.membership_dues
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_due public.membership_dues%rowtype;
  v_is_owner boolean := false;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  select md.* into v_due
  from public.membership_dues md
  where md.id = p_due_id
  for update;

  if not found then
    raise exception 'Membership due not found';
  end if;

  select exists (
    select 1
    from public.club_members cm
    where cm.id = v_due.member_id
      and cm.user_id = v_uid
      and cm.status = 'active'
  ) into v_is_owner;

  if not v_is_owner then
    raise exception 'Only the member can request dues payment confirmation';
  end if;

  if v_due.is_paid then
    return v_due;
  end if;

  update public.membership_dues
  set payment_requested = true
  where id = p_due_id
  returning * into v_due;

  return v_due;
end;
$$;

revoke execute on function public.request_membership_due_payment(bigint) from public, anon;
grant execute on function public.request_membership_due_payment(bigint) to authenticated;

create table if not exists public.club_ledger_entries (
  id bigint generated always as identity primary key,
  club_id bigint not null references public.clubs(id) on delete cascade,
  entry_type text not null check (entry_type in ('income', 'expense')),
  category text not null default '기타',
  title text not null,
  amount integer not null check (amount >= 0),
  occurred_on date not null default current_date,
  note text not null default '',
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists club_ledger_entries_club_date_idx
  on public.club_ledger_entries (club_id, occurred_on desc, id desc);

alter table public.club_ledger_entries enable row level security;

drop policy if exists club_ledger_entries_select_member on public.club_ledger_entries;
create policy club_ledger_entries_select_member on public.club_ledger_entries
  for select to authenticated
  using ((select private.is_club_member(club_id)));

drop policy if exists club_ledger_entries_insert_admin on public.club_ledger_entries;
create policy club_ledger_entries_insert_admin on public.club_ledger_entries
  for insert to authenticated
  with check ((select private.is_club_admin(club_id)));

drop policy if exists club_ledger_entries_update_admin on public.club_ledger_entries;
create policy club_ledger_entries_update_admin on public.club_ledger_entries
  for update to authenticated
  using ((select private.is_club_admin(club_id)))
  with check ((select private.is_club_admin(club_id)));

drop policy if exists club_ledger_entries_delete_admin on public.club_ledger_entries;
create policy club_ledger_entries_delete_admin on public.club_ledger_entries
  for delete to authenticated
  using ((select private.is_club_admin(club_id)));

grant select, insert, update, delete on public.club_ledger_entries to authenticated;
grant usage, select on sequence public.club_ledger_entries_id_seq to authenticated;

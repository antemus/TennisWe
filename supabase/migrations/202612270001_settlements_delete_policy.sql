-- TennisWe Migration: Allow club admins and session creators to delete settlements (used when canceling sessions without paid items)
drop policy if exists settlements_delete_admin on public.settlements;
create policy settlements_delete_admin on public.settlements
  for delete to authenticated
  using (
    (select private.is_club_admin(club_id))
    or exists (
      select 1
      from public.sessions s
      where s.id = session_id
        and s.club_id = settlements.club_id
        and s.created_by = (select auth.uid())
        and (select private.is_club_member(s.club_id))
    )
  );

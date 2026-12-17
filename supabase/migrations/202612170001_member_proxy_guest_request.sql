-- TennisWe Migration: Allow active club members to submit proxy (invited friend) guest requests with user_id is null
-- Keeps self guest requests guarded by user_id = auth.uid() and trg_prevent_duplicate_guest_request.

drop policy if exists guest_requests_insert_public on public.guest_requests;
create policy guest_requests_insert_public on public.guest_requests
  for insert to authenticated
  with check (
    (
      user_id = (select auth.uid())
      and exists (
        select 1
        from public.sessions s
        join public.clubs c on c.id = s.club_id
        where s.id = guest_requests.session_id
          and s.club_id = guest_requests.club_id
          and s.status = 'open'
          and (c.is_public = true or coalesce(s.guest_recruit, false) = true)
      )
    )
    or (
      user_id is null
      and (select private.is_club_member(guest_requests.club_id))
      and exists (
        select 1
        from public.sessions s
        where s.id = guest_requests.session_id
          and s.club_id = guest_requests.club_id
          and s.status = 'open'
      )
    )
  );

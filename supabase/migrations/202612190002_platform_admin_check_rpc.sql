-- TennisWe Migration: Lightweight Platform Admin Check RPC
-- Allows the app to show /admin navigation links only to registered platform admins
-- without exposing public.platform_admins rows via RLS policies.

create or replace function public.is_platform_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.platform_admins pa
    where pa.user_id = (select auth.uid())
  );
$$;

revoke execute on function public.is_platform_admin() from public, anon;
grant execute on function public.is_platform_admin() to authenticated;

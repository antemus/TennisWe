-- TennisWe Migration: Club-level option to show member real names (depositor_name) to regular members
-- Admins always see member real names regardless of this flag.
alter table public.clubs
  add column if not exists show_real_name boolean not null default false;

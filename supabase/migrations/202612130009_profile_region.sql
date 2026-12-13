-- TennisWe Migration: Add member profile region for default guest-recruitment filtering
alter table public.profiles
  add column if not exists region text not null default '';

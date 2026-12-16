-- TennisWe Migration: Session Location Map Coordinates & Address
-- Non-destructive addition of optional map metadata columns on public.sessions

alter table public.sessions
  add column if not exists location_address text not null default '';

alter table public.sessions
  add column if not exists location_lat double precision;

alter table public.sessions
  add column if not exists location_lng double precision;

alter table public.sessions
  add column if not exists location_map_url text not null default '';

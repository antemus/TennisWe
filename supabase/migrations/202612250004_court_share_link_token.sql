-- TennisWe Migration: Store share_token on court_share_links so admins can re-copy active links
-- Expired or revoked links return null for share_token in list_court_share_links().

alter table public.court_share_links
  add column if not exists share_token text;

drop function if exists public.create_court_share_link(text, text, text, integer);

create or replace function public.create_court_share_link(
  p_token_hash text,
  p_token_prefix text,
  p_label text default '',
  p_expires_in_hours integer default 24,
  p_share_token text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_hours integer := greatest(1, least(720, coalesce(p_expires_in_hours, 24)));
  v_label text := left(trim(coalesce(p_label, '')), 80);
  v_prefix text := left(trim(coalesce(p_token_prefix, '')), 12);
  v_share_token text := nullif(left(trim(coalesce(p_share_token, '')), 128), '');
  v_row public.court_share_links%rowtype;
begin
  if v_uid is null or not (select private.is_platform_admin()) then
    raise exception 'Platform admin permission required';
  end if;

  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'Invalid token hash';
  end if;

  insert into public.court_share_links (
    token_hash,
    token_prefix,
    share_token,
    label,
    created_by,
    expires_at
  )
  values (
    p_token_hash,
    v_prefix,
    v_share_token,
    v_label,
    v_uid,
    now() + make_interval(hours => v_hours)
  )
  returning * into v_row;

  return jsonb_build_object(
    'id', v_row.id,
    'label', v_row.label,
    'token_prefix', v_row.token_prefix,
    'share_token', v_row.share_token,
    'expires_at', v_row.expires_at,
    'revoked_at', v_row.revoked_at,
    'use_count', v_row.use_count,
    'last_used_at', v_row.last_used_at,
    'created_at', v_row.created_at
  );
end;
$$;

revoke execute on function public.create_court_share_link(text, text, text, integer, text) from public, anon;
grant execute on function public.create_court_share_link(text, text, text, integer, text) to authenticated;

create or replace function public.list_court_share_links(
  p_limit integer default 50
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_limit integer := greatest(1, least(100, coalesce(p_limit, 50)));
  v_items jsonb := '[]'::jsonb;
begin
  if v_uid is null or not (select private.is_platform_admin()) then
    raise exception 'Platform admin permission required';
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', l.id,
        'label', l.label,
        'token_prefix', l.token_prefix,
        'share_token', case
          when l.revoked_at is null and l.expires_at > now() then l.share_token
          else null
        end,
        'expires_at', l.expires_at,
        'revoked_at', l.revoked_at,
        'use_count', l.use_count,
        'last_used_at', l.last_used_at,
        'created_at', l.created_at
      )
      order by l.created_at desc
    ),
    '[]'::jsonb
  )
  into v_items
  from (
    select *
    from public.court_share_links
    order by created_at desc
    limit v_limit
  ) l;

  return v_items;
end;
$$;

revoke execute on function public.list_court_share_links(integer) from public, anon;
grant execute on function public.list_court_share_links(integer) to authenticated;

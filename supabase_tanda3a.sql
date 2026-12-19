-- ======================================================================
--  STUDIO ECLIPSE · Tanda 3a (CORREGIDO)
--  Conectados por nombre + estadísticas. Pega TODO en Supabase → SQL Editor → RUN
--  (Si sale el aviso de RLS, pulsa "Run and enable RLS": es seguro.)
-- ======================================================================

-- ---- PRESENCIA: se recrea limpia con la columna "sid" -----------------
drop function if exists public.heartbeat(text);
drop function if exists public.heartbeat(text, text);
drop function if exists public.online_count();
drop function if exists public.online_list();
drop table if exists public.presence cascade;

create table public.presence (
  sid     text primary key,
  name    text,
  seen_at timestamptz not null default now()
);

create function public.heartbeat(sid text, name text)
returns void language sql security definer set search_path = public as $$
  insert into public.presence (sid, name, seen_at)
  values (sid, name, now())
  on conflict (sid) do update set name = excluded.name, seen_at = now();
$$;

create function public.online_count()
returns integer language sql security definer set search_path = public as $$
  select count(*)::int from public.presence
  where seen_at > now() - interval '90 seconds';
$$;

create function public.online_list()
returns setof text language sql security definer set search_path = public as $$
  select coalesce(name, 'Jugador') from public.presence
  where seen_at > now() - interval '90 seconds' and name is not null
  order by name;
$$;

-- ---- ESTADÍSTICAS DE JUEGO --------------------------------------------
create table if not exists public.player_stats (
  name          text primary key,
  times_played  bigint not null default 0,
  total_seconds bigint not null default 0,
  last_played   timestamptz
);

create or replace function public.inc_play(p_name text)
returns void language sql security definer set search_path = public as $$
  insert into public.player_stats (name, times_played, last_played)
  values (p_name, 1, now())
  on conflict (name) do update
    set times_played = public.player_stats.times_played + 1, last_played = now();
$$;

create or replace function public.add_playtime(p_name text, secs bigint)
returns void language sql security definer set search_path = public as $$
  insert into public.player_stats (name, total_seconds, last_played)
  values (p_name, secs, now())
  on conflict (name) do update
    set total_seconds = public.player_stats.total_seconds + secs, last_played = now();
$$;

create or replace function public.get_stats(p_name text)
returns json language sql security definer set search_path = public as $$
  select json_build_object(
    'times_played',  coalesce(s.times_played, 0),
    'total_seconds', coalesce(s.total_seconds, 0),
    'last_played',   s.last_played)
  from (select p_name as n) q
  left join public.player_stats s on s.name = q.n;
$$;

-- ---- PERMISOS (clave pública anon) ------------------------------------
grant execute on function public.heartbeat(text, text)     to anon;
grant execute on function public.online_count()            to anon;
grant execute on function public.online_list()             to anon;
grant execute on function public.inc_play(text)            to anon;
grant execute on function public.add_playtime(text,bigint) to anon;
grant execute on function public.get_stats(text)           to anon;

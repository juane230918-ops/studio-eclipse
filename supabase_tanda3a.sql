-- ======================================================================
--  STUDIO ECLIPSE · Tanda 3a
--  Conectados por nombre + estadísticas de perfil (horas jugadas)
--  Pega TODO esto en Supabase → SQL Editor → RUN
-- ======================================================================

-- 1) Presencia: añadir columna "name" a la tabla de conectados ----------
alter table if exists public.presence add column if not exists name text;

-- 2) heartbeat ahora recibe (sid, name). Borramos la versión antigua -----
drop function if exists public.heartbeat(text);

create or replace function public.heartbeat(sid text, name text)
returns void language sql security definer set search_path = public as $$
  insert into public.presence (sid, name, seen_at)
  values (sid, name, now())
  on conflict (sid) do update set name = excluded.name, seen_at = now();
$$;

-- 3) Lista de conectados por nombre (últimos 90 segundos) ----------------
create or replace function public.online_list()
returns setof text language sql security definer set search_path = public as $$
  select coalesce(name, 'Jugador')
  from public.presence
  where seen_at > now() - interval '90 seconds'
    and name is not null
  order by name;
$$;

-- 4) Tabla de estadísticas de juego -------------------------------------
create table if not exists public.player_stats (
  name          text primary key,
  times_played  bigint      not null default 0,
  total_seconds bigint      not null default 0,
  last_played   timestamptz
);

-- 5) Sumar 1 partida (al pulsar JUGAR) ----------------------------------
create or replace function public.inc_play(p_name text)
returns void language sql security definer set search_path = public as $$
  insert into public.player_stats (name, times_played, last_played)
  values (p_name, 1, now())
  on conflict (name) do update
    set times_played = public.player_stats.times_played + 1,
        last_played  = now();
$$;

-- 6) Sumar segundos jugados (al cerrar el juego) ------------------------
create or replace function public.add_playtime(p_name text, secs bigint)
returns void language sql security definer set search_path = public as $$
  insert into public.player_stats (name, total_seconds, last_played)
  values (p_name, secs, now())
  on conflict (name) do update
    set total_seconds = public.player_stats.total_seconds + secs,
        last_played   = now();
$$;

-- 7) Leer las estadísticas del jugador ----------------------------------
create or replace function public.get_stats(p_name text)
returns json language sql security definer set search_path = public as $$
  select json_build_object(
    'times_played',  coalesce(s.times_played, 0),
    'total_seconds', coalesce(s.total_seconds, 0),
    'last_played',   s.last_played
  )
  from (select p_name as n) q
  left join public.player_stats s on s.name = q.n;
$$;

-- 8) Permisos para la clave pública (anon) ------------------------------
grant execute on function public.heartbeat(text, text)    to anon;
grant execute on function public.online_list()            to anon;
grant execute on function public.inc_play(text)           to anon;
grant execute on function public.add_playtime(text,bigint) to anon;
grant execute on function public.get_stats(text)          to anon;

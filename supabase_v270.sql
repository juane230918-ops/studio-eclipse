-- STUDIO ECLIPSE 2.7.0 — presencia, partidas y horas con el login real de cada jugador.
-- Se puede ejecutar más de una vez. No borra nada y los launchers 2.6 siguen funcionando.
-- Es la primera parte; habrá una segunda cuando todos tengan la 2.7.

-- Qué versión del launcher usa cada cuenta (para saber cuándo se puede hacer el cierre).
create table if not exists public.launcher_visto (
  user_id uuid primary key references auth.users on delete cascade,
  version text not null default '',
  visto timestamptz not null default now()
);
alter table public.launcher_visto enable row level security;
revoke all on public.launcher_visto from anon, authenticated;

-- "Estoy conectado". El nombre sale de la cuenta, no lo dice el launcher.
create or replace function public.latido(p_sid text, p_public boolean, p_game text, p_version text)
returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); n text; v_sid text; v_game text := left(coalesce(p_game, ''), 32);
begin
  select username into n from public.profiles where id = me;
  if n is null then raise exception 'Inicia sesión para continuar.'; end if;
  v_sid := me::text || ':' || left(coalesce(p_sid, ''), 64); -- nadie puede pisar la sesión de otro
  insert into public.presence as p (sid, name, seen_at, pub, playing, game)
  values (v_sid, n, now(), coalesce(p_public, true), v_game <> '', v_game)
  on conflict (sid) do update set name = excluded.name, seen_at = now(), pub = excluded.pub, playing = excluded.playing, game = excluded.game;
  delete from public.presence where sid like me::text || ':%' and sid <> v_sid and seen_at < now() - interval '1 day';
  insert into public.launcher_visto as l (user_id, version, visto) values (me, left(coalesce(p_version, ''), 20), now())
  on conflict (user_id) do update set version = excluded.version, visto = now();
end $$;

-- Mis horas y partidas.
create or replace function public.mis_horas()
returns json language sql stable security definer set search_path = '' as $$
  select json_build_object('times_played', coalesce(max(s.times_played), 0), 'total_seconds', coalesce(max(s.total_seconds), 0), 'last_played', max(s.last_played))
  from public.profiles p join public.player_stats s on s.name = p.username where p.id = auth.uid();
$$;

-- Apunta lo jugado. No se puede sumar más tiempo del que ha pasado de verdad desde el último apunte.
create or replace function public.sumar_partida(p_secs bigint, p_veces bigint)
returns void language plpgsql security definer set search_path = '' as $$
declare n text; secs bigint := greatest(coalesce(p_secs, 0), 0); veces bigint := least(greatest(coalesce(p_veces, 0), 0), 200);
begin
  select username into n from public.profiles where id = auth.uid();
  if n is null then raise exception 'Inicia sesión para continuar.'; end if;
  insert into public.player_stats as s (name, times_played, total_seconds, last_played)
  values (n, veces, least(secs, 86400), now())
  on conflict (name) do update set
    times_played = s.times_played + veces,
    total_seconds = s.total_seconds + least(secs, extract(epoch from now() - coalesce(s.last_played, now() - interval '1 day'))::bigint + 300),
    last_played = now();
end $$;

revoke all on function public.latido(text, boolean, text, text), public.mis_horas(), public.sumar_partida(bigint, bigint) from public, anon;
grant execute on function public.latido(text, boolean, text, text), public.mis_horas(), public.sumar_partida(bigint, bigint) to authenticated;

-- Ya nadie las usa y enseñaban datos de todos los jugadores sin haber entrado.
revoke all on function public.all_stats(), public.user_count() from public, anon, authenticated;

-- El resto de funciones piden login de todas formas: sin entrar, ni siquiera se pueden llamar.
-- Quedan abiertas solo las que los launchers 2.6 llaman sin login.
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig, has_function_privilege('authenticated', p.oid, 'execute') as con_login
    from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.prokind = 'f'
      and has_function_privilege('anon', p.oid, 'execute')
      and not exists (select 1 from pg_depend d where d.objid = p.oid and d.classid = 'pg_proc'::regclass and d.deptype = 'e')
      and p.proname not in ('heartbeat', 'inc_play', 'add_playtime', 'get_stats', 'online_count', 'online_list', 'online_players', 'games_list', 'announcements_list')
  loop
    execute format('revoke execute on function %s from public, anon', f.sig);
    if f.con_login then execute format('grant execute on function %s to authenticated', f.sig); end if;
    execute format('grant execute on function %s to service_role', f.sig);
  end loop;
end $$;
-- La lista de conectados también debe funcionar con login.
grant execute on function public.online_count(), public.online_list(), public.online_players(), public.games_list(), public.announcements_list() to authenticated;

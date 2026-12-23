-- STUDIO ECLIPSE v2.9.0 · Sesiones de cooperativo, para cualquier juego.
-- Se puede ejecutar varias veces. Los launchers antiguos siguen funcionando igual.

-- Jugadores que caben en una partida: 0 = el juego no tiene cooperativo.
alter table public.games add column if not exists coop int not null default 0;
do $$ begin
  if not exists(select 1 from pg_constraint where conname = 'games_coop_ok') then
    alter table public.games add constraint games_coop_ok check (coop between 0 and 16);
  end if;
end $$;

-- Datos de conexión (Epic) de cada juego. Nadie lee la tabla directamente.
create table if not exists public.coop_datos (
  game  text primary key references public.games(slug) on delete cascade,
  datos jsonb not null
);
alter table public.coop_datos enable row level security;
revoke all on public.coop_datos from anon, authenticated;

create table if not exists public.sesiones (
  codigo  text primary key,
  host    uuid not null unique references public.profiles(id) on delete cascade,
  game    text not null references public.games(slug) on delete cascade,
  priv    boolean not null default false,
  version text not null default '',
  creada  timestamptz not null default now(),
  vista   timestamptz not null default now()
);
alter table public.sesiones enable row level security;
revoke all on public.sesiones from anon, authenticated;

create table if not exists public.sesion_jugadores (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  codigo  text not null references public.sesiones(codigo) on delete cascade,
  vista   timestamptz not null default now()
);
create index if not exists sesion_jugadores_codigo on public.sesion_jugadores(codigo);
alter table public.sesion_jugadores enable row level security;
revoke all on public.sesion_jugadores from anon, authenticated;

-- Los probadores también ven los juegos ocultos (editarlos sigue siendo solo del owner).
create or replace function public.games_list_admin()
returns json language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(g order by g.sort, g.created_at), '[]'::json) from public.games g
  where g.status <> 'hidden' or public.can_test(auth.uid());
$$;

-- ---------- piezas internas ----------
create or replace function public.coop_max(p_game text)
returns int language sql stable security definer set search_path = public as $$
  select coalesce((select g.coop from public.games g where g.slug = p_game and g.coop > 1 and (g.status = 'live' or public.can_test(auth.uid()))), 0);
$$;
create or replace function public.sesion_json(p_codigo text)
returns json language sql stable security definer set search_path = public as $$
  select json_build_object('codigo', s.codigo, 'game', s.game, 'max', g.coop, 'priv', s.priv, 'version', s.version, 'mine', s.host = auth.uid(),
    'host', p.username, 'avatar', p.avatar, 'n', (select count(*) from public.sesion_jugadores j where j.codigo = s.codigo and j.vista > now() - interval '2 minutes'),
    'con', (select coalesce(json_agg(q.username order by j.vista), '[]'::json) from public.sesion_jugadores j join public.profiles q on q.id = j.user_id
            where j.codigo = s.codigo and j.vista > now() - interval '2 minutes' and (j.user_id = auth.uid() or public.are_friends(auth.uid(), j.user_id))))
  from public.sesiones s join public.games g on g.slug = s.game join public.profiles p on p.id = s.host where s.codigo = p_codigo;
$$;

-- ---------- owner: activar el cooperativo de un juego ----------
create or replace function public.juego_coop(p_slug text, p_max int default null, p_datos json default null)
returns json language plpgsql security definer set search_path = public as $$
declare d jsonb := p_datos::jsonb; k text;
begin
  if not public.is_owner(auth.uid()) then raise exception 'Solo el owner puede editar los juegos'; end if;
  if not exists(select 1 from games where slug = p_slug) then raise exception 'Ese juego no existe'; end if;
  if p_max is not null then
    if p_max <> 0 and p_max not between 2 and 16 then raise exception 'El cooperativo es de 2 a 16 jugadores'; end if;
    update games set coop = p_max where slug = p_slug;
    if p_max = 0 then delete from sesiones where game = p_slug; end if;
  end if;
  if d is not null then
    foreach k in array array['product_id','sandbox_id','deployment_id','client_id','client_secret'] loop
      if coalesce(d->>k, '') !~ '^[A-Za-z0-9_+/=.-]{8,200}$' then raise exception 'Falta algún dato de Epic, o está mal copiado (%)', k; end if;
    end loop;
    insert into coop_datos(game, datos) values (p_slug, jsonb_build_object('product_id', d->>'product_id', 'sandbox_id', d->>'sandbox_id', 'deployment_id', d->>'deployment_id', 'client_id', d->>'client_id', 'client_secret', d->>'client_secret'))
    on conflict (game) do update set datos = excluded.datos;
  end if;
  return json_build_object('max', (select coop from games where slug = p_slug), 'datos', exists(select 1 from coop_datos where game = p_slug));
end; $$;

-- El launcher los pide al abrir una partida y se los pasa al juego.
create or replace function public.coop_datos_de(p_game text)
returns json language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null or coop_max(p_game) = 0 then raise exception 'Ese juego no tiene cooperativo'; end if;
  return (select datos::json from coop_datos where game = p_game);
end; $$;

-- ---------- sesiones ----------
create or replace function public.sesion_crear(p_game text, p_priv boolean default false, p_version text default '')
returns json language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); l constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; c text; i int;
begin
  if me is null then raise exception 'Inicia sesión'; end if;
  if coop_max(p_game) = 0 then raise exception 'Ese juego no tiene cooperativo'; end if;
  delete from sesiones where host = me or vista < now() - interval '10 minutes';
  delete from sesion_jugadores where user_id = me;
  for i in 1..20 loop
    select string_agg(substr(l, 1 + floor(random() * length(l))::int, 1), '') into c from generate_series(1, 6);
    insert into sesiones(codigo, host, game, priv, version) values (c, me, p_game, coalesce(p_priv, false), left(coalesce(p_version, ''), 40)) on conflict (codigo) do nothing;
    exit when found;
  end loop;
  insert into sesion_jugadores(user_id, codigo) values (me, c);
  return sesion_json(c);
end; $$;

create or replace function public.sesion_unirse(p_codigo text, p_version text default '')
returns json language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); s sesiones; m int; c text := upper(regexp_replace(coalesce(p_codigo, ''), '[^A-Za-z0-9]', '', 'g'));
begin
  if me is null then raise exception 'Inicia sesión'; end if;
  select * into s from sesiones where codigo = c and vista > now() - interval '2 minutes' for update;
  if s.codigo is null or exists(select 1 from blocks b where (b.user_id = s.host and b.target = me) or (b.user_id = me and b.target = s.host)) then
    raise exception 'No hay ninguna partida abierta con ese código'; end if;
  if s.host = me then raise exception 'Esa partida es la tuya'; end if;
  m := coop_max(s.game);
  if m = 0 then raise exception 'No hay ninguna partida abierta con ese código'; end if;
  -- Sin versión: el launcher solo pregunta de qué juego es, sin entrar todavía.
  if p_version = '' then return sesion_json(c); end if;
  if s.version <> '' and s.version <> p_version then raise exception 'Tenéis versiones distintas: la partida es de la v% y tú tienes la v%', s.version, left(p_version, 40); end if;
  if (select count(*) from sesion_jugadores where codigo = c and user_id <> me and vista > now() - interval '2 minutes') >= m then raise exception 'La partida está llena'; end if;
  delete from sesiones where host = me;
  insert into sesion_jugadores(user_id, codigo) values (me, c) on conflict (user_id) do update set codigo = excluded.codigo, vista = now();
  return sesion_json(c);
end; $$;

-- Cada poco, mientras se juega. Devuelve null si la partida ya no existe.
create or replace function public.sesion_latido(p_codigo text)
returns json language plpgsql security definer set search_path = public as $$
begin
  update sesion_jugadores set vista = now() where user_id = auth.uid() and codigo = p_codigo;
  if not found then return null; end if;
  update sesiones set vista = now() where codigo = p_codigo and host = auth.uid();
  return sesion_json(p_codigo);
end; $$;

create or replace function public.sesion_salir()
returns void language sql security definer set search_path = public as $$
  delete from public.sesiones where host = auth.uid();
  delete from public.sesion_jugadores where user_id = auth.uid();
$$;

-- Partidas a las que puedo entrar: las de mis amigos y a las que me han invitado por el chat.
create or replace function public.sesiones_lista()
returns json language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(public.sesion_json(s.codigo) order by s.creada desc), '[]'::json) from public.sesiones s
  where auth.uid() is not null and s.host <> auth.uid() and s.vista > now() - interval '2 minutes' and public.coop_max(s.game) > 0
    and not exists(select 1 from public.blocks b where (b.user_id = s.host and b.target = auth.uid()) or (b.user_id = auth.uid() and b.target = s.host))
    and ((not s.priv and public.are_friends(auth.uid(), s.host))
      or exists(select 1 from public.messages m where m.recipient = auth.uid() and m.sender = s.host and m.invite = s.game and m.created_at >= s.creada)
      or exists(select 1 from public.group_messages m join public.group_members y on y.group_id = m.group_id and y.user_id = auth.uid() where m.sender = s.host and m.invite = s.game and m.created_at >= s.creada));
$$;

do $$ declare f text; begin
  foreach f in array array['coop_max(text)','sesion_json(text)','games_list_admin()','juego_coop(text,int,json)','coop_datos_de(text)','sesion_crear(text,boolean,text)','sesion_unirse(text,text)','sesion_latido(text)','sesion_salir()','sesiones_lista()'] loop
    execute format('revoke execute on function public.%s from public, anon, authenticated', f);
    if f not in ('coop_max(text)','sesion_json(text)') then execute format('grant execute on function public.%s to authenticated', f); end if;
  end loop;
end $$;

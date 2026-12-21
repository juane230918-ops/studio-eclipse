-- ======================================================================
--  STUDIO ECLIPSE · v1.3.0
--  Grupos, invitaciones, tienda nueva, pase de batalla, logros de los juegos,
--  moderación con reportes y panel de administración.
--  Pega TODO en Supabase -> SQL Editor -> RUN. (Se puede ejecutar más de una vez.)
--  Incluye también lo de la v1.1.0 y la v1.2.0.
-- ======================================================================

-- ########## PARTE 1 · v1.1.0 ##########
-- ======================================================================
--  STUDIO ECLIPSE · v1.1.0
--  Biblioteca con varios juegos, imágenes/vídeos y noticias con foto.
--  Pega TODO en Supabase -> SQL Editor -> RUN. (Se puede ejecutar más de una vez.)
--  Incluye también las monedas de prueba de la v1.0.9.
-- ======================================================================

-- ---------- FICHAS DE LOS JUEGOS ----------
create table if not exists public.games (
  slug        text primary key check (slug ~ '^[a-z0-9][a-z0-9-]{0,30}[a-z0-9]$'),
  title       text not null,
  status      text not null default 'soon' check (status in ('live','soon','hidden')),
  genre       text not null default '',
  tagline     text not null default '',
  description text not null default '',
  cover       text not null default '',   -- portada vertical
  hero        text not null default '',   -- fondo grande (imagen o vídeo)
  trailer     text not null default '',   -- enlace de YouTube
  shots       jsonb not null default '[]',-- capturas
  sort        int  not null default 100,
  created_at  timestamptz not null default now()
);
alter table public.games enable row level security;

insert into public.games(slug, title, status, genre, tagline, sort) values
  ('eclipse', 'ECLIPSE', 'live', 'Fantasía oscura',
   'Adéntrate en un mundo de fantasía oscura. Tu aventura comienza aquí.', 0)
on conflict (slug) do nothing;

-- Lista pública (sin los ocultos).
create or replace function public.games_list()
returns json language sql security definer set search_path = public stable as $$
  select coalesce(json_agg(g order by g.sort, g.created_at), '[]'::json) from public.games g where g.status <> 'hidden';
$$;
-- Lista completa, solo para el owner (a los demás les llega la pública).
create or replace function public.games_list_admin()
returns json language sql security definer set search_path = public stable as $$
  select coalesce(json_agg(g order by g.sort, g.created_at), '[]'::json) from public.games g
  where g.status <> 'hidden' or public.is_owner(auth.uid());
$$;

create or replace function public.safe_url(u text)
returns text language sql immutable as $$
  select case when length(u) <= 500 and u ~ '^https://[^\s"''<>\\]+$' then u else '' end;
$$;

-- Crear o editar un juego. Solo el owner.
create or replace function public.game_save(p json)
returns void language plpgsql security definer set search_path = public as $$
declare s text := lower(trim(p->>'slug')); shots_ok jsonb;
begin
  if not public.is_owner(auth.uid()) then raise exception 'Solo el owner puede editar los juegos'; end if;
  if s is null or s !~ '^[a-z0-9][a-z0-9-]{0,30}[a-z0-9]$' then raise exception 'Identificador de juego no válido'; end if;
  if length(trim(coalesce(p->>'title',''))) = 0 then raise exception 'El juego necesita un nombre'; end if;
  select coalesce(jsonb_agg(u), '[]'::jsonb) into shots_ok from (
    select public.safe_url(value) u from json_array_elements_text(coalesce(p->'shots', '[]'::json)) limit 12
  ) q where u <> '';
  insert into public.games as g (slug, title, status, genre, tagline, description, cover, hero, trailer, shots, sort)
  values (s, left(trim(p->>'title'), 60), coalesce(nullif(p->>'status',''), 'soon'), left(coalesce(p->>'genre',''), 40),
          left(coalesce(p->>'tagline',''), 200), left(coalesce(p->>'description',''), 4000),
          public.safe_url(coalesce(p->>'cover','')), public.safe_url(coalesce(p->>'hero','')),
          public.safe_url(coalesce(p->>'trailer','')), shots_ok, coalesce((p->>'sort')::int, 100))
  on conflict (slug) do update set
    title = excluded.title, status = excluded.status, genre = excluded.genre, tagline = excluded.tagline,
    description = excluded.description, cover = excluded.cover, hero = excluded.hero,
    trailer = excluded.trailer, shots = excluded.shots, sort = excluded.sort;
end; $$;

create or replace function public.game_delete(p_slug text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_owner(auth.uid()) then raise exception 'Solo el owner puede borrar juegos'; end if;
  if p_slug = 'eclipse' then raise exception 'ECLIPSE no se puede borrar'; end if;
  delete from public.games where slug = p_slug;
end; $$;

grant execute on function public.games_list()        to anon, authenticated;
grant execute on function public.games_list_admin()  to authenticated;
grant execute on function public.game_save(json)     to authenticated;
grant execute on function public.game_delete(text)   to authenticated;

-- ---------- NOTICIAS CON IMAGEN ----------
alter table public.announcements add column if not exists image text not null default '';

drop function if exists public.announcements_list();
create function public.announcements_list()
returns table(id bigint, title text, body text, created_at timestamptz, image text)
language sql security definer set search_path = public as $$
  select id, title, body, created_at, image from public.announcements order by id desc limit 50;
$$;
grant execute on function public.announcements_list() to anon, authenticated;

-- El parámetro de imagen es opcional: los launchers antiguos siguen funcionando.
drop function if exists public.post_announcement(text, text);
create or replace function public.post_announcement(p_title text, p_body text, p_image text default '')
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.can_news(auth.uid()) then raise exception 'No tienes permiso para publicar noticias'; end if;
  if length(trim(coalesce(p_title,''))) = 0 then raise exception 'La noticia necesita un título'; end if;
  insert into public.announcements(title, body, author, image)
  values (left(p_title,120), left(coalesce(p_body,''),4000), auth.uid(), public.safe_url(coalesce(p_image,'')));
end; $$;
grant execute on function public.post_announcement(text,text,text) to authenticated;

drop function if exists public.edit_announcement(bigint, text, text);
create or replace function public.edit_announcement(p_id bigint, p_title text, p_body text, p_image text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.can_news(auth.uid()) then raise exception 'Sin permiso'; end if;
  if length(trim(coalesce(p_title,''))) = 0 then raise exception 'La noticia necesita un título'; end if;
  update public.announcements set title = left(p_title,120), body = left(coalesce(p_body,''),4000),
    image = case when p_image is null then image else public.safe_url(p_image) end
  where id = p_id;
end; $$;
grant execute on function public.edit_announcement(bigint,text,text,text) to authenticated;

-- ---------- ALMACÉN DE IMÁGENES Y VÍDEOS ----------
-- Cualquiera puede VER los archivos; solo subes tú (o quien pueda publicar noticias).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('media', 'media', true, 20971520,
        array['image/png','image/jpeg','image/webp','image/gif','video/mp4','video/webm'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "studio media upload" on storage.objects;
create policy "studio media upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'media' and public.can_news(auth.uid()));

-- ---------- MONEDAS DE PRUEBA (v1.0.9) ----------
create or replace function public.grant_coins(p_username text, p_amount int)
returns json language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); tgt uuid; bal int;
begin
  if not public.is_owner(me) then raise exception 'Solo el owner puede dar monedas'; end if;
  if coalesce(trim(p_username), '') = '' then
    tgt := me;
  else
    select id into tgt from public.profiles where lower(username) = lower(p_username);
  end if;
  if tgt is null then return json_build_object('ok', false, 'reason', 'nouser'); end if;
  insert into public.user_progress(user_id, coins) values (tgt, greatest(p_amount, 0))
    on conflict (user_id) do update set coins = greatest(public.user_progress.coins + p_amount, 0);
  select coins into bal from public.user_progress where user_id = tgt;
  return json_build_object('ok', true, 'coins', bal);
end; $$;
grant execute on function public.grant_coins(text, int) to authenticated;

-- Avisa a la API de que hay funciones nuevas.
notify pgrst, 'reload schema';

-- ########## PARTE 2 · v1.2.0 ##########
-- ---------- DATOS NUEVOS ----------
alter table public.profiles add column if not exists bio       text not null default '';
alter table public.profiles add column if not exists avatar    text not null default '';
alter table public.profiles add column if not exists fav_game  text not null default '';
alter table public.profiles add column if not exists is_public boolean not null default true;
alter table public.presence add column if not exists game text not null default '';

create table if not exists public.game_time (
  user_id uuid not null references auth.users(id) on delete cascade,
  game text not null,
  seconds bigint not null default 0,
  last_played timestamptz,
  primary key (user_id, game)
);
alter table public.game_time enable row level security;

-- ---------- PRESENCIA CON EL JUEGO ----------
create or replace function public.heartbeat(sid text, name text, is_public boolean, playing boolean, game text)
returns void language sql security definer set search_path = public as $$
  insert into public.presence (sid, name, seen_at, pub, playing, game)
  values (sid, name, now(), coalesce(is_public, true), coalesce(playing, false), left(coalesce(game,''), 32))
  on conflict (sid) do update set name = excluded.name, seen_at = now(), pub = excluded.pub,
    playing = excluded.playing, game = excluded.game;
$$;
grant execute on function public.heartbeat(text, text, boolean, boolean, text) to anon, authenticated;

-- Lo que se puede contar de un jugador según su nombre. Solo si aparece como público.
create or replace function public.presence_of(uname text)
returns table(online boolean, playing boolean, game text, last_seen timestamptz)
language sql security definer set search_path = public stable as $$
  select coalesce(bool_or(p.seen_at > now() - interval '90 seconds'), false),
         coalesce(bool_or(p.playing and p.seen_at > now() - interval '90 seconds'), false),
         coalesce(max(g.title) filter (where p.playing and p.seen_at > now() - interval '90 seconds'), ''),
         max(p.seen_at)
  from public.presence p
  left join public.games g on g.slug = p.game and g.status <> 'hidden'
  where lower(p.name) = lower(uname) and p.pub;
$$;
revoke execute on function public.presence_of(text) from public, anon, authenticated;

create or replace function public.frame_of_user(uid uuid)
returns text language sql security definer set search_path = public stable as $$
  select cd.value from public.user_progress up join public.cosmetic_defs cd on cd.code = up.avatar_frame
  where up.user_id = uid limit 1;
$$;

-- ---------- LISTA DE AMIGOS ----------
create or replace function public.friends_list()
returns json language sql security definer set search_path = public stable as $$
  select coalesce(json_agg(r order by r.username), '[]'::json) from (
    select f.id as friendship_id, p.id as other_id, p.username, f.status,
           (f.addressee = auth.uid() and f.status = 'pending') as incoming,
           p.avatar, public.color_of_user(p.id) as color, public.frame_of_user(p.id) as frame,
           -- Quien aún no ha aceptado no ve si estás conectado.
           (f.status = 'accepted' and s.online) as online, (f.status = 'accepted' and s.playing) as playing,
           case when f.status = 'accepted' then s.game else '' end as game,
           case when f.status = 'accepted' then s.last_seen end as last_seen
    from public.friendships f
    join public.profiles p on p.id = case when f.requester = auth.uid() then f.addressee else f.requester end
    cross join lateral public.presence_of(p.username) s
    where auth.uid() in (f.requester, f.addressee)
  ) r;
$$;
grant execute on function public.friends_list() to authenticated;

-- Buscar jugadores por el principio del nombre (solo perfiles públicos).
create or replace function public.search_players(p_q text)
returns json language sql security definer set search_path = public stable as $$
  select coalesce(json_agg(r), '[]'::json) from (
    select username, avatar, public.color_of_user(id) as color, public.frame_of_user(id) as frame
    from public.profiles
    where auth.uid() is not null and id <> auth.uid() and is_public
      and length(trim(p_q)) >= 2 and starts_with(lower(username), lower(trim(p_q)))
    order by length(username), username limit 8
  ) r;
$$;
grant execute on function public.search_players(text) to authenticated;

-- ---------- PERFIL DE UN JUGADOR ----------
create or replace function public.player_profile(p_username text)
returns json language plpgsql security definer set search_path = public stable as $$
declare me uuid := auth.uid(); p public.profiles; f public.friendships; rel text; see boolean; base jsonb; s record; st jsonb;
begin
  if me is null then raise exception 'No autenticado'; end if;
  select * into p from public.profiles where lower(username) = lower(trim(p_username));
  if p.id is null then return json_build_object('missing', true); end if;
  select * into f from public.friendships where (requester = me and addressee = p.id) or (requester = p.id and addressee = me)
    order by status limit 1;
  rel := case when p.id = me then 'me' when f.id is null then 'none' when f.status = 'accepted' then 'friend'
              when f.addressee = me then 'in' else 'out' end;
  see := p.is_public or rel in ('me','friend') or public.is_staff(me);
  base := jsonb_build_object('id', p.id, 'username', p.username, 'avatar', p.avatar, 'relation', rel,
    'friendship_id', f.id, 'color', public.color_of_user(p.id), 'frame', public.frame_of_user(p.id),
    'is_public', p.is_public, 'visible', see);
  if not see then return base::json; end if;
  select * into s from public.presence_of(p.username);
  select public.get_stats(p.username)::jsonb into st;
  return (base || jsonb_build_object(
    'bio', p.bio, 'fav_game', p.fav_game,
    'since', (select created_at from auth.users where id = p.id),
    'online', s.online, 'playing', s.playing, 'game', s.game, 'last_seen', s.last_seen,
    'total_seconds', coalesce((st->>'total_seconds')::bigint, 0), 'times_played', coalesce((st->>'times_played')::bigint, 0),
    'achievements', coalesce((select jsonb_agg(code) from public.user_achievements where user_id = p.id), '[]'::jsonb),
    'games', coalesce((select jsonb_agg(jsonb_build_object('game', t.game, 'seconds', t.seconds, 'last_played', t.last_played) order by t.last_played desc nulls last)
      from public.game_time t join public.games g on g.slug = t.game and g.status <> 'hidden' where t.user_id = p.id), '[]'::jsonb),
    'friends', coalesce((select jsonb_agg(jsonb_build_object('username', q.username, 'avatar', q.avatar)) from (
      select o.username, o.avatar from public.friendships x
      join public.profiles o on o.id = case when x.requester = p.id then x.addressee else x.requester end
      where x.status = 'accepted' and p.id in (x.requester, x.addressee) and o.is_public order by o.username limit 24) q), '[]'::jsonb)
  ))::json;
end; $$;
grant execute on function public.player_profile(text) to authenticated;

-- Guardar mi perfil. Solo se cambia lo que se envía.
create or replace function public.save_profile(p json)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); av text := p->>'avatar';
begin
  if me is null then raise exception 'No autenticado'; end if;
  -- La foto tiene que ser una subida por uno mismo.
  if av <> '' and (public.safe_url(av) = '' or position('/storage/v1/object/public/avatars/' || me || '/' in av) = 0) then
    raise exception 'Foto no válida';
  end if;
  update public.profiles set
    bio       = left(coalesce(p->>'bio', bio), 300),
    fav_game  = left(coalesce(p->>'fav_game', fav_game), 32),
    avatar    = coalesce(av, avatar),
    is_public = coalesce((p->>'is_public')::boolean, is_public)
  where id = me;
end; $$;
grant execute on function public.save_profile(json) to authenticated;

-- Moderación: quitar foto y descripción de un perfil inapropiado.
create or replace function public.mod_clear_profile(p_username text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.can_moderate(auth.uid()) then raise exception 'Sin permiso'; end if;
  update public.profiles set avatar = '', bio = '' where lower(username) = lower(p_username);
end; $$;
grant execute on function public.mod_clear_profile(text) to authenticated;

-- Horas por juego: se queda con el dato mayor y devuelve lo guardado en la cuenta.
create or replace function public.sync_game_time(p json)
returns json language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'No autenticado'; end if;
  insert into public.game_time as t (user_id, game, seconds, last_played)
  select me, g.slug, least(greatest((e.value->>'seconds')::bigint, 0), 360000000),
         case when (e.value->>'last_played')::bigint > 0 then least(to_timestamp((e.value->>'last_played')::bigint), now()) end
  from json_each(p) e join public.games g on g.slug = e.key
  on conflict (user_id, game) do update set seconds = greatest(t.seconds, excluded.seconds),
    last_played = greatest(t.last_played, excluded.last_played);
  return coalesce((select json_object_agg(game, json_build_object('seconds', seconds,
    'last_played', coalesce(extract(epoch from last_played)::bigint, 0))) from public.game_time where user_id = me), '{}'::json);
end; $$;
grant execute on function public.sync_game_time(json) to authenticated;

-- ---------- CONECTADOS Y CHAT GLOBAL CON FOTO ----------
create or replace function public.online_players()
returns json language sql security definer set search_path = public stable as $$
  select coalesce(json_agg(json_build_object('name', q.shown, 'hidden', not q.pub, 'playing', q.playing, 'game', q.game,
      'avatar', case when q.shown is not null then q.avatar else '' end,
      'color', case when q.shown is not null then public.color_of_user(q.id) end,
      'frame', case when q.shown is not null then public.frame_of_user(q.id) end) order by q.pub desc, q.playing desc, q.shown), '[]'::json)
  from (
    select distinct on (lower(coalesce(pr.name,''))) pr.pub, pr.playing, coalesce(g.title,'') as game, p.id, coalesce(p.avatar,'') as avatar,
      case when pr.pub or public.is_staff(auth.uid()) then coalesce(pr.name, 'Jugador') end as shown
    from public.presence pr
    left join public.profiles p on lower(p.username) = lower(pr.name)
    left join public.games g on g.slug = pr.game and pr.playing and g.status <> 'hidden'
    where pr.seen_at > now() - interval '90 seconds'
    order by lower(coalesce(pr.name,'')), pr.seen_at desc
  ) q;
$$;
grant execute on function public.online_players() to anon, authenticated;

create or replace function public.community_feed()
returns json language sql security definer set search_path = public stable as $$
  select coalesce(json_agg(r order by r.id desc), '[]'::json) from (
    select m.id, p.username, m.sender = auth.uid() as mine, case when m.deleted then '' else m.body end as body, m.deleted, m.created_at,
           p.avatar, public.color_of_user(p.id) as color, public.frame_of_user(p.id) as frame
    from public.community_messages m join public.profiles p on p.id = m.sender
    where auth.uid() is not null order by m.id desc limit 100
  ) r;
$$;
grant execute on function public.community_feed() to authenticated;

-- ---------- FOTOS DE PERFIL ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 524288, array['image/png','image/jpeg','image/webp'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;
-- Cada jugador solo puede subir a su propia carpeta.
drop policy if exists "studio avatar upload" on storage.objects;
create policy "studio avatar upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and split_part(name, '/', 1) = auth.uid()::text);

notify pgrst, 'reload schema';

-- ########## PARTE 3 · v1.3.0 ##########
-- ---------- UN NOMBRE, UNA CUENTA ----------
-- Había cuentas con el mismo nombre ("ADMIN" y "Admin") o sin ficha, y el launcher abría el perfil de la otra.
create or replace function public.free_username(p_name text, p_id uuid)
returns text language plpgsql security definer set search_path = public stable as $$
declare b text := coalesce(nullif(trim(p_name), ''), 'jugador'); c text := b; i int := 1;
begin
  while exists (select 1 from public.profiles where lower(username) = lower(c) and id <> p_id) loop
    i := i + 1; c := left(b, 16) || '_' || i;
  end loop;
  return c;
end; $$;
revoke execute on function public.free_username(text, uuid) from public, anon, authenticated;

do $$ declare r record; begin
  -- Si dos cuentas comparten nombre, lo conserva la del owner y, si no, la más antigua.
  for r in select q.id, q.username from (
      select p.id, p.username, row_number() over (partition by lower(p.username)
        order by (o.user_id is not null) desc, u.created_at, p.id) as n
      from public.profiles p join auth.users u on u.id = p.id left join public.owners o on o.user_id = p.id) q
    where q.n > 1 loop
    update public.profiles set username = public.free_username(r.username, r.id) where id = r.id;
  end loop;
  -- Cuentas que se quedaron sin ficha.
  for r in select u.id, coalesce(u.raw_user_meta_data->>'username', split_part(u.email, '@', 1)) as name
    from auth.users u where not exists (select 1 from public.profiles p where p.id = u.id) order by u.created_at loop
    insert into public.profiles(id, username) values (r.id, public.free_username(r.name, r.id));
  end loop;
end $$;
create unique index if not exists profiles_username_lower on public.profiles (lower(username));

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles(id, username)
  values (new.id, public.free_username(coalesce(new.raw_user_meta_data->>'username', split_part(new.email, '@', 1)), new.id))
  on conflict (id) do nothing;
  return new;
end; $$;

-- Mi perfil, buscado por mi cuenta y nunca por el nombre.
create or replace function public.my_profile()
returns json language sql security definer set search_path = public stable as $$
  select public.player_profile((select username from public.profiles where id = auth.uid()));
$$;

-- ---------- COSMÉTICOS NUEVOS: fondos de perfil y títulos ----------
alter table public.cosmetic_defs add column if not exists exclusive boolean not null default false; -- solo en el pase
alter table public.user_progress add column if not exists banner text;
alter table public.user_progress add column if not exists title  text;

insert into public.cosmetic_defs(code, kind, price, value, exclusive) values
  ('nc_ice',      'name_color',   250, '#a8e6f0', false),
  ('nc_rose',     'name_color',   250, '#f09ac0', false),
  ('nc_solar',    'name_color',   900, 'solar',   false),
  ('nc_totality', 'name_color',     0, 'totality', true),
  ('af_silver',   'avatar_frame', 250, 'silver',  false),
  ('af_thorn',    'avatar_frame', 600, 'thorn',   false),
  ('af_corona',   'avatar_frame',   0, 'corona',  true),
  ('af_orbit',    'avatar_frame', 850, 'orbit',   false),
  ('bn_dusk',     'banner',       300, 'dusk',    false),
  ('bn_tide',     'banner',       300, 'tide',    false),
  ('bn_ember',    'banner',       450, 'ember',   false),
  ('bn_aurora',   'banner',       700, 'aurora',  false),
  ('bn_void',     'banner',       700, 'void',    false),
  ('bn_totality', 'banner',         0, 'totality', true),
  ('tt_wanderer', 'title',        150, 'wanderer', false),
  ('tt_hunter',   'title',        250, 'hunter',  false),
  ('tt_nightborn','title',        250, 'nightborn', false),
  ('tt_legend',   'title',       1200, 'legend',  false),
  ('tt_herald',   'title',          0, 'herald',  true),
  ('tt_eclipsed', 'title',          0, 'eclipsed', true)
on conflict (code) do update set kind = excluded.kind, price = excluded.price, value = excluded.value, exclusive = excluded.exclusive;

insert into public.achievement_defs(code, coins) values
  ('ach_play20h', 500), ('ach_friends5', 150), ('ach_group', 50), ('ach_collector', 150), ('ach_pass10', 200)
on conflict (code) do update set coins = excluded.coins;

-- Suma (o resta) monedas y devuelve el saldo.
create or replace function public.add_coins(uid uuid, n int)
returns int language sql security definer set search_path = public as $$
  insert into public.user_progress(user_id, coins) values (uid, greatest(n, 0))
  on conflict (user_id) do update set coins = greatest(public.user_progress.coins + n, 0) returning coins;
$$;
revoke execute on function public.add_coins(uuid, int) from public, anon, authenticated;

create or replace function public.my_progress()
returns json language sql security definer set search_path = public stable as $$
  select json_build_object('coins', coalesce(p.coins, 0), 'name_color', p.name_color, 'avatar_frame', p.avatar_frame,
    'banner', p.banner, 'title', p.title,
    'achievements', coalesce((select json_agg(code) from public.user_achievements where user_id = auth.uid()), '[]'::json),
    'cosmetics',    coalesce((select json_agg(code) from public.user_cosmetics where user_id = auth.uid()), '[]'::json))
  from (select 1) x left join public.user_progress p on p.user_id = auth.uid();
$$;

-- ---------- TIENDA ----------
create or replace function public.deal_of_day()
returns text language sql security definer set search_path = public stable as $$
  select code from public.cosmetic_defs where not exclusive order by md5(code || current_date::text) limit 1;
$$;
create or replace function public.price_of(p_code text)
returns int language sql security definer set search_path = public stable as $$
  select case when code = public.deal_of_day() then (price * 7 / 10) else price end from public.cosmetic_defs where code = p_code;
$$;
create or replace function public.shop_state()
returns json language sql security definer set search_path = public stable as $$
  select json_build_object('deal', public.deal_of_day(), 'ends', (current_date + 1)::timestamp at time zone current_setting('TimeZone'),
    'items', (select json_object_agg(code, json_build_object('kind', kind, 'price', price, 'now', public.price_of(code), 'value', value, 'exclusive', exclusive)) from public.cosmetic_defs));
$$;
grant execute on function public.shop_state() to authenticated;

create or replace function public.buy_cosmetic(p_code text)
returns json language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); cost int; bal int;
begin
  if me is null then raise exception 'No autenticado'; end if;
  if not exists(select 1 from public.cosmetic_defs where code = p_code and not exclusive) then return json_build_object('ok', false, 'reason', 'bad'); end if;
  cost := public.price_of(p_code);
  perform public.add_coins(me, 0);
  -- Bloquea el saldo: dos compras a la vez no pueden gastar las mismas monedas.
  select coins into bal from public.user_progress where user_id = me for update;
  if exists(select 1 from public.user_cosmetics where user_id = me and code = p_code) then return json_build_object('ok', false, 'reason', 'owned'); end if;
  if bal < cost then return json_build_object('ok', false, 'reason', 'coins', 'coins_bal', bal); end if;
  insert into public.user_cosmetics(user_id, code) values (me, p_code);
  return json_build_object('ok', true, 'coins', public.add_coins(me, -cost));
end; $$;

create or replace function public.equip_cosmetic(p_kind text, p_code text)
returns json language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); v text := nullif(p_code, '');
begin
  if me is null then raise exception 'No autenticado'; end if;
  if v is not null and not exists(select 1 from public.cosmetic_defs where code = v and kind = p_kind) then return json_build_object('ok', false, 'reason', 'bad'); end if;
  if v is not null and not exists(select 1 from public.user_cosmetics where user_id = me and code = v) then return json_build_object('ok', false, 'reason', 'owned'); end if;
  perform public.add_coins(me, 0);
  update public.user_progress set
    name_color   = case when p_kind = 'name_color'   then v else name_color end,
    avatar_frame = case when p_kind = 'avatar_frame' then v else avatar_frame end,
    banner       = case when p_kind = 'banner'       then v else banner end,
    title        = case when p_kind = 'title'        then v else title end
  where user_id = me;
  return json_build_object('ok', p_kind in ('name_color', 'avatar_frame', 'banner', 'title'));
end; $$;

create or replace function public.style_of(uid uuid, p_kind text)
returns text language sql security definer set search_path = public stable as $$
  select cd.value from public.user_progress up
  join public.cosmetic_defs cd on cd.code = case p_kind when 'banner' then up.banner when 'title' then up.title end
  where up.user_id = uid;
$$;

-- ---------- GRUPOS ----------
create table if not exists public.groups (
  id bigint generated always as identity primary key,
  name text not null,
  owner uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
create table if not exists public.group_members (
  group_id bigint not null references public.groups(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  joined_at timestamptz not null default now(),
  read_id bigint not null default 0,
  primary key (group_id, user_id)
);
create table if not exists public.group_messages (
  id bigint generated always as identity primary key,
  group_id bigint not null references public.groups(id) on delete cascade,
  sender uuid not null references auth.users(id) on delete cascade,
  body text not null,
  invite text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists group_messages_by_group on public.group_messages(group_id, id);
alter table public.groups enable row level security;
alter table public.group_members enable row level security;
alter table public.group_messages enable row level security;
alter table public.messages add column if not exists invite text not null default '';

create or replace function public.in_group(gid bigint)
returns boolean language sql security definer set search_path = public stable as $$
  select exists(select 1 from public.group_members where group_id = gid and user_id = auth.uid());
$$;

create or replace function public.groups_list()
returns json language sql security definer set search_path = public stable as $$
  select coalesce(json_agg(json_build_object('id', g.id, 'name', g.name, 'mine', g.owner = auth.uid(),
    'members', (select json_agg(json_build_object('id', p.id, 'username', p.username, 'avatar', p.avatar, 'owner', p.id = g.owner,
        'online', s.online, 'playing', s.playing, 'game', s.game) order by p.username)
      from public.group_members x join public.profiles p on p.id = x.user_id cross join lateral public.presence_of(p.username) s where x.group_id = g.id)
  ) order by g.name), '[]'::json)
  from public.groups g join public.group_members m on m.group_id = g.id and m.user_id = auth.uid();
$$;

create or replace function public.group_add(p_group bigint, p_user uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.in_group(p_group) then raise exception 'No estás en ese grupo'; end if;
  if not public.are_friends(auth.uid(), p_user) then raise exception 'Solo puedes añadir a tus amigos'; end if;
  perform 1 from public.groups where id = p_group for update;
  if (select count(*) from public.group_members where group_id = p_group) >= 20 then raise exception 'El grupo está lleno (20 personas)'; end if;
  insert into public.group_members(group_id, user_id, read_id)
  values (p_group, p_user, coalesce((select max(id) from public.group_messages where group_id = p_group), 0)) on conflict do nothing;
end; $$;

create or replace function public.group_create(p_name text, p_users uuid[])
returns bigint language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); gid bigint; u uuid;
begin
  if me is null then raise exception 'No autenticado'; end if;
  if length(trim(coalesce(p_name, ''))) < 2 then raise exception 'Ponle un nombre al grupo'; end if;
  if (select count(*) from public.groups where owner = me) >= 20 then raise exception 'Ya tienes 20 grupos'; end if;
  insert into public.groups(name, owner) values (left(trim(p_name), 40), me) returning id into gid;
  insert into public.group_members(group_id, user_id) values (gid, me);
  foreach u in array coalesce(p_users, '{}') loop perform public.group_add(gid, u); end loop;
  return gid;
end; $$;

create or replace function public.group_rename(p_group bigint, p_name text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if length(trim(coalesce(p_name, ''))) < 2 then raise exception 'Ponle un nombre al grupo'; end if;
  update public.groups set name = left(trim(p_name), 40) where id = p_group and owner = auth.uid();
  if not found then raise exception 'Solo quien creó el grupo puede cambiarlo'; end if;
end; $$;

-- Salir del grupo, o sacar a alguien si el grupo es tuyo.
create or replace function public.group_leave(p_group bigint, p_user uuid default null)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); tgt uuid := coalesce(p_user, auth.uid()); g public.groups;
begin
  select * into g from public.groups where id = p_group for update;
  if g.id is null or not public.in_group(p_group) then raise exception 'No estás en ese grupo'; end if;
  if tgt <> me and g.owner <> me then raise exception 'Solo quien creó el grupo puede sacar a alguien'; end if;
  delete from public.group_members where group_id = p_group and user_id = tgt;
  if not exists(select 1 from public.group_members where group_id = p_group) then delete from public.groups where id = p_group;
  elsif tgt = g.owner then
    update public.groups set owner = (select user_id from public.group_members where group_id = p_group order by joined_at, user_id limit 1) where id = p_group;
  end if;
end; $$;

create or replace function public.group_send(p_group bigint, p_body text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.in_group(p_group) then raise exception 'No estás en ese grupo'; end if;
  if length(trim(coalesce(p_body, ''))) = 0 then return; end if;
  insert into public.group_messages(group_id, sender, body) values (p_group, auth.uid(), left(p_body, 2000));
end; $$;

-- Leer la conversación la marca como leída.
create or replace function public.group_feed(p_group bigint)
returns json language plpgsql security definer set search_path = public as $$
begin
  if not public.in_group(p_group) then raise exception 'No estás en ese grupo'; end if;
  update public.group_members set read_id = greatest(read_id, coalesce((select max(id) from public.group_messages where group_id = p_group), 0))
    where group_id = p_group and user_id = auth.uid();
  return (select coalesce(json_agg(r order by r.id desc), '[]'::json) from (
    select m.id, p.username, m.sender = auth.uid() as mine, m.body, m.invite, m.created_at, p.avatar,
           public.color_of_user(p.id) as color, public.frame_of_user(p.id) as frame
    from public.group_messages m join public.profiles p on p.id = m.sender where m.group_id = p_group order by m.id desc limit 100) r);
end; $$;

create or replace function public.dm_feed(p_with uuid)
returns json language sql security definer set search_path = public stable as $$
  select coalesce(json_agg(r order by r.id desc), '[]'::json) from (
    select id, sender = auth.uid() as mine, body, invite, created_at from public.messages
    where (sender = auth.uid() and recipient = p_with) or (sender = p_with and recipient = auth.uid()) order by id desc limit 100) r;
$$;

-- Invitar a jugar: a un amigo o a un grupo. Como mucho una cada 30 segundos al mismo sitio.
create or replace function public.send_invite(p_to uuid, p_group bigint, p_game text)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); t text;
begin
  select title into t from public.games where slug = p_game and status = 'live';
  if t is null then raise exception 'Ese juego no está disponible'; end if;
  if p_group is not null then
    if not public.in_group(p_group) then raise exception 'No estás en ese grupo'; end if;
    if exists(select 1 from public.group_messages where group_id = p_group and sender = me and invite <> '' and created_at > now() - interval '30 seconds') then raise exception 'Espera un momento antes de volver a invitar'; end if;
    insert into public.group_messages(group_id, sender, body, invite) values (p_group, me, 'Te invito a jugar a ' || t, p_game);
  else
    if me is null or not public.are_friends(me, p_to) then raise exception 'Solo puedes invitar a tus amigos'; end if;
    if exists(select 1 from public.messages where sender = me and recipient = p_to and invite <> '' and created_at > now() - interval '30 seconds') then raise exception 'Espera un momento antes de volver a invitar'; end if;
    insert into public.messages(sender, recipient, body, invite) values (me, p_to, 'Te invito a jugar a ' || t, p_game);
  end if;
end; $$;

-- Todo lo que hay sin leer. "invite" = juego de una invitación de los últimos 10 minutos.
create or replace function public.inbox()
returns json language sql security definer set search_path = public stable as $$
  select json_build_object(
    'dms', coalesce((select json_agg(json_build_object('id', q.sender, 'username', p.username, 'n', q.n, 'invite', q.inv)) from (
        select sender, count(*) as n, (array_agg(invite order by id desc) filter (where invite <> '' and created_at > now() - interval '10 minutes'))[1] as inv
        from public.messages where recipient = auth.uid() and read_at is null group by sender) q join public.profiles p on p.id = q.sender), '[]'::json),
    'groups', coalesce((select json_agg(json_build_object('id', g.id, 'username', g.name, 'n', q.n, 'invite', q.inv)) from (
        select m.group_id, count(*) as n, (array_agg(m.invite order by m.id desc) filter (where m.invite <> '' and m.created_at > now() - interval '10 minutes'))[1] as inv
        from public.group_messages m join public.group_members gm on gm.group_id = m.group_id and gm.user_id = auth.uid()
        where m.id > gm.read_id and m.sender <> auth.uid() group by m.group_id) q join public.groups g on g.id = q.group_id), '[]'::json));
$$;

-- ---------- VÍNCULO CON LOS JUEGOS ----------
alter table public.profiles add column if not exists activity text not null default '';
-- Lo que el juego dice que estás haciendo ("Explorando El Bastión"). Solo se enseña mientras juegas.
create or replace function public.set_activity(p_text text)
returns void language sql security definer set search_path = public as $$
  update public.profiles set activity = left(coalesce(p_text, ''), 60) where id = auth.uid();
$$;
create table if not exists public.game_achievements (
  game text not null references public.games(slug) on delete cascade,
  code text not null,
  title text not null,
  descr text not null default '',
  coins int not null default 0,
  secret boolean not null default false,
  sort int not null default 0,
  primary key (game, code)
);
create table if not exists public.user_game_achievements (
  user_id uuid not null references auth.users(id) on delete cascade,
  game text not null, code text not null,
  unlocked_at timestamptz not null default now(),
  primary key (user_id, game, code),
  foreign key (game, code) references public.game_achievements(game, code) on delete cascade
);
alter table public.game_achievements enable row level security;
alter table public.user_game_achievements enable row level security;

-- Los secretos no enseñan su nombre hasta conseguirlos.
create or replace function public.game_achs()
returns json language sql security definer set search_path = public stable as $$
  select coalesce(json_agg(json_build_object('game', a.game, 'code', case when v.vis then a.code end, 'title', case when v.vis then a.title end, 'descr', case when v.vis then a.descr end,
      'coins', a.coins, 'secret', a.secret, 'sort', a.sort, 'got', u.unlocked_at,
      'pct', round(100.0 * (select count(*) from public.user_game_achievements x where x.game = a.game and x.code = a.code)
        / greatest((select count(*) from public.game_time t where t.game = a.game), 1), 1)) order by a.game, a.sort, a.title), '[]'::json)
  from public.game_achievements a join public.games g on g.slug = a.game
  left join public.user_game_achievements u on u.game = a.game and u.code = a.code and u.user_id = auth.uid()
  cross join lateral (select not a.secret or u.code is not null or public.is_owner(auth.uid()) as vis) v
  where g.status <> 'hidden' or public.is_owner(auth.uid());
$$;
create or replace function public.game_ach_save(p json)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_owner(auth.uid()) then raise exception 'Solo el owner puede editar logros'; end if;
  if coalesce(p->>'code', '') !~ '^[a-z0-9_]{2,40}$' then raise exception 'El código solo puede llevar minúsculas, números y _'; end if;
  if length(trim(coalesce(p->>'title', ''))) = 0 then raise exception 'Escribe un nombre'; end if;
  insert into public.game_achievements(game, code, title, descr, coins, secret, sort)
  values (p->>'game', p->>'code', left(trim(p->>'title'), 60), left(coalesce(p->>'descr', ''), 160), least(greatest(coalesce((p->>'coins')::int, 0), 0), 500),
          coalesce((p->>'secret')::boolean, false), coalesce((p->>'sort')::int, 0))
  on conflict (game, code) do update set title = excluded.title, descr = excluded.descr, coins = excluded.coins, secret = excluded.secret, sort = excluded.sort;
end; $$;
create or replace function public.game_ach_delete(p_game text, p_code text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_owner(auth.uid()) then raise exception 'Solo el owner puede editar logros'; end if;
  delete from public.game_achievements where game = p_game and code = p_code;
end; $$;
create or replace function public.game_ach_unlock(p_game text, p_code text)
returns json language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); a public.game_achievements; n int;
begin
  if me is null then raise exception 'No autenticado'; end if;
  select * into a from public.game_achievements where game = p_game and code = p_code;
  if a.code is null then return json_build_object('granted', false, 'missing', true); end if;
  insert into public.user_game_achievements(user_id, game, code) values (me, p_game, p_code) on conflict do nothing;
  get diagnostics n = row_count;
  if n = 0 then return json_build_object('granted', false); end if;
  return json_build_object('granted', true, 'title', a.title, 'descr', a.descr, 'awarded', a.coins, 'coins', public.add_coins(me, a.coins));
end; $$;

-- ---------- PASE DE BATALLA ----------
create table if not exists public.seasons (
  id bigint generated always as identity primary key,
  name text not null, starts_at timestamptz not null default now(), ends_at timestamptz not null
);
create table if not exists public.pass_rewards (
  level int not null, premium boolean not null, coins int not null default 0, cosmetic text references public.cosmetic_defs(code), primary key (level, premium)
);
create table if not exists public.user_pass (
  user_id uuid not null references auth.users(id) on delete cascade, season bigint not null references public.seasons(id) on delete cascade,
  xp int not null default 0, premium boolean not null default false, claimed text[] not null default '{}', primary key (user_id, season)
);
create table if not exists public.play_days (
  user_id uuid not null references auth.users(id) on delete cascade, day date not null, minutes int not null default 0, last_tick timestamptz, primary key (user_id, day)
);
create table if not exists public.mission_claims (
  user_id uuid not null references auth.users(id) on delete cascade, code text not null, period date not null, primary key (user_id, code, period)
);
alter table public.seasons enable row level security;
alter table public.pass_rewards enable row level security;
alter table public.user_pass enable row level security;
alter table public.play_days enable row level security;
alter table public.mission_claims enable row level security;

insert into public.seasons(name, ends_at) select 'Primer eclipse', now() + interval '60 days' where not exists (select 1 from public.seasons);
insert into public.pass_rewards(level, premium, coins, cosmetic)
  select l, false, case when l % 5 = 0 then 60 else 20 end, null from generate_series(1, 30) l where l % 2 = 1 or l % 5 = 0
  union all select l, true, case when l % 5 = 0 then 100 else 40 end, null from generate_series(1, 30) l
on conflict do nothing;
update public.pass_rewards r set coins = 0, cosmetic = v.c from (values
  (15, false, 'tt_wanderer'), (30, false, 'af_silver'),
  (1, true, 'tt_herald'), (10, true, 'bn_ember'), (15, true, 'af_corona'), (20, true, 'nc_totality'), (25, true, 'bn_totality'), (30, true, 'tt_eclipsed')
) v(l, p, c) where r.level = v.l and r.premium = v.p;

create or replace function public.season_now()
returns bigint language sql security definer set search_path = public stable as $$
  select id from public.seasons where now() >= starts_at and now() < ends_at order by id desc limit 1;
$$;
create or replace function public.add_xp(uid uuid, n int)
returns void language sql security definer set search_path = public as $$
  insert into public.user_pass(user_id, season, xp) select uid, public.season_now(), n where public.season_now() is not null
  on conflict (user_id, season) do update set xp = public.user_pass.xp + n;
$$;
revoke execute on function public.add_xp(uuid, int) from public, anon, authenticated;

-- El launcher avisa cada minuto mientras hay un juego abierto. El reloj lo lleva el servidor:
-- llamar más veces no da más. 2 XP por minuto, con un tope de 3 horas al día.
create or replace function public.pass_tick()
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); m int;
begin
  if me is null then return; end if;
  insert into public.play_days as d (user_id, day, minutes, last_tick) values (me, current_date, 1, now())
  on conflict (user_id, day) do update set minutes = d.minutes + 1, last_tick = now() where d.last_tick <= now() - interval '55 seconds'
  returning minutes into m;
  if m is not null and m <= 180 then perform public.add_xp(me, 2); end if;
end; $$;

create or replace function public.missions_of(uid uuid)
returns table(code text, weekly boolean, goal int, done int, xp int, period date, claimed boolean)
language sql security definer set search_path = public stable as $$
  with t as (select current_date as d, date_trunc('week', current_date)::date as w), m(code, weekly, goal, done, xp) as (
    select 'd_login', false, 1, 1, 40
    union all select 'd_play', false, 30, coalesce((select minutes from public.play_days, t where user_id = uid and day = t.d), 0), 80
    union all select 'd_talk', false, 1, (select (exists(select 1 from public.messages where sender = uid and created_at >= t.d) or exists(select 1 from public.group_messages where sender = uid and created_at >= t.d)
        or exists(select 1 from public.community_messages where sender = uid and created_at >= t.d))::int from t), 40
    union all select 'w_play', true, 300, coalesce((select sum(minutes)::int from public.play_days, t where user_id = uid and day >= t.w), 0), 300
    union all select 'w_days', true, 4, (select count(*)::int from public.play_days, t where user_id = uid and day >= t.w), 200)
  select m.code, m.weekly, m.goal, least(m.done, m.goal), m.xp, case when m.weekly then t.w else t.d end,
    exists(select 1 from public.mission_claims c where c.user_id = uid and c.code = m.code and c.period = case when m.weekly then t.w else t.d end)
  from m, t;
$$;
revoke execute on function public.missions_of(uuid) from public, anon, authenticated;

create or replace function public.pass_state()
returns json language sql security definer set search_path = public stable as $$
  select json_build_object('season', s.name, 'ends_at', s.ends_at, 'per_level', 200, 'price', 1000,
    'xp', coalesce(u.xp, 0), 'premium', coalesce(u.premium, false), 'claimed', coalesce(u.claimed, '{}'),
    'rewards', (select json_agg(json_build_object('level', level, 'premium', premium, 'coins', coins, 'cosmetic', cosmetic) order by level, premium) from public.pass_rewards),
    'missions', (select json_agg(m) from public.missions_of(auth.uid()) m))
  from public.seasons s left join public.user_pass u on u.season = s.id and u.user_id = auth.uid() where s.id = public.season_now() and auth.uid() is not null;
$$;
create or replace function public.mission_claim(p_code text)
returns json language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); m record; n int;
begin
  if me is null then raise exception 'No autenticado'; end if;
  if public.season_now() is null then raise exception 'No hay ninguna temporada activa'; end if;
  select * into m from public.missions_of(me) where code = p_code;
  if m.code is null or m.done < m.goal then raise exception 'Esa misión todavía no está completa'; end if;
  insert into public.mission_claims(user_id, code, period) values (me, p_code, m.period) on conflict do nothing;
  get diagnostics n = row_count;
  if n > 0 then perform public.add_xp(me, m.xp); end if;
  return public.pass_state();
end; $$;
create or replace function public.pass_buy()
returns json language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); s bigint := public.season_now(); bal int;
begin
  if me is null then raise exception 'No autenticado'; end if;
  if s is null then raise exception 'No hay ninguna temporada activa'; end if;
  perform public.add_coins(me, 0); perform public.add_xp(me, 0);
  select coins into bal from public.user_progress where user_id = me for update;
  if (select premium from public.user_pass where user_id = me and season = s) then return json_build_object('ok', false, 'reason', 'owned'); end if;
  if bal < 1000 then return json_build_object('ok', false, 'reason', 'coins'); end if;
  update public.user_pass set premium = true where user_id = me and season = s;
  return json_build_object('ok', true, 'coins', public.add_coins(me, -1000));
end; $$;
-- Recoge todas las recompensas ya alcanzadas. Un cosmético repetido se cambia por 150 monedas.
create or replace function public.pass_claim()
returns json language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); u public.user_pass; r record; k text; c int := 0; got text[] := '{}'; n int;
begin
  select * into u from public.user_pass where user_id = me and season = public.season_now() for update;
  if u.user_id is null then return json_build_object('coins', 0, 'items', '[]'::json); end if;
  for r in select * from public.pass_rewards where u.xp >= level * 200 and (not premium or u.premium) order by level loop
    k := case when r.premium then 'p' else 'f' end || r.level;
    continue when k = any(u.claimed);
    u.claimed := u.claimed || k;
    if r.cosmetic is null then c := c + r.coins; continue; end if;
    insert into public.user_cosmetics(user_id, code) values (me, r.cosmetic) on conflict do nothing;
    get diagnostics n = row_count;
    if n > 0 then got := got || r.cosmetic; else c := c + 150; end if;
  end loop;
  update public.user_pass set claimed = u.claimed where user_id = me and season = u.season;
  return json_build_object('coins', c, 'items', got, 'balance', public.add_coins(me, c));
end; $$;
create or replace function public.season_save(p_name text, p_days int, p_new boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_owner(auth.uid()) then raise exception 'Solo el owner puede cambiar la temporada'; end if;
  if length(trim(coalesce(p_name, ''))) = 0 or p_days not between 1 and 365 then raise exception 'Escribe un nombre y entre 1 y 365 días'; end if;
  if p_new or public.season_now() is null then
    update public.seasons set ends_at = now() where id = public.season_now();
    insert into public.seasons(name, ends_at) values (left(trim(p_name), 40), now() + make_interval(days => p_days));
  else update public.seasons set name = left(trim(p_name), 40), ends_at = now() + make_interval(days => p_days) where id = public.season_now(); end if;
end; $$;

-- ---------- MODERACIÓN Y ADMINISTRACIÓN ----------
create table if not exists public.reports (
  id bigint generated always as identity primary key,
  reporter uuid references auth.users(id) on delete set null,
  target uuid not null references auth.users(id) on delete cascade,
  reason text not null, context text not null default '',
  created_at timestamptz not null default now(), resolved_by uuid, resolved_at timestamptz
);
create table if not exists public.mod_log (
  id bigint generated always as identity primary key, actor uuid, action text not null, target text not null default '', detail text not null default '', created_at timestamptz not null default now()
);
alter table public.reports enable row level security;
alter table public.mod_log enable row level security;
create or replace function public.log_mod(p_action text, p_target text, p_detail text)
returns void language sql security definer set search_path = public as $$
  insert into public.mod_log(actor, action, target, detail) values (auth.uid(), p_action, coalesce(p_target, ''), coalesce(p_detail, ''));
$$;
revoke execute on function public.log_mod(text, text, text) from public, anon, authenticated;

create or replace function public.report_player(p_username text, p_reason text, p_context text)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); tgt uuid;
begin
  if me is null then raise exception 'No autenticado'; end if;
  select id into tgt from public.profiles where lower(username) = lower(p_username) and id <> me;
  if tgt is null then raise exception 'No existe ese usuario'; end if;
  if (select count(*) from public.reports where reporter = me and created_at > now() - interval '1 day') >= 10 then raise exception 'Has enviado muchos reportes hoy. Gracias, los revisaremos.'; end if;
  insert into public.reports(reporter, target, reason, context) values (me, tgt, left(coalesce(p_reason, ''), 40), left(coalesce(p_context, ''), 500));
end; $$;

-- Nadie del equipo puede sancionar al owner.
create or replace function public.mod_target(p_username text)
returns uuid language plpgsql security definer set search_path = public stable as $$
declare tgt uuid;
begin
  if not public.can_moderate(auth.uid()) then raise exception 'Sin permiso'; end if;
  select id into tgt from public.profiles where lower(username) = lower(p_username);
  if tgt is null then raise exception 'No existe ese usuario'; end if;
  if public.is_owner(tgt) and not public.is_owner(auth.uid()) then raise exception 'No puedes moderar al owner'; end if;
  return tgt;
end; $$;
create or replace function public.chat_ban(p_username text, p_minutes bigint)
returns void language plpgsql security definer set search_path = public as $$
declare tgt uuid := public.mod_target(p_username);
begin
  if p_minutes <= 0 then
    delete from public.chat_bans where user_id = tgt; perform public.log_mod('unmute', p_username, '');
  else
    insert into public.chat_bans(user_id, until, by) values (tgt, now() + make_interval(mins => least(p_minutes, 525600)::int), auth.uid())
    on conflict (user_id) do update set until = excluded.until, by = excluded.by;
    perform public.log_mod('mute', p_username, p_minutes::text);
  end if;
end; $$;
create or replace function public.mod_clear_profile(p_username text)
returns void language plpgsql security definer set search_path = public as $$
declare tgt uuid := public.mod_target(p_username);
begin
  update public.profiles set avatar = '', bio = '' where id = tgt; perform public.log_mod('clear', p_username, '');
end; $$;
create or replace function public.community_delete(p_id bigint)
returns void language plpgsql security definer set search_path = public as $$
declare u text; b text;
begin
  if not public.can_moderate(auth.uid()) then raise exception 'Sin permiso'; end if;
  update public.community_messages m set deleted = true from public.profiles p where m.id = p_id and p.id = m.sender returning p.username, m.body into u, b;
  perform public.log_mod('delete', u, left(b, 120));
end; $$;
create or replace function public.mod_queue()
returns json language plpgsql security definer set search_path = public stable as $$
begin
  if not public.can_moderate(auth.uid()) then raise exception 'Sin permiso'; end if;
  return json_build_object(
    'reports', coalesce((select json_agg(r) from (select x.id, t.username, t.avatar, f.username as by, x.reason, x.context, x.created_at from public.reports x
      join public.profiles t on t.id = x.target left join public.profiles f on f.id = x.reporter where x.resolved_at is null order by x.id desc limit 100) r), '[]'::json),
    'muted', coalesce((select json_agg(r) from (select p.username, p.avatar, b.until, m.username as by from public.chat_bans b
      join public.profiles p on p.id = b.user_id left join public.profiles m on m.id = b.by where b.until > now() order by b.until) r), '[]'::json),
    'log', coalesce((select json_agg(r) from (select l.action, l.target, l.detail, l.created_at, p.username as by from public.mod_log l
      left join public.profiles p on p.id = l.actor order by l.id desc limit 50) r), '[]'::json));
end; $$;
create or replace function public.report_resolve(p_id bigint)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.can_moderate(auth.uid()) then raise exception 'Sin permiso'; end if;
  update public.reports set resolved_at = now(), resolved_by = auth.uid() where id = p_id;
end; $$;

create or replace function public.admin_overview()
returns json language plpgsql security definer set search_path = public stable as $$
begin
  if not public.is_staff(auth.uid()) then raise exception 'Sin permiso'; end if;
  return json_build_object(
    'users', (select count(*) from public.profiles),
    'new7', (select count(*) from auth.users where created_at > now() - interval '7 days'),
    'online', (select count(distinct lower(name)) from public.presence where seen_at > now() - interval '90 seconds'),
    'playing', (select count(distinct lower(name)) from public.presence where playing and seen_at > now() - interval '90 seconds'),
    'hours', (select coalesce(sum(total_seconds), 0) / 3600 from public.player_stats),
    'active7', (select count(*) from public.player_stats where last_played > now() - interval '7 days'),
    'messages', (select count(*) from public.community_messages where created_at > now() - interval '1 day'),
    'reports', (select count(*) from public.reports where resolved_at is null),
    'season', (select json_build_object('name', name, 'ends_at', ends_at) from public.seasons where id = public.season_now()));
end; $$;
create or replace function public.players_admin(p_q text)
returns json language plpgsql security definer set search_path = public stable as $$
declare me uuid := auth.uid();
begin
  if not (public.can_moderate(me) or coalesce((select can_stats from public.app_roles where user_id = me), false)) then raise exception 'Sin permiso'; end if;
  return coalesce((select json_agg(r) from (
    select p.username, p.avatar, u.created_at as since, coalesce(s.total_seconds, 0) as seconds, coalesce(s.times_played, 0) as times, s.last_played,
           coalesce(g.coins, 0) as coins, b.until as muted, case when public.is_owner(p.id) then 'owner' when a.user_id is not null then 'team' end as role
    from public.profiles p join auth.users u on u.id = p.id left join public.player_stats s on s.name = p.username
    left join public.user_progress g on g.user_id = p.id left join public.chat_bans b on b.user_id = p.id and b.until > now() left join public.app_roles a on a.user_id = p.id
    where coalesce(trim(p_q), '') = '' or position(lower(trim(p_q)) in lower(p.username)) > 0
    order by coalesce(s.total_seconds, 0) desc, p.username limit 100) r), '[]'::json);
end; $$;

-- ---------- LOGROS COMPROBADOS EN EL SERVIDOR ----------
-- Lo que se puede comprobar aquí no depende de lo que diga el launcher.
create or replace function public.ach_ok(uid uuid, p_code text)
returns boolean language sql security definer set search_path = public stable as $$
  select case p_code
    when 'ach_play1h'  then (select coalesce(max(total_seconds), 0) >= 3600  from public.player_stats s join public.profiles p on p.username = s.name where p.id = uid)
    when 'ach_play5h'  then (select coalesce(max(total_seconds), 0) >= 18000 from public.player_stats s join public.profiles p on p.username = s.name where p.id = uid)
    when 'ach_play20h' then (select coalesce(max(total_seconds), 0) >= 72000 from public.player_stats s join public.profiles p on p.username = s.name where p.id = uid)
    when 'ach_times10' then (select coalesce(max(times_played), 0) >= 10     from public.player_stats s join public.profiles p on p.username = s.name where p.id = uid)
    when 'ach_friend'    then (select count(*) >= 1 from public.friendships where status = 'accepted' and uid in (requester, addressee))
    when 'ach_friends5'  then (select count(*) >= 5 from public.friendships where status = 'accepted' and uid in (requester, addressee))
    when 'ach_chat'      then exists(select 1 from public.community_messages where sender = uid)
    when 'ach_group'     then exists(select 1 from public.group_members where user_id = uid)
    when 'ach_collector' then (select count(*) >= 5 from public.user_cosmetics where user_id = uid)
    when 'ach_pass10'    then exists(select 1 from public.user_pass where user_id = uid and xp >= 2000)
    else true end;
$$;
create or replace function public.award_achievement(p_code text)
returns json language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); c int; n int;
begin
  if me is null then raise exception 'No autenticado'; end if;
  select coins into c from public.achievement_defs where code = p_code;
  if c is not null and public.ach_ok(me, p_code) then
    insert into public.user_achievements(user_id, code) values (me, p_code) on conflict do nothing;
    get diagnostics n = row_count;
    if n > 0 then return json_build_object('granted', true, 'coins', public.add_coins(me, c), 'awarded', c); end if;
  end if;
  return json_build_object('granted', false, 'coins', coalesce((select coins from public.user_progress where user_id = me), 0));
end; $$;
-- Porcentaje de jugadores que tiene cada logro.
create or replace function public.ach_rarity()
returns json language sql security definer set search_path = public stable as $$
  select coalesce(json_object_agg(code, pct), '{}'::json) from (
    select code, round(100.0 * count(*) / greatest((select count(*) from public.profiles), 1), 1) as pct
    from public.user_achievements group by code) q;
$$;
grant execute on function public.ach_rarity() to authenticated;

-- ---------- PERFIL, AMIGOS Y CHAT CON LO NUEVO ----------
create or replace function public.friends_list()
returns json language sql security definer set search_path = public stable as $$
  select coalesce(json_agg(r order by r.username), '[]'::json) from (
    select f.id as friendship_id, p.id as other_id, p.username, f.status,
           (f.addressee = auth.uid() and f.status = 'pending') as incoming,
           p.avatar, public.color_of_user(p.id) as color, public.frame_of_user(p.id) as frame,
           -- Quien aún no ha aceptado no ve si estás conectado.
           (f.status = 'accepted' and s.online) as online, (f.status = 'accepted' and s.playing) as playing,
           case when f.status = 'accepted' then s.game else '' end as game,
           case when f.status = 'accepted' and s.playing then p.activity else '' end as activity,
           case when f.status = 'accepted' then s.last_seen end as last_seen
    from public.friendships f
    join public.profiles p on p.id = case when f.requester = auth.uid() then f.addressee else f.requester end
    cross join lateral public.presence_of(p.username) s
    where auth.uid() in (f.requester, f.addressee)
  ) r;
$$;
create or replace function public.player_profile(p_username text)
returns json language plpgsql security definer set search_path = public stable as $$
declare me uuid := auth.uid(); p public.profiles; f public.friendships; rel text; see boolean; base jsonb; s record; st jsonb;
begin
  if me is null then raise exception 'No autenticado'; end if;
  select * into p from public.profiles where lower(username) = lower(trim(p_username));
  if p.id is null then return json_build_object('missing', true); end if;
  select * into f from public.friendships where (requester = me and addressee = p.id) or (requester = p.id and addressee = me)
    order by status limit 1;
  rel := case when p.id = me then 'me' when f.id is null then 'none' when f.status = 'accepted' then 'friend'
              when f.addressee = me then 'in' else 'out' end;
  see := p.is_public or rel in ('me','friend') or public.is_staff(me);
  base := jsonb_build_object('id', p.id, 'username', p.username, 'avatar', p.avatar, 'relation', rel,
    'friendship_id', f.id, 'banner', public.style_of(p.id, 'banner'), 'title', public.style_of(p.id, 'title'), 'color', public.color_of_user(p.id), 'frame', public.frame_of_user(p.id),
    'is_public', p.is_public, 'visible', see);
  if not see then return base::json; end if;
  select * into s from public.presence_of(p.username);
  select public.get_stats(p.username)::jsonb into st;
  return (base || jsonb_build_object(
    'bio', p.bio, 'fav_game', p.fav_game,
    'since', (select created_at from auth.users where id = p.id),
    'online', s.online, 'playing', s.playing, 'game', s.game, 'activity', case when s.playing then p.activity else '' end, 'last_seen', s.last_seen,
    'total_seconds', coalesce((st->>'total_seconds')::bigint, 0), 'times_played', coalesce((st->>'times_played')::bigint, 0),
    'achievements', coalesce((select jsonb_agg(code) from public.user_achievements where user_id = p.id), '[]'::jsonb),
    'game_achs', (select count(*) from public.user_game_achievements where user_id = p.id),
    'games', coalesce((select jsonb_agg(jsonb_build_object('game', t.game, 'seconds', t.seconds, 'last_played', t.last_played) order by t.last_played desc nulls last)
      from public.game_time t join public.games g on g.slug = t.game and g.status <> 'hidden' where t.user_id = p.id), '[]'::jsonb),
    'friends', coalesce((select jsonb_agg(jsonb_build_object('username', q.username, 'avatar', q.avatar)) from (
      select o.username, o.avatar from public.friendships x
      join public.profiles o on o.id = case when x.requester = p.id then x.addressee else x.requester end
      where x.status = 'accepted' and p.id in (x.requester, x.addressee) and o.is_public order by o.username limit 24) q), '[]'::jsonb)
  ))::json;
end; $$;
create or replace function public.community_feed()
returns json language sql security definer set search_path = public stable as $$
  select coalesce(json_agg(r order by r.id desc), '[]'::json) from (
    select m.id, p.username, m.sender = auth.uid() as mine, case when m.deleted then '' else m.body end as body, m.deleted, m.created_at,
           p.avatar, public.color_of_user(p.id) as color, public.frame_of_user(p.id) as frame, public.style_of(p.id, 'title') as title
    from public.community_messages m join public.profiles p on p.id = m.sender
    where auth.uid() is not null order by m.id desc limit 100
  ) r;
$$;

-- Las funciones nuevas solo las puede llamar quien ha iniciado sesión.
do $$ declare f text; begin
  foreach f in array array['my_profile()','groups_list()','group_add(bigint,uuid)','group_create(text,uuid[])','group_rename(bigint,text)','group_leave(bigint,uuid)','group_send(bigint,text)','group_feed(bigint)','dm_feed(uuid)',
    'send_invite(uuid,bigint,text)','inbox()','set_activity(text)','game_achs()','game_ach_save(json)','game_ach_delete(text,text)','game_ach_unlock(text,text)','pass_tick()','pass_state()','mission_claim(text)','pass_buy()','pass_claim()',
    'season_save(text,int,boolean)','report_player(text,text,text)','mod_queue()','report_resolve(bigint)','admin_overview()','players_admin(text)'] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

notify pgrst, 'reload schema';

-- ======================================================================
--  STUDIO ECLIPSE · v1.2.0
--  Perfiles de jugador, amigos con foto y estado, y a qué juega cada uno.
--  Pega TODO en Supabase -> SQL Editor -> RUN. (Se puede ejecutar más de una vez.)
--  Incluye lo de la v1.1.0: da igual si ya ejecutaste supabase_v110.sql o no.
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

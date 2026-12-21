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

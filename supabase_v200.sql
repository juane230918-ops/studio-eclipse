-- ======================================================================
--  STUDIO ECLIPSE · v2.0.0
--  Imágenes en los chats, galería, reseñas, eventos con XP doble, encuestas,
--  códigos canjeables, avisos de lanzamiento, vitrina del perfil y fundador.
--  Pega TODO en Supabase -> SQL Editor -> RUN. (Se puede ejecutar más de una vez.)
--  Necesita tener ya ejecutado supabase_v150.sql.
-- ======================================================================

-- ---------- IMÁGENES DE LOS JUGADORES ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('shared', 'shared', true, 3145728, array['image/png','image/jpeg','image/webp','image/gif'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
-- Hasta 60 imágenes al día, y ninguna si está silenciado.
create or replace function public.can_upload()
returns boolean language sql security definer set search_path = public stable as $$
  select auth.uid() is not null and not exists(select 1 from public.chat_bans where user_id = auth.uid() and until > now())
    and (select count(*) from storage.objects where bucket_id = 'shared' and split_part(name, '/', 1) = auth.uid()::text and created_at > now() - interval '1 day') < 60;
$$;
drop policy if exists "studio shared upload" on storage.objects;
create policy "studio shared upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'shared' and split_part(name, '/', 1) = auth.uid()::text and public.can_upload());
-- Borrar de verdad el archivo: su dueño o un moderador.
drop policy if exists "studio shared select" on storage.objects;
create policy "studio shared select" on storage.objects for select to authenticated
  using (bucket_id = 'shared' and (split_part(name, '/', 1) = auth.uid()::text or public.can_moderate(auth.uid())));
drop policy if exists "studio shared delete" on storage.objects;
create policy "studio shared delete" on storage.objects for delete to authenticated
  using (bucket_id = 'shared' and (split_part(name, '/', 1) = auth.uid()::text or public.can_moderate(auth.uid())));
-- Solo vale una imagen subida por uno mismo.
create or replace function public.own_image(u text)
returns text language plpgsql security definer set search_path = public stable as $$
begin
  if coalesce(u, '') = '' or auth.uid() is null then return ''; end if;
  if length(u) > 300 or u !~ ('^https://[a-z0-9]+\.supabase\.co/storage/v1/object/public/shared/' || auth.uid()::text || '/[A-Za-z0-9._-]+$') then raise exception 'Imagen no válida'; end if;
  return u;
end; $$;

alter table public.community_messages add column if not exists image text not null default '';
alter table public.messages add column if not exists image text not null default '';
alter table public.group_messages add column if not exists image text not null default '';

drop function if exists public.chat_send(text, text, bigint);
create or replace function public.chat_send(p_channel text, p_body text, p_reply bigint default null, p_image text default '')
returns bigint language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); b text := left(trim(coalesce(p_body, '')), 1000); md boolean; c public.chat_channels; last timestamptz; img text := public.own_image(p_image); nid bigint;
begin
  md := public.chat_can(case when b = '' and img <> '' then 'x' else b end);
  select * into c from public.chat_channels where slug = p_channel;
  if c.slug is null then raise exception 'Ese canal ya no existe'; end if;
  if c.staff and not md then raise exception 'En este canal solo escribe el equipo'; end if;
  if not md then
    -- Un envío cada vez por persona: dos a la vez no se saltan los límites.
    perform pg_advisory_xact_lock(hashtext('chat' || me::text));
    if (select count(*) from public.community_messages where sender = me and created_at > now() - interval '10 seconds') >= 5 then raise exception 'Vas muy rápido. Espera unos segundos.'; end if;
    if exists(select 1 from public.community_messages where sender = me and channel = c.slug and b <> '' and body = b and image = img and created_at > now() - interval '30 seconds') then raise exception 'Ya has enviado ese mensaje'; end if;
    select max(created_at) into last from public.community_messages where sender = me and channel = c.slug;
    if c.slow > 0 and last > now() - make_interval(secs => c.slow) then raise exception 'Modo lento: espera % s', ceil(c.slow - extract(epoch from now() - last)); end if;
  end if;
  insert into public.community_messages(sender, body, channel, reply_to, image)
    values (me, b, c.slug, (select id from public.community_messages where id = p_reply and channel = c.slug and not deleted), img) returning id into nid;
  -- Avisos: a quien se menciona con @nombre y a quien se responde.
  insert into public.chat_mentions(message_id, user_id)
    select nid, u from (
      select p.id as u from public.profiles p where position('@' in b) > 0 and position('@' || lower(p.username) in lower(b)) > 0
        and lower(b) ~ ('(^|[^[:alnum:]_])@' || regexp_replace(lower(p.username), '([^[:alnum:]_])', '\\\1', 'g') || '($|[^[:alnum:]_])')
      union select sender from public.community_messages where id = p_reply and channel = c.slug) q
    where u <> me and not exists(select 1 from public.blocks k where k.user_id = u and k.target = me) limit 20 on conflict do nothing;
  delete from public.chat_typing where user_id = me;
  return nid;
end; $$;
create or replace function public.chat_feed(p_channel text, p_before bigint default null)
returns json language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); top bigint;
begin
  if me is null then raise exception 'No autenticado'; end if;
  if p_before is null then
    select max(id) into top from public.community_messages where channel = p_channel;
    if top is not null then
      insert into public.chat_reads as r (user_id, channel, last_id) values (me, p_channel, top) on conflict (user_id, channel) do update set last_id = excluded.last_id where r.last_id < excluded.last_id;
    end if;
  end if;
  return json_build_object(
    'rows', coalesce((select json_agg(r order by r.id desc) from (
      select m.id, p.username, m.sender = me as mine, case when m.deleted then '' else m.body end as body, case when m.deleted then '' else m.image end as image, m.deleted, m.created_at, m.edited_at, m.pinned,
             p.avatar, public.color_of_user(p.id) as color, public.frame_of_user(p.id) as frame, public.style_of(p.id, 'title') as title,
             case when public.is_owner(p.id) then 'owner' when exists(select 1 from public.app_roles a where a.user_id = p.id) then 'team' end as role,
             exists(select 1 from public.chat_mentions x where x.message_id = m.id and x.user_id = me) as ping,
             (select json_build_object('id', q.id, 'username', qp.username, 'body', case when q.deleted then '' else coalesce(nullif(left(q.body, 90), ''), case when q.image <> '' then '🖼️' else '' end) end) from public.community_messages q join public.profiles qp on qp.id = q.sender where q.id = m.reply_to) as reply,
             (select json_agg(json_build_object('e', t.emoji, 'n', t.n, 'me', t.mine) order by t.n desc, t.emoji) from (select emoji, count(*) as n, bool_or(user_id = me) as mine from public.chat_reactions where message_id = m.id group by emoji) t) as reacts
      from public.community_messages m join public.profiles p on p.id = m.sender
      where m.channel = p_channel and (p_before is null or m.id < p_before) and not exists(select 1 from public.blocks k where k.user_id = me and k.target = m.sender)
      order by m.id desc limit 60) r), '[]'::json),
    'pins', coalesce((select json_agg(json_build_object('id', m.id, 'username', p.username, 'body', m.body, 'image', m.image, 'created_at', m.created_at) order by m.id desc)
      from public.community_messages m join public.profiles p on p.id = m.sender where m.channel = p_channel and m.pinned and not m.deleted), '[]'::json),
    'typing', coalesce((select json_agg(p.username) from public.chat_typing t join public.profiles p on p.id = t.user_id
      where t.channel = p_channel and t.user_id <> me and t.at > now() - interval '7 seconds' and not exists(select 1 from public.blocks k where k.user_id = me and k.target = t.user_id)), '[]'::json));
end; $$;
create or replace function public.dm_feed(p_with uuid)
returns json language sql security definer set search_path = public stable as $$
  select coalesce(json_agg(r order by r.id desc), '[]'::json) from (
    select id, sender = auth.uid() as mine, body, case when deleted then '' else image end as image, invite, created_at, deleted, edited_at, sender = auth.uid() and read_at is not null as seen from public.messages
    where (sender = auth.uid() and recipient = p_with) or (sender = p_with and recipient = auth.uid()) order by id desc limit 100) r;
$$;
create or replace function public.group_feed(p_group bigint)
returns json language plpgsql security definer set search_path = public as $$
begin
  if not public.in_group(p_group) then raise exception 'No estás en ese grupo'; end if;
  update public.group_members set read_id = greatest(read_id, coalesce((select max(id) from public.group_messages where group_id = p_group), 0))
    where group_id = p_group and user_id = auth.uid();
  return (select coalesce(json_agg(r order by r.id desc), '[]'::json) from (
    select m.id, p.username, m.sender = auth.uid() as mine, m.body, case when m.deleted then '' else m.image end as image, m.invite, m.created_at, m.deleted, m.edited_at, p.avatar,
           public.color_of_user(p.id) as color, public.frame_of_user(p.id) as frame
    from public.group_messages m join public.profiles p on p.id = m.sender where m.group_id = p_group order by m.id desc limit 100) r);
end; $$;
create or replace function public.mod_messages(p_username text)
returns json language plpgsql security definer set search_path = public stable as $$
declare tgt uuid;
begin
  if not public.can_moderate(auth.uid()) then raise exception 'Sin permiso'; end if;
  select id into tgt from public.profiles where lower(username) = lower(p_username);
  return coalesce((select json_agg(r order by r.id desc) from (select id, channel, body, image, deleted, created_at from public.community_messages where sender = tgt order by id desc limit 60) r), '[]'::json);
end; $$;
create or replace function public.send_image(p_to uuid, p_group bigint, p_body text, p_image text)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); img text := public.own_image(p_image); b text := left(trim(coalesce(p_body, '')), 2000);
begin
  if me is null then raise exception 'No autenticado'; end if;
  if img = '' then raise exception 'Imagen no válida'; end if;
  if p_group is not null then
    if not public.in_group(p_group) then raise exception 'No estás en ese grupo'; end if;
    insert into public.group_messages(group_id, sender, body, image) values (p_group, me, b, img);
  else
    if not coalesce(public.are_friends(me, p_to), false) then raise exception 'Solo puedes escribir a tus amigos'; end if;
    insert into public.messages(sender, recipient, body, image) values (me, p_to, b, img);
  end if;
end; $$;

-- ---------- ME GUSTA Y COMENTARIOS (capturas, reseñas y noticias) ----------
create table if not exists public.likes (
  kind text not null check (kind in ('shot', 'news', 'review')), ref bigint not null, user_id uuid not null references auth.users(id) on delete cascade, at timestamptz not null default now(), primary key (kind, ref, user_id)
);
create table if not exists public.comments (
  id bigint generated always as identity primary key, kind text not null check (kind in ('shot', 'news')), ref bigint not null,
  author uuid not null references auth.users(id) on delete cascade, body text not null, created_at timestamptz not null default now()
);
create index if not exists comments_by_ref on public.comments(kind, ref, id);
create table if not exists public.shots (
  id bigint generated always as identity primary key, user_id uuid not null references auth.users(id) on delete cascade, image text not null,
  caption text not null default '', game text references public.games(slug) on delete set null, created_at timestamptz not null default now()
);
create index if not exists shots_by_user on public.shots(user_id, id);
create table if not exists public.reviews (
  id bigint generated always as identity primary key, user_id uuid not null references auth.users(id) on delete cascade, game text not null references public.games(slug) on delete cascade on update cascade,
  positive boolean not null, body text not null default '', reply text not null default '', created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique (user_id, game)
);
create index if not exists reviews_by_game on public.reviews(game, id);

create or replace function public.like_set(p_kind text, p_ref bigint, p_on boolean)
returns int language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'No autenticado'; end if;
  if not (case p_kind when 'shot' then exists(select 1 from public.shots where id = p_ref) when 'review' then exists(select 1 from public.reviews where id = p_ref)
       when 'news' then exists(select 1 from public.announcements where id = p_ref) else false end) then raise exception 'Eso ya no existe'; end if;
  if p_on then insert into public.likes(kind, ref, user_id) values (p_kind, p_ref, me) on conflict do nothing;
  else delete from public.likes where kind = p_kind and ref = p_ref and user_id = me; end if;
  return (select count(*) from public.likes where kind = p_kind and ref = p_ref);
end; $$;
create or replace function public.comments_list(p_kind text, p_ref bigint)
returns json language sql security definer set search_path = public stable as $$
  select coalesce(json_agg(r order by r.id), '[]'::json) from (
    select c.id, c.body, c.created_at, p.username, p.avatar, public.color_of_user(p.id) as color, public.frame_of_user(p.id) as frame,
      c.author = auth.uid() or public.can_moderate(auth.uid()) or (c.kind = 'shot' and exists(select 1 from public.shots s where s.id = c.ref and s.user_id = auth.uid())) as del
    from public.comments c join public.profiles p on p.id = c.author
    where auth.uid() is not null and c.kind = p_kind and c.ref = p_ref and not exists(select 1 from public.blocks b where b.user_id = auth.uid() and b.target = c.author) order by c.id desc limit 100) r;
$$;
create or replace function public.comment_add(p_kind text, p_ref bigint, p_body text)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); md boolean := public.chat_can(p_body); ow uuid;
begin
  if p_kind = 'shot' then select user_id into ow from public.shots where id = p_ref; elsif p_kind = 'news' then select me into ow from public.announcements where id = p_ref; end if;
  if ow is null then raise exception 'Eso ya no existe'; end if;
  if exists(select 1 from public.blocks where user_id = ow and target = me) then raise exception 'No puedes comentar aquí'; end if;
  perform pg_advisory_xact_lock(hashtext('com' || me::text));
  if not md and exists(select 1 from public.comments where author = me and created_at > now() - interval '5 seconds') then raise exception 'Vas muy rápido. Espera unos segundos.'; end if;
  insert into public.comments(kind, ref, author, body) values (p_kind, p_ref, me, left(trim(p_body), 400));
end; $$;
create or replace function public.comment_delete(p_id bigint)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); c public.comments;
begin
  select * into c from public.comments where id = p_id;
  if c.id is null then return; end if;
  if not coalesce(c.author = me or public.can_moderate(me) or (c.kind = 'shot' and exists(select 1 from public.shots s where s.id = c.ref and s.user_id = me)), false) then raise exception 'Sin permiso'; end if;
  delete from public.comments where id = p_id;
  if c.author <> me and public.can_moderate(me) then perform public.log_mod('comment_del', (select username from public.profiles where id = c.author), left(c.body, 200)); end if;
end; $$;
create or replace function public.news_social()
returns json language sql security definer set search_path = public stable as $$
  select coalesce(json_object_agg(a.id, json_build_object('likes', (select count(*) from public.likes l where l.kind = 'news' and l.ref = a.id), 'me', exists(select 1 from public.likes l where l.kind = 'news' and l.ref = a.id and l.user_id = auth.uid()),
    'comments', (select count(*) from public.comments c where c.kind = 'news' and c.ref = a.id))), '{}'::json) from public.announcements a where auth.uid() is not null;
$$;

-- ---------- GALERÍA ----------
create or replace function public.gallery_feed(p_game text default '', p_sort text default 'new', p_user text default '', p_skip int default 0)
returns json language sql security definer set search_path = public stable as $$
  select coalesce(json_agg(r order by r.rn), '[]'::json) from (
    select q.*, row_number() over (order by case when p_sort = 'top' then q.likes end desc nulls last, q.id desc) as rn from (
      select s.id, s.image, s.caption, s.game, s.created_at, p.username, p.avatar, public.color_of_user(p.id) as color, public.frame_of_user(p.id) as frame, s.user_id = auth.uid() as mine,
        s.user_id = auth.uid() or public.can_moderate(auth.uid()) as del,
        (select count(*) from public.likes l where l.kind = 'shot' and l.ref = s.id) as likes, exists(select 1 from public.likes l where l.kind = 'shot' and l.ref = s.id and l.user_id = auth.uid()) as me,
        (select count(*) from public.comments c where c.kind = 'shot' and c.ref = s.id) as comments
      from public.shots s join public.profiles p on p.id = s.user_id
      where auth.uid() is not null and (coalesce(p_game, '') = '' or s.game = p_game) and (coalesce(p_user, '') = '' or lower(p.username) = lower(p_user))
        and (p_sort <> 'top' or s.created_at > now() - interval '30 days')
        and (p_sort <> 'friends' or s.user_id = auth.uid() or public.are_friends(auth.uid(), s.user_id))
        and not exists(select 1 from public.blocks b where b.user_id = auth.uid() and b.target = s.user_id)) q
    order by rn offset greatest(p_skip, 0) limit 24) r;
$$;
create or replace function public.shot_add(p_image text, p_caption text, p_game text)
returns bigint language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); img text := public.own_image(p_image); nid bigint;
begin
  perform public.chat_can(coalesce(nullif(trim(p_caption), ''), 'x'));
  if img = '' then raise exception 'Imagen no válida'; end if;
  perform pg_advisory_xact_lock(hashtext('shot' || me::text));
  if (select count(*) from public.shots where user_id = me and created_at > now() - interval '1 day') >= 20 then raise exception 'Has publicado muchas capturas hoy. Vuelve mañana.'; end if;
  insert into public.shots(user_id, image, caption, game) values (me, img, left(trim(coalesce(p_caption, '')), 200), (select slug from public.games where slug = p_game and status <> 'hidden')) returning id into nid;
  return nid;
end; $$;
create or replace function public.shot_delete(p_id bigint)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); s public.shots;
begin
  select * into s from public.shots where id = p_id;
  if s.id is null then return; end if;
  if not coalesce(s.user_id = me or public.can_moderate(me), false) then raise exception 'Sin permiso'; end if;
  delete from public.shots where id = p_id; delete from public.likes where kind = 'shot' and ref = p_id; delete from public.comments where kind = 'shot' and ref = p_id;
  if s.user_id <> me then perform public.log_mod('shot_del', (select username from public.profiles where id = s.user_id), s.caption); end if;
end; $$;

-- ---------- RESEÑAS ----------
create or replace function public.review_save(p_game text, p_positive boolean, p_body text)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  perform public.chat_can(p_body);
  if not exists(select 1 from public.games where slug = p_game and status = 'live') then raise exception 'Ese juego no está disponible'; end if;
  if coalesce((select seconds from public.game_time where user_id = me and game = p_game), 0) < 600 then raise exception 'Juega al menos 10 minutos antes de escribir tu reseña'; end if;
  insert into public.reviews as r (user_id, game, positive, body) values (me, p_game, coalesce(p_positive, true), left(trim(p_body), 2000))
  on conflict (user_id, game) do update set positive = excluded.positive, body = excluded.body, updated_at = now();
end; $$;
create or replace function public.review_delete(p_id bigint)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); r public.reviews;
begin
  select * into r from public.reviews where id = p_id;
  if r.id is null then return; end if;
  if not coalesce(r.user_id = me or public.can_moderate(me), false) then raise exception 'Sin permiso'; end if;
  delete from public.reviews where id = p_id; delete from public.likes where kind = 'review' and ref = p_id;
  if r.user_id <> me then perform public.log_mod('review_del', (select username from public.profiles where id = r.user_id), left(r.body, 200)); end if;
end; $$;
create or replace function public.review_reply(p_id bigint, p_body text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_owner(auth.uid()) then raise exception 'Solo el owner puede responder reseñas'; end if;
  update public.reviews set reply = left(trim(coalesce(p_body, '')), 1000) where id = p_id;
end; $$;
create or replace function public.reviews_list(p_game text, p_sort text default 'top', p_skip int default 0)
returns json language sql security definer set search_path = public stable as $$
  select coalesce(json_agg(r order by r.rn), '[]'::json) from (
    select q.*, row_number() over (order by case when p_sort = 'top' then q.likes end desc nulls last, q.updated_at desc) as rn from (
      select r.id, r.positive, r.body, r.reply, r.created_at, r.updated_at, p.username, p.avatar, public.color_of_user(p.id) as color, public.frame_of_user(p.id) as frame, r.user_id = auth.uid() as mine,
        r.user_id = auth.uid() or public.can_moderate(auth.uid()) as del, coalesce((select seconds from public.game_time t where t.user_id = r.user_id and t.game = r.game), 0) as seconds,
        (select count(*) from public.likes l where l.kind = 'review' and l.ref = r.id) as likes, exists(select 1 from public.likes l where l.kind = 'review' and l.ref = r.id and l.user_id = auth.uid()) as me
      from public.reviews r join public.profiles p on p.id = r.user_id
      where auth.uid() is not null and r.game = p_game and (p_sort not in ('good', 'bad') or r.positive = (p_sort = 'good'))
        and not exists(select 1 from public.blocks b where b.user_id = auth.uid() and b.target = r.user_id)) q
    order by rn offset greatest(p_skip, 0) limit 10) r;
$$;

-- ---------- AVISARME CUANDO SALGA ----------
create table if not exists public.follows (
  user_id uuid not null references auth.users(id) on delete cascade, game text not null references public.games(slug) on delete cascade on update cascade, told boolean not null default false, primary key (user_id, game)
);
create or replace function public.game_follow(p_game text, p_on boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'No autenticado'; end if;
  if p_on then insert into public.follows(user_id, game, told) select auth.uid(), slug, status = 'live' from public.games where slug = p_game and status <> 'hidden' on conflict do nothing;
  else delete from public.follows where user_id = auth.uid() and game = p_game; end if;
end; $$;
create or replace function public.follows_seen()
returns void language sql security definer set search_path = public as $$
  update public.follows f set told = true from public.games g where f.user_id = auth.uid() and not f.told and g.slug = f.game and g.status = 'live';
$$;
-- Todo lo social de la ficha de un juego, de una vez.
create or replace function public.game_hub(p_game text)
returns json language sql security definer set search_path = public stable as $$
  select json_build_object(
    'total', (select count(*) from public.reviews where game = p_game), 'good', (select count(*) from public.reviews where game = p_game and positive),
    'mine', (select json_build_object('id', id, 'positive', positive, 'body', body) from public.reviews where game = p_game and user_id = auth.uid()),
    'can', coalesce((select seconds from public.game_time where user_id = auth.uid() and game = p_game), 0) >= 600,
    'following', exists(select 1 from public.follows where user_id = auth.uid() and game = p_game), 'followers', (select count(*) from public.follows where game = p_game),
    'players', (select count(*) from public.game_time where game = p_game and seconds > 0),
    'friends', coalesce((select json_agg(q) from (select p.username, p.avatar, public.frame_of_user(p.id) as frame, t.seconds from public.game_time t join public.profiles p on p.id = t.user_id
      where t.game = p_game and t.seconds > 0 and public.are_friends(auth.uid(), t.user_id) order by t.seconds desc limit 12) q), '[]'::json))
  where auth.uid() is not null;
$$;

-- ---------- EVENTOS (con XP doble opcional) Y ENCUESTAS ----------
create table if not exists public.events (
  id bigint generated always as identity primary key, title text not null, body text not null default '', image text not null default '', game text references public.games(slug) on delete set null on update cascade,
  starts_at timestamptz not null, ends_at timestamptz not null, xp2 boolean not null default false
);
create table if not exists public.event_going (event bigint not null references public.events(id) on delete cascade, user_id uuid not null references auth.users(id) on delete cascade, primary key (event, user_id));
create table if not exists public.polls (id bigint generated always as identity primary key, question text not null, options jsonb not null, ends_at timestamptz not null, created_at timestamptz not null default now());
create table if not exists public.poll_votes (poll bigint not null references public.polls(id) on delete cascade, user_id uuid not null references auth.users(id) on delete cascade, choice int not null, primary key (poll, user_id));

create or replace function public.xp_boost()
returns int language sql security definer set search_path = public stable as $$ select case when exists(select 1 from public.events where xp2 and now() >= starts_at and now() < ends_at) then 2 else 1 end; $$;
create or replace function public.pass_tick()
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); m int;
begin
  if me is null then return; end if;
  insert into public.play_days as d (user_id, day, minutes, last_tick) values (me, current_date, 1, now())
  on conflict (user_id, day) do update set minutes = d.minutes + 1, last_tick = now() where d.last_tick <= now() - interval '55 seconds'
  returning minutes into m;
  if m is not null and m <= 180 then perform public.add_xp(me, 2 * public.xp_boost()); end if;
end; $$;
create or replace function public.pass_state()
returns json language sql security definer set search_path = public stable as $$
  select json_build_object('season', s.name, 'ends_at', s.ends_at, 'per_level', 200, 'price', 1000, 'boost', public.xp_boost(),
    'xp', coalesce(u.xp, 0), 'premium', coalesce(u.premium, false), 'claimed', coalesce(u.claimed, '{}'),
    'rewards', (select json_agg(json_build_object('level', level, 'premium', premium, 'coins', coins, 'cosmetic', cosmetic) order by level, premium) from public.pass_rewards),
    'missions', (select json_agg(m) from public.missions_of(auth.uid()) m))
  from public.seasons s left join public.user_pass u on u.season = s.id and u.user_id = auth.uid() where s.id = public.season_now() and auth.uid() is not null;
$$;
create or replace function public.events_list()
returns json language sql security definer set search_path = public stable as $$
  select json_build_object('boost', public.xp_boost(),
    'events', coalesce((select json_agg(json_build_object('id', e.id, 'title', e.title, 'body', e.body, 'image', e.image, 'game', e.game, 'starts_at', e.starts_at, 'ends_at', e.ends_at, 'xp2', e.xp2,
      'n', (select count(*) from public.event_going g where g.event = e.id), 'going', exists(select 1 from public.event_going g where g.event = e.id and g.user_id = auth.uid())) order by e.starts_at)
      from public.events e where e.ends_at > now() - interval '14 days'), '[]'::json),
    'polls', coalesce((select json_agg(json_build_object('id', p.id, 'question', p.question, 'options', p.options, 'ends_at', p.ends_at, 'open', p.ends_at > now(), 'mine', v.choice,
      'votes', case when v.choice is not null or p.ends_at <= now() or public.can_news(auth.uid()) then (select json_agg((select count(*) from public.poll_votes x where x.poll = p.id and x.choice = i) order by i) from generate_series(0, jsonb_array_length(p.options) - 1) i) end) order by p.id desc)
      from (select * from public.polls order by id desc limit 10) p left join public.poll_votes v on v.poll = p.id and v.user_id = auth.uid()), '[]'::json))
  where auth.uid() is not null;
$$;
create or replace function public.event_save(p json)
returns void language plpgsql security definer set search_path = public as $$
declare i bigint := (p->>'id')::bigint; a timestamptz := (p->>'starts_at')::timestamptz; b timestamptz := (p->>'ends_at')::timestamptz; t text := left(trim(coalesce(p->>'title', '')), 80); g text;
begin
  if not public.can_news(auth.uid()) then raise exception 'Sin permiso'; end if;
  if t = '' then raise exception 'Ponle un título al evento'; end if;
  if a is null or b is null or b <= a or b > a + interval '60 days' then raise exception 'Revisa las fechas: tiene que acabar después de empezar'; end if;
  if (p->>'xp2')::boolean and not public.is_owner(auth.uid()) then raise exception 'Solo el owner puede activar la XP doble'; end if;
  select slug into g from public.games where slug = p->>'game';
  if i is null then insert into public.events(title, body, image, game, starts_at, ends_at, xp2) values (t, left(coalesce(p->>'body', ''), 1500), public.safe_url(coalesce(p->>'image', '')), g, a, b, coalesce((p->>'xp2')::boolean, false));
  else update public.events set title = t, body = left(coalesce(p->>'body', ''), 1500), image = public.safe_url(coalesce(p->>'image', '')), game = g, starts_at = a, ends_at = b, xp2 = coalesce((p->>'xp2')::boolean, false) where id = i; end if;
  perform public.log_mod('event', '', t);
end; $$;
create or replace function public.event_delete(p_id bigint)
returns void language plpgsql security definer set search_path = public as $$
declare t text;
begin
  if not public.can_news(auth.uid()) then raise exception 'Sin permiso'; end if;
  delete from public.events where id = p_id returning title into t;
  if t is not null then perform public.log_mod('event_del', '', t); end if;
end; $$;
create or replace function public.event_join(p_id bigint, p_on boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'No autenticado'; end if;
  if p_on then insert into public.event_going select id, auth.uid() from public.events where id = p_id and ends_at > now() on conflict do nothing;
  else delete from public.event_going where event = p_id and user_id = auth.uid(); end if;
end; $$;
create or replace function public.poll_save(p_question text, p_options text[], p_days int)
returns void language plpgsql security definer set search_path = public as $$
declare o jsonb;
begin
  if not public.can_news(auth.uid()) then raise exception 'Sin permiso'; end if;
  select jsonb_agg(left(trim(x), 80) order by n) into o from unnest(p_options) with ordinality u(x, n) where trim(coalesce(x, '')) <> '';
  if length(trim(coalesce(p_question, ''))) = 0 or coalesce(jsonb_array_length(o), 0) not between 2 and 6 then raise exception 'Escribe una pregunta y entre 2 y 6 respuestas'; end if;
  insert into public.polls(question, options, ends_at) values (left(trim(p_question), 160), o, now() + make_interval(days => least(greatest(coalesce(p_days, 7), 1), 60)));
  perform public.log_mod('poll', '', left(trim(p_question), 160));
end; $$;
create or replace function public.poll_vote(p_id bigint, p_choice int)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'No autenticado'; end if;
  if not exists(select 1 from public.polls where id = p_id and ends_at > now() and p_choice between 0 and jsonb_array_length(options) - 1) then raise exception 'Esa encuesta ya ha terminado'; end if;
  insert into public.poll_votes(poll, user_id, choice) values (p_id, auth.uid(), p_choice) on conflict (poll, user_id) do update set choice = excluded.choice;
end; $$;
create or replace function public.poll_delete(p_id bigint)
returns void language plpgsql security definer set search_path = public as $$
declare t text;
begin
  if not public.can_news(auth.uid()) then raise exception 'Sin permiso'; end if;
  delete from public.polls where id = p_id returning question into t;
  if t is not null then perform public.log_mod('poll_del', '', t); end if;
end; $$;

-- ---------- CÓDIGOS CANJEABLES ----------
create table if not exists public.promo_codes (
  code text primary key, coins int not null default 0, cosmetic text references public.cosmetic_defs(code), max_uses int not null default 0, ends_at timestamptz, created_at timestamptz not null default now()
);
create table if not exists public.promo_uses (code text not null references public.promo_codes(code) on delete cascade, user_id uuid not null references auth.users(id) on delete cascade, at timestamptz not null default now(), primary key (code, user_id));
create table if not exists public.promo_tries (user_id uuid not null references auth.users(id) on delete cascade, at timestamptz not null default now());
create or replace function public.promo_list()
returns json language plpgsql security definer set search_path = public stable as $$
begin
  if not public.is_owner(auth.uid()) then raise exception 'Sin permiso'; end if;
  return coalesce((select json_agg(json_build_object('code', c.code, 'coins', c.coins, 'cosmetic', c.cosmetic, 'max_uses', c.max_uses, 'ends_at', c.ends_at, 'uses', (select count(*) from public.promo_uses u where u.code = c.code)) order by c.created_at desc) from public.promo_codes c), '[]'::json);
end; $$;
create or replace function public.promo_save(p_code text, p_coins int, p_cosmetic text, p_max int, p_days int)
returns void language plpgsql security definer set search_path = public as $$
declare c text := upper(trim(coalesce(p_code, '')));
begin
  if not public.is_owner(auth.uid()) then raise exception 'Solo el owner puede crear códigos'; end if;
  if c !~ '^[A-Z0-9-]{4,24}$' then raise exception 'El código solo admite letras, números y guiones (de 4 a 24)'; end if;
  if exists(select 1 from public.promo_codes where code = c) then raise exception 'Ese código ya existe'; end if;
  if coalesce(p_coins, 0) not between 0 and 100000 or (coalesce(p_coins, 0) = 0 and coalesce(p_cosmetic, '') = '') then raise exception 'Elige qué regala el código'; end if;
  insert into public.promo_codes(code, coins, cosmetic, max_uses, ends_at) values (c, coalesce(p_coins, 0), nullif(p_cosmetic, ''), greatest(coalesce(p_max, 0), 0), case when coalesce(p_days, 0) > 0 then now() + make_interval(days => least(p_days, 3650)) end);
  perform public.log_mod('promo', '', c);
end; $$;
create or replace function public.promo_delete(p_code text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_owner(auth.uid()) then raise exception 'Sin permiso'; end if;
  delete from public.promo_codes where code = p_code; perform public.log_mod('promo_del', '', p_code);
end; $$;
-- Los fallos se devuelven (no se lanzan) para que el intento quede contado: 10 por hora.
create or replace function public.promo_redeem(p_code text)
returns json language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); c public.promo_codes; n int; won int; it text;
begin
  if me is null then raise exception 'No autenticado'; end if;
  perform pg_advisory_xact_lock(hashtext('promo' || me::text));
  delete from public.promo_tries where at < now() - interval '1 hour';
  if (select count(*) from public.promo_tries where user_id = me) >= 10 then return json_build_object('ok', false, 'why', 'tries'); end if;
  select * into c from public.promo_codes where code = upper(trim(p_code)) for update;
  if c.code is null or (c.ends_at is not null and c.ends_at < now()) then insert into public.promo_tries(user_id) values (me); return json_build_object('ok', false, 'why', case when c.code is null then 'none' else 'ended' end); end if;
  if exists(select 1 from public.promo_uses where code = c.code and user_id = me) then return json_build_object('ok', false, 'why', 'used'); end if;
  if c.max_uses > 0 and (select count(*) from public.promo_uses where code = c.code) >= c.max_uses then return json_build_object('ok', false, 'why', 'empty'); end if;
  insert into public.promo_uses(code, user_id) values (c.code, me);
  won := c.coins;
  if c.cosmetic is not null then
    insert into public.user_cosmetics(user_id, code) values (me, c.cosmetic) on conflict do nothing; get diagnostics n = row_count;
    if n > 0 then it := c.cosmetic; else won := won + 150; end if;
  end if;
  return json_build_object('ok', true, 'awarded', won, 'item', it, 'coins', public.add_coins(me, won));
end; $$;

-- ---------- FUNDADOR Y VITRINA DEL PERFIL ----------
create or replace function public.founders()
returns json language sql security definer set search_path = public stable as $$ select coalesce(json_agg(p.username), '[]'::json) from public.owners o join public.profiles p on p.id = o.user_id; $$;
alter table public.profiles add column if not exists showcase jsonb not null default '[]';
create or replace function public.showcase_save(p_codes text[])
returns void language sql security definer set search_path = public as $$
  update public.profiles set showcase = coalesce((select jsonb_agg(a.code order by u.n) from (select x, min(n) as n from unnest(p_codes) with ordinality q(x, n) group by x) u
    join public.user_achievements a on a.code = u.x and a.user_id = auth.uid() where u.n <= 6), '[]'::jsonb) where id = auth.uid();
$$;
insert into public.achievement_defs(code, coins) values ('ach_review', 100), ('ach_shot', 75) on conflict (code) do update set coins = excluded.coins;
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
    when 'ach_items20'   then (select count(*) >= 20 from public.user_cosmetics where user_id = uid)
    when 'ach_set'       then exists(select 1 from public.cosmetic_defs d left join public.user_cosmetics c on c.code = d.code and c.user_id = uid
                                     where d.collection <> '' group by d.collection having count(*) = count(c.code))
    when 'ach_pass30'    then exists(select 1 from public.user_pass where user_id = uid and xp >= 6000)
    when 'ach_gift'      then exists(select 1 from public.gifts where giver = uid)
    when 'ach_wall'      then exists(select 1 from public.wall_comments where author = uid)
    when 'ach_review'    then exists(select 1 from public.reviews where user_id = uid)
    when 'ach_shot'      then exists(select 1 from public.shots where user_id = uid)
    when 'ach_pass10'    then exists(select 1 from public.user_pass where user_id = uid and xp >= 2000)
    else true end;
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
    'friendship_id', f.id, 'banner', public.style_of(p.id, 'banner'), 'title', public.style_of(p.id, 'title'), 'effect', public.style_of(p.id, 'effect'), 'plate', public.style_of(p.id, 'plate'), 'color', public.color_of_user(p.id), 'frame', public.frame_of_user(p.id),
    'is_public', p.is_public, 'visible', see);
  if not see then return base::json; end if;
  select * into s from public.presence_of(p.username);
  select public.get_stats(p.username)::jsonb into st;
  return (base || jsonb_build_object(
    'bio', p.bio, 'fav_game', p.fav_game,
    'since', (select created_at from auth.users where id = p.id),
    'online', s.online, 'playing', s.playing, 'game', s.game, 'activity', case when s.playing then p.activity else '' end, 'last_seen', s.last_seen, 'mode', p.mode, 'status_text', p.status_text, 'blocked', exists(select 1 from public.blocks where user_id = me and target = p.id),
    'total_seconds', coalesce((st->>'total_seconds')::bigint, 0), 'times_played', coalesce((st->>'times_played')::bigint, 0),
    'achievements', coalesce((select jsonb_agg(code) from public.user_achievements where user_id = p.id), '[]'::jsonb),
    'showcase', p.showcase, 'shots', coalesce((select jsonb_agg(jsonb_build_object('id', q.id, 'image', q.image, 'caption', q.caption)) from (select id, image, caption from public.shots where user_id = p.id order by id desc limit 6) q), '[]'::jsonb), 'reviews', (select count(*) from public.reviews where user_id = p.id),
    'game_achs', (select count(*) from public.user_game_achievements where user_id = p.id),
    'games', coalesce((select jsonb_agg(jsonb_build_object('game', t.game, 'seconds', t.seconds, 'last_played', t.last_played) order by t.last_played desc nulls last)
      from public.game_time t join public.games g on g.slug = t.game and g.status <> 'hidden' where t.user_id = p.id), '[]'::jsonb),
    'friends', coalesce((select jsonb_agg(jsonb_build_object('username', q.username, 'avatar', q.avatar)) from (
      select o.username, o.avatar from public.friendships x
      join public.profiles o on o.id = case when x.requester = p.id then x.addressee else x.requester end
      where x.status = 'accepted' and p.id in (x.requester, x.addressee) and o.is_public order by o.username limit 24) q), '[]'::jsonb)
  ))::json;
end; $$;
create or replace function public.activity_feed()
returns json language sql security definer set search_path = public stable as $$
  with who as (select auth.uid() as uid where auth.uid() is not null union select case when requester = auth.uid() then addressee else requester end from public.friendships where status = 'accepted' and auth.uid() in (requester, addressee)),
  ev as (
    select a.user_id, 'ach' as kind, a.code as what, '' as extra, a.unlocked_at as at from public.user_achievements a join who on who.uid = a.user_id
    union all select a.user_id, 'game_ach', d.title, a.game, a.unlocked_at from public.user_game_achievements a join who on who.uid = a.user_id join public.game_achievements d on d.game = a.game and d.code = a.code and not d.secret
    union all select c.user_id, 'items', min(c.code), count(*)::text, max(c.bought_at) from public.user_cosmetics c join who on who.uid = c.user_id group by c.user_id, date_trunc('day', c.bought_at)
    union all select t.user_id, 'play', t.game, '', t.last_played from public.game_time t join who on who.uid = t.user_id join public.games g on g.slug = t.game and g.status <> 'hidden' where t.last_played is not null
    union all select s.user_id, 'shot', s.caption, coalesce(s.game, ''), s.created_at from public.shots s join who on who.uid = s.user_id
    union all select v.user_id, 'review', v.game, v.positive::text, v.updated_at from public.reviews v join who on who.uid = v.user_id
    union all select g.giver, 'gift', g.code, r.username, g.created_at from public.gifts g join who on who.uid = g.giver join who w2 on w2.uid = g.receiver join public.profiles r on r.id = g.receiver)
  select coalesce(json_agg(json_build_object('kind', e.kind, 'what', e.what, 'extra', e.extra, 'at', e.at, 'username', p.username, 'avatar', p.avatar,
    'color', public.color_of_user(p.id), 'frame', public.frame_of_user(p.id), 'me', p.id = auth.uid()) order by e.at desc), '[]'::json)
  from (select * from ev where at > now() - interval '30 days' order by at desc limit 50) e join public.profiles p on p.id = e.user_id;
$$;
create or replace function public.audit_kind(p_action text)
returns text language sql immutable as $$
  select case when p_action in ('role', 'role_del') then 'team' when p_action in ('coins', 'season', 'promo', 'promo_del') then 'money'
    when p_action like 'news%' or p_action like 'game%' or p_action like 'ach%' or p_action like 'event%' or p_action like 'poll%' or p_action = 'broadcast' then 'content' else 'chat' end;
$$;
create or replace function public.inbox()
returns json language sql security definer set search_path = public stable as $$
  select json_build_object(
    'dms', coalesce((select json_agg(json_build_object('id', q.sender, 'username', p.username, 'n', q.n, 'invite', q.inv)) from (
        select sender, count(*) as n, (array_agg(invite order by id desc) filter (where invite <> '' and created_at > now() - interval '10 minutes'))[1] as inv
        from public.messages where recipient = auth.uid() and read_at is null and not deleted group by sender) q join public.profiles p on p.id = q.sender), '[]'::json),
    'groups', coalesce((select json_agg(json_build_object('id', g.id, 'username', g.name, 'n', q.n, 'invite', q.inv)) from (
        select m.group_id, count(*) as n, (array_agg(m.invite order by m.id desc) filter (where m.invite <> '' and m.created_at > now() - interval '10 minutes'))[1] as inv
        from public.group_messages m join public.group_members gm on gm.group_id = m.group_id and gm.user_id = auth.uid()
        where m.id > gm.read_id and m.sender <> auth.uid() and not m.deleted group by m.group_id) q join public.groups g on g.id = q.group_id), '[]'::json),
    'mentions', coalesce((select json_agg(json_build_object('channel', q.channel, 'name', c.name, 'n', q.n, 'last', q.last, 'by', (select p.username from public.community_messages m join public.profiles p on p.id = m.sender where m.id = q.last)))
        from (select m.channel, count(*) as n, max(m.id) as last from public.chat_mentions x join public.community_messages m on m.id = x.message_id
              left join public.chat_reads r on r.user_id = auth.uid() and r.channel = m.channel
              where x.user_id = auth.uid() and not m.deleted and m.id > coalesce(r.last_id, 0) group by m.channel) q join public.chat_channels c on c.slug = q.channel), '[]'::json),
    'gifts', coalesce((select json_agg(json_build_object('id', g.id, 'code', g.code, 'note', g.note, 'username', p.username, 'avatar', p.avatar) order by g.id) from public.gifts g
        left join public.profiles p on p.id = g.giver where g.receiver = auth.uid() and not g.seen), '[]'::json),
    'notices', coalesce((select json_agg(json_build_object('id', n.id, 'kind', n.kind, 'body', n.body, 'created_at', n.created_at) order by n.id) from public.notices n, public.profiles me
        where me.id = auth.uid() and n.id > me.notice_id and (n.target = me.id or (n.target is null and n.created_at > now() - interval '1 day'))), '[]'::json),
    'released', coalesce((select json_agg(json_build_object('game', g.slug, 'title', g.title)) from public.follows f join public.games g on g.slug = f.game where f.user_id = auth.uid() and not f.told and g.status = 'live'), '[]'::json),
    'wall', (select count(*) from public.wall_comments w join public.profiles me on me.id = w.target where w.target = auth.uid() and w.author <> w.target and w.id > me.wall_id));
$$;

do $$ declare t text; begin
  foreach t in array array['likes','comments','shots','reviews','follows','events','event_going','polls','poll_votes','promo_codes','promo_uses','promo_tries'] loop
    execute format('alter table public.%I enable row level security', t); execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;

-- ---------- PERMISOS: todo exige haber iniciado sesión; lo interno no se puede llamar desde fuera ----------
do $$ declare f record; begin
  for f in select p.oid::regprocedure as sig, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname in ('can_upload', 'own_image', 'chat_send', 'chat_feed', 'dm_feed', 'group_feed', 'mod_messages', 'send_image', 'like_set', 'comments_list', 'comment_add', 'comment_delete', 'news_social', 'gallery_feed', 'shot_add', 'shot_delete', 'review_save', 'review_delete', 'review_reply', 'reviews_list', 'game_follow', 'follows_seen', 'game_hub', 'xp_boost', 'pass_tick', 'pass_state', 'events_list', 'event_save', 'event_delete', 'event_join', 'poll_save', 'poll_vote', 'poll_delete', 'promo_list', 'promo_save', 'promo_delete', 'promo_redeem', 'founders', 'showcase_save', 'ach_ok', 'player_profile', 'activity_feed', 'audit_kind', 'inbox') loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.sig);
    if f.proname not in ('own_image', 'ach_ok', 'audit_kind', 'xp_boost') then execute format('grant execute on function %s to authenticated', f.sig); end if;
  end loop;
end $$;

notify pgrst, 'reload schema';

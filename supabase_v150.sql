-- ======================================================================
--  STUDIO ECLIPSE · v1.5.0
--  Chat por canales, regalos, clasificación semanal, estados, muro del perfil,
--  bloqueos, avisos del equipo y registro completo de administración.
--  Pega TODO en Supabase -> SQL Editor -> RUN. (Se puede ejecutar más de una vez.)
--  Necesita tener ya ejecutado supabase_v140.sql.
-- ======================================================================

-- ---------- TABLAS ----------
create table if not exists public.chat_channels (
  slug text primary key, name text not null, topic text not null default '', slow int not null default 0,
  staff boolean not null default false, sort int not null default 0
);
insert into public.chat_channels(slug, name, topic, staff, sort) select * from (values
  ('general', 'General', 'Habla de lo que quieras.', false, 0),
  ('anuncios', 'Anuncios', 'Solo escribe el equipo.', true, 1),
  ('buscar-grupo', 'Buscar grupo', 'Encuentra gente para jugar.', false, 2),
  ('ayuda', 'Ayuda', 'Dudas y problemas con los juegos o el launcher.', false, 3)) v
where not exists (select 1 from public.chat_channels);
insert into public.chat_channels(slug, name) values ('general', 'General') on conflict do nothing;

alter table public.community_messages add column if not exists channel text not null default 'general' references public.chat_channels(slug) on delete cascade;
alter table public.community_messages add column if not exists reply_to bigint references public.community_messages(id) on delete set null;
alter table public.community_messages add column if not exists edited_at timestamptz;
alter table public.community_messages add column if not exists pinned boolean not null default false;
create index if not exists community_by_channel on public.community_messages(channel, id);
create index if not exists community_by_sender on public.community_messages(sender, id);
create table if not exists public.chat_reactions (
  message_id bigint not null references public.community_messages(id) on delete cascade, user_id uuid not null references auth.users(id) on delete cascade,
  emoji text not null, primary key (message_id, user_id, emoji)
);
create table if not exists public.chat_mentions (
  message_id bigint not null references public.community_messages(id) on delete cascade, user_id uuid not null references auth.users(id) on delete cascade, primary key (user_id, message_id)
);
create table if not exists public.chat_reads (
  user_id uuid not null references auth.users(id) on delete cascade, channel text not null references public.chat_channels(slug) on delete cascade, last_id bigint not null default 0, primary key (user_id, channel)
);
create table if not exists public.chat_typing (
  user_id uuid primary key references auth.users(id) on delete cascade, channel text not null references public.chat_channels(slug) on delete cascade, at timestamptz not null default now()
);
create table if not exists public.chat_words (word text primary key);
create table if not exists public.blocks (
  user_id uuid not null references auth.users(id) on delete cascade, target uuid not null references auth.users(id) on delete cascade, created_at timestamptz not null default now(), primary key (user_id, target)
);
create table if not exists public.notices (
  id bigint generated always as identity primary key, target uuid references auth.users(id) on delete cascade, kind text not null default 'info', body text not null, author uuid, created_at timestamptz not null default now()
);
create table if not exists public.gifts (
  id bigint generated always as identity primary key, giver uuid references auth.users(id) on delete set null, receiver uuid not null references auth.users(id) on delete cascade,
  code text not null, note text not null default '', seen boolean not null default false, created_at timestamptz not null default now()
);
create table if not exists public.wall_comments (
  id bigint generated always as identity primary key, target uuid not null references auth.users(id) on delete cascade, author uuid not null references auth.users(id) on delete cascade,
  body text not null, created_at timestamptz not null default now()
);
create index if not exists wall_by_target on public.wall_comments(target, id);
create table if not exists public.week_claims (user_id uuid not null references auth.users(id) on delete cascade, week date not null, place int not null, primary key (user_id, week));
do $$ declare t text; begin
  foreach t in array array['chat_channels','chat_reactions','chat_mentions','chat_reads','chat_typing','chat_words','blocks','notices','gifts','wall_comments','week_claims'] loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

alter table public.messages       add column if not exists deleted boolean not null default false;
alter table public.messages       add column if not exists edited_at timestamptz;
alter table public.group_messages add column if not exists deleted boolean not null default false;
alter table public.group_messages add column if not exists edited_at timestamptz;
alter table public.profiles add column if not exists mode text not null default 'on';
alter table public.profiles add column if not exists status_text text not null default '';
alter table public.profiles add column if not exists notice_id bigint not null default 0;
alter table public.profiles add column if not exists wall_id bigint not null default 0;

-- ---------- CHAT POR CANALES ----------
-- Comprueba silencios, canales del equipo y palabras; devuelve si quien escribe es moderador.
create or replace function public.chat_can(p_body text)
returns boolean language plpgsql security definer set search_path = public stable as $$
declare me uuid := auth.uid(); md boolean := public.can_moderate(me); b text := lower(coalesce(p_body, ''));
begin
  if me is null then raise exception 'No autenticado'; end if;
  if exists(select 1 from public.chat_bans where user_id = me and until > now()) then raise exception 'Estás silenciado temporalmente en el chat'; end if;
  if length(trim(b)) = 0 then raise exception 'Escribe algo primero'; end if;
  if not md and exists(select 1 from public.chat_words w where (' ' || regexp_replace(b, '[^[:alnum:]]+', ' ', 'g') || ' ') like '% ' || replace(replace(w.word, '%', ''), '_', '') || ' %') then raise exception 'Tu mensaje tiene una palabra que no está permitida'; end if;
  return md;
end; $$;

create or replace function public.chat_send(p_channel text, p_body text, p_reply bigint default null)
returns bigint language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); b text := left(trim(coalesce(p_body, '')), 1000); md boolean; c public.chat_channels; last timestamptz; nid bigint;
begin
  md := public.chat_can(b);
  select * into c from public.chat_channels where slug = p_channel;
  if c.slug is null then raise exception 'Ese canal ya no existe'; end if;
  if c.staff and not md then raise exception 'En este canal solo escribe el equipo'; end if;
  if not md then
    -- Un envío cada vez por persona: dos a la vez no se saltan los límites.
    perform pg_advisory_xact_lock(hashtext('chat' || me::text));
    if (select count(*) from public.community_messages where sender = me and created_at > now() - interval '10 seconds') >= 5 then raise exception 'Vas muy rápido. Espera unos segundos.'; end if;
    if exists(select 1 from public.community_messages where sender = me and channel = c.slug and body = b and created_at > now() - interval '30 seconds') then raise exception 'Ya has enviado ese mensaje'; end if;
    select max(created_at) into last from public.community_messages where sender = me and channel = c.slug;
    if c.slow > 0 and last > now() - make_interval(secs => c.slow) then raise exception 'Modo lento: espera % s', ceil(c.slow - extract(epoch from now() - last)); end if;
  end if;
  insert into public.community_messages(sender, body, channel, reply_to)
    values (me, b, c.slug, (select id from public.community_messages where id = p_reply and channel = c.slug and not deleted)) returning id into nid;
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

create or replace function public.chat_channels_list()
returns json language sql security definer set search_path = public stable as $$
  select coalesce(json_agg(json_build_object('slug', c.slug, 'name', c.name, 'topic', c.topic, 'slow', c.slow, 'staff', c.staff, 'sort', c.sort,
    -- Canal nunca abierto: solo cuenta como nuevo lo de los últimos 7 días.
    'unread', exists(select 1 from public.community_messages m where m.channel = c.slug and m.id > coalesce(r.last_id, 0) and m.sender <> auth.uid() and not m.deleted and (r.last_id is not null or m.created_at > now() - interval '7 days')),
    'mentions', (select count(*) from public.chat_mentions x join public.community_messages m on m.id = x.message_id where x.user_id = auth.uid() and m.channel = c.slug and not m.deleted and m.id > coalesce(r.last_id, 0))
  ) order by c.sort, c.name), '[]'::json)
  from public.chat_channels c left join public.chat_reads r on r.user_id = auth.uid() and r.channel = c.slug where auth.uid() is not null;
$$;

-- Últimos mensajes de un canal (o los anteriores a p_before). Leerlo lo marca como leído.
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
      select m.id, p.username, m.sender = me as mine, case when m.deleted then '' else m.body end as body, m.deleted, m.created_at, m.edited_at, m.pinned,
             p.avatar, public.color_of_user(p.id) as color, public.frame_of_user(p.id) as frame, public.style_of(p.id, 'title') as title,
             case when public.is_owner(p.id) then 'owner' when exists(select 1 from public.app_roles a where a.user_id = p.id) then 'team' end as role,
             exists(select 1 from public.chat_mentions x where x.message_id = m.id and x.user_id = me) as ping,
             (select json_build_object('id', q.id, 'username', qp.username, 'body', case when q.deleted then '' else left(q.body, 90) end) from public.community_messages q join public.profiles qp on qp.id = q.sender where q.id = m.reply_to) as reply,
             (select json_agg(json_build_object('e', t.emoji, 'n', t.n, 'me', t.mine) order by t.n desc, t.emoji) from (select emoji, count(*) as n, bool_or(user_id = me) as mine from public.chat_reactions where message_id = m.id group by emoji) t) as reacts
      from public.community_messages m join public.profiles p on p.id = m.sender
      where m.channel = p_channel and (p_before is null or m.id < p_before) and not exists(select 1 from public.blocks k where k.user_id = me and k.target = m.sender)
      order by m.id desc limit 60) r), '[]'::json),
    'pins', coalesce((select json_agg(json_build_object('id', m.id, 'username', p.username, 'body', m.body, 'created_at', m.created_at) order by m.id desc)
      from public.community_messages m join public.profiles p on p.id = m.sender where m.channel = p_channel and m.pinned and not m.deleted), '[]'::json),
    'typing', coalesce((select json_agg(p.username) from public.chat_typing t join public.profiles p on p.id = t.user_id
      where t.channel = p_channel and t.user_id <> me and t.at > now() - interval '7 seconds' and not exists(select 1 from public.blocks k where k.user_id = me and k.target = t.user_id)), '[]'::json));
end; $$;
create or replace function public.chat_typing(p_channel text)
returns void language sql security definer set search_path = public as $$
  insert into public.chat_typing(user_id, channel) select auth.uid(), slug from public.chat_channels where slug = p_channel and auth.uid() is not null
  on conflict (user_id) do update set channel = excluded.channel, at = now();
$$;
create or replace function public.chat_edit(p_id bigint, p_body text)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.chat_can(p_body);
  update public.community_messages set body = left(trim(p_body), 1000), edited_at = now() where id = p_id and sender = auth.uid() and not deleted and created_at > now() - interval '1 day';
  if not found then raise exception 'Solo puedes editar tus mensajes de las últimas 24 horas'; end if;
end; $$;
-- Cada uno borra lo suyo; el equipo, lo de cualquiera (y queda en el registro).
create or replace function public.chat_delete(p_id bigint)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); m public.community_messages; u text;
begin
  select * into m from public.community_messages where id = p_id and not deleted;
  if m.id is null then return; end if;
  if m.sender <> me or me is null then
    select username into u from public.profiles where id = m.sender;
    perform public.mod_target(u);
    perform public.log_mod('delete', u, left(m.body, 200));
  end if;
  update public.community_messages set deleted = true, pinned = false where id = p_id;
end; $$;
create or replace function public.community_delete(p_id bigint)
returns void language sql security definer set search_path = public as $$ select public.chat_delete(p_id); $$;
create or replace function public.chat_react(p_id bigint, p_emoji text)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'No autenticado'; end if;
  if p_emoji <> all(array['👍','❤️','😂','😮','😢','🔥','🎉','👀']) then raise exception 'Reacción no válida'; end if;
  delete from public.chat_reactions where message_id = p_id and user_id = me and emoji = p_emoji;
  if not found then insert into public.chat_reactions select id, me, p_emoji from public.community_messages where id = p_id and not deleted on conflict do nothing; end if;
end; $$;
create or replace function public.chat_pin(p_id bigint, p_on boolean)
returns void language plpgsql security definer set search_path = public as $$
declare m public.community_messages;
begin
  if not public.can_moderate(auth.uid()) then raise exception 'Sin permiso'; end if;
  select * into m from public.community_messages where id = p_id and not deleted;
  if m.id is null then return; end if;
  if p_on and (select count(*) from public.community_messages where channel = m.channel and pinned) >= 10 then raise exception 'Ya hay 10 mensajes fijados. Quita alguno primero.'; end if;
  update public.community_messages set pinned = p_on where id = p_id;
  perform public.log_mod(case when p_on then 'pin' else 'unpin' end, (select username from public.profiles where id = m.sender), left(m.body, 200));
end; $$;
-- Launchers anteriores: siguen funcionando y ven solo el canal General.
create or replace function public.community_send(p_body text)
returns void language sql security definer set search_path = public as $$ select public.chat_send('general', p_body, null); $$;
create or replace function public.community_feed()
returns json language sql security definer set search_path = public as $$ select public.chat_feed('general', null)->'rows'; $$;
create or replace function public.community_history()
returns table(id bigint, username text, mine boolean, body text, deleted boolean, created_at timestamptz, color text)
language sql security definer set search_path = public as $$
  select m.id, p.username, m.sender = auth.uid(), m.body, m.deleted, m.created_at,
         public.color_of_user(m.sender)
  from public.community_messages m
  join public.profiles p on p.id = m.sender
  where m.channel = 'general' and auth.uid() is not null
  order by m.id desc limit 100;
$$;

-- ---------- PRIVADOS Y GRUPOS: borrar, editar y visto ----------
create or replace function public.msg_delete(p_kind text, p_id bigint)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_kind = 'dm' then update public.messages set deleted = true, body = '', invite = '' where id = p_id and sender = auth.uid();
  else update public.group_messages m set deleted = true, body = '', invite = '' where id = p_id and public.in_group(m.group_id)
    and (sender = auth.uid() or exists(select 1 from public.groups g where g.id = m.group_id and g.owner = auth.uid())); end if;
  if not found then raise exception 'No puedes borrar ese mensaje'; end if;
end; $$;
create or replace function public.msg_edit(p_kind text, p_id bigint, p_body text)
returns void language plpgsql security definer set search_path = public as $$
declare b text := left(trim(coalesce(p_body, '')), 2000);
begin
  if b = '' then raise exception 'Escribe algo primero'; end if;
  if p_kind = 'dm' then update public.messages set body = b, edited_at = now() where id = p_id and sender = auth.uid() and not deleted and invite = '' and created_at > now() - interval '1 day';
  else update public.group_messages m set body = b, edited_at = now() where id = p_id and sender = auth.uid() and public.in_group(m.group_id) and not deleted and invite = '' and created_at > now() - interval '1 day'; end if;
  if not found then raise exception 'Solo puedes editar tus mensajes de las últimas 24 horas'; end if;
end; $$;
create or replace function public.dm_feed(p_with uuid)
returns json language sql security definer set search_path = public stable as $$
  select coalesce(json_agg(r order by r.id desc), '[]'::json) from (
    select id, sender = auth.uid() as mine, body, invite, created_at, deleted, edited_at, sender = auth.uid() and read_at is not null as seen from public.messages
    where (sender = auth.uid() and recipient = p_with) or (sender = p_with and recipient = auth.uid()) order by id desc limit 100) r;
$$;
create or replace function public.group_feed(p_group bigint)
returns json language plpgsql security definer set search_path = public as $$
begin
  if not public.in_group(p_group) then raise exception 'No estás en ese grupo'; end if;
  update public.group_members set read_id = greatest(read_id, coalesce((select max(id) from public.group_messages where group_id = p_group), 0))
    where group_id = p_group and user_id = auth.uid();
  return (select coalesce(json_agg(r order by r.id desc), '[]'::json) from (
    select m.id, p.username, m.sender = auth.uid() as mine, m.body, m.invite, m.created_at, m.deleted, m.edited_at, p.avatar,
           public.color_of_user(p.id) as color, public.frame_of_user(p.id) as frame
    from public.group_messages m join public.profiles p on p.id = m.sender where m.group_id = p_group order by m.id desc limit 100) r);
end; $$;

-- ---------- BLOQUEAR JUGADORES ----------
create or replace function public.no_blocked_friend()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if exists(select 1 from public.blocks where (user_id = new.requester and target = new.addressee) or (user_id = new.addressee and target = new.requester)) then raise exception 'No puedes añadir a ese jugador'; end if;
  return new;
end; $$;
drop trigger if exists no_blocked_friend on public.friendships;
create trigger no_blocked_friend before insert on public.friendships for each row execute function public.no_blocked_friend();
create or replace function public.block_user(p_username text, p_on boolean)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); tgt uuid;
begin
  if me is null then raise exception 'No autenticado'; end if;
  select id into tgt from public.profiles where lower(username) = lower(p_username) and id <> me;
  if tgt is null then raise exception 'No existe ese usuario'; end if;
  if not p_on then delete from public.blocks where user_id = me and target = tgt; return; end if;
  insert into public.blocks(user_id, target) values (me, tgt) on conflict do nothing;
  delete from public.friendships where (requester = me and addressee = tgt) or (requester = tgt and addressee = me);
  delete from public.wall_comments where target = me and author = tgt;
end; $$;
create or replace function public.blocks_list()
returns json language sql security definer set search_path = public stable as $$
  select coalesce(json_agg(json_build_object('username', p.username, 'avatar', p.avatar) order by p.username), '[]'::json) from public.blocks b join public.profiles p on p.id = b.target where b.user_id = auth.uid();
$$;

-- ---------- ESTADO ----------
create or replace function public.set_status(p_mode text, p_text text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'No autenticado'; end if;
  update public.profiles set mode = case when p_mode in ('on', 'away', 'dnd') then p_mode else 'on' end, status_text = left(trim(coalesce(p_text, '')), 60) where id = auth.uid();
end; $$;

-- ---------- REGALOS ----------
create or replace function public.gift_cosmetic(p_to uuid, p_code text, p_note text)
returns json language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); cost int; bal int; n int;
begin
  if me is null then raise exception 'No autenticado'; end if;
  if not public.are_friends(me, p_to) then raise exception 'Solo puedes regalar a tus amigos'; end if;
  if not exists(select 1 from public.cosmetic_defs where code = p_code and not exclusive) then return json_build_object('ok', false, 'reason', 'bad'); end if;
  perform public.add_coins(me, 0);
  select coins into bal from public.user_progress where user_id = me for update;
  if (select count(*) from public.gifts where giver = me and created_at > now() - interval '1 day') >= 5 then return json_build_object('ok', false, 'reason', 'limit'); end if;
  cost := public.price_of(p_code);
  if bal < cost then return json_build_object('ok', false, 'reason', 'coins'); end if;
  insert into public.user_cosmetics(user_id, code) values (p_to, p_code) on conflict do nothing;
  get diagnostics n = row_count;
  if n = 0 then return json_build_object('ok', false, 'reason', 'owned'); end if;
  insert into public.gifts(giver, receiver, code, note) values (me, p_to, p_code, left(trim(coalesce(p_note, '')), 120));
  return json_build_object('ok', true, 'coins', public.add_coins(me, -cost));
end; $$;
create or replace function public.gifts_seen()
returns void language sql security definer set search_path = public as $$ update public.gifts set seen = true where receiver = auth.uid() and not seen; $$;

-- ---------- CLASIFICACIÓN ----------
-- Minutos jugados de una semana entre perfiles públicos.
create or replace function public.week_rank(p_week date)
returns table(user_id uuid, value bigint, place bigint) language sql security definer set search_path = public stable as $$
  select d.user_id, sum(d.minutes), rank() over (order by sum(d.minutes) desc) from public.play_days d join public.profiles p on p.id = d.user_id and p.is_public
  where d.day >= p_week and d.day < p_week + 7 group by d.user_id having sum(d.minutes) > 0;
$$;
create or replace function public.leaderboard(p_scope text, p_friends boolean default false)
returns json language plpgsql security definer set search_path = public stable as $$
declare me uuid := auth.uid(); wk date := date_trunc('week', current_date)::date; res json; pr json;
begin
  if me is null then raise exception 'No autenticado'; end if;
  with raw as (
    select x.user_id as uid, sum(x.minutes)::bigint as value from public.play_days x where p_scope in ('week', 'month') and x.day >= case when p_scope = 'week' then wk else date_trunc('month', current_date)::date end group by 1
    union all select t.user_id, sum(t.seconds)::bigint / 60 from public.game_time t where p_scope = 'all' group by 1
    union all select u.user_id, u.xp::bigint from public.user_pass u where p_scope = 'pass' and u.season = public.season_now()
    union all select a.user_id, count(*) from (select user_id from public.user_achievements union all select user_id from public.user_game_achievements) a where p_scope = 'ach' group by 1),
  ranked as (
    select raw.*, p.username, p.avatar, rank() over (order by value desc) as place, row_number() over (order by value desc, p.username) as rn from raw join public.profiles p on p.id = uid
    where value > 0 and (case when p_friends then uid = me or public.are_friends(me, uid) else p.is_public end))
  select json_agg(json_build_object('place', place, 'value', value, 'username', username, 'avatar', avatar, 'me', uid = me,
      'color', public.color_of_user(uid), 'frame', public.frame_of_user(uid), 'plate', public.style_of(uid, 'plate'), 'title', public.style_of(uid, 'title')) order by rn) into res from ranked where rn <= 50 or uid = me;
  select json_build_object('place', r.place, 'coins', case r.place when 1 then 500 when 2 then 300 else 150 end) into pr from public.week_rank(wk - 7) r
    where r.user_id = me and r.place <= 3 and r.value >= 60 and not exists(select 1 from public.week_claims c where c.user_id = me and c.week = wk - 7);
  return json_build_object('rows', coalesce(res, '[]'::json), 'ends', (wk + 7)::timestamp at time zone current_setting('TimeZone'), 'prize', pr,
    'public', (select is_public from public.profiles where id = me));
end; $$;
create or replace function public.week_claim()
returns json language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); wk date := date_trunc('week', current_date)::date - 7; pl int; n int;
begin
  select r.place into pl from public.week_rank(wk) r where r.user_id = me and r.place <= 3 and r.value >= 60;
  if pl is null then return json_build_object('ok', false); end if;
  insert into public.week_claims values (me, wk, pl) on conflict do nothing;
  get diagnostics n = row_count;
  if n = 0 then return json_build_object('ok', false); end if;
  n := case pl when 1 then 500 when 2 then 300 else 150 end;
  return json_build_object('ok', true, 'place', pl, 'awarded', n, 'coins', public.add_coins(me, n));
end; $$;

-- ---------- MURO DEL PERFIL ----------
create or replace function public.wall_feed(p_username text)
returns json language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); t public.profiles; fr boolean;
begin
  select * into t from public.profiles where lower(username) = lower(p_username);
  if me is null or t.id is null then return json_build_object('rows', '[]'::json, 'can', false); end if;
  fr := t.id = me or public.are_friends(me, t.id);
  if not (t.is_public or fr or public.is_staff(me)) then return json_build_object('rows', '[]'::json, 'can', false); end if;
  if t.id = me then update public.profiles set wall_id = m.id from (select max(id) as id from public.wall_comments where target = me) m where profiles.id = me and m.id > wall_id; end if;
  return json_build_object('can', fr, 'rows', coalesce((select json_agg(r order by r.id desc) from (
    select w.id, p.username, p.avatar, public.color_of_user(p.id) as color, public.frame_of_user(p.id) as frame, w.body, w.created_at, (w.author = me or w.target = me or public.can_moderate(me)) as del
    from public.wall_comments w join public.profiles p on p.id = w.author
    where w.target = t.id and not exists(select 1 from public.blocks k where k.user_id = me and k.target = w.author) order by w.id desc limit 30) r), '[]'::json));
end; $$;
create or replace function public.wall_post(p_username text, p_body text)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); tgt uuid;
begin
  perform public.chat_can(p_body);
  select id into tgt from public.profiles where lower(username) = lower(p_username);
  if tgt is null or not (tgt = me or public.are_friends(me, tgt)) then raise exception 'Solo los amigos pueden escribir aquí'; end if;
  if (select count(*) from public.wall_comments where author = me and created_at > now() - interval '1 day') >= 20 then raise exception 'Has escrito muchos comentarios hoy'; end if;
  insert into public.wall_comments(target, author, body) values (tgt, me, left(trim(p_body), 300));
end; $$;
create or replace function public.wall_delete(p_id bigint)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); w public.wall_comments; u text;
begin
  select * into w from public.wall_comments where id = p_id;
  if w.id is null then return; end if;
  if me is null or me not in (w.author, w.target) then
    select username into u from public.profiles where id = w.author;
    perform public.mod_target(u); perform public.log_mod('wall', u, left(w.body, 200));
  end if;
  delete from public.wall_comments where id = p_id;
end; $$;

-- ---------- ACTIVIDAD DE AMIGOS ----------
create or replace function public.activity_feed()
returns json language sql security definer set search_path = public stable as $$
  with who as (select auth.uid() as uid where auth.uid() is not null union select case when requester = auth.uid() then addressee else requester end from public.friendships where status = 'accepted' and auth.uid() in (requester, addressee)),
  ev as (
    select a.user_id, 'ach' as kind, a.code as what, '' as extra, a.unlocked_at as at from public.user_achievements a join who on who.uid = a.user_id
    union all select a.user_id, 'game_ach', d.title, a.game, a.unlocked_at from public.user_game_achievements a join who on who.uid = a.user_id join public.game_achievements d on d.game = a.game and d.code = a.code and not d.secret
    union all select c.user_id, 'items', min(c.code), count(*)::text, max(c.bought_at) from public.user_cosmetics c join who on who.uid = c.user_id group by c.user_id, date_trunc('day', c.bought_at)
    union all select t.user_id, 'play', t.game, '', t.last_played from public.game_time t join who on who.uid = t.user_id join public.games g on g.slug = t.game and g.status <> 'hidden' where t.last_played is not null
    union all select g.giver, 'gift', g.code, r.username, g.created_at from public.gifts g join who on who.uid = g.giver join who w2 on w2.uid = g.receiver join public.profiles r on r.id = g.receiver)
  select coalesce(json_agg(json_build_object('kind', e.kind, 'what', e.what, 'extra', e.extra, 'at', e.at, 'username', p.username, 'avatar', p.avatar,
    'color', public.color_of_user(p.id), 'frame', public.frame_of_user(p.id), 'me', p.id = auth.uid()) order by e.at desc), '[]'::json)
  from (select * from ev where at > now() - interval '30 days' order by at desc limit 50) e join public.profiles p on p.id = e.user_id;
$$;

-- ---------- ADMINISTRACIÓN: canales, palabras, avisos y registro ----------
create or replace function public.chat_admin()
returns json language plpgsql security definer set search_path = public stable as $$
begin
  if not public.can_moderate(auth.uid()) then raise exception 'Sin permiso'; end if;
  return json_build_object('channels', (select json_agg(json_build_object('slug', c.slug, 'name', c.name, 'topic', c.topic, 'slow', c.slow, 'staff', c.staff, 'sort', c.sort,
    'n', (select count(*) from public.community_messages m where m.channel = c.slug and not m.deleted)) order by c.sort, c.name) from public.chat_channels c),
    'words', coalesce((select json_agg(word order by word) from public.chat_words), '[]'::json));
end; $$;
create or replace function public.channel_save(p json)
returns void language plpgsql security definer set search_path = public as $$
declare s text := lower(coalesce(p->>'slug', ''));
begin
  if not public.is_owner(auth.uid()) then raise exception 'Solo el owner puede cambiar los canales'; end if;
  if s !~ '^[a-z0-9][a-z0-9-]{1,23}$' then raise exception 'Nombre de canal no válido'; end if;
  if length(trim(coalesce(p->>'name', ''))) = 0 then raise exception 'Escribe un nombre'; end if;
  if not exists(select 1 from public.chat_channels where slug = s) and (select count(*) from public.chat_channels) >= 20 then raise exception 'Como mucho 20 canales'; end if;
  insert into public.chat_channels(slug, name, topic, slow, staff, sort) values (s, left(trim(p->>'name'), 30), left(coalesce(p->>'topic', ''), 120), least(greatest(coalesce((p->>'slow')::int, 0), 0), 3600), coalesce((p->>'staff')::boolean, false), coalesce((p->>'sort')::int, 99))
  on conflict (slug) do update set name = excluded.name, topic = excluded.topic, slow = excluded.slow, staff = excluded.staff, sort = excluded.sort;
  perform public.log_mod('channel', '#' || s, trim(p->>'name'));
end; $$;
create or replace function public.channel_delete(p_slug text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_owner(auth.uid()) then raise exception 'Solo el owner puede cambiar los canales'; end if;
  if p_slug = 'general' then raise exception 'El canal General no se puede borrar'; end if;
  delete from public.chat_channels where slug = p_slug;
  if found then perform public.log_mod('channel_del', '#' || p_slug, ''); end if;
end; $$;
create or replace function public.channel_clear(p_slug text)
returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not public.is_owner(auth.uid()) then raise exception 'Solo el owner puede vaciar un canal'; end if;
  update public.community_messages set deleted = true, pinned = false where channel = p_slug and not deleted;
  get diagnostics n = row_count; perform public.log_mod('channel_clear', '#' || p_slug, n::text); return n;
end; $$;
create or replace function public.words_save(p_words text[])
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.can_moderate(auth.uid()) then raise exception 'Sin permiso'; end if;
  delete from public.chat_words where true;
  insert into public.chat_words select distinct left(trim(regexp_replace(lower(w), '[^[:alnum:]]+', ' ', 'g')), 40) from unnest(p_words[1:300]) w where trim(regexp_replace(w, '[^[:alnum:]]+', ' ', 'g')) <> '';
  perform public.log_mod('words', '', (select count(*) from public.chat_words)::text);
end; $$;
-- Mensajes de un jugador, borrados incluidos, para revisar un reporte.
create or replace function public.mod_messages(p_username text)
returns json language plpgsql security definer set search_path = public stable as $$
declare tgt uuid;
begin
  if not public.can_moderate(auth.uid()) then raise exception 'Sin permiso'; end if;
  select id into tgt from public.profiles where lower(username) = lower(p_username);
  return coalesce((select json_agg(r order by r.id desc) from (select id, channel, body, deleted, created_at from public.community_messages where sender = tgt order by id desc limit 60) r), '[]'::json);
end; $$;
create or replace function public.mod_purge(p_username text, p_hours int)
returns int language plpgsql security definer set search_path = public as $$
declare tgt uuid := public.mod_target(p_username); n int;
begin
  update public.community_messages set deleted = true, pinned = false where sender = tgt and not deleted and created_at > now() - make_interval(hours => least(greatest(p_hours, 1), 720));
  get diagnostics n = row_count; perform public.log_mod('purge', p_username, n::text); return n;
end; $$;
create or replace function public.mod_restore(p_id bigint)
returns void language plpgsql security definer set search_path = public as $$
declare u text; b text;
begin
  if not public.can_moderate(auth.uid()) then raise exception 'Sin permiso'; end if;
  update public.community_messages m set deleted = false from public.profiles p where m.id = p_id and m.deleted and p.id = m.sender returning p.username, m.body into u, b;
  if u is not null then perform public.log_mod('restore', u, left(b, 200)); end if;
end; $$;
create or replace function public.mod_warn(p_username text, p_body text)
returns void language plpgsql security definer set search_path = public as $$
declare tgt uuid := public.mod_target(p_username);
begin
  if length(trim(coalesce(p_body, ''))) = 0 then raise exception 'Escribe algo primero'; end if;
  insert into public.notices(target, kind, body, author) values (tgt, 'warn', left(trim(p_body), 400), auth.uid());
  perform public.log_mod('warn', p_username, left(trim(p_body), 200));
end; $$;
create or replace function public.broadcast(p_body text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_owner(auth.uid()) then raise exception 'Solo el owner puede avisar a todos'; end if;
  if length(trim(coalesce(p_body, ''))) = 0 then raise exception 'Escribe algo primero'; end if;
  insert into public.notices(kind, body, author) values ('info', left(trim(p_body), 400), auth.uid());
  perform public.log_mod('broadcast', '', left(trim(p_body), 200));
end; $$;
create or replace function public.notices_seen(p_id bigint)
returns void language sql security definer set search_path = public as $$ update public.profiles set notice_id = least(p_id, (select coalesce(max(id), 0) from public.notices)) where id = auth.uid() and notice_id < p_id; $$;

create or replace function public.audit_kind(p_action text)
returns text language sql immutable as $$
  select case when p_action in ('role', 'role_del') then 'team' when p_action in ('coins', 'season') then 'money'
    when p_action like 'news%' or p_action like 'game%' or p_action like 'ach%' or p_action = 'broadcast' then 'content' else 'chat' end;
$$;
-- El owner lo ve todo; los moderadores, solo lo de moderación.
create or replace function public.audit_log(p_kind text default '', p_q text default '', p_before bigint default null)
returns json language plpgsql security definer set search_path = public stable as $$
declare me uuid := auth.uid(); q text := lower(trim(coalesce(p_q, '')));
begin
  if not public.can_moderate(me) then raise exception 'Sin permiso'; end if;
  return coalesce((select json_agg(r order by r.id desc) from (
    select l.id, l.action, public.audit_kind(l.action) as kind, l.target, l.detail, l.created_at, p.username as by, p.avatar from public.mod_log l left join public.profiles p on p.id = l.actor
    where (public.is_owner(me) or public.audit_kind(l.action) = 'chat') and (coalesce(p_kind, '') = '' or public.audit_kind(l.action) = p_kind) and (p_before is null or l.id < p_before)
      and (q = '' or position(q in lower(l.target)) > 0 or position(q in lower(coalesce(p.username, ''))) > 0 or position(q in lower(l.detail)) > 0)
    order by l.id desc limit 50) r), '[]'::json);
end; $$;
-- Apunta solo los cambios hechos por una persona del equipo; se salta los borrados en cascada.
create or replace function public.note_audit()
returns trigger language plpgsql security definer set search_path = public as $$
declare o jsonb; n jsonb; r jsonb; ed text;
begin
  if auth.uid() is null or pg_trigger_depth() > 1 then return null; end if;
  if tg_op <> 'INSERT' then o := to_jsonb(old); end if;
  if tg_op <> 'DELETE' then n := to_jsonb(new); end if;
  if o - 'updated_at' = n - 'updated_at' then return null; end if;
  r := coalesce(n, o); ed := case tg_op when 'INSERT' then '' when 'UPDATE' then '_edit' else '_del' end;
  if tg_table_name = 'app_roles' then
    perform public.log_mod(case when tg_op = 'DELETE' then 'role_del' else 'role' end, (select username from public.profiles where id = (r->>'user_id')::uuid),
      case when tg_op = 'DELETE' then '' else concat_ws(',', case when (r->>'can_stats')::boolean then 'can_stats' end, case when (r->>'can_news')::boolean then 'can_news' end, case when (r->>'can_moderate')::boolean then 'can_moderate' end) end);
  elsif tg_table_name = 'announcements' then perform public.log_mod('news' || ed, '', r->>'title');
  elsif tg_table_name = 'games' then perform public.log_mod('game' || ed, '', r->>'title');
  elsif tg_table_name = 'game_achievements' then perform public.log_mod('ach' || ed, r->>'game', r->>'title');
  elsif tg_table_name = 'seasons' then perform public.log_mod('season', '', r->>'name');
  end if;
  return null;
end; $$;
do $$ declare t text; begin
  foreach t in array array['app_roles','announcements','games','game_achievements','seasons'] loop
    execute format('drop trigger if exists note_audit on public.%I', t);
    execute format('create trigger note_audit after insert or update or delete on public.%I for each row execute function public.note_audit()', t);
  end loop;
end $$;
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
  perform public.log_mod('coins', (select username from public.profiles where id = tgt), p_amount::text);
  return json_build_object('ok', true, 'coins', bal);
end; $$;
create or replace function public.mod_clear_profile(p_username text)
returns void language plpgsql security definer set search_path = public as $$
declare tgt uuid := public.mod_target(p_username);
begin
  update public.profiles set avatar = '', bio = '', status_text = '' where id = tgt; perform public.log_mod('clear', p_username, '');
end; $$;

-- ---------- LOGROS ----------
insert into public.achievement_defs(code, coins) values ('ach_gift', 100), ('ach_wall', 50) on conflict (code) do update set coins = excluded.coins;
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
    when 'ach_pass10'    then exists(select 1 from public.user_pass where user_id = uid and xp >= 2000)
    else true end;
$$;

-- ---------- PERFIL, AMIGOS Y AVISOS CON LO NUEVO ----------
create or replace function public.friends_list()
returns json language sql security definer set search_path = public stable as $$
  select coalesce(json_agg(r order by r.username), '[]'::json) from (
    select f.id as friendship_id, p.id as other_id, p.username, f.status,
           (f.addressee = auth.uid() and f.status = 'pending') as incoming,
           p.avatar, public.color_of_user(p.id) as color, public.frame_of_user(p.id) as frame, public.style_of(p.id, 'plate') as plate,
           -- Quien aún no ha aceptado no ve si estás conectado.
           (f.status = 'accepted' and s.online) as online, (f.status = 'accepted' and s.playing) as playing,
           case when f.status = 'accepted' then s.game else '' end as game,
           case when f.status = 'accepted' and s.playing then p.activity else '' end as activity,
           case when f.status = 'accepted' then s.last_seen end as last_seen,
           case when f.status = 'accepted' then p.mode else 'on' end as mode, case when f.status = 'accepted' then p.status_text else '' end as status_text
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
    'game_achs', (select count(*) from public.user_game_achievements where user_id = p.id),
    'games', coalesce((select jsonb_agg(jsonb_build_object('game', t.game, 'seconds', t.seconds, 'last_played', t.last_played) order by t.last_played desc nulls last)
      from public.game_time t join public.games g on g.slug = t.game and g.status <> 'hidden' where t.user_id = p.id), '[]'::jsonb),
    'friends', coalesce((select jsonb_agg(jsonb_build_object('username', q.username, 'avatar', q.avatar)) from (
      select o.username, o.avatar from public.friendships x
      join public.profiles o on o.id = case when x.requester = p.id then x.addressee else x.requester end
      where x.status = 'accepted' and p.id in (x.requester, x.addressee) and o.is_public order by o.username limit 24) q), '[]'::jsonb)
  ))::json;
end; $$;
create or replace function public.online_players()
returns json language sql security definer set search_path = public stable as $$
  select coalesce(json_agg(json_build_object('name', q.shown, 'hidden', not q.pub, 'playing', q.playing, 'game', q.game,
      'avatar', case when q.shown is not null then q.avatar else '' end,
      'color', case when q.shown is not null then public.color_of_user(q.id) end,
      'frame', case when q.shown is not null then public.frame_of_user(q.id) end,
      'plate', case when q.shown is not null then public.style_of(q.id, 'plate') end,
      'mode', case when q.shown is not null then q.mode end, 'status_text', case when q.shown is not null then q.status_text else '' end) order by q.pub desc, q.playing desc, q.shown), '[]'::json)
  from (
    select distinct on (lower(coalesce(pr.name,''))) pr.pub, pr.playing, coalesce(g.title,'') as game, p.id, coalesce(p.avatar,'') as avatar, p.mode, p.status_text,
      case when pr.pub or public.is_staff(auth.uid()) then coalesce(pr.name, 'Jugador') end as shown
    from public.presence pr
    left join public.profiles p on lower(p.username) = lower(pr.name)
    left join public.games g on g.slug = pr.game and pr.playing and g.status <> 'hidden'
    where pr.seen_at > now() - interval '90 seconds'
    order by lower(coalesce(pr.name,'')), pr.seen_at desc
  ) q;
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
    'wall', (select count(*) from public.wall_comments w join public.profiles me on me.id = w.target where w.target = auth.uid() and w.author <> w.target and w.id > me.wall_id));
$$;

-- ---------- PERMISOS: todo exige haber iniciado sesión; lo interno no se puede llamar desde fuera ----------
do $$ declare f record; begin
  for f in select p.oid::regprocedure as sig, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname in ('chat_can', 'chat_send', 'chat_channels_list', 'chat_feed', 'chat_typing', 'chat_edit', 'chat_delete', 'community_delete', 'chat_react', 'chat_pin', 'community_send', 'community_feed', 'community_history', 'msg_delete', 'msg_edit', 'dm_feed', 'group_feed', 'no_blocked_friend', 'block_user', 'blocks_list', 'set_status', 'gift_cosmetic', 'gifts_seen', 'week_rank', 'leaderboard', 'week_claim', 'wall_feed', 'wall_post', 'wall_delete', 'activity_feed', 'chat_admin', 'channel_save', 'channel_delete', 'channel_clear', 'words_save', 'mod_messages', 'mod_purge', 'mod_restore', 'mod_warn', 'broadcast', 'notices_seen', 'audit_kind', 'audit_log', 'note_audit', 'grant_coins', 'mod_clear_profile', 'ach_ok', 'friends_list', 'player_profile', 'online_players', 'inbox') loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.sig);
    if f.proname not in ('chat_can', 'note_audit', 'no_blocked_friend', 'week_rank', 'ach_ok', 'audit_kind', 'keeps_chat') then execute format('grant execute on function %s to authenticated', f.sig); end if;
    if f.proname = 'online_players' then execute format('grant execute on function %s to anon', f.sig); end if;
  end loop;
end $$;

notify pgrst, 'reload schema';

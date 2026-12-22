-- STUDIO ECLIPSE v2.1.0 — roles al estilo Discord, registro de mensajes borrados y poderes de fundador.
-- Ejecutar DESPUÉS de supabase_v200.sql. Se puede ejecutar más de una vez.

-- ---------- ROLES ----------
create table if not exists public.roles (
  id bigint generated always as identity primary key, name text not null, color text not null default '#c9a24b', icon text not null default 'star',
  hoist boolean not null default true, perms text[] not null default '{}', auto_hours int not null default 0, sort int not null default 0
);
create table if not exists public.user_roles (
  user_id uuid not null references auth.users(id) on delete cascade, role_id bigint not null references public.roles(id) on delete cascade,
  since timestamptz not null default now(), primary key (user_id, role_id)
);
create index if not exists user_roles_role on public.user_roles(role_id);
alter table public.roles enable row level security;
alter table public.user_roles enable row level security;
revoke all on public.roles, public.user_roles from anon, authenticated;
-- Un canal puede ser solo para un rol. Un rol en uso no se puede borrar: así el canal nunca queda abierto por error.
alter table public.chat_channels add column if not exists role_id bigint references public.roles(id);

/* Permiso por rol. Los roles automáticos (por horas) nunca dan permisos. */
create or replace function public.role_perm(uid uuid, p_perm text)
returns boolean language sql security definer set search_path = public stable as $$
  select exists(select 1 from public.user_roles u join public.roles r on r.id = u.role_id where u.user_id = uid and p_perm = any(r.perms));
$$;
create or replace function public.has_role(uid uuid, rid bigint)
returns boolean language sql security definer set search_path = public stable as $$
  select exists(select 1 from public.user_roles where user_id = uid and role_id = rid)
    or exists(select 1 from public.roles r where r.id = rid and r.auto_hours > 0 and (select coalesce(sum(seconds), 0) from public.game_time where user_id = uid) >= r.auto_hours * 3600);
$$;
create or replace function public.can_news(uid uuid)
returns boolean language sql security definer set search_path = public stable as $$
  select public.is_owner(uid) or coalesce((select can_news from public.app_roles where user_id = uid), false) or public.role_perm(uid, 'news');
$$;
create or replace function public.can_moderate(uid uuid)
returns boolean language sql security definer set search_path = public stable as $$
  select public.is_owner(uid) or coalesce((select can_moderate from public.app_roles where user_id = uid), false) or public.role_perm(uid, 'moderate');
$$;
create or replace function public.can_stats(uid uuid)
returns boolean language sql security definer set search_path = public stable as $$
  select public.is_owner(uid) or coalesce((select can_stats from public.app_roles where user_id = uid), false) or public.role_perm(uid, 'stats');
$$;
create or replace function public.is_staff(uid uuid)
returns boolean language sql security definer set search_path = public stable as $$ select public.can_stats(uid) or public.can_news(uid) or public.can_moderate(uid); $$;
create or replace function public.my_permissions()
returns json language sql security definer set search_path = public stable as $$
  select json_build_object('owner', public.is_owner(auth.uid()), 'can_stats', public.can_stats(auth.uid()), 'can_news', public.can_news(auth.uid()), 'can_moderate', public.can_moderate(auth.uid()));
$$;
create or replace function public.chan_ok(uid uuid, p_slug text)
returns boolean language sql security definer set search_path = public stable as $$
  select exists(select 1 from public.chat_channels c where c.slug = p_slug and (c.role_id is null or public.can_moderate(uid) or public.has_role(uid, c.role_id)));
$$;

/* Lista de roles y quién los tiene. Los permisos de cada rol solo los ve el owner. */
create or replace function public.roles_state()
returns json language sql security definer set search_path = public stable as $$
  with h as (select user_id, sum(seconds) as s from public.game_time group by user_id),
  m as (select user_id, role_id from public.user_roles union select h.user_id, r.id from public.roles r join h on r.auto_hours > 0 and h.s >= r.auto_hours * 3600)
  select case when auth.uid() is null then null else json_build_object(
    'roles', coalesce((select json_agg(json_build_object('id', r.id, 'name', r.name, 'color', r.color, 'icon', r.icon, 'hoist', r.hoist, 'auto_hours', r.auto_hours,
        'perms', case when public.is_owner(auth.uid()) then r.perms end, 'n', (select count(*) from m where m.role_id = r.id)) order by r.sort, r.id) from public.roles r), '[]'::json),
    'members', coalesce((select json_object_agg(q.username, q.ids) from (select p.username, json_agg(m.role_id order by r.sort, r.id) as ids from m join public.profiles p on p.id = m.user_id join public.roles r on r.id = m.role_id group by p.username) q), '{}'::json)) end;
$$;
create or replace function public.role_save(p json)
returns bigint language plpgsql security definer set search_path = public as $$
declare i bigint := (p->>'id')::bigint; n text := left(trim(coalesce(p->>'name', '')), 24); c text := lower(coalesce(p->>'color', '')); ic text := coalesce(p->>'icon', 'star');
  pr text[] := coalesce((select array_agg(distinct x) from json_array_elements_text(coalesce(p->'perms', '[]'::json)) x where x in ('stats', 'news', 'moderate')), '{}'); ah int := least(greatest(coalesce((p->>'auto_hours')::int, 0), 0), 10000);
begin
  if not public.is_owner(auth.uid()) then raise exception 'Solo el owner puede cambiar los roles'; end if;
  if length(n) = 0 then raise exception 'Escribe un nombre'; end if;
  if c !~ '^#[0-9a-f]{6}$' or ic !~ '^[a-z]{2,12}$' then raise exception 'Color o icono no válido'; end if;
  if ah > 0 and cardinality(pr) > 0 then raise exception 'Un rol automático no puede dar permisos'; end if;
  if exists(select 1 from public.roles where lower(name) = lower(n) and id is distinct from i) then raise exception 'Ya hay un rol con ese nombre'; end if;
  if i is null then
    if (select count(*) from public.roles) >= 30 then raise exception 'Como mucho 30 roles'; end if;
    insert into public.roles(name, color, icon, hoist, perms, auto_hours, sort) values (n, c, ic, coalesce((p->>'hoist')::boolean, true), pr, ah, coalesce((select max(sort) + 1 from public.roles), 0)) returning id into i;
    perform public.log_mod('roles_new', '', n);
  else
    update public.roles set name = n, color = c, icon = ic, hoist = coalesce((p->>'hoist')::boolean, true), perms = pr, auto_hours = ah where id = i;
    if not found then raise exception 'Ese rol ya no existe'; end if;
    perform public.log_mod('roles_edit', '', n);
  end if;
  return i;
end; $$;
create or replace function public.role_delete(p_id bigint)
returns void language plpgsql security definer set search_path = public as $$
declare n text; ch text;
begin
  if not public.is_owner(auth.uid()) then raise exception 'Solo el owner puede cambiar los roles'; end if;
  select name into ch from public.chat_channels where role_id = p_id limit 1;
  if ch is not null then raise exception 'Ese rol se usa en el canal %. Cambia el canal primero.', ch; end if;
  delete from public.roles where id = p_id returning name into n;
  if n is not null then perform public.log_mod('roles_del', '', n); end if;
end; $$;
create or replace function public.role_order(p_ids bigint[])
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_owner(auth.uid()) then raise exception 'Solo el owner puede cambiar los roles'; end if;
  update public.roles r set sort = q.n from unnest(p_ids) with ordinality q(id, n) where r.id = q.id;
end; $$;
create or replace function public.role_set(p_username text, p_role bigint, p_on boolean)
returns void language plpgsql security definer set search_path = public as $$
declare t public.profiles; n text;
begin
  if not public.is_owner(auth.uid()) then raise exception 'Solo el owner puede cambiar los roles'; end if;
  select * into t from public.profiles where lower(username) = lower(trim(p_username));
  if t.id is null then raise exception 'No existe ese usuario'; end if;
  select name into n from public.roles where id = p_role;
  if n is null then raise exception 'Ese rol ya no existe'; end if;
  if p_on then insert into public.user_roles(user_id, role_id) values (t.id, p_role) on conflict do nothing; else delete from public.user_roles where user_id = t.id and role_id = p_role; end if;
  if found then perform public.log_mod(case when p_on then 'member_add' else 'member_del' end, t.username, n); end if;
end; $$;

-- ---------- MENSAJES BORRADOS: nadie los ve, pero quedan guardados para el equipo ----------
alter table public.community_messages add column if not exists deleted_at timestamptz, add column if not exists deleted_by uuid references auth.users(id) on delete set null, add column if not exists original text;
create or replace function public.keep_message()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.deleted and not old.deleted then new.deleted_at := now(); new.deleted_by := auth.uid(); end if;
  if old.deleted and not new.deleted then new.deleted_at := null; new.deleted_by := null; end if;
  if new.body is distinct from old.body and old.original is null then new.original := old.body; end if;
  return new;
end; $$;
drop trigger if exists keep_message on public.community_messages;
create trigger keep_message before update on public.community_messages for each row execute function public.keep_message();
create index if not exists community_deleted on public.community_messages(deleted_at desc) where deleted;

create or replace function public.deleted_list(p_kind text default 'deleted', p_q text default '', p_skip int default 0)
returns json language plpgsql security definer set search_path = public stable as $$
declare q text := lower(trim(coalesce(p_q, '')));
begin
  if not public.can_moderate(auth.uid()) then raise exception 'Sin permiso'; end if;
  return coalesce((select json_agg(r order by r.at desc nulls last, r.id desc) from (
    select m.id, m.channel, p.username, p.avatar, m.body, m.original, m.image, m.deleted, m.created_at, case when p_kind = 'edited' then m.edited_at else m.deleted_at end as at, b.username as by, m.deleted_by = m.sender as self
    from public.community_messages m join public.profiles p on p.id = m.sender left join public.profiles b on b.id = m.deleted_by
    where case when p_kind = 'edited' then m.original is not null else m.deleted end
      and (q = '' or position(q in lower(p.username)) > 0 or position(q in lower(m.body)) > 0 or position(q in lower(coalesce(m.original, ''))) > 0)
    order by at desc nulls last, m.id desc offset greatest(p_skip, 0) limit 40) r), '[]'::json);
end; $$;
/* Borrado definitivo: solo el owner, y solo de mensajes que ya estaban borrados. */
create or replace function public.message_wipe(p_id bigint)
returns void language plpgsql security definer set search_path = public as $$
declare u uuid;
begin
  if not public.is_owner(auth.uid()) then raise exception 'Sin permiso'; end if;
  delete from public.community_messages where id = p_id and deleted returning sender into u;
  if u is not null then perform public.log_mod('wipe', (select username from public.profiles where id = u), ''); end if;
end; $$;

create or replace function public.chat_feed(p_channel text, p_before bigint default null)
returns json language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); top bigint; md boolean := public.can_moderate(auth.uid());
begin
  if me is null then raise exception 'No autenticado'; end if;
  if not public.chan_ok(me, p_channel) then return json_build_object('rows', '[]'::json, 'pins', '[]'::json, 'typing', '[]'::json); end if;
  if p_before is null then
    select max(id) into top from public.community_messages where channel = p_channel;
    if top is not null then
      insert into public.chat_reads as r (user_id, channel, last_id) values (me, p_channel, top) on conflict (user_id, channel) do update set last_id = excluded.last_id where r.last_id < excluded.last_id;
    end if;
  end if;
  return json_build_object(
    'rows', coalesce((select json_agg(r order by r.id desc) from (
      select m.id, p.username, m.sender = me as mine, m.body, m.image, case when m.deleted then (select username from public.profiles where id = m.deleted_by) end as by, m.deleted, m.created_at, m.edited_at, m.pinned,
             p.avatar, public.color_of_user(p.id) as color, public.frame_of_user(p.id) as frame, public.style_of(p.id, 'title') as title,
             case when public.is_owner(p.id) then 'owner' when public.is_staff(p.id) then 'team' end as role,
             exists(select 1 from public.chat_mentions x where x.message_id = m.id and x.user_id = me) as ping,
             (select json_build_object('id', q.id, 'username', qp.username, 'body', case when q.deleted then '' else coalesce(nullif(left(q.body, 90), ''), case when q.image <> '' then '🖼️' else '' end) end) from public.community_messages q join public.profiles qp on qp.id = q.sender where q.id = m.reply_to) as reply,
             (select json_agg(json_build_object('e', t.emoji, 'n', t.n, 'me', t.mine) order by t.n desc, t.emoji) from (select emoji, count(*) as n, bool_or(user_id = me) as mine from public.chat_reactions where message_id = m.id group by emoji) t) as reacts
      from public.community_messages m join public.profiles p on p.id = m.sender
      where m.channel = p_channel and (md or not m.deleted) and (p_before is null or m.id < p_before) and not exists(select 1 from public.blocks k where k.user_id = me and k.target = m.sender)
      order by m.id desc limit 60) r), '[]'::json),
    'pins', coalesce((select json_agg(json_build_object('id', m.id, 'username', p.username, 'body', m.body, 'image', m.image, 'created_at', m.created_at) order by m.id desc)
      from public.community_messages m join public.profiles p on p.id = m.sender where m.channel = p_channel and m.pinned and not m.deleted), '[]'::json),
    'typing', coalesce((select json_agg(p.username) from public.chat_typing t join public.profiles p on p.id = t.user_id
      where t.channel = p_channel and t.user_id <> me and t.at > now() - interval '7 seconds' and not exists(select 1 from public.blocks k where k.user_id = me and k.target = t.user_id)), '[]'::json));
end; $$;

create or replace function public.community_history()
returns table(id bigint, username text, mine boolean, body text, deleted boolean, created_at timestamptz, color text)
language sql security definer set search_path = public as $$
  select m.id, p.username, m.sender = auth.uid(), m.body, m.deleted, m.created_at,
         public.color_of_user(m.sender)
  from public.community_messages m
  join public.profiles p on p.id = m.sender
  where m.channel = 'general' and auth.uid() is not null and not m.deleted
  order by m.id desc limit 100;
$$;

create or replace function public.chat_send(p_channel text, p_body text, p_reply bigint default null, p_image text default '')
returns bigint language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); b text := left(trim(coalesce(p_body, '')), 1000); md boolean; c public.chat_channels; last timestamptz; img text := public.own_image(p_image); nid bigint;
begin
  md := public.chat_can(case when b = '' and img <> '' then 'x' else b end);
  select * into c from public.chat_channels where slug = p_channel;
  if c.slug is null or not public.chan_ok(me, c.slug) then raise exception 'Ese canal ya no existe'; end if;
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
    where u <> me and public.chan_ok(u, c.slug) and not exists(select 1 from public.blocks k where k.user_id = u and k.target = me) limit 20 on conflict do nothing;
  delete from public.chat_typing where user_id = me;
  return nid;
end; $$;

create or replace function public.chat_channels_list()
returns json language sql security definer set search_path = public stable as $$
  select coalesce(json_agg(json_build_object('slug', c.slug, 'name', c.name, 'topic', c.topic, 'slow', c.slow, 'staff', c.staff, 'sort', c.sort, 'role_id', c.role_id,
    -- Canal nunca abierto: solo cuenta como nuevo lo de los últimos 7 días.
    'unread', exists(select 1 from public.community_messages m where m.channel = c.slug and m.id > coalesce(r.last_id, 0) and m.sender <> auth.uid() and not m.deleted and (r.last_id is not null or m.created_at > now() - interval '7 days')),
    'mentions', (select count(*) from public.chat_mentions x join public.community_messages m on m.id = x.message_id where x.user_id = auth.uid() and m.channel = c.slug and not m.deleted and m.id > coalesce(r.last_id, 0))
  ) order by c.sort, c.name), '[]'::json)
  from public.chat_channels c left join public.chat_reads r on r.user_id = auth.uid() and r.channel = c.slug where auth.uid() is not null and public.chan_ok(auth.uid(), c.slug);
$$;

create or replace function public.chat_admin()
returns json language plpgsql security definer set search_path = public stable as $$
begin
  if not public.can_moderate(auth.uid()) then raise exception 'Sin permiso'; end if;
  return json_build_object('channels', (select json_agg(json_build_object('slug', c.slug, 'name', c.name, 'topic', c.topic, 'slow', c.slow, 'staff', c.staff, 'sort', c.sort, 'role_id', c.role_id,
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
  insert into public.chat_channels(slug, name, topic, slow, staff, sort, role_id) values (s, left(trim(p->>'name'), 30), left(coalesce(p->>'topic', ''), 120), least(greatest(coalesce((p->>'slow')::int, 0), 0), 3600), coalesce((p->>'staff')::boolean, false), coalesce((p->>'sort')::int, 99), case when s <> 'general' then (p->>'role_id')::bigint end)
  on conflict (slug) do update set name = excluded.name, topic = excluded.topic, slow = excluded.slow, staff = excluded.staff, sort = excluded.sort, role_id = excluded.role_id;
  perform public.log_mod('channel', '#' || s, trim(p->>'name'));
end; $$;

create or replace function public.chat_react(p_id bigint, p_emoji text)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'No autenticado'; end if;
  if p_emoji <> all(array['👍','❤️','😂','😮','😢','🔥','🎉','👀']) then raise exception 'Reacción no válida'; end if;
  delete from public.chat_reactions where message_id = p_id and user_id = me and emoji = p_emoji;
  if not found then insert into public.chat_reactions select id, me, p_emoji from public.community_messages where id = p_id and not deleted and public.chan_ok(me, channel) on conflict do nothing; end if;
end; $$;

create or replace function public.chat_typing(p_channel text)
returns void language sql security definer set search_path = public as $$
  insert into public.chat_typing(user_id, channel) select auth.uid(), slug from public.chat_channels where slug = p_channel and auth.uid() is not null and public.chan_ok(auth.uid(), p_channel)
  on conflict (user_id) do update set channel = excluded.channel, at = now();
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
              where x.user_id = auth.uid() and public.chan_ok(auth.uid(), m.channel) and not m.deleted and m.id > coalesce(r.last_id, 0) group by m.channel) q join public.chat_channels c on c.slug = q.channel), '[]'::json),
    'gifts', coalesce((select json_agg(json_build_object('id', g.id, 'code', g.code, 'note', g.note, 'username', p.username, 'avatar', p.avatar) order by g.id) from public.gifts g
        left join public.profiles p on p.id = g.giver where g.receiver = auth.uid() and not g.seen), '[]'::json),
    'notices', coalesce((select json_agg(json_build_object('id', n.id, 'kind', n.kind, 'body', n.body, 'created_at', n.created_at) order by n.id) from public.notices n, public.profiles me
        where me.id = auth.uid() and n.id > me.notice_id and (n.target = me.id or (n.target is null and n.created_at > now() - interval '1 day'))), '[]'::json),
    'released', coalesce((select json_agg(json_build_object('game', g.slug, 'title', g.title)) from public.follows f join public.games g on g.slug = f.game where f.user_id = auth.uid() and not f.told and g.status = 'live'), '[]'::json),
    'wall', (select count(*) from public.wall_comments w join public.profiles me on me.id = w.target where w.target = auth.uid() and w.author <> w.target and w.id > me.wall_id));
$$;

create or replace function public.players_admin(p_q text)
returns json language plpgsql security definer set search_path = public stable as $$
declare me uuid := auth.uid();
begin
  if not (public.can_moderate(me) or public.can_stats(me)) then raise exception 'Sin permiso'; end if;
  return coalesce((select json_agg(r) from (
    select p.username, p.avatar, u.created_at as since, coalesce(s.total_seconds, 0) as seconds, coalesce(s.times_played, 0) as times, s.last_played,
           coalesce(g.coins, 0) as coins, b.until as muted, case when public.is_owner(p.id) then 'owner' when public.is_staff(p.id) then 'team' end as role
    from public.profiles p join auth.users u on u.id = p.id left join public.player_stats s on s.name = p.username
    left join public.user_progress g on g.user_id = p.id left join public.chat_bans b on b.user_id = p.id and b.until > now()
    where coalesce(trim(p_q), '') = '' or position(lower(trim(p_q)) in lower(p.username)) > 0
    order by coalesce(s.total_seconds, 0) desc, p.username limit 100) r), '[]'::json);
end; $$;

-- ---------- PODERES DE FUNDADOR: tener y regalar cualquier cosa sin pagar ----------
alter table public.user_cosmetics add column if not exists granted boolean not null default false;
alter table public.user_pass add column if not exists granted boolean not null default false;
create or replace function public.owner_grant(p_action text, p_user text default '', p_code text default '')
returns json language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); t public.profiles; s bigint := public.season_now(); n int := 0;
begin
  if not public.is_owner(me) then raise exception 'Sin permiso'; end if;
  if coalesce(trim(p_user), '') = '' then select * into t from public.profiles where id = me; else select * into t from public.profiles where lower(username) = lower(trim(p_user)); end if;
  if t.id is null then raise exception 'No existe ese usuario'; end if;
  if p_action in ('premium', 'max', 'reset_pass') and s is null then raise exception 'No hay ninguna temporada activa'; end if;
  if p_action in ('reset_pass', 'reset_items') and t.id <> me then raise exception 'Eso solo puedes hacerlo con tu cuenta'; end if;
  perform public.add_coins(t.id, 0);
  if p_action = 'item' then
    if not exists(select 1 from public.cosmetic_defs where code = p_code) then raise exception 'Ese artículo no existe'; end if;
    insert into public.user_cosmetics(user_id, code, granted) values (t.id, p_code, true) on conflict do nothing; get diagnostics n = row_count;
  elsif p_action = 'items' then
    insert into public.user_cosmetics(user_id, code, granted) select t.id, code, true from public.cosmetic_defs on conflict do nothing; get diagnostics n = row_count;
  elsif p_action = 'premium' then
    perform public.add_xp(t.id, 0); update public.user_pass set premium = true where user_id = t.id and season = s and not premium; get diagnostics n = row_count;
  elsif p_action = 'max' then
    perform public.add_xp(t.id, 0); update public.user_pass set premium = true, granted = true, xp = greatest(xp, (select max(level) * 200 from public.pass_rewards)) where user_id = t.id and season = s; n := 1;
  elsif p_action = 'reset_pass' then
    delete from public.user_pass where user_id = me and season = s; n := 1;
  elsif p_action = 'reset_items' then
    delete from public.user_cosmetics where user_id = me and granted; get diagnostics n = row_count;
    update public.user_progress g set name_color = (select code from public.user_cosmetics where user_id = me and code = g.name_color), avatar_frame = (select code from public.user_cosmetics where user_id = me and code = g.avatar_frame),
      banner = (select code from public.user_cosmetics where user_id = me and code = g.banner), title = (select code from public.user_cosmetics where user_id = me and code = g.title),
      effect = (select code from public.user_cosmetics where user_id = me and code = g.effect), plate = (select code from public.user_cosmetics where user_id = me and code = g.plate) where user_id = me;
  else raise exception 'Acción no válida'; end if;
  if n > 0 then perform public.log_mod('grant', t.username, p_action || case when p_action = 'item' then ':' || p_code else '' end); end if;
  return json_build_object('ok', true, 'n', n);
end; $$;

-- Lo desbloqueado gratis no sale en la actividad de los amigos ni en la clasificación del pase.
create or replace function public.activity_feed()
returns json language sql security definer set search_path = public stable as $$
  with who as (select auth.uid() as uid where auth.uid() is not null union select case when requester = auth.uid() then addressee else requester end from public.friendships where status = 'accepted' and auth.uid() in (requester, addressee)),
  ev as (
    select a.user_id, 'ach' as kind, a.code as what, '' as extra, a.unlocked_at as at from public.user_achievements a join who on who.uid = a.user_id
    union all select a.user_id, 'game_ach', d.title, a.game, a.unlocked_at from public.user_game_achievements a join who on who.uid = a.user_id join public.game_achievements d on d.game = a.game and d.code = a.code and not d.secret
    union all select c.user_id, 'items', min(c.code), count(*)::text, max(c.bought_at) from public.user_cosmetics c join who on who.uid = c.user_id where not c.granted group by c.user_id, date_trunc('day', c.bought_at)
    union all select t.user_id, 'play', t.game, '', t.last_played from public.game_time t join who on who.uid = t.user_id join public.games g on g.slug = t.game and g.status <> 'hidden' where t.last_played is not null
    union all select s.user_id, 'shot', s.caption, coalesce(s.game, ''), s.created_at from public.shots s join who on who.uid = s.user_id
    union all select v.user_id, 'review', v.game, v.positive::text, v.updated_at from public.reviews v join who on who.uid = v.user_id
    union all select g.giver, 'gift', g.code, r.username, g.created_at from public.gifts g join who on who.uid = g.giver join who w2 on w2.uid = g.receiver join public.profiles r on r.id = g.receiver)
  select coalesce(json_agg(json_build_object('kind', e.kind, 'what', e.what, 'extra', e.extra, 'at', e.at, 'username', p.username, 'avatar', p.avatar,
    'color', public.color_of_user(p.id), 'frame', public.frame_of_user(p.id), 'me', p.id = auth.uid()) order by e.at desc), '[]'::json)
  from (select * from ev where at > now() - interval '30 days' order by at desc limit 50) e join public.profiles p on p.id = e.user_id;
$$;

create or replace function public.leaderboard(p_scope text, p_friends boolean default false)
returns json language plpgsql security definer set search_path = public stable as $$
declare me uuid := auth.uid(); wk date := date_trunc('week', current_date)::date; res json; pr json;
begin
  if me is null then raise exception 'No autenticado'; end if;
  with raw as (
    select x.user_id as uid, sum(x.minutes)::bigint as value from public.play_days x where p_scope in ('week', 'month') and x.day >= case when p_scope = 'week' then wk else date_trunc('month', current_date)::date end group by 1
    union all select t.user_id, sum(t.seconds)::bigint / 60 from public.game_time t where p_scope = 'all' group by 1
    union all select u.user_id, u.xp::bigint from public.user_pass u where p_scope = 'pass' and not u.granted and u.season = public.season_now()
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

create or replace function public.audit_kind(p_action text)
returns text language sql immutable as $$
  select case when p_action in ('role', 'role_del', 'roles_new', 'roles_edit', 'roles_del', 'member_add', 'member_del') then 'team' when p_action in ('coins', 'season', 'promo', 'promo_del', 'grant') then 'money'
    when p_action like 'news%' or p_action like 'game%' or p_action like 'ach%' or p_action like 'event%' or p_action like 'poll%' or p_action = 'broadcast' then 'content' else 'chat' end;
$$;

-- ---------- PERMISOS: todo exige haber iniciado sesión; lo interno no se puede llamar desde fuera ----------
do $$ declare f record; begin
  for f in select p.oid::regprocedure as sig, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname in ('role_perm', 'has_role', 'can_news', 'can_moderate', 'can_stats', 'is_staff', 'my_permissions', 'chan_ok', 'roles_state', 'role_save', 'role_delete', 'role_order', 'role_set', 'keep_message', 'deleted_list', 'message_wipe', 'chat_feed', 'community_history', 'chat_send', 'chat_channels_list', 'chat_admin', 'channel_save', 'chat_react', 'chat_typing', 'inbox', 'players_admin', 'owner_grant', 'activity_feed', 'leaderboard', 'audit_kind') loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.sig);
    if f.proname not in ('role_perm', 'has_role', 'can_stats', 'is_staff', 'chan_ok', 'keep_message', 'audit_kind') then execute format('grant execute on function %s to authenticated', f.sig); end if;
  end loop;
end $$;

notify pgrst, 'reload schema';

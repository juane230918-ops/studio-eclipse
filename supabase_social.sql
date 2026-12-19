-- ======================================================================
--  STUDIO ECLIPSE · Roles + Noticias + Social (amigos, chats, moderación)
--  Pega TODO en Supabase → SQL Editor → RUN. Si avisa de RLS: "Run and enable RLS".
--  Al final hay UN paso extra para hacerte OWNER (con tu email).
-- ======================================================================

-- ---------- PERFILES (uuid <-> nombre de usuario) ----------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text unique not null,
  created_at timestamptz not null default now()
);
alter table public.profiles enable row level security;

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles(id, username)
  values (new.id, coalesce(new.raw_user_meta_data->>'username', split_part(new.email,'@',1)))
  on conflict (id) do nothing;
  return new;
end; $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Rellenar los usuarios que ya existían (sin duplicar nombres)
insert into public.profiles(id, username)
select distinct on (lower(uname)) id, uname from (
  select id, coalesce(raw_user_meta_data->>'username', split_part(email,'@',1)) as uname, created_at
  from auth.users
) q order by lower(uname), created_at
on conflict (id) do nothing;

-- ---------- OWNERS y ROLES ----------
create table if not exists public.owners (
  user_id uuid primary key references auth.users(id) on delete cascade
);
alter table public.owners enable row level security;

create table if not exists public.app_roles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  can_stats boolean not null default false,
  can_news boolean not null default false,
  can_moderate boolean not null default false,
  updated_at timestamptz not null default now()
);
alter table public.app_roles enable row level security;

create or replace function public.is_owner(uid uuid)
returns boolean language sql security definer set search_path = public stable as $$
  select exists(select 1 from public.owners where user_id = uid);
$$;

create or replace function public.my_permissions()
returns json language sql security definer set search_path = public as $$
  select json_build_object(
    'owner',        public.is_owner(auth.uid()),
    'can_stats',    public.is_owner(auth.uid()) or coalesce((select can_stats    from public.app_roles where user_id=auth.uid()), false),
    'can_news',     public.is_owner(auth.uid()) or coalesce((select can_news     from public.app_roles where user_id=auth.uid()), false),
    'can_moderate', public.is_owner(auth.uid()) or coalesce((select can_moderate from public.app_roles where user_id=auth.uid()), false)
  );
$$;

create or replace function public.team_list()
returns table(username text, user_id uuid, can_stats boolean, can_news boolean, can_moderate boolean, owner boolean)
language sql security definer set search_path = public as $$
  select p.username, r.user_id, r.can_stats, r.can_news, r.can_moderate, public.is_owner(r.user_id)
  from public.app_roles r join public.profiles p on p.id = r.user_id
  where public.is_owner(auth.uid())
  order by p.username;
$$;

create or replace function public.set_role(p_username text, p_stats boolean, p_news boolean, p_moderate boolean)
returns text language plpgsql security definer set search_path = public as $$
declare tgt uuid;
begin
  if not public.is_owner(auth.uid()) then raise exception 'Solo el owner puede dar permisos'; end if;
  select id into tgt from public.profiles where lower(username) = lower(p_username);
  if tgt is null then return 'No existe ese usuario.'; end if;
  if public.is_owner(tgt) then return 'Ese usuario ya es owner.'; end if;
  insert into public.app_roles(user_id, can_stats, can_news, can_moderate, updated_at)
  values (tgt, p_stats, p_news, p_moderate, now())
  on conflict (user_id) do update set can_stats=p_stats, can_news=p_news, can_moderate=p_moderate, updated_at=now();
  return 'ok';
end; $$;

create or replace function public.remove_role(p_username text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_owner(auth.uid()) then raise exception 'Solo el owner'; end if;
  delete from public.app_roles where user_id = (select id from public.profiles where lower(username) = lower(p_username));
end; $$;

-- ---------- NOTICIAS (anuncios sueltos) ----------
create table if not exists public.announcements (
  id bigint generated always as identity primary key,
  title text not null,
  body text,
  author uuid,
  created_at timestamptz not null default now()
);
alter table public.announcements enable row level security;

create or replace function public.can_news(uid uuid)
returns boolean language sql security definer set search_path = public stable as $$
  select public.is_owner(uid) or coalesce((select can_news from public.app_roles where user_id = uid), false);
$$;

create or replace function public.announcements_list()
returns table(id bigint, title text, body text, created_at timestamptz)
language sql security definer set search_path = public as $$
  select id, title, body, created_at from public.announcements order by id desc limit 50;
$$;

create or replace function public.post_announcement(p_title text, p_body text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.can_news(auth.uid()) then raise exception 'No tienes permiso para publicar noticias'; end if;
  if length(trim(coalesce(p_title,''))) = 0 then raise exception 'La noticia necesita un título'; end if;
  insert into public.announcements(title, body, author)
  values (left(p_title,120), left(coalesce(p_body,''),4000), auth.uid());
end; $$;

create or replace function public.delete_announcement(p_id bigint)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.can_news(auth.uid()) then raise exception 'Sin permiso'; end if;
  delete from public.announcements where id = p_id;
end; $$;

-- ---------- AMIGOS ----------
create table if not exists public.friendships (
  id bigint generated always as identity primary key,
  requester uuid not null references auth.users(id) on delete cascade,
  addressee uuid not null references auth.users(id) on delete cascade,
  status text not null default 'pending',
  created_at timestamptz not null default now(),
  unique (requester, addressee)
);
alter table public.friendships enable row level security;

create or replace function public.friend_request(p_username text)
returns text language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); target uuid;
begin
  if me is null then raise exception 'No autenticado'; end if;
  select id into target from public.profiles where lower(username) = lower(p_username) and id <> me;
  if target is null then return 'No existe ningún usuario con ese nombre.'; end if;
  if exists (select 1 from public.friendships where (requester=me and addressee=target) or (requester=target and addressee=me)) then
    update public.friendships set status='accepted' where requester=target and addressee=me and status='pending';
    return 'ok';
  end if;
  insert into public.friendships(requester, addressee, status) values (me, target, 'pending');
  return 'ok';
end; $$;

create or replace function public.friend_respond(p_id bigint, p_accept boolean)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'No autenticado'; end if;
  if p_accept then
    update public.friendships set status='accepted' where id=p_id and addressee=me;
  else
    delete from public.friendships where id=p_id and (addressee=me or requester=me);
  end if;
end; $$;

create or replace function public.my_friends()
returns table(friendship_id bigint, other_id uuid, username text, status text, incoming boolean)
language sql security definer set search_path = public as $$
  select f.id,
         case when f.requester=auth.uid() then f.addressee else f.requester end,
         p.username, f.status,
         (f.addressee=auth.uid() and f.status='pending')
  from public.friendships f
  join public.profiles p on p.id = (case when f.requester=auth.uid() then f.addressee else f.requester end)
  where f.requester=auth.uid() or f.addressee=auth.uid()
  order by f.status, p.username;
$$;

create or replace function public.are_friends(a uuid, b uuid)
returns boolean language sql security definer set search_path = public stable as $$
  select exists(select 1 from public.friendships where status='accepted'
    and ((requester=a and addressee=b) or (requester=b and addressee=a)));
$$;

-- ---------- MENSAJES PRIVADOS ----------
create table if not exists public.messages (
  id bigint generated always as identity primary key,
  sender uuid not null references auth.users(id) on delete cascade,
  recipient uuid not null references auth.users(id) on delete cascade,
  body text not null,
  created_at timestamptz not null default now()
);
alter table public.messages enable row level security;

create or replace function public.dm_send(p_to uuid, p_body text)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'No autenticado'; end if;
  if length(trim(coalesce(p_body,''))) = 0 then return; end if;
  if not public.are_friends(me, p_to) then raise exception 'Solo puedes escribir a tus amigos'; end if;
  insert into public.messages(sender, recipient, body) values (me, p_to, left(p_body,2000));
end; $$;

create or replace function public.dm_history(p_with uuid)
returns table(id bigint, mine boolean, body text, created_at timestamptz)
language sql security definer set search_path = public as $$
  select id, sender=auth.uid(), body, created_at
  from public.messages
  where (sender=auth.uid() and recipient=p_with) or (sender=p_with and recipient=auth.uid())
  order by id desc limit 100;
$$;

-- ---------- CHAT GLOBAL + MODERACIÓN ----------
create table if not exists public.community_messages (
  id bigint generated always as identity primary key,
  sender uuid not null references auth.users(id) on delete cascade,
  body text not null,
  deleted boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.community_messages enable row level security;

create table if not exists public.chat_bans (
  user_id uuid primary key references auth.users(id) on delete cascade,
  until timestamptz not null,
  by uuid
);
alter table public.chat_bans enable row level security;

create or replace function public.can_moderate(uid uuid)
returns boolean language sql security definer set search_path = public stable as $$
  select public.is_owner(uid) or coalesce((select can_moderate from public.app_roles where user_id = uid), false);
$$;

create or replace function public.community_send(p_body text)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'No autenticado'; end if;
  if exists (select 1 from public.chat_bans where user_id=me and until > now()) then
    raise exception 'Estás silenciado temporalmente en el chat';
  end if;
  if length(trim(coalesce(p_body,''))) = 0 then return; end if;
  insert into public.community_messages(sender, body) values (me, left(p_body,2000));
end; $$;

create or replace function public.community_history()
returns table(id bigint, username text, mine boolean, body text, deleted boolean, created_at timestamptz)
language sql security definer set search_path = public as $$
  select m.id, p.username, m.sender=auth.uid(), m.body, m.deleted, m.created_at
  from public.community_messages m
  join public.profiles p on p.id = m.sender
  order by m.id desc limit 100;
$$;

create or replace function public.community_delete(p_id bigint)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.can_moderate(auth.uid()) then raise exception 'Sin permiso'; end if;
  update public.community_messages set deleted=true where id=p_id;
end; $$;

create or replace function public.chat_ban(p_username text, p_minutes bigint)
returns void language plpgsql security definer set search_path = public as $$
declare tgt uuid;
begin
  if not public.can_moderate(auth.uid()) then raise exception 'Sin permiso'; end if;
  select id into tgt from public.profiles where lower(username)=lower(p_username);
  if tgt is null then raise exception 'No existe ese usuario'; end if;
  insert into public.chat_bans(user_id, until, by) values (tgt, now() + make_interval(mins => p_minutes), auth.uid())
  on conflict (user_id) do update set until=excluded.until, by=excluded.by;
end; $$;

-- ---------- "Jugador anónimo" en Conectados ----------
create or replace function public.online_list()
returns setof text language sql security definer set search_path = public as $$
  select coalesce(name, 'Jugador anónimo') from public.presence
  where seen_at > now() - interval '90 seconds'
  order by name nulls last;
$$;

-- ---------- PERMISOS (quién puede llamar cada función) ----------
grant execute on function public.my_permissions()                         to authenticated;
grant execute on function public.team_list()                              to authenticated;
grant execute on function public.set_role(text,boolean,boolean,boolean)   to authenticated;
grant execute on function public.remove_role(text)                        to authenticated;
grant execute on function public.announcements_list()                     to anon, authenticated;
grant execute on function public.post_announcement(text,text)             to authenticated;
grant execute on function public.delete_announcement(bigint)              to authenticated;
grant execute on function public.friend_request(text)                     to authenticated;
grant execute on function public.friend_respond(bigint,boolean)           to authenticated;
grant execute on function public.my_friends()                             to authenticated;
grant execute on function public.dm_send(uuid,text)                       to authenticated;
grant execute on function public.dm_history(uuid)                         to authenticated;
grant execute on function public.community_send(text)                     to authenticated;
grant execute on function public.community_history()                      to authenticated;
grant execute on function public.community_delete(bigint)                 to authenticated;
grant execute on function public.chat_ban(text,bigint)                    to authenticated;
grant execute on function public.online_list()                            to anon, authenticated;

-- ======================================================================
--  ÚLTIMO PASO · HAZTE OWNER (ejecútalo cambiando TU_EMAIL por el tuyo)
-- ======================================================================
-- insert into public.owners(user_id)
-- select id from auth.users where email = 'TU_EMAIL' on conflict do nothing;

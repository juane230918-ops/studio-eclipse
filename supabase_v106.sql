-- ======================================================================
--  STUDIO ECLIPSE · v1.0.6
--  Conectados con nombre real para staff + cambiar nombre + editar noticias
--  Pega TODO en Supabase → SQL Editor → RUN.
-- ======================================================================

-- ---- Conectados: guardar SIEMPRE el nombre + si el perfil es público ----
alter table if exists public.presence add column if not exists pub boolean not null default true;

-- heartbeat ahora recibe también is_public (se mantiene la versión antigua por compatibilidad)
create or replace function public.heartbeat(sid text, name text, is_public boolean)
returns void language sql security definer set search_path = public as $$
  insert into public.presence (sid, name, seen_at, pub)
  values (sid, name, now(), coalesce(is_public, true))
  on conflict (sid) do update set name = excluded.name, seen_at = now(), pub = excluded.pub;
$$;

-- Lista pública: los no públicos salen como "Jugador anónimo"
create or replace function public.online_list()
returns setof text language sql security definer set search_path = public as $$
  select case when pub then coalesce(name,'Jugador') else 'Jugador anónimo' end
  from public.presence
  where seen_at > now() - interval '90 seconds'
  order by pub desc, name nulls last;
$$;

-- ¿Es staff? (owner o con cualquier permiso)
create or replace function public.is_staff(uid uuid)
returns boolean language sql security definer set search_path = public stable as $$
  select public.is_owner(uid) or exists(
    select 1 from public.app_roles where user_id = uid and (can_stats or can_news or can_moderate)
  );
$$;

-- Lista para STAFF: nombre real aunque oculten el perfil (marca los ocultos)
create or replace function public.online_list_admin()
returns table(name text, hidden boolean)
language sql security definer set search_path = public as $$
  select coalesce(name,'Jugador'), (not pub)
  from public.presence
  where seen_at > now() - interval '90 seconds'
    and public.is_staff(auth.uid())
  order by name nulls last;
$$;

grant execute on function public.heartbeat(text,text,boolean) to anon, authenticated;
grant execute on function public.online_list()               to anon, authenticated;
grant execute on function public.online_list_admin()         to authenticated;

-- ---- Cambiar nombre de usuario ----
create or replace function public.set_username(p_new text)
returns text language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'No autenticado'; end if;
  if length(trim(coalesce(p_new,''))) < 3 then return 'El nombre es demasiado corto.'; end if;
  if exists(select 1 from public.profiles where lower(username)=lower(p_new) and id<>me) then
    return 'Ese nombre ya está en uso.';
  end if;
  insert into public.profiles(id, username) values (me, p_new)
  on conflict (id) do update set username = p_new;
  return 'ok';
end; $$;
grant execute on function public.set_username(text) to authenticated;

-- ---- Editar noticias ----
create or replace function public.edit_announcement(p_id bigint, p_title text, p_body text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.can_news(auth.uid()) then raise exception 'Sin permiso'; end if;
  if length(trim(coalesce(p_title,'')))=0 then raise exception 'La noticia necesita un título'; end if;
  update public.announcements set title=left(p_title,120), body=left(coalesce(p_body,''),4000) where id=p_id;
end; $$;
grant execute on function public.edit_announcement(bigint,text,text) to authenticated;

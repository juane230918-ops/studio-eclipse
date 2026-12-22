-- =====================================================================
-- STUDIO ECLIPSE — v2.4.0: probadores, estado de cada versión e ideas con votos
-- Va después de supabase_v230.sql. Se puede ejecutar dos veces. No borra nada.
-- =====================================================================

-- ---------- PROBADORES: un rol con el permiso "test" recibe las versiones de prueba ----------
create or replace function public.can_test(uid uuid)
returns boolean language sql security definer set search_path = public stable as $$
  select public.is_owner(uid) or public.role_perm(uid, 'test');
$$;
revoke execute on function public.can_test(uuid) from public, anon;
grant execute on function public.can_test(uuid) to authenticated;
drop policy if exists "leer versiones activas" on public.versiones;
create policy "leer versiones activas" on public.versiones for select to authenticated
  using (activa and (canal = 'estable' or public.can_test(auth.uid())));

create or replace function public.descarga_permiso(p_build int)
returns json language plpgsql security definer set search_path = public as $$
declare v versiones;
begin
  perform usar_limite('descarga', 60, 60);
  select * into v from versiones where build = p_build and activa and (canal = 'estable' or can_test(auth.uid()));
  if v.build is null then raise exception 'Esa versión no está disponible.'; end if;
  return json_build_object('archivo', v.archivo, 'tamano', v.tamano);
end $$;

create or replace function public.my_permissions()
returns json language sql security definer set search_path = public stable as $$
  select json_build_object('owner', public.is_owner(auth.uid()), 'can_stats', public.can_stats(auth.uid()), 'can_news', public.can_news(auth.uid()), 'can_moderate', public.can_moderate(auth.uid()), 'can_test', public.can_test(auth.uid()));
$$;

create or replace function public.role_save(p json)
returns bigint language plpgsql security definer set search_path = public as $$
declare i bigint := (p->>'id')::bigint; n text := left(trim(coalesce(p->>'name', '')), 24); c text := lower(coalesce(p->>'color', '')); ic text := coalesce(p->>'icon', 'star');
  pr text[] := coalesce((select array_agg(distinct x) from json_array_elements_text(coalesce(p->'perms', '[]'::json)) x where x in ('stats', 'news', 'moderate', 'test')), '{}'); ah int := least(greatest(coalesce((p->>'auto_hours')::int, 0), 0), 10000);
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

-- ---------- ESTADO DE CADA VERSIÓN: partidas y cierres por error ----------
create table if not exists public.versiones_uso (
  build int not null references public.versiones(build) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  partidas int not null default 0, fallos int not null default 0, ultima timestamptz not null default now(),
  primary key (build, user_id)
);
alter table public.versiones_uso enable row level security;
revoke all on public.versiones_uso from public, anon, authenticated;

create or replace function public.partida_fin(p_build int, p_ok boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from versiones where build = p_build) then return; end if;
  perform usar_limite('partida', 40, 60);
  insert into versiones_uso as u (build, user_id, partidas, fallos) values (p_build, auth.uid(), 1, case when p_ok then 0 else 1 end)
  on conflict (build, user_id) do update set partidas = u.partidas + 1, fallos = u.fallos + excluded.fallos, ultima = now();
end $$;

create or replace function public.versiones_admin()
returns json language plpgsql security definer set search_path = public stable as $$
begin
  if not is_owner(auth.uid()) then raise exception 'Solo la cuenta del estudio puede hacer esto.'; end if;
  return (select coalesce(json_agg(json_build_object('build', v.build, 'version', v.version, 'tamano', v.tamano, 'canal', v.canal, 'activa', v.activa, 'creada', v.creada, 'notas', v.notas,
      'jugadores', coalesce(u.jugadores, 0), 'partidas', coalesce(u.partidas, 0), 'fallos', coalesce(u.fallos, 0)) order by v.build desc), '[]'::json)
    from versiones v left join (select build, count(*) jugadores, sum(partidas) partidas, sum(fallos) fallos from versiones_uso group by build) u using (build));
end $$;

-- ---------- IDEAS: los jugadores proponen y votan ----------
create table if not exists public.ideas (
  id bigint generated always as identity primary key,
  author uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(title) between 4 and 80), body text not null default '' check (char_length(body) <= 600),
  estado text not null default 'nueva' check (estado in ('nueva', 'planeada', 'en_marcha', 'hecha', 'descartada')),
  created_at timestamptz not null default now()
);
create table if not exists public.ideas_votos (
  idea_id bigint not null references public.ideas(id) on delete cascade, user_id uuid not null references auth.users(id) on delete cascade, primary key (idea_id, user_id)
);
create index if not exists ideas_votos_user on public.ideas_votos(user_id);
create index if not exists ideas_author on public.ideas(author);
alter table public.ideas enable row level security;
alter table public.ideas_votos enable row level security;
revoke all on public.ideas, public.ideas_votos from public, anon, authenticated;

create or replace function public.ideas_list()
returns json language sql security definer set search_path = public stable as $$
  select case when auth.uid() is null then null else (select coalesce(json_agg(q order by q.votos desc, q.id desc), '[]'::json) from (
    select i.id, i.title, i.body, i.estado, i.created_at, p.username, i.author = auth.uid() as mia,
      (select count(*) from ideas_votos v where v.idea_id = i.id) as votos, exists(select 1 from ideas_votos v where v.idea_id = i.id and v.user_id = auth.uid()) as votada
    from ideas i join profiles p on p.id = i.author
    where not exists (select 1 from blocks b where b.user_id = auth.uid() and b.target = i.author)
    order by votos desc, i.id desc limit 200) q) end;
$$;
create or replace function public.idea_add(p_title text, p_body text)
returns bigint language plpgsql security definer set search_path = public as $$
declare t text := left(trim(coalesce(p_title, '')), 80); b text := left(trim(coalesce(p_body, '')), 600); md boolean; i bigint;
begin
  md := chat_can(t || ' ' || b); -- sesión, silencios y palabras prohibidas, como en el chat
  if char_length(t) < 4 then raise exception 'Ponle un título a tu idea'; end if;
  if exists (select 1 from ideas where lower(title) = lower(t)) then raise exception 'Ya hay una idea con ese título. ¡Vótala!'; end if;
  if not md then
    if (select count(*) from ideas where author = auth.uid() and created_at > now() - interval '1 day') >= 3 then raise exception 'Puedes proponer 3 ideas al día. Vuelve mañana.'; end if;
    perform usar_limite('idea', 6, 1440); -- por si se borran y se vuelven a crear
  end if;
  insert into ideas(author, title, body) values (auth.uid(), t, b) returning id into i;
  insert into ideas_votos values (i, auth.uid());
  return i;
end $$;
create or replace function public.idea_vote(p_id bigint, p_on boolean)
returns int language plpgsql security definer set search_path = public as $$
declare e text;
begin
  if auth.uid() is null then raise exception 'Inicia sesión para continuar.'; end if;
  select estado into e from ideas where id = p_id;
  if e is null then raise exception 'Esa idea ya no existe'; end if;
  if e in ('hecha', 'descartada') then raise exception 'La votación de esta idea ha terminado'; end if;
  if p_on then insert into ideas_votos values (p_id, auth.uid()) on conflict do nothing; else delete from ideas_votos where idea_id = p_id and user_id = auth.uid(); end if;
  return (select count(*) from ideas_votos where idea_id = p_id);
end $$;
create or replace function public.idea_state(p_id bigint, p_estado text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_owner(auth.uid()) then raise exception 'Solo la cuenta del estudio puede hacer esto.'; end if;
  update ideas set estado = p_estado where id = p_id;
  if not found then raise exception 'Esa idea ya no existe'; end if;
end $$;
create or replace function public.idea_delete(p_id bigint)
returns void language plpgsql security definer set search_path = public as $$
declare i ideas; u text;
begin
  select * into i from ideas where id = p_id;
  if i.id is null then return; end if;
  if i.author is distinct from auth.uid() and not can_moderate(auth.uid()) then raise exception 'Sin permiso'; end if;
  delete from ideas where id = p_id;
  if i.author <> auth.uid() then
    select username into u from profiles where id = i.author;
    perform log_mod('idea_del', u, i.title);
  end if;
end $$;

do $$ declare f record; begin
  for f in select p.oid::regprocedure as sig from pg_proc p where p.pronamespace = 'public'::regnamespace
    and p.proname in ('descarga_permiso', 'versiones_admin', 'partida_fin', 'ideas_list', 'idea_add', 'idea_vote', 'idea_state', 'idea_delete') loop
    execute format('revoke execute on function %s from public, anon', f.sig);
    execute format('grant execute on function %s to authenticated', f.sig);
  end loop;
end $$;
notify pgrst, 'reload schema';

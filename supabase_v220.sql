-- =====================================================================
-- STUDIO ECLIPSE — v2.2.0: versiones de ECLIPSE, enlaces temporales y límites
-- Ejecuta TODO en el SQL Editor (Run). Se puede ejecutar dos veces.
-- Va después de supabase_v210.sql. No toca cuentas, chat, tienda ni otros juegos.
-- =====================================================================
do $$ begin
  if not exists (select 1 from public.owners) then
    raise exception 'La tabla owners está vacía: sin un owner nadie podría administrar. No se ha cambiado nada.';
  end if;
end $$;

-- ---------- VERSIONES ----------
create table if not exists public.versiones (
  build integer primary key check (build > 0),
  version text not null check (char_length(version) between 1 and 32),
  archivo text not null check (archivo ~ '^build-[0-9]+/[A-Za-z0-9._-]+\.exe$'),
  tamano bigint not null check (tamano > 0 and tamano < 2147483648),
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  notas text not null default '' check (char_length(notas) <= 8000),
  canal text not null default 'pruebas' check (canal in ('pruebas', 'estable')),
  activa boolean not null default true,
  firma text not null check (firma ~ '^[0-9a-f]{128}$'),
  creada timestamptz not null default now()
);
alter table public.versiones enable row level security;
revoke all on public.versiones from public, anon, authenticated;
grant select on public.versiones to authenticated;
drop policy if exists "leer versiones activas" on public.versiones;
create policy "leer versiones activas" on public.versiones for select to authenticated
  using (activa and (canal = 'estable' or public.is_owner(auth.uid())));

-- ---------- LÍMITES DE USO (por cuenta) ----------
create table if not exists public.usos (
  user_id uuid not null references auth.users(id) on delete cascade,
  accion text not null,
  at timestamptz not null default now()
);
create index if not exists usos_idx on public.usos (user_id, accion, at);
alter table public.usos enable row level security;
revoke all on public.usos from public, anon, authenticated;

create or replace function public.usar_limite(p_accion text, p_max int, p_minutos int)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Inicia sesión para continuar.'; end if;
  perform pg_advisory_xact_lock(hashtext(auth.uid()::text || p_accion));
  delete from usos where user_id = auth.uid() and at < now() - interval '1 day';
  if (select count(*) from usos where user_id = auth.uid() and accion = p_accion and at > now() - make_interval(mins => p_minutos)) >= p_max then
    raise exception 'Demasiados intentos. Espera un rato y vuelve a probar.';
  end if;
  insert into usos (user_id, accion) values (auth.uid(), p_accion);
end $$;

-- ---------- DESCARGA: comprueba sesión y canal, y dice qué archivo toca ----------
create or replace function public.descarga_permiso(p_build int)
returns json language plpgsql security definer set search_path = public as $$
declare v versiones;
begin
  perform usar_limite('descarga', 60, 60);
  select * into v from versiones where build = p_build and activa and (canal = 'estable' or is_owner(auth.uid()));
  if v.build is null then raise exception 'Esa versión no está disponible.'; end if;
  return json_build_object('archivo', v.archivo, 'tamano', v.tamano);
end $$;

-- ---------- FEEDBACK: 5 por hora y 15 al día ----------
create or replace function public.feedback_permiso()
returns json language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from usos where user_id = auth.uid() and accion = 'feedback' and at > now() - interval '1 day') >= 15 then
    raise exception 'Has enviado muchos mensajes hoy. Prueba mañana.';
  end if;
  perform usar_limite('feedback', 5, 60);
  return json_build_object('usuario', (select username from profiles where id = auth.uid()));
end $$;

-- ---------- ADMINISTRADOR: solo el owner, con límite de intentos ----------
create or replace function public.admin_intento()
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if not is_owner(auth.uid()) then raise exception 'Solo la cuenta del estudio puede hacer esto.'; end if;
  perform usar_limite('admin', 5, 15);
  return true;
end $$;

create or replace function public.versiones_admin()
returns json language plpgsql security definer set search_path = public stable as $$
begin
  if not is_owner(auth.uid()) then raise exception 'Solo la cuenta del estudio puede hacer esto.'; end if;
  return (select coalesce(json_agg(json_build_object('build', build, 'version', version, 'tamano', tamano, 'canal', canal, 'activa', activa, 'creada', creada, 'notas', notas) order by build desc), '[]'::json) from versiones);
end $$;

create or replace function public.version_cambiar(p_build int, p_canal text, p_activa boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_owner(auth.uid()) then raise exception 'Solo la cuenta del estudio puede hacer esto.'; end if;
  update versiones set canal = p_canal, activa = p_activa where build = p_build;
  if not found then raise exception 'Ese build no existe.'; end if;
end $$;

-- ---------- REGISTRO: solo lo llama la función del servidor, tras comprobar la firma ----------
create or replace function public.version_registrar(p json)
returns int language plpgsql security definer set search_path = public as $$
declare n int := (p->>'build')::int; tope int;
begin
  lock table versiones in share row exclusive mode;
  select coalesce(max(build), 0) into tope from versiones;
  if n <= tope then raise exception 'El build % no vale: el último es el %. Tiene que ser mayor.', n, tope; end if;
  insert into versiones (build, version, archivo, tamano, sha256, notas, canal, activa, firma)
  values (n, p->>'version', p->>'archivo', (p->>'tamano')::bigint, p->>'sha256', coalesce(p->>'notas', ''), p->>'canal', (p->>'activa')::boolean, p->>'firma');
  return n;
end $$;

do $$ declare f record; begin
  for f in select p.oid::regprocedure as sig, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('usar_limite', 'descarga_permiso', 'feedback_permiso', 'admin_intento', 'versiones_admin', 'version_cambiar', 'version_registrar') loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.sig);
    if f.proname = 'version_registrar' then execute format('grant execute on function %s to service_role', f.sig);
    elsif f.proname <> 'usar_limite' then execute format('grant execute on function %s to authenticated', f.sig); end if;
  end loop;
end $$;

notify pgrst, 'reload schema';

-- =====================================================================
-- STUDIO ECLIPSE — v2.5.0: reto de la semana entre amigos
-- Va después de supabase_v241.sql. Se puede ejecutar dos veces. No borra nada.
-- Se apoya en play_days (un minuto jugado = un apunte), que ya existía.
-- =====================================================================
create table if not exists public.retos_premio (
  user_id uuid not null references auth.users(id) on delete cascade,
  semana date not null, tipo text not null check (tipo in ('reto', 'primero')), monedas int not null,
  cobrado timestamptz not null default now(), primary key (user_id, semana, tipo)
);
alter table public.retos_premio enable row level security;
revoke all on public.retos_premio from public, anon, authenticated;

/** El reto cambia cada lunes y es el mismo para todos. */
create or replace function public.reto_de(p_semana date)
returns table(tipo text, meta int) language sql immutable set search_path = public as $$
  select (array['horas', 'dias', 'maraton', 'equipo'])[1 + ((p_semana - date '2026-01-05') / 7) % 4], (array[180, 4, 90, 600])[1 + ((p_semana - date '2026-01-05') / 7) % 4];
$$;
/** Yo y mis amigos en una semana: lo que lleva cada uno en su reto. */
create or replace function public.reto_filas(p_yo uuid, p_semana date)
returns table(uid uuid, valor int, minutos int, hecho boolean, puesto bigint) language sql stable security definer set search_path = public as $$
  with r as (select * from reto_de(p_semana)),
  gente as (select p_yo as id union select case when requester = p_yo then addressee else requester end from friendships where status = 'accepted' and p_yo in (requester, addressee)),
  d as (select g.id, coalesce(sum(x.minutes), 0)::int as total, coalesce(max(x.minutes), 0)::int as mejor, (count(*) filter (where x.minutes >= 20))::int as dias
    from gente g left join play_days x on x.user_id = g.id and x.day >= p_semana and x.day < p_semana + 7 group by g.id),
  v as (select d.*, r.tipo, r.meta, case r.tipo when 'dias' then dias when 'maraton' then mejor else total end as val, sum(total) over () as grupo from d, r)
  select id, val, total, case when tipo = 'equipo' then grupo >= meta and total >= 30 else val >= meta end, rank() over (order by val desc, total desc) from v;
$$;
/** Qué premios tengo pendientes de una semana. Ir primero solo cuenta con la semana cerrada y si alguien más llegó. */
create or replace function public.reto_pendiente(p_yo uuid, p_semana date)
returns table(tipo text, monedas int) language sql stable security definer set search_path = public as $$
  with f as (select * from reto_filas(p_yo, p_semana)), yo as (select * from f where uid = p_yo)
  select q.t, q.n from (
    select 'reto' as t, 200 as n from yo where hecho
    union all select 'primero', 100 from yo where hecho and puesto = 1 and p_semana + 7 <= current_date and exists (select 1 from f where uid <> p_yo and hecho)) q
  where p_semana >= date '2026-12-21' -- semana del estreno: lo jugado antes no era un reto
    and not exists (select 1 from retos_premio c where c.user_id = p_yo and c.semana = p_semana and c.tipo = q.t);
$$;

create or replace function public.reto_semana()
returns json language plpgsql stable security definer set search_path = public as $$
declare yo uuid := auth.uid(); s date := date_trunc('week', current_date)::date; r record;
begin
  if yo is null then raise exception 'Inicia sesión para continuar.'; end if;
  select * into r from reto_de(s);
  return json_build_object('tipo', r.tipo, 'meta', r.meta, 'acaba', (s + 7)::timestamp at time zone current_setting('TimeZone'), 'siguiente', (select x.tipo from reto_de(s + 7) x),
    'filas', (select json_agg(json_build_object('id', p.id, 'username', p.username, 'avatar', p.avatar, 'color', color_of_user(p.id), 'frame', frame_of_user(p.id), 'valor', f.valor, 'minutos', f.minutos, 'hecho', f.hecho, 'puesto', f.puesto, 'yo', f.uid = yo) order by f.puesto, p.username)
      from reto_filas(yo, s) f join profiles p on p.id = f.uid),
    'cobrado', exists (select 1 from retos_premio where user_id = yo and semana = s and tipo = 'reto'),
    'monedas', coalesce((select sum(monedas) from (select monedas from reto_pendiente(yo, s) union all select monedas from reto_pendiente(yo, s - 7)) q), 0),
    'primero', exists (select 1 from reto_pendiente(yo, s - 7) where tipo = 'primero'));
end $$;
/** Cobra lo pendiente de esta semana y de la anterior. Cada premio, una sola vez. */
create or replace function public.reto_cobrar()
returns json language plpgsql security definer set search_path = public as $$
declare yo uuid := auth.uid(); s date := date_trunc('week', current_date)::date; n int;
begin
  if yo is null then raise exception 'Inicia sesión para continuar.'; end if;
  with nuevos as (
    insert into retos_premio(user_id, semana, tipo, monedas)
    select yo, w, p.tipo, p.monedas from (values (s), (s - 7)) t(w), lateral reto_pendiente(yo, w) p
    on conflict do nothing returning monedas)
  select coalesce(sum(monedas), 0) into n from nuevos;
  return json_build_object('ganado', n, 'coins', add_coins(yo, n));
end $$;

do $$ declare f record; begin
  for f in select p.oid::regprocedure as sig, p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('reto_de', 'reto_filas', 'reto_pendiente', 'reto_semana', 'reto_cobrar') loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.sig);
    if f.proname in ('reto_semana', 'reto_cobrar') then execute format('grant execute on function %s to authenticated', f.sig); end if;
  end loop;
end $$;
notify pgrst, 'reload schema';

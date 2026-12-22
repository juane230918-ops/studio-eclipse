-- =====================================================================
-- STUDIO ECLIPSE — v2.4.1: los probadores dicen si una versión va bien
-- Va después de supabase_v240.sql. Se puede ejecutar dos veces. No borra nada.
-- =====================================================================
create table if not exists public.versiones_opinion (
  build int not null references public.versiones(build) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  bien boolean not null, fecha timestamptz not null default now(), primary key (build, user_id)
);
create index if not exists versiones_opinion_user on public.versiones_opinion(user_id);
alter table public.versiones_opinion enable row level security;
revoke all on public.versiones_opinion from public, anon, authenticated;

/** p_bien null = solo consultar. Devuelve lo que tiene puesto quien pregunta. */
create or replace function public.version_opinar(p_build int, p_bien boolean default null)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if not can_test(auth.uid()) then raise exception 'Solo los probadores pueden opinar sobre una versión.'; end if;
  if p_bien is not null then
    if not exists (select 1 from versiones where build = p_build) then raise exception 'Esa versión no está disponible.'; end if;
    insert into versiones_opinion(build, user_id, bien) values (p_build, auth.uid(), p_bien)
    on conflict (build, user_id) do update set bien = excluded.bien, fecha = now();
  end if;
  return (select bien from versiones_opinion where build = p_build and user_id = auth.uid());
end $$;

create or replace function public.versiones_admin()
returns json language plpgsql security definer set search_path = public stable as $$
begin
  if not is_owner(auth.uid()) then raise exception 'Solo la cuenta del estudio puede hacer esto.'; end if;
  return (select coalesce(json_agg(json_build_object('build', v.build, 'version', v.version, 'tamano', v.tamano, 'canal', v.canal, 'activa', v.activa, 'creada', v.creada, 'notas', v.notas,
      'jugadores', coalesce(u.jugadores, 0), 'partidas', coalesce(u.partidas, 0), 'fallos', coalesce(u.fallos, 0), 'bien', coalesce(o.bien, 0), 'mal', coalesce(o.mal, 0)) order by v.build desc), '[]'::json)
    from versiones v left join (select build, count(*) jugadores, sum(partidas) partidas, sum(fallos) fallos from versiones_uso group by build) u using (build)
      left join (select build, count(*) filter (where bien) bien, count(*) filter (where not bien) mal from versiones_opinion group by build) o using (build));
end $$;
revoke execute on function public.version_opinar(int, boolean), public.versiones_admin() from public, anon;
grant execute on function public.version_opinar(int, boolean), public.versiones_admin() to authenticated;
notify pgrst, 'reload schema';

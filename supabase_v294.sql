-- STUDIO ECLIPSE v2.9.3 · Quién recibe cada versión de los juegos con repositorio propio (Baja la voz).
-- Se puede ejecutar varias veces. No toca nada de ECLIPSE.

-- Lo que decide el dueño desde el launcher. Manda sobre la marca "pre-release" de GitHub; sin fila, vale la de GitHub.
create table if not exists public.juego_canales(
  slug    text not null references public.games(slug) on delete cascade,
  version text not null check (version ~ '^[0-9]{1,5}(\.[0-9]{1,5}){1,3}$'),
  canal   text not null check (canal in ('estable', 'pruebas', 'retirada')),
  primary key (slug, version)
);
alter table public.juego_canales enable row level security;
revoke all on public.juego_canales from public, anon, authenticated;

create or replace function public.juego_permiso(p_slug text, p_bajar boolean default false)
returns json language plpgsql security definer set search_path = public as $$
declare t boolean := coalesce(can_test(auth.uid()), false);
begin
  if auth.uid() is null then raise exception 'Inicia sesión'; end if;
  if not exists(select 1 from games where slug = p_slug and (status = 'live' or t)) then raise exception 'Ese juego no está disponible.'; end if;
  if p_bajar then perform usar_limite('descarga', 60, 60); end if;
  return json_build_object('pruebas', t, 'owner', coalesce(is_owner(auth.uid()), false),
    'canales', (select coalesce(json_object_agg(version, canal), '{}'::json) from juego_canales where slug = p_slug));
end; $$;
revoke execute on function public.juego_permiso(text, boolean) from public, anon;
grant execute on function public.juego_permiso(text, boolean) to authenticated;

create or replace function public.juego_version_canal(p_slug text, p_version text, p_canal text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not coalesce(is_owner(auth.uid()), false) then raise exception 'Solo la cuenta del estudio puede hacer esto.'; end if;
  insert into juego_canales(slug, version, canal) values (p_slug, p_version, p_canal)
  on conflict (slug, version) do update set canal = excluded.canal;
end; $$;
revoke execute on function public.juego_version_canal(text, text, text) from public, anon;
grant execute on function public.juego_version_canal(text, text, text) to authenticated;

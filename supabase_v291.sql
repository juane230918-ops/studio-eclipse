-- STUDIO ECLIPSE v2.9.1 · Cooperativo por Radmin VPN o en la misma casa (juegos sin datos de Epic, como ECLIPSE).
-- Se puede ejecutar varias veces. Los launchers antiguos siguen funcionando igual.

-- Primera build del juego que entiende las partidas del launcher (0 = cualquiera) y si se conecta por Epic.
alter table public.games add column if not exists coop_desde int not null default 0;
alter table public.games add column if not exists coop_epic boolean not null default false;
update public.games g set coop_epic = true where not coop_epic and exists(select 1 from public.coop_datos d where d.game = g.slug);

-- Dirección del anfitrión dentro de la VPN o de su casa. Solo la recibe quien ya está en la partida.
alter table public.sesiones add column if not exists dir text not null default '';

create or replace function public.sesion_direccion(p_codigo text, p_dir text default null)
returns text language plpgsql security definer set search_path = public as $$
declare v text;
begin
  if p_dir is not null then
    -- Hasta dos direcciones privadas separadas por coma; una pública nunca se guarda.
    if p_dir !~ '^(26|10|192\.168|172\.(1[6-9]|2[0-9]|3[01]))(\.[0-9]{1,3}){2,3}(,(26|10|192\.168|172\.(1[6-9]|2[0-9]|3[01]))(\.[0-9]{1,3}){2,3})?$' or length(p_dir) > 40 then
      raise exception 'Esa dirección no es válida'; end if;
    update sesiones set dir = p_dir where codigo = p_codigo and host = auth.uid();
    if not found then raise exception 'Esa partida ya no está abierta.'; end if;
    return p_dir;
  end if;
  select s.dir into v from sesiones s join sesion_jugadores j on j.codigo = s.codigo and j.user_id = auth.uid() where s.codigo = p_codigo;
  return v;
end; $$;

-- Igual que antes, con la build mínima. Se quita la de tres datos para que no haya dos con el mismo nombre.
drop function if exists public.juego_coop(text, int, json);
create or replace function public.juego_coop(p_slug text, p_max int default null, p_datos json default null, p_desde int default null)
returns json language plpgsql security definer set search_path = public as $$
declare d jsonb := p_datos::jsonb; k text;
begin
  if not public.is_owner(auth.uid()) then raise exception 'Solo el owner puede editar los juegos'; end if;
  if not exists(select 1 from games where slug = p_slug) then raise exception 'Ese juego no existe'; end if;
  if p_max is not null then
    if p_max <> 0 and p_max not between 2 and 16 then raise exception 'El cooperativo es de 2 a 16 jugadores'; end if;
    update games set coop = p_max where slug = p_slug;
    if p_max = 0 then delete from sesiones where game = p_slug; end if;
  end if;
  if p_desde is not null then update games set coop_desde = greatest(p_desde, 0) where slug = p_slug; end if;
  if d is not null then
    foreach k in array array['product_id','sandbox_id','deployment_id','client_id','client_secret'] loop
      if coalesce(d->>k, '') !~ '^[A-Za-z0-9_+/=.-]{8,200}$' then raise exception 'Falta algún dato de Epic, o está mal copiado (%)', k; end if;
    end loop;
    insert into coop_datos(game, datos) values (p_slug, jsonb_build_object('product_id', d->>'product_id', 'sandbox_id', d->>'sandbox_id', 'deployment_id', d->>'deployment_id', 'client_id', d->>'client_id', 'client_secret', d->>'client_secret'))
    on conflict (game) do update set datos = excluded.datos;
    update games set coop_epic = true where slug = p_slug;
  end if;
  return json_build_object('max', (select coop from games where slug = p_slug), 'datos', exists(select 1 from coop_datos where game = p_slug));
end; $$;

revoke execute on function public.sesion_direccion(text, text), public.juego_coop(text, int, json, int) from public, anon;
grant execute on function public.sesion_direccion(text, text), public.juego_coop(text, int, json, int) to authenticated;

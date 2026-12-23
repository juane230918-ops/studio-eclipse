-- STUDIO ECLIPSE v2.9.2 · Juegos con su propio repositorio privado (Baja la Voz).
-- Se puede ejecutar varias veces. No toca nada de ECLIPSE.

-- ¿Puede esta cuenta recibir el juego? Los ocultos o próximos, solo quien prueba. Dice además si recibe versiones de prueba.
create or replace function public.juego_permiso(p_slug text, p_bajar boolean default false)
returns json language plpgsql security definer set search_path = public as $$
declare t boolean := coalesce(can_test(auth.uid()), false);
begin
  if auth.uid() is null then raise exception 'Inicia sesión'; end if;
  if not exists(select 1 from games where slug = p_slug and (status = 'live' or t)) then raise exception 'Ese juego no está disponible.'; end if;
  if p_bajar then perform usar_limite('descarga', 60, 60); end if;
  return json_build_object('pruebas', t);
end; $$;
revoke execute on function public.juego_permiso(text, boolean) from public, anon;
grant execute on function public.juego_permiso(text, boolean) to authenticated;

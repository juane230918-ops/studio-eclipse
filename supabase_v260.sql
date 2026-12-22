-- =====================================================================
-- STUDIO ECLIPSE — v2.6.0: misiones y logros de ECLIPSE, con XP para el pase
-- Va después de supabase_v250.sql. Se puede ejecutar dos veces. No borra nada.
-- Los códigos son los de publicar/codigos_launcher.json del proyecto del juego.
-- =====================================================================
alter table public.game_achievements add column if not exists tipo text not null default 'logro', add column if not exists xp int not null default 0;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'game_achievements_tipo') then alter table public.game_achievements add constraint game_achievements_tipo check (tipo in ('logro', 'historia', 'secundaria') and xp between 0 and 500); end if;
end $$;

create or replace function public.game_achs()
returns json language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(json_build_object('game', a.game, 'code', case when v.vis then a.code end, 'title', case when v.vis then a.title end, 'descr', case when v.vis then a.descr end,
      'coins', a.coins, 'xp', a.xp, 'tipo', a.tipo, 'secret', a.secret, 'sort', a.sort, 'got', u.unlocked_at,
      'pct', round(100.0 * (select count(*) from user_game_achievements x where x.game = a.game and x.code = a.code)
        / greatest((select count(*) from game_time t where t.game = a.game), 1), 1)) order by a.game, a.sort, a.title), '[]'::json)
  from game_achievements a join games g on g.slug = a.game
  left join user_game_achievements u on u.game = a.game and u.code = a.code and u.user_id = auth.uid()
  cross join lateral (select not a.secret or u.code is not null or is_owner(auth.uid()) as vis) v
  where g.status <> 'hidden' or is_owner(auth.uid());
$$;
-- Un launcher anterior no manda xp ni tipo: en ese caso se queda lo que hubiera.
create or replace function public.game_ach_save(p json)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_owner(auth.uid()) then raise exception 'Solo el owner puede editar logros'; end if;
  if coalesce(p->>'code', '') !~ '^[a-z0-9_]{2,40}$' then raise exception 'El código solo puede llevar minúsculas, números y _'; end if;
  if length(trim(coalesce(p->>'title', ''))) = 0 then raise exception 'Escribe un nombre'; end if;
  insert into game_achievements as a (game, code, title, descr, coins, secret, sort, xp)
  values (p->>'game', p->>'code', left(trim(p->>'title'), 60), left(coalesce(p->>'descr', ''), 160), least(greatest(coalesce((p->>'coins')::int, 0), 0), 500),
          coalesce((p->>'secret')::boolean, false), coalesce((p->>'sort')::int, 0), least(greatest(coalesce((p->>'xp')::int, 0), 0), 500))
  on conflict (game, code) do update set title = excluded.title, descr = excluded.descr, coins = excluded.coins, secret = excluded.secret, sort = excluded.sort,
    xp = case when p->>'xp' is null then a.xp else excluded.xp end;
end $$;
create or replace function public.game_ach_unlock(p_game text, p_code text)
returns json language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); a game_achievements; n int;
begin
  if me is null then raise exception 'No autenticado'; end if;
  select * into a from game_achievements where game = p_game and code = p_code;
  if a.code is null then return json_build_object('granted', false, 'missing', true); end if;
  insert into user_game_achievements(user_id, game, code) values (me, p_game, p_code) on conflict do nothing;
  get diagnostics n = row_count;
  if n = 0 then return json_build_object('granted', false); end if;
  if a.xp > 0 then perform add_xp(me, a.xp); end if;
  return json_build_object('granted', true, 'title', a.title, 'descr', a.descr, 'tipo', a.tipo, 'xp', a.xp, 'awarded', a.coins, 'coins', add_coins(me, a.coins));
end $$;

-- Las misiones no cuentan como logros en la clasificación ni en el perfil, y una partida antigua no llena la actividad de los amigos.
do $$ declare c record; d text; begin
  for c in select * from (values
    ('leaderboard', 'union all select user_id from public.user_game_achievements) a', 'union all select x.user_id from public.user_game_achievements x join public.game_achievements d using (game, code) where d.tipo = ''logro'') a'),
    ('player_profile', '(select count(*) from public.user_game_achievements where user_id = p.id)', '(select count(*) from public.user_game_achievements x join public.game_achievements d using (game, code) where x.user_id = p.id and d.tipo = ''logro'')'),
    ('activity_feed', 'from public.user_game_achievements a join who on who.uid = a.user_id join public.game_achievements d on d.game = a.game and d.code = a.code and not d.secret',
      'from (select x.*, row_number() over (partition by x.user_id, date_trunc(''day'', x.unlocked_at) order by x.unlocked_at desc, x.code) as rn from public.user_game_achievements x join who on who.uid = x.user_id join public.game_achievements y on y.game = x.game and y.code = x.code and y.tipo = ''logro'' and not y.secret) a join public.game_achievements d on d.game = a.game and d.code = a.code and a.rn <= 3')) t(fn, viejo, nuevo) loop
    select pg_get_functiondef(p.oid) into d from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = c.fn;
    if position(c.nuevo in d) > 0 then continue; end if;
    if position(c.viejo in d) = 0 then raise exception 'La función % no es la esperada', c.fn; end if;
    execute replace(d, c.viejo, c.nuevo);
  end loop;
end $$;

-- Estado "invisible": el launcher manda además la presencia sin nombre, como en un perfil privado.
create or replace function public.set_status(p_mode text, p_text text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'No autenticado'; end if;
  update profiles set mode = case when p_mode in ('on', 'away', 'dnd', 'off') then p_mode else 'on' end, status_text = left(trim(coalesce(p_text, '')), 60) where id = auth.uid();
end $$;

-- Si el owner cambia después un nombre o un premio, volver a ejecutar esto no lo pisa.
insert into public.game_achievements(game, code, title, descr, coins, sort, tipo, xp) values
  ('eclipse', 'mision_historia_1', 'El latido del fragmento', 'Habla con Maevra, en el santuario del Bastión.', 20, 1, 'historia', 60),
  ('eclipse', 'mision_historia_2', 'Voces bajo la tierra', 'Visita el Camposanto del Alba.', 20, 2, 'historia', 60),
  ('eclipse', 'mision_historia_2b', 'El sello del Primer Muro', 'Derrota: El Sepulturero del Alba.', 40, 3, 'historia', 100),
  ('eclipse', 'mision_historia_3', 'El guardián que recordaba', 'Derrota: Guardián Sin Rostro.', 40, 4, 'historia', 100),
  ('eclipse', 'mision_historia_4', 'Hacia el norte', 'Habla con el Hermano Idris, en la Atalaya de Hollin.', 20, 5, 'historia', 60),
  ('eclipse', 'mision_historia_5', 'El primer juramento', 'Derrota: Aldric, el Primer Rey.', 40, 6, 'historia', 100),
  ('eclipse', 'mision_historia_6', 'Las cenizas de Asteria', 'Habla con la Capitana Aldra, en el Refugio de Asteria.', 20, 7, 'historia', 60),
  ('eclipse', 'mision_historia_7', 'El Heraldo', 'Derrota: Heraldo del Eclipse.', 40, 8, 'historia', 100),
  ('eclipse', 'mision_historia_8', 'Lo que el Eclipse calla', 'Habla con la Vidente Oriel, en la Aldea de Brezal.', 20, 9, 'historia', 60),
  ('eclipse', 'mision_historia_9', 'El paso helado', 'Habla con Thyra, en el Refugio de Escarcha.', 20, 10, 'historia', 60),
  ('eclipse', 'mision_historia_10', 'La Reina del Invierno', 'Derrota: Skaldra, la Reina del Invierno.', 40, 11, 'historia', 100),
  ('eclipse', 'mision_historia_11', 'Bajo el fuego', 'Habla con Varn, en el Puesto de Ceniza.', 20, 12, 'historia', 60),
  ('eclipse', 'mision_historia_12', 'El yunque del Eclipse', 'Derrota: Vulkhar, el Herrero del Eclipse.', 40, 13, 'historia', 100),
  ('eclipse', 'mision_historia_13', 'El Titán de Ceniza', 'Derrota: Ignaroth, el Titán de Ceniza.', 40, 14, 'historia', 100),
  ('eclipse', 'mision_historia_14', 'La Ciudadela del Eclipse', 'Derrota: Avatar del Eclipse.', 40, 15, 'historia', 100),
  ('eclipse', 'mision_historia_15', 'El Portal de las Mareas', 'Cruza el Portal de las Mareas y habla con Maren, en Puerto Gris.', 20, 16, 'historia', 60),
  ('eclipse', 'mision_historia_16', 'La luz verde', 'Derrota: Morwen, la Voz de las Mareas.', 40, 17, 'historia', 100),
  ('eclipse', 'mision_limpiar_bosque', 'Patrullas de los arrabales', 'Derrota: Cadáveres errantes (5).', 0, 18, 'secundaria', 15),
  ('eclipse', 'mision_esencia_corrupta', 'Esencia del Eclipse', 'Reúne: Esencias corruptas (3).', 0, 19, 'secundaria', 15),
  ('eclipse', 'mision_guardian_sin_rostro', 'El Centinela sin rostro', 'Derrota: Centinela sin rostro.', 0, 20, 'secundaria', 15),
  ('eclipse', 'mision_huesos_eclipse', 'Huesos del Eclipse', 'Derrota: Esqueletos del Eclipse (6).', 0, 21, 'secundaria', 15),
  ('eclipse', 'mision_huesos_recoger', 'Reliquias de huesos', 'Reúne: Huesos del Eclipse (4).', 0, 22, 'secundaria', 15),
  ('eclipse', 'mision_necropolis_caballeros', 'Juramentos rotos', 'Derrota: Caballeros caídos (6).', 0, 23, 'secundaria', 15),
  ('eclipse', 'mision_polvo_espectral', 'Polvo espectral', 'Reúne: Ectoplasma (5).', 0, 24, 'secundaria', 15),
  ('eclipse', 'mision_rey_sin_corona', 'El Rey Sin Corona', 'Derrota: Rey Sin Corona.', 0, 25, 'secundaria', 15),
  ('eclipse', 'mision_cripta_reyes', 'La Cripta de los Reyes', 'Derrota: Aldric, el Primer Rey.', 0, 26, 'secundaria', 15),
  ('eclipse', 'mision_ahogados_puerto', 'Los que vuelven', 'Derrota: Ahogados (10).', 0, 27, 'secundaria', 15),
  ('eclipse', 'mision_perlas_negras', 'Perlas negras', 'Reúne: Perla negra (6).', 0, 28, 'secundaria', 15),
  ('eclipse', 'mision_caparazones', 'Caparazones', 'Derrota: Cangrejos abisales (6).', 0, 29, 'secundaria', 15),
  ('eclipse', 'mision_elementales_magma', 'Roca que camina', 'Derrota: Elementales de magma (8).', 0, 30, 'secundaria', 15),
  ('eclipse', 'mision_brasas_eternas', 'Carbón que no se apaga', 'Reúne: Brasa eterna (6).', 0, 31, 'secundaria', 15),
  ('eclipse', 'mision_forja_vulkhar', 'Apagar la forja', 'Derrota: Vulkhar, el Herrero del Eclipse.', 0, 32, 'secundaria', 15),
  ('eclipse', 'mision_draugr_caza', 'Los que no tiemblan', 'Derrota: Draugr (8).', 0, 33, 'secundaria', 15),
  ('eclipse', 'mision_cristales_escarcha', 'Hielo que no se derrite', 'Reúne: Cristal de escarcha (6).', 0, 34, 'secundaria', 15),
  ('eclipse', 'mision_reina_invierno', 'El trono de hielo', 'Derrota: Skaldra, la Reina del Invierno.', 0, 35, 'secundaria', 15),
  ('eclipse', 'mision_bandidos_campos', 'Bandidos en los campos', 'Derrota: Bandidos de Rurik (6).', 0, 36, 'secundaria', 15),
  ('eclipse', 'mision_mercancia_robada', 'Lo que nos quitaron', 'Reúne: Mercancía robada (5).', 0, 37, 'secundaria', 15),
  ('eclipse', 'mision_rurik_tuerto', 'Rurik el Tuerto', 'Derrota: Rurik el Tuerto.', 0, 38, 'secundaria', 15),
  ('eclipse', 'mision_manada_hambrienta', 'Manada hambrienta', 'Derrota: Licántropos corruptos (8).', 0, 39, 'secundaria', 15),
  ('eclipse', 'mision_hierbas_campamento', 'Hierbas para el campamento', 'Reúne: Hierba lunar (6).', 0, 40, 'secundaria', 15),
  ('eclipse', 'mision_primeras_pieles', 'Pieles para el invierno', 'Reúne: Piel de licántropo (4).', 0, 41, 'secundaria', 15),
  ('eclipse', 'mision_raices_de_sombra', 'Raíces de sombra', 'Reúne: Raíz de sombra (4).', 0, 42, 'secundaria', 15),
  ('eclipse', 'mision_bruja_del_cieno', 'Las brujas del cieno', 'Derrota: Brujas del cieno (4).', 0, 43, 'secundaria', 15),
  ('eclipse', 'mision_calles_asteria', 'Calles de ceniza', 'Derrota: Acólitos corruptos (8).', 0, 44, 'secundaria', 15),
  ('eclipse', 'mision_reliquias_asteria', 'Lo que quedó de nosotros', 'Reúne: Reliquias de Asteria (5).', 0, 45, 'secundaria', 15),
  ('eclipse', 'mision_heraldo_eclipse', 'El Heraldo del Eclipse', 'Derrota: Heraldo del Eclipse.', 0, 46, 'secundaria', 15),
  ('eclipse', 'mision_raices_licantropos', 'La manada de la Arboleda', 'Derrota: Licántropos corruptos (8).', 0, 47, 'secundaria', 15),
  ('eclipse', 'mision_raices_colmillos', 'Colmillos para los amuletos', 'Reúne: Colmillos de licántropo (5).', 0, 48, 'secundaria', 15),
  ('eclipse', 'mision_raices_troll', 'Raízpodrida', 'Derrota: Raízpodrida, el Troll del Barranco.', 0, 49, 'secundaria', 15),
  ('eclipse', 'mision_minas_saqueadores', 'Lo que queda de Durn', 'Derrota: Saqueadores de la mina (8).', 0, 50, 'secundaria', 15),
  ('eclipse', 'mision_minas_mineral', 'Hierro para la fragua', 'Reúne: Mineral de hierro (10).', 0, 51, 'secundaria', 15),
  ('eclipse', 'mision_minas_capataz', 'El último turno', 'Derrota: Brokk, el Capataz Hueco.', 0, 52, 'secundaria', 15),
  ('eclipse', 'mision_santuario_espectros', 'Luces sobre el agua', 'Derrota: Espectros del lago (8).', 0, 53, 'secundaria', 15),
  ('eclipse', 'mision_santuario_ectoplasma', 'Lo que dejan los muertos', 'Reúne: Ectoplasma (5).', 0, 54, 'secundaria', 15),
  ('eclipse', 'mision_santuario_dama', 'La Dama del Lago Negro', 'Derrota: La Dama del Lago Negro.', 0, 55, 'secundaria', 15),
  ('eclipse', 'mision_fortaleza_estandarte', 'El estandarte caído', 'Entra en la Fortaleza Rota.', 0, 56, 'secundaria', 15),
  ('eclipse', 'mision_fortaleza_juramentos', 'Juramentos sin descanso', 'Derrota: Caballeros sin juramento (6).', 0, 57, 'secundaria', 15),
  ('eclipse', 'mision_gruta_mareas', 'Lo que Morwen se llevó', 'Derrota: Ulmara, la Madre de las Mareas.', 0, 58, 'secundaria', 15),
  ('eclipse', 'mision_fortaleza_carcelero', 'Las llaves de Varkos', 'Derrota: Varkos, el Carcelero.', 0, 59, 'secundaria', 15),
  ('eclipse', 'mision_lena_carro', 'Leña para el carro', 'Reúne: Troncos del Aserradero (6).', 0, 60, 'secundaria', 15),
  ('eclipse', 'mision_raices_refugiados', 'Los que llegaron sin nada', 'Reúne: Raíces del Alba (5).', 0, 61, 'secundaria', 15),
  ('eclipse', 'mision_descansa_en_paz', 'Descansa en paz', 'Derrota: Muertos del Camposanto (10).', 0, 62, 'secundaria', 15),
  ('eclipse', 'mision_flores_caidos', 'Flores para los caídos', 'Reúne: Flores de Camposanto (solo de noche) (4).', 0, 63, 'secundaria', 15),
  ('eclipse', 'mision_hierro_torreon', 'Hierro para el Torreón', 'Reúne: Hierro del Alba (6).', 0, 64, 'secundaria', 15),
  ('eclipse', 'mision_cerrar_grieta', 'Cerrar la grieta', 'Cierra una Grieta del Eclipse.', 0, 65, 'secundaria', 15),
  ('eclipse', 'mision_capataz_cantera', 'El capataz de la Cantera', 'Derrota: Hosk, Capataz de la Cantera.', 0, 66, 'secundaria', 15),
  ('eclipse', 'mision_cuero_invierno', 'Cuero para el invierno', 'Reúne: Cuero de bandido (6).', 0, 67, 'secundaria', 15),
  ('eclipse', 'mision_claro_errantes', 'Despejar el Claro', 'Derrota: Errantes del Bosque (8).', 0, 68, 'secundaria', 15),
  ('eclipse', 'mision_cazadores_caidos', 'Los cazadores caídos', 'Derrota: Cazadores caídos (6).', 0, 69, 'secundaria', 15),
  ('eclipse', 'mision_guarida_manada', 'La guarida de la manada', 'Derrota: Licántropos de la Hondonada (5).', 0, 70, 'secundaria', 15),
  ('eclipse', 'mision_hierbas_claro', 'Hierba lunar para el Claro', 'Reúne: Hierba lunar (5).', 0, 71, 'secundaria', 15),
  ('eclipse', 'mision_cuerdas_cazador', 'Cuerdas para los atados', 'Reúne: Cuerdas de cazador (4).', 0, 72, 'secundaria', 15),
  ('eclipse', 'mision_velas_altar', 'Apagar las velas del Altar', 'Derrota: Invocadores del Altar (4).', 0, 73, 'secundaria', 15),
  ('eclipse', 'mision_vigia_caido', 'El Vigía Caído', 'Derrota: Ser Aldren, el Vigía Caído.', 0, 74, 'secundaria', 15),
  ('eclipse', 'mision_arb_lenadores', 'El Puesto de los Leñadores', 'Derrota: Errantes del Puesto de los Leñadores (8).', 0, 75, 'secundaria', 15),
  ('eclipse', 'mision_arb_santuario', 'Los acólitos del Santuario', 'Derrota: Acólitos del Santuario de la Arboleda (5).', 0, 76, 'secundaria', 15),
  ('eclipse', 'mision_arb_manada', 'La Guarida de los Licántropos', 'Derrota: Licántropos de la Guarida (8).', 0, 77, 'secundaria', 15),
  ('eclipse', 'mision_arb_pieles', 'Pieles para el invierno', 'Reúne: Pieles de licántropo (5).', 0, 78, 'secundaria', 15),
  ('eclipse', 'mision_arb_espectros', 'Lo que vaga por el Santuario', 'Derrota: Espectros del Santuario (2).', 0, 79, 'secundaria', 15),
  ('eclipse', 'mision_ald_circulo', 'El Círculo profanado', 'Derrota: Espectros del Círculo de los Druidas (4).', 0, 80, 'secundaria', 15),
  ('eclipse', 'mision_ald_hondonada', 'La Hondonada Podrida', 'Derrota: Acólitos de la Hondonada Podrida (4).', 0, 81, 'secundaria', 15),
  ('eclipse', 'mision_ald_espina', 'La Madre Espina', 'Derrota: La Madre Espina (Cripta de las Raíces).', 0, 82, 'secundaria', 15),
  ('eclipse', 'alfa_1', 'Cazador de alfas', 'Derrota a Garra Gris en el Cubil del Alfa.', 15, 83, 'logro', 0),
  ('eclipse', 'almacen_1', 'Previsor', 'Guarda algo en el almacén.', 15, 84, 'logro', 0),
  ('eclipse', 'asedio_1', 'Defensor del Alba', 'Rechaza un asedio a la muralla del Bastión.', 15, 85, 'logro', 0),
  ('eclipse', 'asedio_3', 'Muralla viva', 'Rechaza 3 asedios a la muralla del Bastión.', 50, 86, 'logro', 0),
  ('eclipse', 'capataz_1', 'Fin de la cuadrilla', 'Derrota a Hosk, Capataz de la Cantera.', 15, 87, 'logro', 0),
  ('eclipse', 'caza_1', 'Primera sangre', 'Derrota a tu primer enemigo.', 15, 88, 'logro', 0),
  ('eclipse', 'caza_100', 'Cazador', 'Derrota a 100 enemigos.', 30, 89, 'logro', 0),
  ('eclipse', 'caza_1000', 'Azote de la Corrupción', 'Derrota a 1000 enemigos.', 100, 90, 'logro', 0),
  ('eclipse', 'caza_5000', 'Leyenda del Eclipse', 'Derrota a 5000 enemigos.', 200, 91, 'logro', 0),
  ('eclipse', 'contrato_1', 'A sueldo', 'Cobra un contrato de caza.', 15, 92, 'logro', 0),
  ('eclipse', 'contrato_50', 'Mercenario de renombre', 'Cobra 50 contratos de caza.', 100, 93, 'logro', 0),
  ('eclipse', 'elite_10', 'Sin miedo', 'Derrota a 10 enemigos de élite.', 30, 94, 'logro', 0),
  ('eclipse', 'elite_100', 'Matador de élites', 'Derrota a 100 enemigos de élite.', 100, 95, 'logro', 0),
  ('eclipse', 'espina_1', 'Poda', 'Derrota a la Madre Espina en la Cripta de las Raíces.', 15, 96, 'logro', 0),
  ('eclipse', 'evento_10', 'Siempre alerta', 'Completa 10 invasiones o tesoros malditos.', 50, 97, 'logro', 0),
  ('eclipse', 'forja_10', 'Aprendiz de artesano', 'Fabrica 10 objetos.', 25, 98, 'logro', 0),
  ('eclipse', 'forja_100', 'Artesano', 'Fabrica 100 objetos.', 80, 99, 'logro', 0),
  ('eclipse', 'grieta_1', 'Sellador', 'Cierra una Grieta del Eclipse.', 15, 100, 'logro', 0),
  ('eclipse', 'grieta_25', 'Guardián del Velo', 'Cierra 25 Grietas del Eclipse.', 100, 101, 'logro', 0),
  ('eclipse', 'guard_1', 'Paso franco', 'Derrota a un Guardián del paso.', 15, 102, 'logro', 0),
  ('eclipse', 'guard_12', 'Rompepuertas', 'Derrota a 12 Guardianes del paso.', 60, 103, 'logro', 0),
  ('eclipse', 'hierba_25', 'Mano verde', 'Recoge 25 plantas.', 25, 104, 'logro', 0),
  ('eclipse', 'hierba_250', 'Herbolario', 'Recoge 250 plantas.', 80, 105, 'logro', 0),
  ('eclipse', 'jefe_1', 'Caída de un tirano', 'Derrota a un jefe.', 15, 106, 'logro', 0),
  ('eclipse', 'jefe_10', 'Matarreyes', 'Derrota a 10 jefes.', 80, 107, 'logro', 0),
  ('eclipse', 'juramento_1', 'Juramento cumplido', 'Derrota al Rey del Primer Muro en la Bóveda del Juramento Roto (raid).', 120, 108, 'logro', 0),
  ('eclipse', 'mina_25', 'Picapedrero', 'Pica 25 vetas.', 25, 109, 'logro', 0),
  ('eclipse', 'mina_250', 'Maestro minero', 'Pica 250 vetas.', 80, 110, 'logro', 0),
  ('eclipse', 'muerte_1', 'El Eclipse no perdona', 'Cae en combate por primera vez.', 15, 111, 'logro', 0),
  ('eclipse', 'muerte_50', 'Inquebrantable', 'Cae 50 veces y sigue luchando.', 40, 112, 'logro', 0),
  ('eclipse', 'mundo_1', 'Gigante abatido', 'Derrota a un jefe de mundo.', 15, 113, 'logro', 0),
  ('eclipse', 'mundo_10', 'Matagigantes', 'Derrota a 10 jefes de mundo.', 100, 114, 'logro', 0),
  ('eclipse', 'nivel_10', 'Curtido', 'Alcanza el nivel 10.', 30, 115, 'logro', 0),
  ('eclipse', 'nivel_20', 'Veterano', 'Alcanza el nivel 20.', 60, 116, 'logro', 0),
  ('eclipse', 'nivel_30', 'Campeón del Alba', 'Alcanza el nivel 30.', 120, 117, 'logro', 0),
  ('eclipse', 'raro_1', 'Ojo avizor', 'Derrota a un enemigo raro.', 15, 118, 'logro', 0),
  ('eclipse', 'raro_10', 'Cazarrecompensas', 'Derrota a 10 enemigos raros.', 60, 119, 'logro', 0),
  ('eclipse', 'sepulturero_1', 'Descanso eterno', 'Derrota al Sepulturero del Alba.', 15, 120, 'logro', 0),
  ('eclipse', 'vigia_1', 'Relevo de la guardia', 'Derrota a Ser Aldren, el Vigía Caído.', 15, 121, 'logro', 0),
  ('eclipse', 'zona_25', 'Explorador', 'Descubre 25 lugares.', 50, 122, 'logro', 0),
  ('eclipse', 'zona_5', 'Caminante', 'Descubre 5 lugares.', 15, 123, 'logro', 0),
  ('eclipse', 'zona_60', 'Cartógrafo de Asteria', 'Descubre 60 lugares.', 100, 124, 'logro', 0)
on conflict (game, code) do nothing;

do $$ declare f record; begin
  for f in select p.oid::regprocedure as sig from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('game_achs', 'game_ach_save', 'game_ach_unlock', 'set_status') loop
    execute format('revoke execute on function %s from public, anon', f.sig); execute format('grant execute on function %s to authenticated', f.sig);
  end loop;
end $$;
notify pgrst, 'reload schema';

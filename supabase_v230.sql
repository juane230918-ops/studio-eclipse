-- =====================================================================
-- STUDIO ECLIPSE — v2.3.0: título de cada juego y edición de perfiles
-- Se puede ejecutar dos veces. No borra nada.
-- =====================================================================
alter table public.games add column if not exists title_style jsonb not null default '{}'::jsonb;

-- Aspecto del título grande: solo el owner.
create or replace function public.game_title_save(p_slug text, p json)
returns void language plpgsql security definer set search_path = public as $$
declare hexa text := '^#[0-9a-fA-F]{6}$'; o jsonb;
begin
  if not is_owner(auth.uid()) then raise exception 'Solo el owner puede editar los juegos'; end if;
  o := jsonb_strip_nulls(jsonb_build_object(
    'color', case when p->>'color' ~ hexa then lower(p->>'color') end,
    'color2', case when p->>'color' ~ hexa and p->>'color2' ~ hexa then lower(p->>'color2') end,
    'size', case when p->>'size' ~ '^[0-9]{2,3}$' then nullif(least(160, greatest(50, (p->>'size')::int)), 100) end,
    'line', case when p->>'line' = 'true' then true end,
    'logo', nullif(safe_url(coalesce(p->>'logo', '')), '')));
  update games set title_style = o where slug = p_slug;
  if not found then raise exception 'Ese juego no existe'; end if;
end $$;

-- Editar el perfil de otra persona: owner y moderadores (mod_target lo comprueba). Queda en el registro.
create or replace function public.profile_edit(p_username text, p json)
returns void language plpgsql security definer set search_path = public as $$
declare tgt uuid := mod_target(p_username); que text := '';
begin
  if p->>'bio' is not null then que := que || ', descripción'; end if;
  if p->>'status_text' is not null then que := que || ', estado'; end if;
  if p->>'fav_game' is not null then que := que || ', juego favorito'; end if;
  if p->>'photo' = 'quitar' then que := que || ', foto'; end if;
  if que = '' then return; end if;
  update profiles set
    bio = left(coalesce(p->>'bio', bio), 300),
    status_text = left(trim(coalesce(p->>'status_text', status_text)), 60),
    fav_game = left(coalesce(p->>'fav_game', fav_game), 32),
    avatar = case when p->>'photo' = 'quitar' then '' else avatar end
  where id = tgt;
  perform log_mod('edit', p_username, substr(que, 3));
end $$;

revoke execute on function public.game_title_save(text, json), public.profile_edit(text, json) from public, anon;
grant execute on function public.game_title_save(text, json), public.profile_edit(text, json) to authenticated;
notify pgrst, 'reload schema';

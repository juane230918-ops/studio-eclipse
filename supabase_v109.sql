-- ======================================================================
--  STUDIO ECLIPSE · v1.0.9
--  Monedas de prueba para el OWNER (darte monedas para probar la tienda).
--  Pega TODO en Supabase -> SQL Editor -> RUN.
-- ======================================================================

-- Da (o quita, con cantidad negativa) monedas. Solo el owner. Sin nombre = a ti mismo.
create or replace function public.grant_coins(p_username text, p_amount int)
returns json language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); tgt uuid; bal int;
begin
  if not public.is_owner(me) then raise exception 'Solo el owner puede dar monedas'; end if;
  if coalesce(trim(p_username), '') = '' then
    tgt := me;
  else
    select id into tgt from public.profiles where lower(username) = lower(p_username);
  end if;
  if tgt is null then return json_build_object('ok', false, 'reason', 'nouser'); end if;
  insert into public.user_progress(user_id, coins) values (tgt, greatest(p_amount, 0))
    on conflict (user_id) do update set coins = greatest(public.user_progress.coins + p_amount, 0);
  select coins into bal from public.user_progress where user_id = tgt;
  return json_build_object('ok', true, 'coins', bal);
end; $$;
grant execute on function public.grant_coins(text, int) to authenticated;

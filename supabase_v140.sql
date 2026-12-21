-- ======================================================================
--  STUDIO ECLIPSE · v1.4.0
--  Colecciones de la tienda, efectos de perfil, placas y pase de batalla ampliado.
--  Pega TODO en Supabase -> SQL Editor -> RUN. (Se puede ejecutar más de una vez.)
--  Necesita tener ya ejecutado supabase_v130.sql.
-- ======================================================================

alter table public.cosmetic_defs add column if not exists collection text not null default '';
alter table public.user_progress add column if not exists effect text;
alter table public.user_progress add column if not exists plate  text;

-- ---------- ARTÍCULOS NUEVOS ----------
insert into public.cosmetic_defs(code, kind, price, value, exclusive, collection) values
  ('bn_forest', 'banner', 400, 'forest', false, 'forest'),
  ('af_forest', 'avatar_frame', 500, 'forest', false, 'forest'),
  ('fx_forest', 'effect', 450, 'forest', false, 'forest'),
  ('pl_forest', 'plate', 250, 'forest', false, 'forest'),
  ('nc_forest', 'name_color', 350, 'forest', false, 'forest'),
  ('tt_forest', 'title', 150, 'forest', false, 'forest'),
  ('bn_embers', 'banner', 400, 'embers', false, 'embers'),
  ('af_embers', 'avatar_frame', 500, 'embers', false, 'embers'),
  ('fx_embers', 'effect', 450, 'embers', false, 'embers'),
  ('pl_embers', 'plate', 250, 'embers', false, 'embers'),
  ('nc_embers', 'name_color', 350, 'embers', false, 'embers'),
  ('tt_embers', 'title', 150, 'embers', false, 'embers'),
  ('bn_frost', 'banner', 400, 'frost', false, 'frost'),
  ('af_frost', 'avatar_frame', 500, 'frost', false, 'frost'),
  ('fx_frost', 'effect', 450, 'frost', false, 'frost'),
  ('pl_frost', 'plate', 250, 'frost', false, 'frost'),
  ('nc_frost', 'name_color', 350, 'frost', false, 'frost'),
  ('tt_frost', 'title', 150, 'frost', false, 'frost'),
  ('bn_sakura', 'banner', 400, 'sakura', false, 'sakura'),
  ('af_sakura', 'avatar_frame', 500, 'sakura', false, 'sakura'),
  ('fx_sakura', 'effect', 450, 'sakura', false, 'sakura'),
  ('pl_sakura', 'plate', 250, 'sakura', false, 'sakura'),
  ('nc_sakura', 'name_color', 350, 'sakura', false, 'sakura'),
  ('tt_sakura', 'title', 150, 'sakura', false, 'sakura'),
  ('bn_abyss', 'banner', 400, 'abyss', false, 'abyss'),
  ('af_abyss', 'avatar_frame', 500, 'abyss', false, 'abyss'),
  ('fx_abyss', 'effect', 450, 'abyss', false, 'abyss'),
  ('pl_abyss', 'plate', 250, 'abyss', false, 'abyss'),
  ('nc_abyss', 'name_color', 350, 'abyss', false, 'abyss'),
  ('tt_abyss', 'title', 150, 'abyss', false, 'abyss'),
  ('bn_storm', 'banner', 400, 'storm', false, 'storm'),
  ('af_storm', 'avatar_frame', 500, 'storm', false, 'storm'),
  ('fx_storm', 'effect', 450, 'storm', false, 'storm'),
  ('pl_storm', 'plate', 250, 'storm', false, 'storm'),
  ('nc_storm', 'name_color', 350, 'storm', false, 'storm'),
  ('tt_storm', 'title', 150, 'storm', false, 'storm'),
  ('bn_arcane', 'banner', 400, 'arcane', false, 'arcane'),
  ('af_arcane', 'avatar_frame', 500, 'arcane', false, 'arcane'),
  ('fx_arcane', 'effect', 450, 'arcane', false, 'arcane'),
  ('pl_arcane', 'plate', 250, 'arcane', false, 'arcane'),
  ('nc_arcane', 'name_color', 350, 'arcane', false, 'arcane'),
  ('tt_arcane', 'title', 150, 'arcane', false, 'arcane'),
  ('bn_cosmos', 'banner', 400, 'cosmos', false, 'cosmos'),
  ('af_cosmos', 'avatar_frame', 500, 'cosmos', false, 'cosmos'),
  ('fx_cosmos', 'effect', 450, 'cosmos', false, 'cosmos'),
  ('pl_cosmos', 'plate', 250, 'cosmos', false, 'cosmos'),
  ('nc_cosmos', 'name_color', 350, 'cosmos', false, 'cosmos'),
  ('tt_cosmos', 'title', 150, 'cosmos', false, 'cosmos'),
  ('bn_blood', 'banner', 0, 'blood', true, 'blood'),
  ('af_blood', 'avatar_frame', 0, 'blood', true, 'blood'),
  ('fx_blood', 'effect', 0, 'blood', true, 'blood'),
  ('pl_blood', 'plate', 0, 'blood', true, 'blood'),
  ('nc_blood', 'name_color', 0, 'blood', true, 'blood'),
  ('tt_blood', 'title', 0, 'blood', true, 'blood'),
  ('af_royal', 'avatar_frame', 0, 'royal', true, 'royal'),
  ('fx_royal', 'effect', 0, 'royal', true, 'royal'),
  ('pl_royal', 'plate', 0, 'royal', true, 'royal'),
  ('af_lunar', 'avatar_frame', 0, 'lunar', true, ''),
  ('fx_dust', 'effect', 0, 'dust', true, ''),
  ('pl_dusk', 'plate', 0, 'dusk', true, ''),
  ('pl_aurora', 'plate', 300, 'aurora', false, ''),
  ('pl_void', 'plate', 300, 'void', false, ''),
  ('pl_tide', 'plate', 200, 'tide', false, '')
on conflict (code) do update set kind = excluded.kind, price = excluded.price, value = excluded.value, exclusive = excluded.exclusive, collection = excluded.collection;
update public.cosmetic_defs set collection = 'royal' where code in ('bn_totality', 'nc_totality', 'tt_eclipsed');

create or replace function public.style_of(uid uuid, p_kind text)
returns text language sql security definer set search_path = public stable as $$
  select cd.value from public.user_progress up
  join public.cosmetic_defs cd on cd.code = case p_kind when 'banner' then up.banner when 'title' then up.title when 'effect' then up.effect when 'plate' then up.plate end
  where up.user_id = uid;
$$;
create or replace function public.my_progress()
returns json language sql security definer set search_path = public stable as $$
  select json_build_object('coins', coalesce(p.coins, 0), 'name_color', p.name_color, 'avatar_frame', p.avatar_frame,
    'banner', p.banner, 'title', p.title, 'effect', p.effect, 'plate', p.plate,
    'achievements', coalesce((select json_agg(code) from public.user_achievements where user_id = auth.uid()), '[]'::json),
    'cosmetics',    coalesce((select json_agg(code) from public.user_cosmetics where user_id = auth.uid()), '[]'::json))
  from (select 1) x left join public.user_progress p on p.user_id = auth.uid();
$$;
create or replace function public.equip_cosmetic(p_kind text, p_code text)
returns json language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); v text := nullif(p_code, '');
begin
  if me is null then raise exception 'No autenticado'; end if;
  if v is not null and not exists(select 1 from public.cosmetic_defs where code = v and kind = p_kind) then return json_build_object('ok', false, 'reason', 'bad'); end if;
  if v is not null and not exists(select 1 from public.user_cosmetics where user_id = me and code = v) then return json_build_object('ok', false, 'reason', 'owned'); end if;
  perform public.add_coins(me, 0);
  update public.user_progress set
    name_color   = case when p_kind = 'name_color'   then v else name_color end,
    avatar_frame = case when p_kind = 'avatar_frame' then v else avatar_frame end,
    banner       = case when p_kind = 'banner'       then v else banner end,
    title        = case when p_kind = 'title'        then v else title end,
    effect       = case when p_kind = 'effect'       then v else effect end,
    plate        = case when p_kind = 'plate'        then v else plate end
  where user_id = me;
  return json_build_object('ok', p_kind in ('name_color', 'avatar_frame', 'banner', 'title', 'effect', 'plate'));
end; $$;

-- ---------- TIENDA: 3 ofertas al día y colecciones con descuento ----------
create or replace function public.deals_of_day()
returns text[] language sql security definer set search_path = public stable as $$
  select array_agg(code) from (select code from public.cosmetic_defs where not exclusive order by md5(code || current_date::text) limit 3) q;
$$;
create or replace function public.price_of(p_code text)
returns int language sql security definer set search_path = public stable as $$
  select case when code = any(public.deals_of_day()) then (price * 7 / 10) else price end from public.cosmetic_defs where code = p_code;
$$;
create or replace function public.shop_state()
returns json language sql security definer set search_path = public stable as $$
  with d as (select public.deals_of_day() as codes)
  select json_build_object('deal', d.codes[1], 'deals', d.codes, 'ends', (current_date + 1)::timestamp at time zone current_setting('TimeZone'),
    'items', (select json_object_agg(code, json_build_object('kind', kind, 'price', price, 'now', case when code = any(d.codes) then price * 7 / 10 else price end,
      'value', value, 'exclusive', exclusive, 'set', collection)) from public.cosmetic_defs)) from d;
$$;

-- Compra lo que te falte de una colección con un 25 % de descuento.
create or replace function public.buy_set(p_set text)
returns json language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); bal int; cost int; got text[];
begin
  if me is null then raise exception 'No autenticado'; end if;
  perform public.add_coins(me, 0);
  -- Bloquea el saldo: dos compras a la vez no pueden gastar las mismas monedas.
  select coins into bal from public.user_progress where user_id = me for update;
  select array_agg(d.code order by d.code), coalesce(sum(d.price), 0) * 3 / 4 into got, cost from public.cosmetic_defs d
    where d.collection = p_set and p_set <> '' and not d.exclusive and not exists (select 1 from public.user_cosmetics c where c.user_id = me and c.code = d.code);
  if got is null then return json_build_object('ok', false, 'reason', 'owned'); end if;
  if bal < cost then return json_build_object('ok', false, 'reason', 'coins'); end if;
  insert into public.user_cosmetics(user_id, code) select me, unnest(got);
  return json_build_object('ok', true, 'items', got, 'coins', public.add_coins(me, -cost));
end; $$;
revoke execute on function public.buy_set(text) from public, anon;
grant execute on function public.buy_set(text) to authenticated;

-- ---------- PASE: premio en los 30 niveles, gratis y premium ----------
insert into public.pass_rewards(level, premium, coins, cosmetic)
  select l, p, 0, null from generate_series(1, 30) l, (values (false), (true)) v(p) on conflict do nothing;
update public.pass_rewards set cosmetic = null, coins = case when premium then case when level % 5 = 0 then 150 else 75 end else case when level % 5 = 0 then 75 else 30 end end;
update public.pass_rewards r set coins = 0, cosmetic = v.c from (values
  (10, false, 'pl_dusk'), (15, false, 'tt_wanderer'), (20, false, 'fx_dust'), (25, false, 'af_silver'), (30, false, 'af_lunar'),
  (1, true, 'tt_herald'), (3, true, 'pl_blood'), (5, true, 'bn_blood'), (7, true, 'tt_blood'), (9, true, 'nc_blood'), (12, true, 'fx_blood'), (15, true, 'af_blood'),
  (17, true, 'af_corona'), (20, true, 'nc_totality'), (22, true, 'pl_royal'), (24, true, 'tt_eclipsed'), (26, true, 'fx_royal'), (28, true, 'bn_totality'), (30, true, 'af_royal')
) v(l, p, c) where r.level = v.l and r.premium = v.p;
-- Quien ya había recogido un nivel que ahora da un artículo puede volver a recogerlo.
update public.user_pass u set claimed = coalesce((select array_agg(k) from unnest(u.claimed) k where not exists (
  select 1 from public.pass_rewards r where r.cosmetic is not null and k = (case when r.premium then 'p' else 'f' end) || r.level
    and not exists (select 1 from public.user_cosmetics c where c.user_id = u.user_id and c.code = r.cosmetic))), '{}')
where u.season = public.season_now();

create or replace function public.missions_of(uid uuid)
returns table(code text, weekly boolean, goal int, done int, xp int, period date, claimed boolean)
language sql security definer set search_path = public stable as $$
  with t as (select current_date as d, date_trunc('week', current_date)::date as w), m(code, weekly, goal, done, xp) as (
    select 'd_login', false, 1, 1, 40
    union all select 'd_play', false, 30, coalesce((select minutes from public.play_days, t where user_id = uid and day = t.d), 0), 80
    union all select 'd_long', false, 60, coalesce((select minutes from public.play_days, t where user_id = uid and day = t.d), 0), 100
    union all select 'd_talk', false, 1, (select (exists(select 1 from public.messages where sender = uid and created_at >= t.d) or exists(select 1 from public.group_messages where sender = uid and created_at >= t.d)
        or exists(select 1 from public.community_messages where sender = uid and created_at >= t.d))::int from t), 40
    union all select 'w_play', true, 300, coalesce((select sum(minutes)::int from public.play_days, t where user_id = uid and day >= t.w), 0), 300
    union all select 'w_days', true, 4, (select count(*)::int from public.play_days, t where user_id = uid and day >= t.w), 200
    union all select 'w_daily', true, 10, (select count(*)::int from public.mission_claims c, t where c.user_id = uid and c.code like 'd\_%' and c.period >= t.w), 250)
  select m.code, m.weekly, m.goal, least(m.done, m.goal), m.xp, case when m.weekly then t.w else t.d end,
    exists(select 1 from public.mission_claims c where c.user_id = uid and c.code = m.code and c.period = case when m.weekly then t.w else t.d end)
  from m, t;
$$;
revoke execute on function public.missions_of(uuid) from public, anon, authenticated;

-- ---------- LOGROS ----------
insert into public.achievement_defs(code, coins) values ('ach_items20', 300), ('ach_set', 300), ('ach_pass30', 500)
on conflict (code) do update set coins = excluded.coins;
create or replace function public.ach_ok(uid uuid, p_code text)
returns boolean language sql security definer set search_path = public stable as $$
  select case p_code
    when 'ach_play1h'  then (select coalesce(max(total_seconds), 0) >= 3600  from public.player_stats s join public.profiles p on p.username = s.name where p.id = uid)
    when 'ach_play5h'  then (select coalesce(max(total_seconds), 0) >= 18000 from public.player_stats s join public.profiles p on p.username = s.name where p.id = uid)
    when 'ach_play20h' then (select coalesce(max(total_seconds), 0) >= 72000 from public.player_stats s join public.profiles p on p.username = s.name where p.id = uid)
    when 'ach_times10' then (select coalesce(max(times_played), 0) >= 10     from public.player_stats s join public.profiles p on p.username = s.name where p.id = uid)
    when 'ach_friend'    then (select count(*) >= 1 from public.friendships where status = 'accepted' and uid in (requester, addressee))
    when 'ach_friends5'  then (select count(*) >= 5 from public.friendships where status = 'accepted' and uid in (requester, addressee))
    when 'ach_chat'      then exists(select 1 from public.community_messages where sender = uid)
    when 'ach_group'     then exists(select 1 from public.group_members where user_id = uid)
    when 'ach_collector' then (select count(*) >= 5 from public.user_cosmetics where user_id = uid)
    when 'ach_items20'   then (select count(*) >= 20 from public.user_cosmetics where user_id = uid)
    when 'ach_set'       then exists(select 1 from public.cosmetic_defs d left join public.user_cosmetics c on c.code = d.code and c.user_id = uid
                                     where d.collection <> '' group by d.collection having count(*) = count(c.code))
    when 'ach_pass30'    then exists(select 1 from public.user_pass where user_id = uid and xp >= 6000)
    when 'ach_pass10'    then exists(select 1 from public.user_pass where user_id = uid and xp >= 2000)
    else true end;
$$;

-- ---------- PERFIL, AMIGOS Y CHAT CON LO NUEVO ----------
create or replace function public.friends_list()
returns json language sql security definer set search_path = public stable as $$
  select coalesce(json_agg(r order by r.username), '[]'::json) from (
    select f.id as friendship_id, p.id as other_id, p.username, f.status,
           (f.addressee = auth.uid() and f.status = 'pending') as incoming,
           p.avatar, public.color_of_user(p.id) as color, public.frame_of_user(p.id) as frame, public.style_of(p.id, 'plate') as plate,
           -- Quien aún no ha aceptado no ve si estás conectado.
           (f.status = 'accepted' and s.online) as online, (f.status = 'accepted' and s.playing) as playing,
           case when f.status = 'accepted' then s.game else '' end as game,
           case when f.status = 'accepted' and s.playing then p.activity else '' end as activity,
           case when f.status = 'accepted' then s.last_seen end as last_seen
    from public.friendships f
    join public.profiles p on p.id = case when f.requester = auth.uid() then f.addressee else f.requester end
    cross join lateral public.presence_of(p.username) s
    where auth.uid() in (f.requester, f.addressee)
  ) r;
$$;
create or replace function public.player_profile(p_username text)
returns json language plpgsql security definer set search_path = public stable as $$
declare me uuid := auth.uid(); p public.profiles; f public.friendships; rel text; see boolean; base jsonb; s record; st jsonb;
begin
  if me is null then raise exception 'No autenticado'; end if;
  select * into p from public.profiles where lower(username) = lower(trim(p_username));
  if p.id is null then return json_build_object('missing', true); end if;
  select * into f from public.friendships where (requester = me and addressee = p.id) or (requester = p.id and addressee = me)
    order by status limit 1;
  rel := case when p.id = me then 'me' when f.id is null then 'none' when f.status = 'accepted' then 'friend'
              when f.addressee = me then 'in' else 'out' end;
  see := p.is_public or rel in ('me','friend') or public.is_staff(me);
  base := jsonb_build_object('id', p.id, 'username', p.username, 'avatar', p.avatar, 'relation', rel,
    'friendship_id', f.id, 'banner', public.style_of(p.id, 'banner'), 'title', public.style_of(p.id, 'title'), 'effect', public.style_of(p.id, 'effect'), 'plate', public.style_of(p.id, 'plate'), 'color', public.color_of_user(p.id), 'frame', public.frame_of_user(p.id),
    'is_public', p.is_public, 'visible', see);
  if not see then return base::json; end if;
  select * into s from public.presence_of(p.username);
  select public.get_stats(p.username)::jsonb into st;
  return (base || jsonb_build_object(
    'bio', p.bio, 'fav_game', p.fav_game,
    'since', (select created_at from auth.users where id = p.id),
    'online', s.online, 'playing', s.playing, 'game', s.game, 'activity', case when s.playing then p.activity else '' end, 'last_seen', s.last_seen,
    'total_seconds', coalesce((st->>'total_seconds')::bigint, 0), 'times_played', coalesce((st->>'times_played')::bigint, 0),
    'achievements', coalesce((select jsonb_agg(code) from public.user_achievements where user_id = p.id), '[]'::jsonb),
    'game_achs', (select count(*) from public.user_game_achievements where user_id = p.id),
    'games', coalesce((select jsonb_agg(jsonb_build_object('game', t.game, 'seconds', t.seconds, 'last_played', t.last_played) order by t.last_played desc nulls last)
      from public.game_time t join public.games g on g.slug = t.game and g.status <> 'hidden' where t.user_id = p.id), '[]'::jsonb),
    'friends', coalesce((select jsonb_agg(jsonb_build_object('username', q.username, 'avatar', q.avatar)) from (
      select o.username, o.avatar from public.friendships x
      join public.profiles o on o.id = case when x.requester = p.id then x.addressee else x.requester end
      where x.status = 'accepted' and p.id in (x.requester, x.addressee) and o.is_public order by o.username limit 24) q), '[]'::jsonb)
  ))::json;
end; $$;
create or replace function public.online_players()
returns json language sql security definer set search_path = public stable as $$
  select coalesce(json_agg(json_build_object('name', q.shown, 'hidden', not q.pub, 'playing', q.playing, 'game', q.game,
      'avatar', case when q.shown is not null then q.avatar else '' end,
      'color', case when q.shown is not null then public.color_of_user(q.id) end,
      'frame', case when q.shown is not null then public.frame_of_user(q.id) end,
      'plate', case when q.shown is not null then public.style_of(q.id, 'plate') end) order by q.pub desc, q.playing desc, q.shown), '[]'::json)
  from (
    select distinct on (lower(coalesce(pr.name,''))) pr.pub, pr.playing, coalesce(g.title,'') as game, p.id, coalesce(p.avatar,'') as avatar,
      case when pr.pub or public.is_staff(auth.uid()) then coalesce(pr.name, 'Jugador') end as shown
    from public.presence pr
    left join public.profiles p on lower(p.username) = lower(pr.name)
    left join public.games g on g.slug = pr.game and pr.playing and g.status <> 'hidden'
    where pr.seen_at > now() - interval '90 seconds'
    order by lower(coalesce(pr.name,'')), pr.seen_at desc
  ) q;
$$;
create or replace function public.community_feed()
returns json language sql security definer set search_path = public stable as $$
  select coalesce(json_agg(r order by r.id desc), '[]'::json) from (
    select m.id, p.username, m.sender = auth.uid() as mine, case when m.deleted then '' else m.body end as body, m.deleted, m.created_at,
           p.avatar, public.color_of_user(p.id) as color, public.frame_of_user(p.id) as frame, public.style_of(p.id, 'title') as title, public.style_of(p.id, 'plate') as plate
    from public.community_messages m join public.profiles p on p.id = m.sender
    where auth.uid() is not null order by m.id desc limit 100
  ) r;
$$;

notify pgrst, 'reload schema';

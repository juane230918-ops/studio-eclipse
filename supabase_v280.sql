-- STUDIO ECLIPSE 2.8.0 — regalos que se abren: caja, mensaje y agradecimiento.
-- Se puede ejecutar más de una vez. Los launchers anteriores siguen funcionando igual.
begin;
alter table public.gifts add column if not exists kind text not null default 'item' check (kind in ('item', 'pass', 'coins'));
alter table public.gifts add column if not exists amount int not null default 0;
alter table public.gifts add column if not exists free boolean not null default false;
alter table public.gifts add column if not exists opened_at timestamptz;
alter table public.gifts add column if not exists thanks text not null default '';
alter table public.gifts add column if not exists thanks_seen boolean not null default false;
update public.gifts set opened_at = created_at where seen and opened_at is null;

-- ---------- ENVIAR ----------
create or replace function public.gift_cosmetic(p_to uuid, p_code text, p_note text)
returns json language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); cost int; bal int; n int;
begin
  if me is null then raise exception 'No autenticado'; end if;
  if not public.are_friends(me, p_to) then raise exception 'Solo puedes regalar a tus amigos'; end if;
  if not exists(select 1 from public.cosmetic_defs where code = p_code and not exclusive) then return json_build_object('ok', false, 'reason', 'bad'); end if;
  perform public.add_coins(me, 0);
  select coins into bal from public.user_progress where user_id = me for update;
  if (select count(*) from public.gifts where giver = me and not free and created_at > now() - interval '1 day') >= 5 then return json_build_object('ok', false, 'reason', 'limit'); end if;
  cost := public.price_of(p_code);
  if bal < cost then return json_build_object('ok', false, 'reason', 'coins'); end if;
  insert into public.user_cosmetics(user_id, code) values (p_to, p_code) on conflict do nothing;
  get diagnostics n = row_count;
  if n = 0 then return json_build_object('ok', false, 'reason', 'owned'); end if;
  insert into public.gifts(giver, receiver, code, note) values (me, p_to, p_code, left(trim(coalesce(p_note, '')), 120));
  return json_build_object('ok', true, 'coins', public.add_coins(me, -cost));
end; $$;

-- Cualquier jugador regala a sus amigos el pase o monedas, pagando con las suyas.
-- Topes: 5 regalos al día contando los artículos, 500 monedas por regalo y 1000 al día.
create or replace function public.regalar(p_to uuid, p_kind text, p_amount int default 0, p_note text default '')
returns json language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); s bigint := public.season_now(); cost int; bal int; n int;
begin
  if me is null then raise exception 'No autenticado'; end if;
  if p_to is null or p_to = me or not public.are_friends(me, p_to) then raise exception 'Solo puedes regalar a tus amigos'; end if;
  if p_kind = 'pass' then
    if s is null then raise exception 'No hay ninguna temporada activa'; end if; cost := 1000;
  elsif p_kind = 'coins' then
    if p_amount is null or p_amount < 10 or p_amount > 500 then return json_build_object('ok', false, 'reason', 'amount'); end if; cost := p_amount;
  else raise exception 'Regalo no válido'; end if;
  perform public.add_coins(me, 0);
  select coins into bal from public.user_progress where user_id = me for update;
  if (select count(*) from public.gifts where giver = me and not free and created_at > now() - interval '1 day') >= 5 then return json_build_object('ok', false, 'reason', 'limit'); end if;
  if p_kind = 'coins' and cost + (select coalesce(sum(amount), 0) from public.gifts where giver = me and not free and kind = 'coins' and created_at > now() - interval '1 day') > 1000 then return json_build_object('ok', false, 'reason', 'daily'); end if;
  if bal < cost then return json_build_object('ok', false, 'reason', 'coins'); end if;
  if p_kind = 'pass' then
    perform public.add_xp(p_to, 0);
    update public.user_pass set premium = true where user_id = p_to and season = s and not premium; get diagnostics n = row_count;
    if n = 0 then return json_build_object('ok', false, 'reason', 'owned'); end if;
  else perform public.add_coins(p_to, cost); end if;
  insert into public.gifts(giver, receiver, kind, code, amount, note) values (me, p_to, p_kind, p_kind, case when p_kind = 'coins' then cost else 0 end, left(trim(coalesce(p_note, '')), 120));
  return json_build_object('ok', true, 'coins', public.add_coins(me, -cost));
end; $$;
-- Llevan un mensaje opcional: se cambia la función en vez de tener dos con el mismo nombre.
drop function if exists public.grant_coins(text, int);
create or replace function public.grant_coins(p_username text, p_amount int, p_note text default '')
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
  if p_amount > 0 and tgt <> me then
    insert into public.gifts(giver, receiver, kind, code, amount, note, free) values (me, tgt, 'coins', 'coins', p_amount, left(trim(coalesce(p_note, '')), 120), true);
  end if;
  perform public.log_mod('coins', (select username from public.profiles where id = tgt), p_amount::text);
  return json_build_object('ok', true, 'coins', bal);
end; $$;

drop function if exists public.owner_grant(text, text, text);
create or replace function public.owner_grant(p_action text, p_user text default '', p_code text default '', p_note text default '')
returns json language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); t public.profiles; s bigint := public.season_now(); n int := 0;
begin
  if not public.is_owner(me) then raise exception 'Sin permiso'; end if;
  if coalesce(trim(p_user), '') = '' then select * into t from public.profiles where id = me; else select * into t from public.profiles where lower(username) = lower(trim(p_user)); end if;
  if t.id is null then raise exception 'No existe ese usuario'; end if;
  if p_action in ('premium', 'max', 'reset_pass') and s is null then raise exception 'No hay ninguna temporada activa'; end if;
  if p_action in ('reset_pass', 'reset_items') and t.id <> me then raise exception 'Eso solo puedes hacerlo con tu cuenta'; end if;
  perform public.add_coins(t.id, 0);
  if p_action = 'item' then
    if not exists(select 1 from public.cosmetic_defs where code = p_code) then raise exception 'Ese artículo no existe'; end if;
    insert into public.user_cosmetics(user_id, code, granted) values (t.id, p_code, true) on conflict do nothing; get diagnostics n = row_count;
  elsif p_action = 'items' then
    insert into public.user_cosmetics(user_id, code, granted) select t.id, code, true from public.cosmetic_defs on conflict do nothing; get diagnostics n = row_count;
  elsif p_action = 'premium' then
    perform public.add_xp(t.id, 0); update public.user_pass set premium = true where user_id = t.id and season = s and not premium; get diagnostics n = row_count;
  elsif p_action = 'max' then
    perform public.add_xp(t.id, 0); update public.user_pass set premium = true, granted = true, xp = greatest(xp, (select max(level) * 200 from public.pass_rewards)) where user_id = t.id and season = s; n := 1;
  elsif p_action = 'reset_pass' then
    delete from public.user_pass where user_id = me and season = s; n := 1;
  elsif p_action = 'reset_items' then
    delete from public.user_cosmetics where user_id = me and granted; get diagnostics n = row_count;
    update public.user_progress g set name_color = (select code from public.user_cosmetics where user_id = me and code = g.name_color), avatar_frame = (select code from public.user_cosmetics where user_id = me and code = g.avatar_frame),
      banner = (select code from public.user_cosmetics where user_id = me and code = g.banner), title = (select code from public.user_cosmetics where user_id = me and code = g.title),
      effect = (select code from public.user_cosmetics where user_id = me and code = g.effect), plate = (select code from public.user_cosmetics where user_id = me and code = g.plate) where user_id = me;
  else raise exception 'Acción no válida'; end if;
  if n > 0 and t.id <> me and p_action in ('item', 'premium', 'max') then
    insert into public.gifts(giver, receiver, kind, code, note, free) values (me, t.id, case when p_action = 'item' then 'item' else 'pass' end, case when p_action = 'item' then p_code else 'pass' end, left(trim(coalesce(p_note, '')), 120), true);
  end if;
  if n > 0 then perform public.log_mod('grant', t.username, p_action || case when p_action = 'item' then ':' || p_code else '' end); end if;
  return json_build_object('ok', true, 'n', n);
end; $$;

-- ---------- RECIBIR ----------
-- 'gifts' queda para los launchers anteriores, que solo conocen los artículos.
create or replace function public.inbox()
returns json language sql security definer set search_path = public stable as $$
  select json_build_object(
    'dms', coalesce((select json_agg(json_build_object('id', q.sender, 'username', p.username, 'n', q.n, 'invite', q.inv)) from (
        select sender, count(*) as n, (array_agg(invite order by id desc) filter (where invite <> '' and created_at > now() - interval '10 minutes'))[1] as inv
        from public.messages where recipient = auth.uid() and read_at is null and not deleted group by sender) q join public.profiles p on p.id = q.sender), '[]'::json),
    'groups', coalesce((select json_agg(json_build_object('id', g.id, 'username', g.name, 'n', q.n, 'invite', q.inv)) from (
        select m.group_id, count(*) as n, (array_agg(m.invite order by m.id desc) filter (where m.invite <> '' and m.created_at > now() - interval '10 minutes'))[1] as inv
        from public.group_messages m join public.group_members gm on gm.group_id = m.group_id and gm.user_id = auth.uid()
        where m.id > gm.read_id and m.sender <> auth.uid() and not m.deleted group by m.group_id) q join public.groups g on g.id = q.group_id), '[]'::json),
    'mentions', coalesce((select json_agg(json_build_object('channel', q.channel, 'name', c.name, 'n', q.n, 'last', q.last, 'by', (select p.username from public.community_messages m join public.profiles p on p.id = m.sender where m.id = q.last)))
        from (select m.channel, count(*) as n, max(m.id) as last from public.chat_mentions x join public.community_messages m on m.id = x.message_id
              left join public.chat_reads r on r.user_id = auth.uid() and r.channel = m.channel
              where x.user_id = auth.uid() and public.chan_ok(auth.uid(), m.channel) and not m.deleted and m.id > coalesce(r.last_id, 0) group by m.channel) q join public.chat_channels c on c.slug = q.channel), '[]'::json),
    'gifts', coalesce((select json_agg(json_build_object('id', g.id, 'code', g.code, 'note', g.note, 'username', p.username, 'avatar', p.avatar) order by g.id) from public.gifts g
        left join public.profiles p on p.id = g.giver where g.receiver = auth.uid() and not g.seen and g.kind = 'item'), '[]'::json),
    'regalos', coalesce((select json_agg(q) from (select g.id, g.kind, g.code, g.amount, g.note, g.created_at as at, p.username, p.avatar from public.gifts g
        left join public.profiles p on p.id = g.giver where g.receiver = auth.uid() and g.opened_at is null order by g.id limit 20) q), '[]'::json),
    'gracias', coalesce((select json_agg(q) from (select g.id, g.kind, g.code, g.amount, g.thanks, p.username, p.avatar from public.gifts g
        join public.profiles p on p.id = g.receiver where g.giver = auth.uid() and g.thanks <> '' and not g.thanks_seen order by g.id limit 20) q), '[]'::json),
    'notices', coalesce((select json_agg(json_build_object('id', n.id, 'kind', n.kind, 'body', n.body, 'created_at', n.created_at) order by n.id) from public.notices n, public.profiles me
        where me.id = auth.uid() and n.id > me.notice_id and (n.target = me.id or (n.target is null and n.created_at > now() - interval '1 day'))), '[]'::json),
    'released', coalesce((select json_agg(json_build_object('game', g.slug, 'title', g.title)) from public.follows f join public.games g on g.slug = f.game where f.user_id = auth.uid() and not f.told and g.status = 'live'), '[]'::json),
    'wall', (select count(*) from public.wall_comments w join public.profiles me on me.id = w.target where w.target = auth.uid() and w.author <> w.target and w.id > me.wall_id));
$$;

create or replace function public.gifts_seen()
returns void language sql security definer set search_path = public as $$ update public.gifts set seen = true, opened_at = coalesce(opened_at, now()) where receiver = auth.uid() and not seen and kind = 'item'; $$;
create or replace function public.regalo_abrir(p_id bigint)
returns void language sql security definer set search_path = public as $$ update public.gifts set seen = true, opened_at = now() where id = p_id and receiver = auth.uid() and opened_at is null; $$;
-- Una sola vez por regalo y solo con estos gestos.
create or replace function public.regalo_gracias(p_id bigint, p_gesto text)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'No autenticado'; end if;
  if p_gesto is null or p_gesto not in ('❤️', '🎉', '🤩', '🙌', '🌘') then raise exception 'Gesto no válido'; end if;
  update public.gifts set thanks = p_gesto where id = p_id and receiver = auth.uid() and thanks = '';
  return found;
end; $$;
create or replace function public.gracias_vistas(p_ids bigint[])
returns void language sql security definer set search_path = public as $$ update public.gifts set thanks_seen = true where giver = auth.uid() and id = any(p_ids) and thanks <> ''; $$;

-- Lo que regala el estudio no sale en la actividad de los amigos.
do $$ declare d text; viejo text := 'join public.profiles r on r.id = g.receiver)'; nuevo text := 'join public.profiles r on r.id = g.receiver where g.kind = ''item'' and not g.free)'; begin
  select pg_get_functiondef(p.oid) into d from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'activity_feed';
  if position(nuevo in d) > 0 then return; end if;
  if position(viejo in d) = 0 then raise exception 'La función activity_feed no es la esperada'; end if;
  execute replace(d, viejo, nuevo);
end $$;

do $$ declare f record; begin
  for f in select p.oid::regprocedure as sig from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('regalar', 'gift_cosmetic', 'grant_coins', 'owner_grant', 'inbox', 'gifts_seen', 'regalo_abrir', 'regalo_gracias', 'gracias_vistas', 'activity_feed') loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.sig);
    execute format('grant execute on function %s to authenticated', f.sig);
  end loop;
end $$;
commit;
notify pgrst, 'reload schema';

-- ======================================================================
--  STUDIO ECLIPSE · v1.0.8
--  Logros + monedas, Tienda + cosméticos (color de nombre / marcos),
--  "Jugando ahora" (presencia), y DMs sin leer (campana de avisos).
--  Pega TODO en Supabase -> SQL Editor -> RUN. Si avisa de RLS: "Run and enable RLS".
-- ======================================================================

-- ============================ 1) TABLAS ===============================

-- Progreso del jugador: monedas y cosméticos equipados.
create table if not exists public.user_progress (
  user_id uuid primary key references auth.users(id) on delete cascade,
  coins int not null default 0,
  name_color text,     -- código del color de nombre equipado (o null)
  avatar_frame text    -- código del marco de avatar equipado (o null)
);
alter table public.user_progress enable row level security;

-- Logros desbloqueados por cada usuario.
create table if not exists public.user_achievements (
  user_id uuid not null references auth.users(id) on delete cascade,
  code text not null,
  unlocked_at timestamptz not null default now(),
  primary key (user_id, code)
);
alter table public.user_achievements enable row level security;

-- Cosméticos que posee cada usuario (comprados).
create table if not exists public.user_cosmetics (
  user_id uuid not null references auth.users(id) on delete cascade,
  code text not null,
  bought_at timestamptz not null default now(),
  primary key (user_id, code)
);
alter table public.user_cosmetics enable row level security;

-- Catálogo servidor-autoritativo: cuántas monedas da cada logro.
create table if not exists public.achievement_defs (
  code text primary key,
  coins int not null default 0
);
alter table public.achievement_defs enable row level security;

-- Catálogo servidor-autoritativo de cosméticos (precio y valor CSS).
create table if not exists public.cosmetic_defs (
  code text primary key,
  kind text not null,          -- 'name_color' | 'avatar_frame'
  price int not null default 0,
  value text                   -- color hex (#rrggbb) o token animado (rainbow, glow, flames, aurora, gold)
);
alter table public.cosmetic_defs enable row level security;

-- DMs sin leer: marca de lectura.
alter table if exists public.messages add column if not exists read_at timestamptz;

-- Presencia: indica si el jugador está DENTRO del juego ahora mismo.
alter table if exists public.presence add column if not exists playing boolean not null default false;

-- ========================= 2) SEMILLA DE DEFS =========================

insert into public.achievement_defs(code, coins) values
  ('ach_install',   50),
  ('ach_firstplay', 50),
  ('ach_play1h',   100),
  ('ach_play5h',   250),
  ('ach_times10',  150),
  ('ach_friend',    50),
  ('ach_chat',      30),
  ('ach_public',    20),
  ('ach_avatar',    40),
  ('ach_name',      30)
on conflict (code) do update set coins = excluded.coins;

insert into public.cosmetic_defs(code, kind, price, value) values
  ('nc_gold',    'name_color', 200, '#e8c879'),
  ('nc_crimson', 'name_color', 200, '#e24b4b'),
  ('nc_azure',   'name_color', 200, '#4ba3e2'),
  ('nc_emerald', 'name_color', 250, '#49c57e'),
  ('nc_violet',  'name_color', 250, '#a06cf0'),
  ('nc_rainbow', 'name_color', 800, 'rainbow'),
  ('af_gold',    'avatar_frame', 300, 'gold'),
  ('af_glow',    'avatar_frame', 400, 'glow'),
  ('af_flames',  'avatar_frame', 700, 'flames'),
  ('af_aurora',  'avatar_frame', 900, 'aurora')
on conflict (code) do update set kind = excluded.kind, price = excluded.price, value = excluded.value;

-- ===================== 3) PROGRESO / LOGROS / TIENDA ==================

-- Lee el progreso del usuario actual (monedas, equipado, logros y cosméticos).
create or replace function public.my_progress()
returns json language sql security definer set search_path = public as $$
  select json_build_object(
    'coins',        coalesce((select coins        from public.user_progress   where user_id = auth.uid()), 0),
    'name_color',   (select name_color   from public.user_progress   where user_id = auth.uid()),
    'avatar_frame', (select avatar_frame from public.user_progress   where user_id = auth.uid()),
    'achievements', coalesce((select json_agg(code) from public.user_achievements where user_id = auth.uid()), '[]'::json),
    'cosmetics',    coalesce((select json_agg(code) from public.user_cosmetics    where user_id = auth.uid()), '[]'::json)
  );
$$;
grant execute on function public.my_progress() to authenticated;

-- Desbloquea un logro (si existe y no lo tenía) y suma sus monedas.
create or replace function public.award_achievement(p_code text)
returns json language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); c int; bal int;
begin
  if me is null then raise exception 'No autenticado'; end if;
  select coins into c from public.achievement_defs where code = p_code;
  if c is null then return json_build_object('granted', false, 'coins',
    coalesce((select coins from public.user_progress where user_id = me), 0)); end if;
  if exists(select 1 from public.user_achievements where user_id = me and code = p_code) then
    return json_build_object('granted', false, 'coins',
      coalesce((select coins from public.user_progress where user_id = me), 0));
  end if;
  insert into public.user_achievements(user_id, code) values (me, p_code);
  insert into public.user_progress(user_id, coins) values (me, c)
    on conflict (user_id) do update set coins = public.user_progress.coins + c;
  select coins into bal from public.user_progress where user_id = me;
  return json_build_object('granted', true, 'coins', bal, 'awarded', c);
end; $$;
grant execute on function public.award_achievement(text) to authenticated;

-- Compra un cosmético (si lo puede pagar y no lo tiene).
create or replace function public.buy_cosmetic(p_code text)
returns json language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); price int; bal int;
begin
  if me is null then raise exception 'No autenticado'; end if;
  select cd.price into price from public.cosmetic_defs cd where cd.code = p_code;
  if price is null then return json_build_object('ok', false, 'reason', 'bad'); end if;
  if exists(select 1 from public.user_cosmetics where user_id = me and code = p_code) then
    return json_build_object('ok', false, 'reason', 'owned');
  end if;
  insert into public.user_progress(user_id, coins) values (me, 0) on conflict (user_id) do nothing;
  select coins into bal from public.user_progress where user_id = me;
  if bal < price then return json_build_object('ok', false, 'reason', 'coins', 'coins_bal', bal); end if;
  update public.user_progress set coins = coins - price where user_id = me;
  insert into public.user_cosmetics(user_id, code) values (me, p_code);
  select coins into bal from public.user_progress where user_id = me;
  return json_build_object('ok', true, 'coins', bal);
end; $$;
grant execute on function public.buy_cosmetic(text) to authenticated;

-- Equipa (o quita, con p_code = '') un cosmético que el usuario posee.
create or replace function public.equip_cosmetic(p_kind text, p_code text)
returns json language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); k text;
begin
  if me is null then raise exception 'No autenticado'; end if;
  insert into public.user_progress(user_id, coins) values (me, 0) on conflict (user_id) do nothing;
  if coalesce(p_code,'') <> '' then
    select kind into k from public.cosmetic_defs where code = p_code;
    if k is null or k <> p_kind then return json_build_object('ok', false, 'reason', 'bad'); end if;
    if not exists(select 1 from public.user_cosmetics where user_id = me and code = p_code) then
      return json_build_object('ok', false, 'reason', 'owned');
    end if;
  end if;
  if p_kind = 'name_color' then
    update public.user_progress set name_color = nullif(p_code,'') where user_id = me;
  elsif p_kind = 'avatar_frame' then
    update public.user_progress set avatar_frame = nullif(p_code,'') where user_id = me;
  else
    return json_build_object('ok', false, 'reason', 'bad');
  end if;
  return json_build_object('ok', true);
end; $$;
grant execute on function public.equip_cosmetic(text, text) to authenticated;

-- ===================== 4) COLOR DE NOMBRE (social) ====================
-- Resuelve el color de nombre equipado a su valor CSS, por uuid o por nombre.

create or replace function public.color_of_user(uid uuid)
returns text language sql security definer set search_path = public stable as $$
  select cd.value
  from public.user_progress up
  join public.cosmetic_defs cd on cd.code = up.name_color
  where up.user_id = uid
  limit 1;
$$;

create or replace function public.color_of_name(uname text)
returns text language sql security definer set search_path = public stable as $$
  select public.color_of_user(pr.id)
  from public.profiles pr
  where lower(pr.username) = lower(uname)
  limit 1;
$$;

-- ===================== 5) PRESENCIA "JUGANDO AHORA" ===================

-- heartbeat con "playing" (4 args). Se mantiene la versión de 3 args para clientes antiguos.
create or replace function public.heartbeat(sid text, name text, is_public boolean, playing boolean)
returns void language sql security definer set search_path = public as $$
  insert into public.presence (sid, name, seen_at, pub, playing)
  values (sid, name, now(), coalesce(is_public, true), coalesce(playing, false))
  on conflict (sid) do update
    set name = excluded.name, seen_at = now(), pub = excluded.pub, playing = excluded.playing;
$$;
grant execute on function public.heartbeat(text, text, boolean, boolean) to anon, authenticated;

-- Lista pública: nombre (anónimo si no es público), si está jugando y su color.
drop function if exists public.online_list();
create function public.online_list()
returns table(name text, playing boolean, color text)
language sql security definer set search_path = public as $$
  select q.name, q.playing, q.color from (
    select distinct on (coalesce(pr.name,''))
      case when pr.pub then coalesce(pr.name,'Jugador') else 'Jugador anónimo' end as name,
      pr.playing as playing,
      case when pr.pub then public.color_of_name(pr.name) else null end as color,
      pr.pub as pub, coalesce(pr.name,'') as rawname
    from public.presence pr
    where pr.seen_at > now() - interval '90 seconds'
    order by coalesce(pr.name,''), pr.seen_at desc
  ) q
  order by q.pub desc, q.name;
$$;
grant execute on function public.online_list() to anon, authenticated;

-- Lista para STAFF: nombre real (marca ocultos), si juega y su color.
drop function if exists public.online_list_admin();
create function public.online_list_admin()
returns table(name text, hidden boolean, playing boolean, color text)
language sql security definer set search_path = public as $$
  select q.name, q.hidden, q.playing, q.color from (
    select distinct on (coalesce(pr.name,''))
      coalesce(pr.name,'Jugador') as name,
      (not pr.pub) as hidden,
      pr.playing as playing,
      public.color_of_name(pr.name) as color
    from public.presence pr
    where pr.seen_at > now() - interval '90 seconds'
      and public.is_staff(auth.uid())
    order by coalesce(pr.name,''), pr.seen_at desc
  ) q
  order by q.name;
$$;
grant execute on function public.online_list_admin() to authenticated;

-- ===================== 6) CHAT GLOBAL CON COLOR =======================

drop function if exists public.community_history();
create function public.community_history()
returns table(id bigint, username text, mine boolean, body text, deleted boolean, created_at timestamptz, color text)
language sql security definer set search_path = public as $$
  select m.id, p.username, m.sender = auth.uid(), m.body, m.deleted, m.created_at,
         public.color_of_user(m.sender)
  from public.community_messages m
  join public.profiles p on p.id = m.sender
  order by m.id desc limit 100;
$$;
grant execute on function public.community_history() to authenticated;

-- ===================== 7) AMIGOS CON "JUGANDO" ========================

drop function if exists public.my_friends();
create function public.my_friends()
returns table(friendship_id bigint, other_id uuid, username text, status text, incoming boolean, playing boolean)
language sql security definer set search_path = public as $$
  select f.id,
         case when f.requester = auth.uid() then f.addressee else f.requester end,
         p.username, f.status,
         (f.addressee = auth.uid() and f.status = 'pending'),
         coalesce((select bool_or(pr.playing) from public.presence pr
                   where lower(pr.name) = lower(p.username)
                     and pr.seen_at > now() - interval '90 seconds'), false)
  from public.friendships f
  join public.profiles p on p.id = (case when f.requester = auth.uid() then f.addressee else f.requester end)
  where f.requester = auth.uid() or f.addressee = auth.uid()
  order by f.status, p.username;
$$;
grant execute on function public.my_friends() to authenticated;

-- ===================== 8) DMs SIN LEER (campana) ======================

-- Marca como leídos los mensajes recibidos de un usuario.
create or replace function public.dm_mark_read(p_with uuid)
returns void language sql security definer set search_path = public as $$
  update public.messages set read_at = now()
  where recipient = auth.uid() and sender = p_with and read_at is null;
$$;
grant execute on function public.dm_mark_read(uuid) to authenticated;

-- Resumen de DMs sin leer: total y por remitente.
create or replace function public.unread_dms()
returns json language sql security definer set search_path = public as $$
  select json_build_object(
    'total', coalesce((select count(*) from public.messages
                       where recipient = auth.uid() and read_at is null), 0),
    'senders', coalesce((
      select json_agg(json_build_object('id', s.sender, 'username', p.username, 'n', s.n))
      from (
        select sender, count(*) as n from public.messages
        where recipient = auth.uid() and read_at is null
        group by sender
      ) s join public.profiles p on p.id = s.sender
    ), '[]'::json)
  );
$$;
grant execute on function public.unread_dms() to authenticated;

-- ======================================================================
--  LISTO. Todo lo de la v1.0.8 queda activo al pulsar RUN.
--  (No hace falta ningún paso extra: el owner y los permisos ya estaban.)
-- ======================================================================

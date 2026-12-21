'use strict';
// STUDIO ECLIPSE — logros, tienda, inventario y pase de batalla.
// Precios, recompensas y condiciones los decide siempre el servidor; aquí solo se pintan.

let progress = { coins: 0, achievements: [], cosmetics: [] };
let myStats = { total_seconds: 0, times_played: 0 };
let shop = null;        // { deal, items } del servidor
let pass = null;        // temporada, nivel, recompensas y misiones
let gameAchs = [];      // logros propios de cada juego
let rarity = {};        // % de jugadores que tiene cada logro
let achFilter = 'all';

Object.assign(EN, {
  'Logros': 'Achievements', 'Jugar': 'Playing', 'Comunidad': 'Community', 'Perfil y colección': 'Profile and collection', 'Conseguidos': 'Unlocked', 'Pendientes': 'Locked',
  'Leyenda viva': 'Living legend', 'Juega 20 horas en total': 'Play 20 hours in total', 'En buena compañía': 'Good company', 'Ten 5 amigos': 'Have 5 friends', 'En manada': 'Pack hunter', 'Entra en un grupo': 'Join a group',
  'Coleccionista': 'Collector', 'Consigue 5 artículos de la tienda': 'Own 5 shop items', 'Constancia': 'Dedication', 'Llega al nivel 10 del pase': 'Reach pass level 10',
  '{p} % de los jugadores': '{p}% of players', '{a} de {b} logros': '{a} of {b} achievements', '{n} monedas ganadas': '{n} coins earned', 'Logro secreto': 'Secret achievement', 'Sigue jugando para descubrirlo.': 'Keep playing to discover it.', 'Conseguido el {d}': 'Unlocked on {d}', 'Nada por aquí todavía.': 'Nothing here yet.',
  'Hielo': 'Ice', 'Rosa': 'Rose', 'Solar': 'Solar', 'Totalidad': 'Totality', 'Aro de plata': 'Silver ring', 'Espinas': 'Thorns', 'Corona solar': 'Solar corona', 'Órbita': 'Orbit',
  'Crepúsculo': 'Dusk', 'Marea': 'Tide', 'Ascuas': 'Embers', 'Vacío': 'Void', 'Errante': 'Wanderer', 'Cazador': 'Hunter', 'Hijo de la noche': 'Nightborn', 'Leyenda': 'Legend', 'Heraldo': 'Herald', 'Eclipsado': 'Eclipsed',
  'Color de nombre': 'Name colour', 'Marco de avatar': 'Avatar frame', 'Fondo de perfil': 'Profile background', 'Título': 'Title',
  'Destacado': 'Featured', 'Colores': 'Colours', 'Marcos': 'Frames', 'Fondos': 'Backgrounds', 'Títulos': 'Titles', 'Pase de batalla': 'Battle pass',
  'Oferta del día': 'Deal of the day', 'Termina en {t}': 'Ends in {t}', 'Novedades de la tienda': 'New in the shop', 'Cómo ganar monedas': 'How to earn coins', 'Consigue logros': 'Unlock achievements', 'Sube de nivel en el pase': 'Level up the battle pass', 'Completa logros dentro de los juegos': 'Unlock achievements inside the games',
  'Solo en el pase': 'Pass only', 'Tuyo': 'Owned', 'Puesto': 'Equipped', 'Poner': 'Equip', 'Así te verán los demás': 'This is how others will see you', 'Te faltan {n} monedas': 'You need {n} more coins', 'Comprar por {n}': 'Buy for {n}', 'Se consigue en el pase de batalla.': 'Earned in the battle pass.', 'Ver el pase': 'See the pass', '{a} ya es tuyo': '{a} is yours', 'Ponérmelo': 'Equip it',
  'Todavía no tienes nada. Pásate por la tienda.': 'You have nothing yet. Visit the shop.', 'Ir a la tienda': 'Go to the shop',
  'Temporada: {s}': 'Season: {s}', 'Quedan {n} días': '{n} days left', 'Último día': 'Last day', 'Nivel máximo': 'Max level', '{a} / {b} XP para el nivel {n}': '{a} / {b} XP to level {n}', 'Pase premium activo': 'Premium pass active', 'Desbloquear premium · {n}': 'Unlock premium · {n}', 'Recoger recompensas': 'Collect rewards', 'Gratis': 'Free', 'Premium': 'Premium',
  'Misiones de hoy': "Today's missions", 'Misiones de la semana': "This week's missions", 'Entra en el launcher': 'Open the launcher', 'Juega 30 minutos': 'Play for 30 minutes', 'Habla con alguien': 'Talk to someone', 'Juega 5 horas': 'Play for 5 hours', 'Juega 4 días distintos': 'Play on 4 different days', 'Recoger': 'Collect', 'Hecho': 'Done',
  'Además ganas 2 XP por cada minuto de juego, hasta 3 horas al día.': 'You also earn 2 XP per minute played, up to 3 hours a day.', 'Ahora mismo no hay ninguna temporada activa.': 'There is no active season right now.', '¿Desbloquear el pase premium por {n} monedas?': 'Unlock the premium pass for {n} coins?', 'Pase premium desbloqueado': 'Premium pass unlocked', 'Recompensas del pase': 'Pass rewards', '+{n} monedas': '+{n} coins', 'Nivel {n} del pase': 'Pass level {n}', 'Necesitas {n} monedas.': 'You need {n} coins.',
  'Todos': 'All',
});

// ======================= CATÁLOGOS =======================
const ACHS = [
  { code: 'ach_install', icon: 'download', coins: 50, cat: 'Jugar', t: 'Bienvenido', d: 'Instala ECLIPSE' },
  { code: 'ach_firstplay', icon: 'pad', coins: 50, cat: 'Jugar', t: 'Primer paso', d: 'Juega por primera vez' },
  { code: 'ach_play1h', icon: 'clock', coins: 100, cat: 'Jugar', t: 'Explorador', d: 'Juega 1 hora en total', goal: 1, at: () => myStats.total_seconds / 3600 },
  { code: 'ach_play5h', icon: 'trophy', coins: 250, cat: 'Jugar', t: 'Veterano', d: 'Juega 5 horas en total', goal: 5, at: () => myStats.total_seconds / 3600 },
  { code: 'ach_play20h', icon: 'crown', coins: 500, cat: 'Jugar', t: 'Leyenda viva', d: 'Juega 20 horas en total', goal: 20, at: () => myStats.total_seconds / 3600 },
  { code: 'ach_times10', icon: 'flame', coins: 150, cat: 'Jugar', t: 'Constante', d: 'Juega 10 partidas', goal: 10, at: () => myStats.times_played },
  { code: 'ach_pass10', icon: 'star', coins: 200, cat: 'Jugar', t: 'Constancia', d: 'Llega al nivel 10 del pase', goal: 10, at: () => (pass ? passLevel() : 0) },
  { code: 'ach_friend', icon: 'users', coins: 50, cat: 'Comunidad', t: 'Social', d: 'Añade tu primer amigo', goal: 1, at: () => friendCount() },
  { code: 'ach_friends5', icon: 'heart', coins: 150, cat: 'Comunidad', t: 'En buena compañía', d: 'Ten 5 amigos', goal: 5, at: () => friendCount() },
  { code: 'ach_chat', icon: 'chat', coins: 30, cat: 'Comunidad', t: 'Saludo', d: 'Escribe en el chat global' },
  { code: 'ach_group', icon: 'flag', coins: 50, cat: 'Comunidad', t: 'En manada', d: 'Entra en un grupo', goal: 1, at: () => groups.length },
  { code: 'ach_public', icon: 'eye', coins: 20, cat: 'Perfil y colección', t: 'Cara visible', d: 'Activa tu perfil público' },
  { code: 'ach_avatar', icon: 'image', coins: 40, cat: 'Perfil y colección', t: 'Tu rostro', d: 'Pon una foto de perfil' },
  { code: 'ach_name', icon: 'pen', coins: 30, cat: 'Perfil y colección', t: 'Identidad', d: 'Cambia tu nombre de usuario' },
  { code: 'ach_collector', icon: 'gem', coins: 150, cat: 'Perfil y colección', t: 'Coleccionista', d: 'Consigue 5 artículos de la tienda', goal: 5, at: () => progress.cosmetics.length },
];
const friendCount = () => friends.filter((f) => f.status === 'accepted').length;

const KINDS = { name_color: 'Color de nombre', avatar_frame: 'Marco de avatar', banner: 'Fondo de perfil', title: 'Título' };
const item = (code, kind, price, value, name, more = {}) => ({ code, kind, price, now: price, value, name, ...more });
// "base": ya existía antes de la v1.3.0 (se puede vender aunque falte el SQL nuevo).
const COSMETICS = Object.fromEntries([
  item('nc_gold', 'name_color', 200, '#e8c879', 'Dorado', { base: 1 }), item('nc_crimson', 'name_color', 200, '#e24b4b', 'Carmesí', { base: 1 }), item('nc_azure', 'name_color', 200, '#4ba3e2', 'Azul', { base: 1 }),
  item('nc_emerald', 'name_color', 250, '#49c57e', 'Esmeralda', { base: 1 }), item('nc_violet', 'name_color', 250, '#a06cf0', 'Violeta', { base: 1 }), item('nc_ice', 'name_color', 250, '#a8e6f0', 'Hielo'), item('nc_rose', 'name_color', 250, '#f09ac0', 'Rosa'),
  item('nc_rainbow', 'name_color', 800, 'rainbow', 'Arcoíris', { base: 1 }), item('nc_solar', 'name_color', 900, 'solar', 'Solar'), item('nc_totality', 'name_color', 0, 'totality', 'Totalidad', { exclusive: true }),
  item('af_silver', 'avatar_frame', 250, 'silver', 'Aro de plata'), item('af_gold', 'avatar_frame', 300, 'gold', 'Aro dorado', { base: 1 }), item('af_glow', 'avatar_frame', 400, 'glow', 'Resplandor', { base: 1 }), item('af_thorn', 'avatar_frame', 600, 'thorn', 'Espinas'),
  item('af_flames', 'avatar_frame', 700, 'flames', 'Llamas', { base: 1 }), item('af_orbit', 'avatar_frame', 850, 'orbit', 'Órbita'), item('af_aurora', 'avatar_frame', 900, 'aurora', 'Aurora', { base: 1 }), item('af_corona', 'avatar_frame', 0, 'corona', 'Corona solar', { exclusive: true }),
  item('bn_dusk', 'banner', 300, 'dusk', 'Crepúsculo'), item('bn_tide', 'banner', 300, 'tide', 'Marea'), item('bn_ember', 'banner', 450, 'ember', 'Ascuas'), item('bn_aurora', 'banner', 700, 'aurora', 'Aurora'), item('bn_void', 'banner', 700, 'void', 'Vacío'), item('bn_totality', 'banner', 0, 'totality', 'Totalidad', { exclusive: true }),
  item('tt_wanderer', 'title', 150, 'wanderer', 'Errante'), item('tt_hunter', 'title', 250, 'hunter', 'Cazador'), item('tt_nightborn', 'title', 250, 'nightborn', 'Hijo de la noche'), item('tt_legend', 'title', 1200, 'legend', 'Leyenda'),
  item('tt_herald', 'title', 0, 'herald', 'Heraldo', { exclusive: true }), item('tt_eclipsed', 'title', 0, 'eclipsed', 'Eclipsado', { exclusive: true }),
].map((c) => [c.code, c]));
const valueOf = (kind) => (COSMETICS[progress[kind]] || {}).value || '';
const token = (v) => String(v || '').replace(/[^a-z0-9]/gi, '');
const titleText = (v) => { const c = COSMETICS['tt_' + token(v)]; return c ? tr(c.name) : ''; };
const coinHtml = (n) => `<span class="coins"><i class="coin"></i>${Number(n).toLocaleString(dLocale())}</span>`;

/** Nombre con su color: un hex va como estilo; un nombre (rainbow…) como clase. */
function colorSpan(cls, text, color) {
  const hex = String(color || '').charAt(0) === '#';
  return `<span class="${cls}${color && !hex ? ' nc-' + token(color) : ''}"${hex ? ` style="color:${esc(color)}"` : ''}>${esc(text)}</span>`;
}
function applyCosmetics() {
  const color = valueOf('name_color'), frame = valueOf('avatar_frame'), n = $('pName'), a = $('avatar');
  n.style.color = color.charAt(0) === '#' ? color : '';
  n.className = 'pname' + (color && color.charAt(0) !== '#' ? ' nc-' + token(color) : '');
  a.className = a.className.replace(/ ?frame-\w+/g, '') + (frame ? ' frame-' + token(frame) : '');
  renderMeCard();
}

// ======================= PROGRESO =======================
async function loadProgress() {
  try { const p = await invoke('my_progress'); progress = { ...p, coins: p.coins || 0, achievements: p.achievements || [], cosmetics: p.cosmetics || [] }; } catch { /* sin sesión recordada */ }
  applyCosmetics(); renderEconomy(); checkAchs();
}
function renderEconomy() { renderCoins(); renderAchievements(); renderShop(); renderPass(); renderInventory(); }
function renderCoins() { document.querySelectorAll('[data-coins]').forEach((el) => { el.innerHTML = coinHtml(progress.coins || 0); }); }

const tried = {}; // logro -> cuándo se pidió por última vez (el servidor puede decir que aún no)
async function award(code) {
  if (!me || progress.achievements.includes(code) || Date.now() - (tried[code] || 0) < 300000) return;
  tried[code] = Date.now();
  try {
    const r = await invoke('award_achievement', { code });
    if (!r || !r.granted) return;
    progress.achievements.push(code); progress.coins = r.coins;
    const a = ACHS.find((x) => x.code === code);
    if (a) achPopup(a.icon, tr(a.t), tr(a.d), r.awarded);
    renderEconomy();
  } catch { delete tried[code]; }
}
function checkAchs() { ACHS.forEach((a) => { if (a.goal && a.at() >= a.goal) award(a.code); }); }
function achPopup(icon, title, text, coins) {
  popup({ icon: ico(icon), title: trf('Logro desbloqueado: {a}', { a: title }), text: [text, coins ? trf('+{n} monedas', { n: coins }) : ''].filter(Boolean).join(' · '), cls: 'ach-pop', sound: 'ach', go: () => switchView('achievements') });
}

// ======================= LOGROS =======================
async function loadAchievements() {
  renderAchievements();
  social('ach_rarity').then((r) => { rarity = r || {}; renderAchievements(); }).catch(() => {});
  try { gameAchs = await social('game_achs') || []; renderAchievements(); } catch { /* sin el SQL nuevo no hay logros de juego */ }
}
function achRow({ icon, title, desc, got, coins, pct, bar }) {
  return `<div class="ac${got ? ' on' : ''}"><span class="ac-ico">${ico(icon)}</span>
    <span class="ac-t"><b>${esc(title)}</b><span>${esc(desc)}</span>${bar ? `<span class="ac-bar"><span class="pbar"><span class="pfill" style="width:${bar.p}%"></span></span><small>${esc(bar.txt)}</small></span>` : ''}</span>
    <span class="ac-r">${got ? ico('check') : coins ? coinHtml(coins) : ''}${pct != null ? `<small>${trf('{p} % de los jugadores', { p: pct })}</small>` : ''}</span></div>`;
}
function renderAchievements() {
  const have = new Set(progress.achievements), won = ACHS.filter((a) => have.has(a.code));
  const show = (got) => achFilter === 'all' || (achFilter === 'got') === got;
  const blocks = ['Jugar', 'Comunidad', 'Perfil y colección'].map((cat) => [tr(cat), ACHS.filter((a) => a.cat === cat && show(have.has(a.code))).map((a) => {
    const got = have.has(a.code), at = a.goal ? Math.min(a.at(), a.goal) : 0;
    return achRow({ icon: a.icon, title: tr(a.t), desc: tr(a.d), got, coins: a.coins, pct: rarity[a.code], bar: a.goal > 1 && !got ? { p: at / a.goal * 100, txt: `${Math.floor(at * 10) / 10} / ${a.goal}` } : null });
  })]);
  games.forEach((g) => blocks.push([g.title, gameAchs.filter((a) => a.game === g.slug && show(!!a.got)).map((a) => achRow({
    icon: a.title ? 'medal' : 'lock', title: a.title || tr('Logro secreto'), desc: a.got ? [a.descr, trf('Conseguido el {d}', { d: fmtDate(a.got) })].filter(Boolean).join(' · ') : a.title ? a.descr : tr('Sigue jugando para descubrirlo.'), got: !!a.got, coins: a.coins, pct: a.pct }))]));
  const total = ACHS.length + gameAchs.length, got = won.length + gameAchs.filter((a) => a.got).length;
  const earned = won.reduce((s, a) => s + a.coins, 0) + gameAchs.reduce((s, a) => s + (a.got ? a.coins : 0), 0);
  setHtml($('achSummary'), `<span class="as-ico">${ico('trophy')}</span><span class="as-t"><b>${trf('{a} de {b} logros', { a: got, b: total })}</b><span class="pbar"><span class="pfill" style="width:${got / total * 100}%"></span></span><small>${trf('{n} monedas ganadas', { n: earned })}</small></span>`);
  document.querySelectorAll('#achFilter button').forEach((b) => b.classList.toggle('on', b.dataset.f === achFilter));
  setHtml($('achList'), blocks.filter((b) => b[1].length).map(([t, rows]) => `<h3 class="ac-h">${esc(t)}</h3><div class="ac-grid">${rows.join('')}</div>`).join('') || `<p class="muted pad">${tr('Nada por aquí todavía.')}</p>`);
}
$('achFilter').addEventListener('click', (e) => { if (e.target.dataset.f) { achFilter = e.target.dataset.f; renderAchievements(); } });

// ======================= TIENDA =======================
async function loadShop() {
  loadProgress();
  try {
    shop = await social('shop_state');
    for (const k in shop.items) if (COSMETICS[k]) Object.assign(COSMETICS[k], shop.items[k]);
  } catch { shop = null; }
  loadPass(); renderShop();
}
function preview(c, big) {
  if (c.kind === 'name_color') return colorSpan('sp-name', me || 'ECLIPSE', c.value);
  if (c.kind === 'title') return `<span class="sp-title">${esc(tr(c.name))}</span>`;
  if (c.kind === 'banner') return `<span class="sp-banner bn-${token(c.value)}"></span>`;
  return avatarHtml({ ...meLook(), frame: c.value }, big ? 'lg' : '');
}
const meLook = () => ({ username: me || '?', avatar: myAvatar || (mine && mine.avatar) || '', color: valueOf('name_color'), frame: valueOf('avatar_frame'), banner: valueOf('banner'), title: valueOf('title') });
/** Tarjeta de jugador en pequeño: la que se usa para probar artículos y en "Editar perfil". */
function playerCard(p) {
  return `<div class="mc"><div class="mc-bg ${p.banner ? 'bn-' + token(p.banner) : ''}"></div>${avatarHtml(p, 'lg')}<div class="mc-t">${colorSpan('mc-n', p.username, p.color)}${p.title ? `<span class="ttl">${esc(titleText(p.title))}</span>` : ''}${p.bio ? `<span class="mc-b">${esc(p.bio)}</span>` : ''}</div></div>`;
}
function priceTag(c) {
  if (progress[c.kind] === c.code) return `<span class="sp-st on">${tr('Puesto')}</span>`;
  if (progress.cosmetics.includes(c.code)) return `<span class="sp-st">${tr('Tuyo')}</span>`;
  if (c.exclusive) return `<span class="sp-st pass">${ico('star')}${tr('Solo en el pase')}</span>`;
  return (c.now < c.price ? `<s>${c.price}</s>` : '') + coinHtml(c.now);
}
const itemCard = (c) => `<button class="sp k-${c.kind}${progress[c.kind] === c.code ? ' on' : ''}" data-item="${c.code}"><span class="sp-pv">${preview(c)}</span><span class="sp-b"><b>${esc(tr(c.name))}</b><span class="sp-pr">${priceTag(c)}</span></span></button>`;
const onSale = () => Object.values(COSMETICS).filter((c) => shop || c.base);
function left(iso) { const m = Math.max(1, Math.round((new Date(iso) - Date.now()) / 60000)); return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h'; }
function renderShop() {
  const all = onSale(), deal = shop && COSMETICS[shop.deal];
  for (const kind in KINDS) setHtml($('shop_' + kind), all.filter((c) => c.kind === kind).map(itemCard).join('') || `<p class="muted">${esc(tr(NO_SQL))}</p>`);
  const s = pass && pass.season;
  setHtml($('shopFeat'), `<button class="sf-pass bn-totality" data-go="pass"><span class="sf-in"><small>${tr('Pase de batalla')}</small><b>${s ? esc(pass.season) : 'STUDIO ECLIPSE'}</b><span>${s ? trf('Nivel {n} del pase', { n: passLevel() }) + ' · ' + daysLeft(pass.ends_at) : ''}</span></span></button>`
    + (deal ? `<button class="sf-deal" data-item="${deal.code}"><span class="sf-tag">−30 %</span><small>${tr('Oferta del día')} · ${trf('Termina en {t}', { t: left(shop.ends) })}</small><span class="sp-pv">${preview(deal, true)}</span><b>${esc(tr(deal.name))}</b><span class="sp-pr">${priceTag(deal)}</span></button>` : ''));
  setHtml($('shopNew'), (shop ? ['bn_aurora', 'af_orbit', 'nc_solar', 'tt_legend', 'bn_void', 'af_thorn'] : ['af_aurora', 'nc_rainbow', 'af_flames']).filter((c) => c !== (shop && shop.deal)).slice(0, 5).map((c) => itemCard(COSMETICS[c])).join(''));
}
function openItem(code) {
  const c = COSMETICS[code]; if (!c) return;
  const owned = progress.cosmetics.includes(code), on = progress[c.kind] === code, short = c.now - progress.coins;
  const look = meLook(); look[{ name_color: 'color', avatar_frame: 'frame', banner: 'banner', title: 'title' }[c.kind]] = c.value;
  const btn = on ? `<button class="btn ghost" data-s="off">${tr('Quitar')}</button>` : owned ? `<button class="btn gold" data-s="on">${tr('Poner')}</button>`
    : c.exclusive ? `<button class="btn gold" data-s="pass">${tr('Ver el pase')}</button>` : short > 0 ? `<button class="btn gold" disabled>${trf('Te faltan {n} monedas', { n: short })}</button>` : `<button class="btn gold" data-s="buy">${trf('Comprar por {n}', { n: c.now })}</button>`;
  sheet({ title: tr(c.name), cls: 'narrow', body: `<p class="muted">${tr(KINDS[c.kind])}${c.exclusive && !owned ? ' · ' + tr('Se consigue en el pase de batalla.') : ''}</p>${playerCard(look)}<p class="muted sm center">${tr('Así te verán los demás')}</p>`, foot: `${coinHtml(progress.coins)}<span class="grow"></span>${btn}` }, async (a, b) => {
    if (a === 'pass') { closeSheet(); return switchView('shop', 'pass'); }
    b.disabled = true;
    try {
      if (a === 'buy') {
        const r = await invoke('buy_cosmetic', { code });
        if (!r || !r.ok) throw { message: tr(r && r.reason === 'coins' ? 'No tienes monedas suficientes.' : r && r.reason === 'owned' ? 'Ya lo tienes.' : 'No se pudo comprar.') };
        progress.coins = r.coins; progress.cosmetics.push(code);
        play('done'); toast(trf('{a} ya es tuyo', { a: tr(c.name) }), 'ok');
        renderEconomy(); checkAchs(); openItem(code);
      } else { await equip(c.kind, a === 'on' ? code : ''); closeSheet(); }
    } catch (err) { b.disabled = false; toast(errMsg(err), 'err'); }
  });
}
async function equip(kind, code) {
  const r = await invoke('equip_cosmetic', { kind, code });
  if (!r || !r.ok) throw { message: tr('No se pudo guardar.') };
  progress[kind] = code || null; applyCosmetics(); renderEconomy();
}
document.querySelector('[data-view="shop"].view').addEventListener('click', (e) => {
  const i = e.target.closest('[data-item]'), g = e.target.closest('[data-go]');
  if (i) openItem(i.dataset.item); else if (g) switchView('shop', g.dataset.go);
});

// ---------- Inventario (Editar perfil) ----------
function renderInventory() {
  setHtml($('invList'), Object.keys(KINDS).map((k) => {
    const mineK = progress.cosmetics.map((c) => COSMETICS[c]).filter((c) => c && c.kind === k);
    return mineK.length ? `<h4>${tr(KINDS[k])}</h4><div class="sp-grid">${mineK.map(itemCard).join('')}</div>` : '';
  }).join('') || `<p class="muted">${tr('Todavía no tienes nada. Pásate por la tienda.')}</p><button class="btn gold sm" data-shop>${tr('Ir a la tienda')}</button>`);
}
$('invList').addEventListener('click', (e) => { const i = e.target.closest('[data-item]'); if (i) openItem(i.dataset.item); if (e.target.closest('[data-shop]')) switchView('shop'); });
function renderMeCard() { if ($('meCard')) setHtml($('meCard'), playerCard({ ...meLook(), bio: (mine && mine.bio) || '' })); }

// ======================= PASE DE BATALLA =======================
const MISSIONS = { d_login: 'Entra en el launcher', d_play: 'Juega 30 minutos', d_talk: 'Habla con alguien', w_play: 'Juega 5 horas', w_days: 'Juega 4 días distintos' };
const maxLevel = () => Math.max(...pass.rewards.map((r) => r.level));
const passLevel = () => Math.min(Math.floor(pass.xp / pass.per_level), maxLevel());
function daysLeft(iso) { const d = Math.floor((new Date(iso) - Date.now()) / 86400000); return d < 1 ? tr('Último día') : trf('Quedan {n} días', { n: d }); }
let passErr = '';
async function loadPass() {
  try { pass = await social('pass_state'); passErr = ''; } catch (err) { pass = null; passErr = errMsg(err); }
  renderPass(); renderShop(); checkAchs();
}
const claimable = () => pass.rewards.filter((r) => r.level <= passLevel() && (!r.premium || pass.premium) && !pass.claimed.includes((r.premium ? 'p' : 'f') + r.level));
function renderPass() {
  const box = $('passView');
  if (!pass) return setHtml(box, `<div class="empty">${ico('star')}<p>${esc(passErr || tr('Ahora mismo no hay ninguna temporada activa.'))}</p></div>`);
  const lv = passLevel(), max = maxLevel(), inLv = pass.xp % pass.per_level, ready = new Set(claimable());
  const cell = (l, prem) => {
    const r = pass.rewards.find((x) => x.level === l && x.premium === prem);
    if (!r) return '<span class="pt none"></span>';
    const c = r.cosmetic && COSMETICS[r.cosmetic], got = pass.claimed.includes((prem ? 'p' : 'f') + l);
    return `<button class="pt${prem ? ' prem' : ''}${got ? ' got' : ready.has(r) ? ' ready' : ''}${c ? ' big' : ''}" ${c ? `data-item="${c.code}" title="${esc(tr(KINDS[c.kind]) + ': ' + tr(c.name))}"` : 'tabindex="-1"'}><span class="pt-in">${c ? preview(c) : `<i class="coin"></i><b>${r.coins}</b>`}</span>${got ? `<span class="pt-ck">${ico('check')}</span>` : prem && !pass.premium ? `<span class="pt-ck lock">${ico('lock')}</span>` : ''}</button>`;
  };
  const cols = Array.from({ length: max }, (_, i) => i + 1).map((l) => `<div class="pc${l <= lv ? ' done' : ''}${l === lv + 1 ? ' next' : ''}">${cell(l, false)}<span class="pc-n"><span>${l}</span></span>${cell(l, true)}</div>`).join('');
  const mis = (w) => pass.missions.filter((m) => m.weekly === w).map((m) => `<div class="ms${m.claimed ? ' got' : ''}"><span class="ms-t"><b>${tr(MISSIONS[m.code] || m.code)}</b><span class="pbar"><span class="pfill" style="width:${m.done / m.goal * 100}%"></span></span></span><small>${m.done} / ${m.goal}</small>${m.claimed ? `<span class="ms-ok">${ico('check')}${tr('Hecho')}</span>` : `<button class="btn ${m.done >= m.goal ? 'gold' : 'ghost'} sm" ${m.done >= m.goal ? '' : 'disabled'} data-mission="${esc(m.code)}">+${m.xp} XP</button>`}</div>`).join('');
  const scroll = box.querySelector('.track'), at = scroll ? scroll.scrollLeft : -1;
  setHtml(box, `<div class="pass-top bn-totality"><div class="pass-in"><small>${trf('Temporada: {s}', { s: esc(pass.season) })} · ${daysLeft(pass.ends_at)}</small><div class="pass-lv"><b>${lv}</b><span><span class="pbar"><span class="pfill" style="width:${lv >= max ? 100 : inLv / pass.per_level * 100}%"></span></span><small>${lv >= max ? tr('Nivel máximo') : trf('{a} / {b} XP para el nivel {n}', { a: inLv, b: pass.per_level, n: lv + 1 })}</small></span></div>
      <div class="pass-b">${ready.size ? `<button class="btn gold" data-claim>${tr('Recoger recompensas')} (${ready.size})</button>` : ''}${pass.premium ? `<span class="sp-st pass">${ico('star')}${tr('Pase premium activo')}</span>` : `<button class="btn ${ready.size ? 'ghost' : 'gold'}" data-premium>${trf('Desbloquear premium · {n}', { n: pass.price })} <i class="coin"></i></button>`}</div></div></div>
    <div class="track-w"><div class="track-l"><span>${tr('Gratis')}</span><span>${ico('star')}${tr('Premium')}</span></div><div class="track">${cols}</div></div>
    <div class="ms-cols"><div><h3>${tr('Misiones de hoy')}</h3>${mis(false)}</div><div><h3>${tr('Misiones de la semana')}</h3>${mis(true)}</div></div><p class="muted sm pad-t">${tr('Además ganas 2 XP por cada minuto de juego, hasta 3 horas al día.')}</p>`);
  const t = box.querySelector('.track'); if (t) t.scrollLeft = at >= 0 ? at : Math.max(0, (lv - 2) * 92);
}
$('passView').addEventListener('wheel', (e) => { const t = e.target.closest('.track'); if (t && !e.shiftKey && Math.abs(e.deltaY) > Math.abs(e.deltaX)) { t.scrollLeft += e.deltaY; e.preventDefault(); } }, { passive: false });
$('passView').addEventListener('click', async (e) => {
  const b = e.target.closest('button'); if (!b || b.disabled) return;
  try {
    if (b.dataset.mission) { b.disabled = true; pass = await social('mission_claim', { p_code: b.dataset.mission }); play('friend'); renderPass(); renderShop(); checkAchs(); }
    if ('claim' in b.dataset) {
      b.disabled = true;
      const r = await social('pass_claim'); await Promise.all([loadPass(), loadProgress()]); play('ach');
      sheet({ title: tr('Recompensas del pase'), cls: 'narrow', body: `<div class="sp-grid">${r.items.map((c) => (COSMETICS[c] ? itemCard(COSMETICS[c]) : '')).join('')}</div>${r.coins ? `<p class="won"><i class="coin"></i>${trf('+{n} monedas', { n: r.coins })}</p>` : ''}` });
      $('sheet').querySelectorAll('[data-item]').forEach((x) => x.addEventListener('click', () => openItem(x.dataset.item)));
    }
    if ('premium' in b.dataset) {
      if (progress.coins < pass.price) return toast(trf('Necesitas {n} monedas.', { n: pass.price }), 'err');
      if (!await ask(trf('¿Desbloquear el pase premium por {n} monedas?', { n: pass.price }))) return;
      const r = await social('pass_buy'); if (!r.ok) throw { message: tr('No se pudo comprar.') };
      play('ach'); toast(tr('Pase premium desbloqueado'), 'ok'); loadPass(); loadProgress();
    }
  } catch (err) { b.disabled = false; toast(errMsg(err), 'err'); }
});
setInterval(() => { if (me && running.length) social('pass_tick').catch(() => {}); }, 60000);

// ======================= AVISOS QUE MANDA EL JUEGO =======================
let sessionAchs = []; // conseguidos con el juego abierto: se enseñan al volver al launcher
const queueKey = () => 'achQueue:' + me;
const achQueue = () => { try { return JSON.parse(localStorage.getItem(queueKey())) || []; } catch { return []; } };
function onGameLink({ game, event }) {
  if (event.kind === 'activity') return social('set_activity', { p_text: event.value }).catch(() => {});
  const q = achQueue();
  if (!q.some((x) => x.game === game && x.code === event.value)) localStorage.setItem(queueKey(), JSON.stringify([...q, { game, code: event.value }]));
  flushAchs();
}
let flushing = false;
/** Envía los logros pendientes. Si no hay conexión se quedan guardados para la próxima vez. */
async function flushAchs() {
  if (flushing || !me) return;
  flushing = true;
  try {
    for (let q = achQueue(); q.length; q = achQueue()) {
      const r = await social('game_ach_unlock', { p_game: q[0].game, p_code: q[0].code });
      localStorage.setItem(queueKey(), JSON.stringify(achQueue().filter((x) => x.game !== q[0].game || x.code !== q[0].code)));
      if (r.granted) { progress.coins = r.coins; sessionAchs.push(r); renderCoins(); }
    }
  } catch { /* se reintentará */ }
  flushing = false;
  if (!running.length) showSessionAchs();
}
function showSessionAchs() { sessionAchs.splice(0).forEach((r) => achPopup('medal', r.title, r.descr, r.awarded)); if (viewOpen('achievements')) loadAchievements(); }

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
  'Historia': 'Story', 'Misiones secundarias': 'Side quests', 'Secundarias': 'Side quests', 'Misión por descubrir': 'Undiscovered quest', 'Avanza en la historia para verla.': 'Progress through the story to reveal it.', 'Misiones de ECLIPSE': 'ECLIPSE quests', 'Siguiente misión de la historia': 'Next story quest', 'Historia completada': 'Story completed', 'Ver todas': 'See all',
  'Se completan solas al entregarlas en el juego. Cada una da su premio una vez.': 'They complete on their own when you turn them in. Each one pays out once.', 'Tu progreso en {g} ya cuenta aquí': 'Your {g} progress now counts here', 'Misiones: {n}': 'Quests: {n}', 'Logros: {n}': 'Achievements: {n}', 'Misión completada: {a}': 'Quest completed: {a}', 'XP para el pase (0 a 500)': 'Pass XP (0 to 500)', 'La historia y las secundarias dan experiencia para el pase.': 'Story and side quests give pass XP.', 'Logros del juego': 'Game achievements', 'Lo que consigas en ECLIPSE se guarda aquí y da monedas.': 'What you achieve in ECLIPSE is saved here and earns coins.',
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
  'Mano abierta': 'Open-handed', 'Regala un artículo a un amigo': 'Gift an item to a friend', 'Estuve aquí': 'I was here', 'Escribe en el muro de un amigo': 'Write on a friend\'s wall',
  'Bosque espectral': 'Spectral Forest', 'Reino en llamas': 'Burning Kingdom', 'Invierno eterno': 'Eternal Winter', 'Jardín de cerezos': 'Cherry Garden', 'Abismo': 'Abyss', 'Tormenta': 'Tempest', 'Círculo arcano': 'Arcane Circle', 'Cosmos': 'Cosmos', 'Luna de sangre': 'Blood Moon', 'Eclipse real': 'Royal Eclipse',
  'Guardián': 'Guardian', 'Incendiario': 'Firebrand', 'Alma de hielo': 'Frozen Soul', 'Flor errante': 'Drifting Blossom', 'De las profundidades': 'From the Deep', 'Voz del trueno': 'Voice of Thunder', 'Arcanista': 'Arcanist', 'Viajero estelar': 'Star Traveller', 'Sanguinario': 'Bloodthirsty',
  'Fases lunares': 'Moon phases', 'Polvo de oro': 'Gold dust', 'Volcán': 'Volcano', 'Efecto de perfil': 'Profile effect', 'Placa de nombre': 'Nameplate',
  'Colecciones': 'Collections', 'Decoraciones': 'Decorations', 'Efectos': 'Effects', 'Placas': 'Nameplates', 'Ofertas del día': 'Deals of the day', 'Ver todas': 'See all', '{a} de {b} piezas': '{a} of {b} pieces', 'Colección completa': 'Collection complete', 'Exclusiva del pase': 'Pass exclusive',
  'Comprar todo por {n}': 'Buy all for {n}', '−25 % al comprar la colección': '−25% when you buy the collection', 'Ponérmela entera': 'Equip everything', 'Colección puesta': 'Collection equipped', 'Toca una pieza para verla sola.': 'Click a piece to see it on its own.', 'Ver colección': 'See collection',
  'Común': 'Common', 'Raro': 'Rare', 'Épico': 'Epic', 'Legendario': 'Legendary', 'Del pase': 'Pass',
  'Así se verá en la lista de amigos': 'This is how it looks in the friends list', 'En línea': 'Online', 'Gran premio': 'Grand prize', 'Nivel {n}': 'Level {n}', 'Siguiente premio': 'Next reward', 'Premios': 'Rewards', 'Anterior': 'Previous', 'Siguiente': 'Next', 'Colecciones de esta temporada': 'This season\'s collections', 'Solo se consiguen en el pase.': 'Only available in the pass.', '{n} premios por recoger': '{n} rewards to collect',
  '¡Nivel {n} del pase!': 'Pass level {n}!', 'Tienes premios esperando en la tienda.': 'Rewards are waiting for you in the shop.', 'Juega 1 hora': 'Play for 1 hour', 'Completa 10 misiones diarias': 'Complete 10 daily missions', 'Monedas': 'Coins',
  'Gran coleccionista': 'Grand collector', 'Consigue 20 artículos': 'Own 20 items', 'De la cabeza a los pies': 'Head to toe', 'Completa una colección': 'Complete a collection', 'Totalidad alcanzada': 'Totality reached', 'Llega al nivel 30 del pase': 'Reach pass level 30',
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
  { code: 'ach_pass30', icon: 'crown', coins: 500, cat: 'Jugar', t: 'Totalidad alcanzada', d: 'Llega al nivel 30 del pase', goal: 30, at: () => (pass ? passLevel() : 0) },
  { code: 'ach_review', icon: 'up', coins: 100, cat: 'Comunidad', t: 'Crítico', d: 'Escribe la reseña de un juego' }, { code: 'ach_shot', icon: 'image', coins: 75, cat: 'Comunidad', t: 'Fotógrafo', d: 'Publica una captura en la galería' },
  { code: 'ach_gift', icon: 'gift', coins: 100, cat: 'Comunidad', t: 'Mano abierta', d: 'Regala un artículo a un amigo' },
  { code: 'ach_wall', icon: 'pen', coins: 50, cat: 'Comunidad', t: 'Estuve aquí', d: 'Escribe en el muro de un amigo' },
  { code: 'ach_friend', icon: 'users', coins: 50, cat: 'Comunidad', t: 'Social', d: 'Añade tu primer amigo', goal: 1, at: () => friendCount() },
  { code: 'ach_friends5', icon: 'heart', coins: 150, cat: 'Comunidad', t: 'En buena compañía', d: 'Ten 5 amigos', goal: 5, at: () => friendCount() },
  { code: 'ach_chat', icon: 'chat', coins: 30, cat: 'Comunidad', t: 'Saludo', d: 'Escribe en el chat global' },
  { code: 'ach_group', icon: 'flag', coins: 50, cat: 'Comunidad', t: 'En manada', d: 'Entra en un grupo', goal: 1, at: () => groups.length },
  { code: 'ach_public', icon: 'eye', coins: 20, cat: 'Perfil y colección', t: 'Cara visible', d: 'Activa tu perfil público' },
  { code: 'ach_avatar', icon: 'image', coins: 40, cat: 'Perfil y colección', t: 'Tu rostro', d: 'Pon una foto de perfil' },
  { code: 'ach_name', icon: 'pen', coins: 30, cat: 'Perfil y colección', t: 'Identidad', d: 'Cambia tu nombre de usuario' },
  { code: 'ach_collector', icon: 'gem', coins: 150, cat: 'Perfil y colección', t: 'Coleccionista', d: 'Consigue 5 artículos de la tienda', goal: 5, at: () => progress.cosmetics.length },
  { code: 'ach_items20', icon: 'gem', coins: 300, cat: 'Perfil y colección', t: 'Gran coleccionista', d: 'Consigue 20 artículos', goal: 20, at: () => progress.cosmetics.length },
  { code: 'ach_set', icon: 'star', coins: 300, cat: 'Perfil y colección', t: 'De la cabeza a los pies', d: 'Completa una colección', goal: 1, at: () => Object.keys(SETS).filter((s) => setItems(s).length && setItems(s).every((c) => progress.cosmetics.includes(c.code))).length },
];
const friendCount = () => friends.filter((f) => f.status === 'accepted').length;

const KINDS = { banner: 'Fondo de perfil', avatar_frame: 'Marco de avatar', effect: 'Efecto de perfil', plate: 'Placa de nombre', name_color: 'Color de nombre', title: 'Título' };
const item = (code, kind, price, value, name, more = {}) => ({ code, kind, price, now: price, value, name, ...more });
// "base": ya existía antes de la v1.3.0 (se puede vender aunque falte el SQL nuevo).
const COSMETICS = Object.fromEntries([
  item('nc_gold', 'name_color', 200, '#e8c879', 'Dorado', { base: 1 }), item('nc_crimson', 'name_color', 200, '#e24b4b', 'Carmesí', { base: 1 }), item('nc_azure', 'name_color', 200, '#4ba3e2', 'Azul', { base: 1 }),
  item('nc_emerald', 'name_color', 250, '#49c57e', 'Esmeralda', { base: 1 }), item('nc_violet', 'name_color', 250, '#a06cf0', 'Violeta', { base: 1 }), item('nc_ice', 'name_color', 250, '#a8e6f0', 'Hielo'), item('nc_rose', 'name_color', 250, '#f09ac0', 'Rosa'),
  item('nc_rainbow', 'name_color', 800, 'rainbow', 'Arcoíris', { base: 1 }), item('nc_solar', 'name_color', 900, 'solar', 'Solar'), item('nc_totality', 'name_color', 0, 'totality', 'Totalidad', { exclusive: true }),
  item('af_silver', 'avatar_frame', 250, 'silver', 'Aro de plata'), item('af_gold', 'avatar_frame', 300, 'gold', 'Aro dorado', { base: 1 }), item('af_glow', 'avatar_frame', 400, 'glow', 'Resplandor', { base: 1 }), item('af_thorn', 'avatar_frame', 600, 'thorn', 'Espinas'),
  item('af_flames', 'avatar_frame', 700, 'flames', 'Llamas', { base: 1 }), item('af_orbit', 'avatar_frame', 850, 'orbit', 'Órbita'), item('af_aurora', 'avatar_frame', 900, 'aurora', 'Aurora', { base: 1 }), item('af_corona', 'avatar_frame', 0, 'corona', 'Corona solar', { exclusive: true }),
  item('bn_dusk', 'banner', 300, 'dusk', 'Crepúsculo'), item('bn_tide', 'banner', 300, 'tide', 'Marea'), item('bn_ember', 'banner', 450, 'ember', 'Volcán'), item('bn_aurora', 'banner', 700, 'aurora', 'Aurora'), item('bn_void', 'banner', 700, 'void', 'Vacío'), item('bn_totality', 'banner', 0, 'totality', 'Totalidad', { exclusive: true }),
  item('tt_wanderer', 'title', 150, 'wanderer', 'Errante'), item('tt_hunter', 'title', 250, 'hunter', 'Cazador'), item('tt_nightborn', 'title', 250, 'nightborn', 'Hijo de la noche'), item('tt_legend', 'title', 1200, 'legend', 'Leyenda'),
  item('tt_herald', 'title', 0, 'herald', 'Heraldo', { exclusive: true }), item('tt_eclipsed', 'title', 0, 'eclipsed', 'Eclipsado', { exclusive: true }),
  item('af_lunar', 'avatar_frame', 0, 'lunar', 'Fases lunares', { exclusive: true }), item('fx_dust', 'effect', 0, 'dust', 'Polvo de oro', { exclusive: true }), item('pl_dusk', 'plate', 0, 'dusk', 'Crepúsculo', { exclusive: true }),
  item('pl_aurora', 'plate', 300, 'aurora', 'Aurora'), item('pl_void', 'plate', 300, 'void', 'Vacío'), item('pl_tide', 'plate', 200, 'tide', 'Marea'),
].map((c) => [c.code, c]));
// Colecciones: cada una trae fondo, decoración, efecto, placa, color y título a juego. [nombre, título]
const SETS = { forest: ['Bosque espectral', 'Guardián'], embers: ['Reino en llamas', 'Incendiario'], frost: ['Invierno eterno', 'Alma de hielo'], sakura: ['Jardín de cerezos', 'Flor errante'], abyss: ['Abismo', 'De las profundidades'], storm: ['Tormenta', 'Voz del trueno'], arcane: ['Círculo arcano', 'Arcanista'], cosmos: ['Cosmos', 'Viajero estelar'], blood: ['Luna de sangre', 'Sanguinario'], royal: ['Eclipse real', 'Eclipsado'] };
const SET_PRICE = { banner: ['bn', 400], avatar_frame: ['af', 500], effect: ['fx', 450], plate: ['pl', 250], name_color: ['nc', 350], title: ['tt', 150] };
for (const s in SETS) for (const kind in SET_PRICE) {
  const [pre, price] = SET_PRICE[kind], code = `${pre}_${s}`, free = s === 'blood' || s === 'royal';
  if (s === 'royal' && !['af', 'fx', 'pl'].includes(pre)) continue;
  COSMETICS[code] = { ...item(code, kind, free ? 0 : price, s, SETS[s][kind === 'title' ? 1 : 0], { exclusive: free }), set: s };
}
['bn_totality', 'nc_totality', 'tt_eclipsed'].forEach((c) => { COSMETICS[c].set = 'royal'; });
const setItems = (s) => Object.keys(KINDS).map((k) => Object.values(COSMETICS).find((c) => c.set === s && c.kind === k)).filter(Boolean);
const rarityOf = (c) => (c.exclusive ? ['pass', 'Del pase'] : c.price >= 700 ? ['legend', 'Legendario'] : c.price >= 450 ? ['epic', 'Épico'] : c.price >= 300 ? ['rare', 'Raro'] : ['common', 'Común']);
const plateHtml = (v) => (v ? `<span class="plate plt-${token(v)}" aria-hidden="true"></span>` : '');
const efxHtml = (v) => (v ? `<canvas class="efx" data-fx="${token(v)}" aria-hidden="true"></canvas>` : '');
const valueOf = (kind) => (COSMETICS[progress[kind]] || {}).value || '';
const token = (v) => String(v || '').replace(/[^a-z0-9]/gi, '');
const titleText = (v) => { const c = COSMETICS['tt_' + token(v)]; return c ? tr(c.name) : ''; };
const coinHtml = (n) => `<span class="coins"><i class="coin"></i>${Number(n).toLocaleString(dLocale())}</span>`;

/** Nombre con su color: un hex va como estilo; un nombre (rainbow…) como clase. */
function colorSpan(cls, text, color) {
  if (!color) { const r = topRole(text); if (r) color = hexOk(r.color); } // sin color propio, el del rol
  const hex = String(color || '').charAt(0) === '#';
  return `<span class="${cls}${color && !hex ? ' nc-' + token(color) : ''}"${hex ? ` style="color:${esc(color)}"` : ''}>${esc(text)}${founderStar(text)}</span>`;
}
function applyCosmetics() {
  const color = valueOf('name_color'), frame = valueOf('avatar_frame'), n = $('pName'), a = $('avatar');
  n.style.color = color.charAt(0) === '#' ? color : '';
  n.className = 'pname' + (color && color.charAt(0) !== '#' ? ' nc-' + token(color) : '');
  a.className = a.className.replace(/ ?frame-\w+/g, '') + (frame ? ' frame-' + token(frame) : '');
  const pl = $('profileBtn').querySelector('.plate:not(.pf-bn)'); if (pl) pl.remove();
  $('profileBtn').insertAdjacentHTML('afterbegin', plateHtml(valueOf('plate')));
  // Con placa manda la placa; si no, se ve el fondo de tu perfil.
  const bn = $('profileBtn').querySelector('.pf-bn'); if (bn) bn.remove();
  if (!valueOf('plate') && valueOf('banner')) $('profileBtn').insertAdjacentHTML('afterbegin', `<span class="plate pf-bn bn-${token(valueOf('banner'))}" aria-hidden="true"></span>`);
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
function achRow({ icon, title, desc, got, coins, xp, pct, bar }) {
  return `<div class="ac${got ? ' on' : ''}"><span class="ac-ico">${ico(icon)}</span>
    <span class="ac-t"><b>${esc(title)}</b><span>${esc(desc)}</span>${bar ? `<span class="ac-bar"><span class="pbar"><span class="pfill" style="width:${bar.p}%"></span></span><small>${esc(bar.txt)}</small></span>` : ''}</span>
    <span class="ac-r">${got ? ico('check') : `${coins ? coinHtml(coins) : ''}${xp ? `<span class="ac-xp">+${xp} XP</span>` : ''}`}${pct != null ? `<small>${trf('{p} % de los jugadores', { p: pct })}</small>` : ''}</span></div>`;
}
// Los juegos pueden traer misiones además de logros; van en grupos plegables porque ECLIPSE tiene más de cien.
const TIPOS = [['historia', 'Historia'], ['secundaria', 'Misiones secundarias'], ['logro', 'Logros']];
const esMision = (a) => a.tipo === 'historia' || a.tipo === 'secundaria';
const achOpen = new Set(['eclipse:historia']);
$('achList').addEventListener('toggle', (e) => { const k = e.target.dataset.g; if (k) achOpen[e.target.open ? 'add' : 'delete'](k); }, true);
/** Resumen de las misiones de ECLIPSE dentro del pase. */
function storyHtml() {
  const of = (t) => gameAchs.filter((a) => a.game === 'eclipse' && a.tipo === t), h = of('historia'), s = of('secundaria'); if (!h.length) return '';
  const next = h.find((a) => !a.got), n = (l) => l.filter((a) => a.got).length;
  const bar = (name, l) => `<span class="ec-b"><span>${tr(name)}</span><span class="pbar"><span class="pfill" style="width:${n(l) / Math.max(l.length, 1) * 100}%"></span></span><small>${n(l)} / ${l.length}</small></span>`;
  return `<h3>${tr('Misiones de ECLIPSE')}</h3><div class="ec-m"><span class="ac-ico">${ico(next ? 'flag' : 'crown')}</span><span class="ec-t"><small>${tr(next ? 'Siguiente misión de la historia' : 'Historia completada')}</small><b>${esc(next ? next.title : 'ECLIPSE')}</b>${next ? `<span>${esc(next.descr)}</span>` : ''}</span>
    <span class="ec-bs">${bar('Historia', h)}${bar('Secundarias', s)}</span>${next ? `<span class="ac-r">${coinHtml(next.coins)}<span class="ac-xp">+${next.xp} XP</span></span>` : ''}<button class="link" data-story>${tr('Ver todas')} →</button></div><p class="muted sm">${tr('Se completan solas al entregarlas en el juego. Cada una da su premio una vez.')}</p>`;
}
function renderAchievements() {
  const have = new Set(progress.achievements), won = ACHS.filter((a) => have.has(a.code));
  const show = (got) => achFilter === 'all' || (achFilter === 'got') === got;
  const blocks = ['Jugar', 'Comunidad', 'Perfil y colección'].map((cat) => [tr(cat), ACHS.filter((a) => a.cat === cat && show(have.has(a.code))).map((a) => {
    const got = have.has(a.code), at = a.goal ? Math.min(a.at(), a.goal) : 0;
    return achRow({ icon: a.icon, title: tr(a.t), desc: tr(a.d), got, coins: a.coins, pct: rarity[a.code], bar: a.goal > 1 && !got ? { p: at / a.goal * 100, txt: `${Math.floor(at * 10) / 10} / ${a.goal}` } : null });
  })]);
  const next = (g) => gameAchs.find((a) => a.game === g && a.tipo === 'historia' && !a.got);
  const row = (a) => (a.tipo === 'historia' && !a.got && a !== next(a.game) ? achRow({ icon: 'lock', title: tr('Misión por descubrir'), desc: tr('Avanza en la historia para verla.'), coins: a.coins, xp: a.xp }) : achRow({
    icon: !a.title ? 'lock' : esMision(a) ? 'flag' : 'medal', title: a.title || tr('Logro secreto'), desc: a.got ? [a.descr, trf('Conseguido el {d}', { d: fmtDate(a.got) })].filter(Boolean).join(' · ') : a.title ? a.descr : tr('Sigue jugando para descubrirlo.'), got: !!a.got, coins: a.coins, xp: a.xp, pct: a.pct }));
  games.forEach((g) => TIPOS.forEach(([tipo, name]) => {
    const all = gameAchs.filter((a) => a.game === g.slug && (a.tipo || 'logro') === tipo);
    blocks.push([`${g.title} · ${tr(name)}`, all.filter((a) => show(!!a.got)).map(row), `${g.slug}:${tipo}`, `${all.filter((a) => a.got).length} / ${all.length}`]);
  }));
  const own = gameAchs.filter((a) => !esMision(a)), total = ACHS.length + own.length, got = won.length + own.filter((a) => a.got).length;
  const earned = won.reduce((s, a) => s + a.coins, 0) + gameAchs.reduce((s, a) => s + (a.got ? a.coins : 0), 0);
  setHtml($('achSummary'), `<span class="as-ico">${ico('trophy')}</span><span class="as-t"><b>${trf('{a} de {b} logros', { a: got, b: total })}</b><span class="pbar"><span class="pfill" style="width:${got / total * 100}%"></span></span><small>${trf('{n} monedas ganadas', { n: earned })}</small></span>`);
  document.querySelectorAll('#achFilter button').forEach((b) => b.classList.toggle('on', b.dataset.f === achFilter));
  setHtml($('achList'), blocks.filter((b) => b[1].length).map(([t, rows, key, n]) => (key ? `<details class="ac-d" data-g="${esc(key)}" ${achOpen.has(key) ? 'open' : ''}><summary class="ac-h">${esc(t)}<small>${n}</small></summary><div class="ac-grid">${rows.join('')}</div></details>` : `<h3 class="ac-h">${esc(t)}</h3><div class="ac-grid">${rows.join('')}</div>`)).join('') || `<p class="muted pad">${tr('Nada por aquí todavía.')}</p>`);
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
  if (c.kind === 'effect') return `<span class="sp-banner bn-${c.value === 'dust' ? 'night' : c.value === 'royal' ? 'totality' : token(c.value)} dim"></span>${efxHtml(c.value)}`;
  if (c.kind === 'plate') return `<span class="sp-plate">${plateHtml(c.value)}${avatarHtml(meLook(), 'sm')}<b>${esc(me || 'ECLIPSE')}</b></span>`;
  return avatarHtml({ ...meLook(), frame: c.value }, big ? 'lg' : '');
}
const meLook = () => ({ username: me || '?', avatar: myAvatar || (mine && mine.avatar) || '', color: valueOf('name_color'), frame: valueOf('avatar_frame'), banner: valueOf('banner'), title: valueOf('title'), effect: valueOf('effect'), plate: valueOf('plate') });
/** Tarjeta de jugador en pequeño: la que se usa para probar artículos y en "Editar perfil". */
function playerCard(p) {
  return `<div class="mc"><div class="mc-bg ${p.banner ? 'bn-' + token(p.banner) : ''}"></div>${efxHtml(p.effect)}${avatarHtml(p, 'lg')}<div class="mc-t">${colorSpan('mc-n', p.username, p.color)}${p.title ? `<span class="ttl">${esc(titleText(p.title))}</span>` : ''}${p.bio ? `<span class="mc-b">${esc(p.bio)}</span>` : ''}</div></div>`;
}
const plateRow = (p) => `<div class="plate-row">${plateHtml(p.plate)}${avatarHtml(p)}<span>${colorSpan('fr-name', p.username, p.color)}<small>${tr('En línea')}</small></span></div>`;
function priceTag(c) {
  if (progress[c.kind] === c.code) return `<span class="sp-st on">${tr('Puesto')}</span>`;
  if (progress.cosmetics.includes(c.code)) return `<span class="sp-st">${tr('Tuyo')}</span>`;
  if (c.exclusive) return `<span class="sp-st pass">${ico('star')}${tr('Solo en el pase')}</span>`;
  return (c.now < c.price ? `<s>${c.price}</s>` : '') + coinHtml(c.now);
}
const itemCard = (c, kind) => `<button class="sp k-${c.kind}${progress[c.kind] === c.code ? ' on' : ''} r-${rarityOf(c)[0]}" data-item="${c.code}"><span class="sp-pv">${preview(c)}</span><span class="sp-b"><b>${esc(kind === 'only' ? tr(KINDS[c.kind]) : tr(c.name))}</b><small class="rar">${tr(rarityOf(c)[1])}${kind === true ? ` <span>${tr(KINDS[c.kind])}</span>` : ''}</small><span class="sp-pr">${priceTag(c)}</span></span></button>`;
const onSale = () => Object.values(COSMETICS).filter((c) => (shop ? shop.items[c.code] : c.base));
function left(iso) { const m = Math.max(1, Math.round((new Date(iso) - Date.now()) / 60000)); return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h'; }
/** Tarjeta grande de una colección. */
function setCard(s) {
  const all = setItems(s), own = all.filter((c) => progress.cosmetics.includes(c.code)).length, ex = all.every((c) => c.exclusive), bn = all.find((c) => c.kind === 'banner'), missing = all.filter((c) => !progress.cosmetics.includes(c.code));
  return `<button class="setc" data-set="${s}"><span class="setc-bg bn-${bn.value}"></span><span class="setc-in">${avatarHtml({ ...meLook(), frame: s })}<span class="setc-t"><b>${tr(SETS[s][0])}</b><small>${own === all.length ? tr('Colección completa') : trf('{a} de {b} piezas', { a: own, b: all.length })}</small></span><span class="setc-p">${own === all.length ? ico('check') : ex ? `<span class="sp-st pass">${ico('star')}${tr('Exclusiva del pase')}</span>` : `<s>${missing.reduce((a, c) => a + c.price, 0)}</s>${coinHtml(setPrice(missing))}`}</span></span></button>`;
}
const setPrice = (items) => Math.floor(items.reduce((a, c) => a + c.price, 0) * 3 / 4);
const hasSets = () => !!(shop && shop.items.bn_forest);
function renderShop() {
  const all = onSale(), order = Object.keys(SETS), by = (a, b) => (a.exclusive - b.exclusive) || (order.indexOf(a.set) + 99) % 99 - (order.indexOf(b.set) + 99) % 99;
  for (const kind in KINDS) setHtml($('shop_' + kind), all.filter((c) => c.kind === kind).sort(by).map((c) => itemCard(c)).join('') || `<p class="muted">${esc(tr(NO_SQL))}</p>`);
  const s = pass && pass.season, n = s ? claimable().length : 0, top = s && COSMETICS[(pass.rewards.filter((r) => r.premium && r.cosmetic).pop() || {}).cosmetic];
  $('shopBadge').textContent = n || ''; $('shopBadge').classList.toggle('hidden', !n);
  $('passTabN').textContent = s ? passLevel() : ''; $('passTabN').classList.toggle('hidden', !s);
  setHtml($('shopFeat'), `<button class="sf-pass bn-totality" data-go="pass">${efxHtml('royal')}<span class="sf-in"><small>${ico('star')}${tr('Pase de batalla')}</small><b>${s ? esc(pass.season) : 'STUDIO ECLIPSE'}</b>${s ? `<span class="sf-lv">${trf('Nivel {n}', { n: passLevel() })}<span class="pbar"><span class="pfill" style="width:${passLevel() >= maxLevel() ? 100 : pass.xp % pass.per_level / pass.per_level * 100}%"></span></span>${daysLeft(pass.ends_at)}</span><span class="btn gold sm">${n ? trf('{n} premios por recoger', { n }) : tr('Ver el pase')}</span>` : ''}</span>${top && top.kind === 'avatar_frame' ? `<span class="sf-top">${avatarHtml({ ...meLook(), frame: top.value }, 'xl')}</span>` : ''}</button>`);
  const deals = shop ? (shop.deals || [shop.deal]).map((c) => COSMETICS[c]).filter(Boolean) : [];
  setHtml($('shopDeals'), deals.length ? `<h3>${tr('Ofertas del día')}<small>${trf('Termina en {t}', { t: left(shop.ends) })}</small></h3><div class="sp-grid deals">${deals.map((c) => itemCard(c, true).replace('<span class="sp-pv">', '<span class="sf-tag">−30 %</span><span class="sp-pv">')).join('')}</div>` : '');
  const sale = order.filter((x) => !setItems(x).every((c) => c.exclusive)), day = Math.floor(Date.now() / 864e5);
  setHtml($('shopNew'), hasSets() ? `<h3>${tr('Colecciones')}<button class="link" data-go="sets">${tr('Ver todas')}</button></h3><div class="setg">${[0, 1, 2, 3].map((i) => setCard(sale[(day + i) % sale.length])).join('')}</div>` : `<div class="sp-grid">${['af_aurora', 'nc_rainbow', 'af_flames'].map((c) => itemCard(COSMETICS[c])).join('')}</div>`);
  setHtml($('shopSets'), hasSets() ? `<p class="muted">${tr('−25 % al comprar la colección')}</p><div class="setg">${order.map(setCard).join('')}</div>` : `<p class="muted">${esc(tr(NO_SQL))}</p>`);
}
const LOOK = { name_color: 'color', avatar_frame: 'frame', banner: 'banner', title: 'title', effect: 'effect', plate: 'plate' };
function openSet(s) {
  const all = setItems(s), miss = all.filter((c) => !progress.cosmetics.includes(c.code)), ex = all.every((c) => c.exclusive), look = meLook(), price = setPrice(miss), short = price - progress.coins;
  all.forEach((c) => { look[LOOK[c.kind]] = c.value; });
  const worn = all.every((c) => progress[c.kind] === c.code);
  const btn = !miss.length ? (worn ? `<span class="sp-st on">${ico('check')}${tr('Colección puesta')}</span>` : `<button class="btn gold" data-s="wear">${tr('Ponérmela entera')}</button>`) : ex ? `<button class="btn gold" data-s="pass">${tr('Ver el pase')}</button>` : short > 0 ? `<button class="btn gold" disabled>${trf('Te faltan {n} monedas', { n: short })}</button>` : `<button class="btn gold" data-s="buy">${trf('Comprar todo por {n}', { n: price })}</button>`;
  sheet({ title: tr(SETS[s][0]), cls: 'setm', body: `${playerCard(look)}${plateRow(look)}<p class="muted sm">${tr('Toca una pieza para verla sola.')}</p><div class="sp-grid six">${all.map((c) => itemCard(c, 'only').replace('data-item=', 'data-s="i:' + c.code + '" data-x-item=')).join('')}</div>`, foot: `${coinHtml(progress.coins)}<span class="grow"></span>${!ex && miss.length ? `<s class="muted">${miss.reduce((a, c) => a + c.price, 0)}</s>` : ''}${isOwner() && miss.length ? freeBtn() : ''}${btn}` }, async (a, b) => {
    if (a.startsWith('i:')) return openItem(a.slice(2));
    if (a === 'pass') { closeSheet(); return switchView('shop', 'pass'); }
    b.disabled = true;
    if (a === 'free') { try { await unlockFree(miss.map((c) => c.code)); openSet(s); } catch (err) { b.disabled = false; toast(errMsg(err), 'err'); } return; }
    try {
      if (a === 'buy') {
        const r = await social('buy_set', { p_set: s });
        if (!r || !r.ok) throw { message: tr(r && r.reason === 'coins' ? 'No tienes monedas suficientes.' : 'No se pudo comprar.') };
        progress.coins = r.coins; progress.cosmetics.push(...r.items); play('ach'); toast(trf('{a} ya es tuyo', { a: tr(SETS[s][0]) }), 'ok'); renderEconomy(); checkAchs(); openSet(s);
      } else {
        for (const c of all) await equip(c.kind, c.code, true);
        applyCosmetics(); renderEconomy(); closeSheet(); toast(tr('Colección puesta'), 'ok');
      }
    } catch (err) { b.disabled = false; toast(errMsg(err), 'err'); }
  });
}
function openItem(code) {
  const c = COSMETICS[code]; if (!c) return;
  const owned = progress.cosmetics.includes(code), on = progress[c.kind] === code, short = c.now - progress.coins;
  const look = meLook(); look[LOOK[c.kind]] = c.value;
  const btn = on ? `<button class="btn ghost" data-s="off">${tr('Quitar')}</button>` : owned ? `<button class="btn gold" data-s="on">${tr('Poner')}</button>`
    : c.exclusive ? `<button class="btn gold" data-s="pass">${tr('Ver el pase')}</button>` : short > 0 ? `<button class="btn gold" disabled>${trf('Te faltan {n} monedas', { n: short })}</button>` : `<button class="btn gold" data-s="buy">${trf('Comprar por {n}', { n: c.now })}</button>`;
  sheet({ title: tr(c.name), cls: 'narrow', body: `<p class="muted">${tr(KINDS[c.kind])} · <span class="rar r-${rarityOf(c)[0]}">${tr(rarityOf(c)[1])}</span>${c.exclusive && !owned ? ' · ' + tr('Se consigue en el pase de batalla.') : ''}</p>${c.kind === 'plate' ? plateRow(look) : playerCard(look)}<p class="muted sm center">${tr(c.kind === 'plate' ? 'Así se verá en la lista de amigos' : 'Así te verán los demás')}</p>`, foot: `${coinHtml(progress.coins)}<span class="grow"></span>${c.set && hasSets() ? `<button class="btn ghost" data-s="set">${tr('Ver colección')}</button>` : ''}${!c.exclusive && hasSets() ? `<button class="btn ghost" data-s="gift">${tr('Regalar')}</button>` : ''}${isOwner() && !owned ? freeBtn() : ''}${btn}` }, async (a, b) => {
    if (a === 'pass') { closeSheet(); return switchView('shop', 'pass'); }
    if (a === 'set') return openSet(c.set);
    if (a === 'gift') return giftItem(c);
    b.disabled = true;
    try {
      if (a === 'free') { await unlockFree([code]); return openItem(code); }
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
async function equip(kind, code, quiet) {
  const r = await invoke('equip_cosmetic', { kind, code });
  if (!r || !r.ok) throw { message: tr('No se pudo guardar.') };
  progress[kind] = code || null; if (!quiet) { applyCosmetics(); renderEconomy(); }
}
document.querySelector('[data-view="shop"].view').addEventListener('click', (e) => {
  const i = e.target.closest('[data-item]'), g = e.target.closest('[data-go]'), st = e.target.closest('[data-set]');
  if (i) openItem(i.dataset.item); else if (st) openSet(st.dataset.set); else if (g) switchView('shop', g.dataset.go);
});

// El inventario está en perfil.js.

// ======================= PASE DE BATALLA =======================
const MISSIONS = { d_long: 'Juega 1 hora', w_daily: 'Completa 10 misiones diarias', d_login: 'Entra en el launcher', d_play: 'Juega 30 minutos', d_talk: 'Habla con alguien', w_play: 'Juega 5 horas', w_days: 'Juega 4 días distintos' };
const maxLevel = () => Math.max(...pass.rewards.map((r) => r.level));
const passLevel = () => Math.min(Math.floor(pass.xp / pass.per_level), maxLevel());
function daysLeft(iso) { const d = Math.floor((new Date(iso) - Date.now()) / 86400000); return d < 1 ? tr('Último día') : trf('Quedan {n} días', { n: d }); }
let passErr = '';
async function loadPass() {
  try { pass = await social('pass_state'); passErr = ''; } catch (err) { pass = null; passErr = errMsg(err); }
  if (pass && !gameAchs.length) { try { gameAchs = await social('game_achs') || []; } catch { /* sin el SQL nuevo */ } }
  // Subir de nivel se celebra una vez.
  if (pass) {
    const k = `passLv:${me}:${pass.season}`, was = localStorage.getItem(k), lv = passLevel();
    if (was !== null && lv > Number(was)) popup({ icon: ico('star'), title: trf('¡Nivel {n} del pase!', { n: lv }), text: tr('Tienes premios esperando en la tienda.'), cls: 'ach-pop', sound: 'ach', go: () => switchView('shop', 'pass') });
    localStorage.setItem(k, lv);
  }
  renderPass(); renderShop(); checkAchs();
}
const claimable = () => pass.rewards.filter((r) => r.level <= passLevel() && (!r.premium || pass.premium) && !pass.claimed.includes((r.premium ? 'p' : 'f') + r.level));
/** Una casilla del pase. */
function passCell(l, prem, ready, on) {
  const r = pass.rewards.find((x) => x.level === l && x.premium === prem);
  if (!r) return '<span class="pt none"></span>';
  const c = r.cosmetic && COSMETICS[r.cosmetic], got = pass.claimed.includes((prem ? 'p' : 'f') + l);
  return `<button class="pt${prem ? ' prem' : ''}${got ? ' got' : ready.has(r) ? ' ready' : ''}${c ? ' big' : ''}${on ? ' on' : ''}" data-cell="${l}:${prem ? 1 : 0}" aria-label="${trf('Nivel {n}', { n: l })}: ${c ? esc(tr(c.name)) : trf('{n} monedas', { n: r.coins })}"><span class="pt-in">${c ? preview(c) : `<i class="${r.coins >= 60 ? 'coin pile' : 'coin'}"></i><b>${r.coins}</b>`}</span>${c ? `<span class="pt-n"><b>${esc(tr(c.name))}</b><small>${tr(KINDS[c.kind])}</small></span>` : ''}${got ? `<span class="pt-ck">${ico('check')}</span>` : prem && !pass.premium ? `<span class="pt-ck lock">${ico('lock')}</span>` : ''}</button>`;
}
const passInfo = () => { const lv = passLevel(), max = maxLevel(), inLv = pass.xp % pass.per_level; return { lv, max, inLv, ready: new Set(claimable()), pct: lv >= max ? 100 : inLv / pass.per_level * 100 }; };
const passBtns = (ready) => `${ready.size ? `<button class="btn gold" data-claim>${tr('Recoger recompensas')} (${ready.size})</button>` : ''}${pass.premium ? `<span class="sp-st pass">${ico('star')}${tr('Pase premium activo')}</span>` : `<button class="btn ${ready.size ? 'ghost' : 'gold'}" data-premium>${trf('Desbloquear premium · {n}', { n: pass.price })} <i class="coin"></i></button>${isOwner() ? `<button class="btn ghost" data-power><i class="ceo"></i>${tr('Poderes')}</button>` : ''}`}`;
function renderPass() {
  const box = $('passView');
  if (!pass) { closeRoom(); return setHtml(box, `<div class="empty">${ico('star')}<p>${esc(passErr || tr('Ahora mismo no hay ninguna temporada activa.'))}</p></div>`); }
  const { lv, max, inLv, ready, pct } = passInfo();
  const prizes = pass.rewards.filter((r) => r.cosmetic && COSMETICS[r.cosmetic]), last = prizes.filter((r) => r.premium).pop(), next = prizes.find((r) => r.level > lv);
  const show = (t, r, big) => { const c = COSMETICS[r.cosmetic]; return `<button class="pz${big ? ' big' : ''}" data-cell="${r.level}:${r.premium ? 1 : 0}"><small>${tr(t)}</small><span class="sp-pv">${preview(c, big)}</span><b>${esc(tr(c.name))}</b><small>${tr(KINDS[c.kind])}</small><small>${trf('Nivel {n}', { n: r.level })}</small></button>`; };
  const season = ['blood', 'royal'].filter((x) => prizes.some((r) => COSMETICS[r.cosmetic].set === x) && hasSets());
  const mis = (w) => pass.missions.filter((m) => m.weekly === w).map((m) => `<div class="ms${m.claimed ? ' got' : ''}"><span class="ms-t"><b>${tr(MISSIONS[m.code] || m.code)}</b><span class="pbar"><span class="pfill" style="width:${m.done / m.goal * 100}%"></span></span></span><small>${m.done} / ${m.goal}</small>${m.claimed ? `<span class="ms-ok">${ico('check')}${tr('Hecho')}</span>` : `<button class="btn ${m.done >= m.goal ? 'gold' : 'ghost'} sm" ${m.done >= m.goal ? '' : 'disabled'} data-mission="${esc(m.code)}">+${m.xp} XP</button>`}</div>`).join('');
  const peek = Array.from({ length: max }, (_, i) => i + 1).filter((l) => l >= Math.min(lv, max - 7)).slice(0, 8);
  setHtml(box, `<div class="pass-top bn-totality">${efxHtml('royal')}<div class="pass-in"><div class="pass-s"><small>${tr('Pase de batalla')}</small><h3>${esc(pass.season)}</h3><p>${ico('clock')}${daysLeft(pass.ends_at)}${pass.boost > 1 ? `<span class="ev-x">${ico('flame')}${tr('XP doble')}</span>` : ''}</p></div>
      <div class="pass-lv"><span class="ringlv" style="--p:${pct}%"><b>${lv}</b></span><span><b>${lv >= max ? tr('Nivel máximo') : trf('Nivel {n}', { n: lv })}</b><span class="pbar"><span class="pfill" style="width:${pct}%"></span></span>${lv >= max ? '' : `<small>${trf('{a} / {b} XP para el nivel {n}', { a: inLv, b: pass.per_level, n: lv + 1 })}</small>`}</span></div>
      <div class="pass-b"><button class="btn gold enter" data-room>${tr('Entrar al pase')}</button>${ready.size ? `<button class="btn ghost" data-claim>${tr('Recoger recompensas')} (${ready.size})</button>` : ''}${pass.premium ? `<span class="sp-st pass">${ico('star')}${tr('Pase premium activo')}</span>` : ''}</div></div>
      <div class="pz-w">${next && next !== last ? show('Siguiente premio', next) : ''}${last ? show('Gran premio', last, true) : ''}</div></div>
    <div class="ms-cols"><div><h3>${tr('Misiones de hoy')}</h3>${mis(false)}</div><div><h3>${tr('Misiones de la semana')}</h3>${mis(true)}</div></div><p class="muted sm pad-t">${tr('Además ganas 2 XP por cada minuto de juego, hasta 3 horas al día.')}</p>
    ${storyHtml()}
    <div class="track-h"><h3>${tr('Tus próximos niveles')}</h3><button class="link" data-room>${tr('Ver todos los niveles')} →</button></div>
    <div class="peek">${peek.map((l) => { const p = pass.rewards.some((r) => r.level === l && r.premium); return `<div class="pk${l <= lv ? ' done' : ''}"><span>${trf('Nivel {n}', { n: l })}</span>${passCell(l, p, ready)}</div>`; }).join('')}</div>
    ${season.length ? `<h3>${tr('Colecciones de esta temporada')}</h3><div class="setg">${season.map(setCard).join('')}</div>` : ''}`);
  if (room) renderRoom();
}

// ---------- Dentro del pase: el premio elegido, en grande y puesto en tu perfil ----------
let room = null; // { l, prem }
function openRoom(l, prem) {
  if (!pass) return;
  const lv = passLevel(), first = claimable()[0] || pass.rewards.find((r) => r.level > lv && r.cosmetic) || pass.rewards[pass.rewards.length - 1];
  room = l ? { l, prem } : { l: first.level, prem: first.premium };
  $('passRoom').classList.remove('hidden'); renderRoom(true); $('passRoom').focus();
}
function closeRoom() { if (!room) return; room = null; $('passRoom').classList.add('hidden'); setHtml($('passRoom'), ''); }
function renderRoom(jump) {
  const box = $('passRoom'), { lv, max, inLv, ready, pct } = passInfo(), r = pass.rewards.find((x) => x.level === room.l && x.premium === room.prem); if (!r) return closeRoom();
  const c = r.cosmetic && COSMETICS[r.cosmetic], got = pass.claimed.includes((r.premium ? 'p' : 'f') + r.level), can = ready.has(r), look = meLook(); if (c) look[LOOK[c.kind]] = c.value;
  const bg = c && (c.kind === 'banner' ? c.value : c.set && COSMETICS['bn_' + c.set] ? COSMETICS['bn_' + c.set].value : '') || 'totality', eff = c && c.kind === 'effect' ? c.value : c && c.set && COSMETICS['fx_' + c.set] ? COSMETICS['fx_' + c.set].value : 'royal';
  const state = got ? `<span class="rm-st ok">${ico('check')}${tr('Conseguido')}</span>` : can ? `<span class="rm-st gold">${ico('gift')}${tr('Listo para recoger')}</span>` : r.level > lv ? `<span class="rm-st">${ico('lock')}${trf('Se consigue en el nivel {n}', { n: r.level })}</span>` : `<span class="rm-st">${ico('lock')}${tr('Necesitas el pase premium')}</span>`;
  const cols = Array.from({ length: max }, (_, i) => i + 1).map((l) => `<div class="pc${l <= lv ? ' done' : ''}${l === lv + 1 ? ' next' : ''}">${passCell(l, false, ready, room.l === l && !room.prem)}<span class="pc-n"><span>${l}</span></span>${passCell(l, true, ready, room.l === l && room.prem)}</div>`).join('');
  const old = box.querySelector('.track'), at = old ? old.scrollLeft : 0;
  setHtml(box, `<div class="rm-bg bn-${token(bg)}"></div>${efxHtml(eff)}
    <header class="rm-h"><button class="btn ghost sm" data-out>‹ ${tr('Volver')}</button><span class="rm-t"><b>${esc(pass.season)}</b><small>${daysLeft(pass.ends_at)}</small></span><span class="rm-x"><b>${trf('Nivel {n}', { n: lv })}</b><span class="pbar"><span class="pfill" style="width:${pct}%"></span></span><small>${lv >= max ? tr('Nivel máximo') : `${inLv} / ${pass.per_level} XP`}</small></span>${coinHtml(progress.coins || 0)}</header>
    <div class="rm-m"><div class="rm-i"><span class="rm-k ${r.premium ? 'prem' : ''}">${r.premium ? ico('star') : ''}${tr(r.premium ? 'Premium' : 'Gratis')} · ${trf('Nivel {n}', { n: r.level })}</span><h2>${c ? esc(tr(c.name)) : trf('{n} monedas', { n: r.coins })}</h2><p>${c ? `${tr(KINDS[c.kind])} · <span class="rar r-${rarityOf(c)[0]}">${tr(rarityOf(c)[1])}</span>` : tr('Gástalas en lo que quieras de la tienda.')}</p>${state}
        <div class="pass-b">${passBtns(ready)}${got && c ? `<button class="btn ghost" data-item="${c.code}">${tr(progress[c.kind] === c.code ? 'Puesto' : 'Poner')}</button>` : ''}</div></div>
      <div class="rm-v${c ? '' : ' is-coin'}">${!c ? `<i class="coin${r.coins >= 60 ? ' pile' : ''}"></i><b>+${r.coins}</b>` : c.kind === 'plate' ? plateRow(look) : playerCard({ ...look, bio: (mine && mine.bio) || '' })}${c ? `<small>${tr('Así te quedaría')}</small>` : ''}</div></div>
    <div class="rm-tr"><div class="track-w"><div class="track-l"><span>${tr('Gratis')}</span><span>${ico('star')}${tr('Premium')}</span></div><button class="rm-a" data-scroll="-1" aria-label="${tr('Anterior')}">‹</button><div class="track">${cols}</div><button class="rm-a" data-scroll="1" aria-label="${tr('Siguiente')}">›</button></div></div>`);
  const t = box.querySelector('.track'), on = t.querySelector('.pt.on'), pc = on.closest('.pc');
  t.scrollLeft = at;
  if (jump) t.scrollLeft = pc.offsetLeft - t.offsetLeft - t.clientWidth / 2 + pc.offsetWidth / 2;
  else if (pc.offsetLeft - t.offsetLeft < t.scrollLeft || pc.offsetLeft - t.offsetLeft + pc.offsetWidth > t.scrollLeft + t.clientWidth) t.scrollLeft = pc.offsetLeft - t.offsetLeft - t.clientWidth / 2;
}
document.addEventListener('keydown', (e) => {
  if (!room || !$('sheet').classList.contains('hidden') || $('ask')._done) return;
  if (e.key === 'Escape') { e.preventDefault(); return closeRoom(); }
  const move = (l, prem) => { const r = pass.rewards.find((x) => x.level === l && x.premium === prem) || pass.rewards.find((x) => x.level === l); if (r) { room = { l, prem: r.premium }; renderRoom(); } };
  if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); move(room.l + (e.key === 'ArrowRight' ? 1 : -1), room.prem); }
  if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); move(room.l, e.key === 'ArrowDown'); }
});
$('passRoom').addEventListener('wheel', (e) => { const t = e.target.closest('.track'); if (t && !e.shiftKey && Math.abs(e.deltaY) > Math.abs(e.deltaX)) { t.scrollLeft += e.deltaY; e.preventDefault(); } }, { passive: false });
const passClick = async (e) => {
  const b = e.target.closest('button'); if (!b || b.disabled) return;
  const d = b.dataset;
  if (d.scroll) return $('passRoom').querySelector('.track').scrollBy({ left: d.scroll * 500, behavior: 'smooth' });
  if ('power' in d) return openPowers();
  if ('story' in d) { achOpen.add('eclipse:historia'); return switchView('achievements'); }
  if ('room' in d) return openRoom();
  if ('out' in d) return closeRoom();
  if (d.cell) { const [l, p] = d.cell.split(':').map(Number); if (!room) return openRoom(l, !!p); room = { l, prem: !!p }; return renderRoom(); }
  try {
    if (b.dataset.mission) { b.disabled = true; pass = await social('mission_claim', { p_code: b.dataset.mission }); play('friend'); renderPass(); renderShop(); checkAchs(); }
    if ('claim' in b.dataset) {
      b.disabled = true;
      const r = await social('pass_claim'); await Promise.all([loadPass(), loadProgress()]); play('ach'); if (r.coins) coinRain();
      sheet({ title: tr('Recompensas del pase'), cls: 'narrow', body: `<div class="sp-grid">${r.items.map((c) => (COSMETICS[c] ? itemCard(COSMETICS[c], true) : '')).join('')}</div>${r.coins ? `<p class="won"><i class="coin"></i>${trf('+{n} monedas', { n: r.coins })}</p>` : ''}` });
      $('sheet').querySelectorAll('[data-item]').forEach((x) => x.addEventListener('click', () => openItem(x.dataset.item)));
    }
    if ('premium' in b.dataset) {
      if (progress.coins < pass.price) return toast(trf('Necesitas {n} monedas.', { n: pass.price }), 'err');
      if (!await ask(trf('¿Desbloquear el pase premium por {n} monedas?', { n: pass.price }))) return;
      const r = await social('pass_buy'); if (!r.ok) throw { message: tr('No se pudo comprar.') };
      play('ach'); toast(tr('Pase premium desbloqueado'), 'ok'); loadPass(); loadProgress();
    }
  } catch (err) { b.disabled = false; toast(errMsg(err), 'err'); }
};
['passView', 'passRoom'].forEach((id) => $(id).addEventListener('click', passClick));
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
    // Al cargar una partida el juego repite todo lo que ya estaba hecho: lo conocido no se vuelve a enviar.
    if (achQueue().length && !gameAchs.length) gameAchs = await social('game_achs') || [];
    const known = (x) => gameAchs.find((a) => a.game === x.game && a.code === x.code);
    localStorage.setItem(queueKey(), JSON.stringify(achQueue().filter((x) => !(known(x) || {}).got)));
    for (let q = achQueue(); q.length; q = achQueue()) {
      const r = await social('game_ach_unlock', { p_game: q[0].game, p_code: q[0].code });
      localStorage.setItem(queueKey(), JSON.stringify(achQueue().filter((x) => x.game !== q[0].game || x.code !== q[0].code)));
      if (r.granted) { progress.coins = r.coins; sessionAchs.push({ ...r, game: q[0].game }); renderCoins(); if (known(q[0])) known(q[0]).got = new Date().toISOString(); }
    }
  } catch { /* se reintentará */ }
  flushing = false;
  if (!running.length) showSessionAchs();
}
function showSessionAchs() {
  const all = sessionAchs.splice(0), sum = (k) => all.reduce((s, r) => s + (r[k] || 0), 0), xpTxt = (n) => (n ? ` · +${n} XP` : '');
  if (all.length > 3) { // una partida ya avanzada puede traer decenas de golpe: un solo aviso
    const m = all.filter(esMision).length, l = all.length - m;
    popup({ icon: ico('trophy'), title: trf('Tu progreso en {g} ya cuenta aquí', { g: gameTitle(all[0].game) }), text: [m ? trf('Misiones: {n}', { n: m }) : '', l ? trf('Logros: {n}', { n: l }) : '', sum('awarded') ? trf('+{n} monedas', { n: sum('awarded') }) : ''].filter(Boolean).join(' · ') + xpTxt(sum('xp')), cls: 'ach-pop', sound: 'ach', go: () => switchView('achievements') });
  } else all.forEach((r) => (esMision(r) ? popup({ icon: ico('flag'), title: trf('Misión completada: {a}', { a: r.title }), text: (r.awarded ? trf('+{n} monedas', { n: r.awarded }) : r.descr) + xpTxt(r.xp), cls: 'ach-pop', sound: 'ach', go: () => switchView('shop', 'pass') }) : achPopup('medal', r.title, r.descr, r.awarded)));
  if (sum('xp')) loadPass();
  if (viewOpen('achievements')) loadAchievements();
}

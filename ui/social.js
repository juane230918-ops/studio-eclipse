'use strict';
// STUDIO ECLIPSE — amigos, chat privado en ventana flotante y perfiles de jugador.

let friends = [];       // amigos y solicitudes
let friendsReady = false; // true tras la primera carga (evita avisar de todos al entrar)
let unread = {};        // id de amigo -> mensajes sin leer
let chats = [];         // pestañas de chat abiertas: { id, name }
let chatWith = null;    // id del chat activo
let player = null;      // perfil que se está viendo
let mine = null;        // mi perfil online
let friendsTimer = null, chatTimer = null;

Object.assign(EN, {
  'Amigos': 'Friends', '{n} en línea': '{n} online', 'Nadie en línea': 'Nobody online', 'Buscar o añadir por nombre…': 'Search or add by name…',
  'Solicitudes': 'Requests', 'Jugando': 'Playing', 'En línea': 'Online', 'Desconectados': 'Offline', 'Enviadas': 'Sent', 'Jugadores': 'Players',
  'Jugando a {g}': 'Playing {g}', 'Jugando ahora': 'Playing now', 'Desconectado': 'Offline', 'Visto hace {t}': 'Last seen {t} ago', 'Quiere ser tu amigo': 'Wants to be your friend', 'Solicitud enviada': 'Request sent',
  'Aún no tienes amigos.': 'You have no friends yet.', 'Busca a alguien por su nombre arriba, o mira quién está en Comunidad.': 'Search for someone by name above, or see who is in Community.',
  'Enviar solicitud a "{u}"': 'Send request to "{u}"', 'Ver perfil': 'View profile', 'Enviar mensaje': 'Send message', 'Quitar amigo': 'Remove friend', 'Añadir amigo': 'Add friend', 'Aceptar solicitud': 'Accept request', 'Cancelar solicitud': 'Cancel request',
  'Escribe un mensaje…': 'Write a message…', 'Di hola a {u}.': 'Say hello to {u}.', 'Cerrar chat': 'Close chat', 'Cerrar': 'Close',
  '{u} se ha conectado': '{u} is online', 'está en línea': 'is online now', '{u} te ha escrito': '{u} messaged you', '{n} mensaje(s) sin leer': '{n} unread message(s)', '{u} quiere ser tu amigo': '{u} wants to be your friend', 'Pulsa para verlo': 'Click to view',
  'Logro desbloqueado: {a}': 'Achievement unlocked: {a}', 'Nivel {n}': 'Level {n}', 'Editar perfil': 'Edit profile', 'Cuenta y perfil': 'Account and profile',
  'Este perfil es privado.': 'This profile is private.', 'Solo sus amigos pueden ver a qué juega.': 'Only friends can see what they play.', 'No se encuentra a ese jugador.': 'That player could not be found.',
  'Actividad': 'Activity', 'en total': 'in total', 'Todavía no ha jugado a nada.': 'Has not played anything yet.', 'Todavía no hay amigos que mostrar.': 'No friends to show yet.', 'Sin descripción.': 'No description.',
  'Horas jugadas': 'Hours played', 'Partidas': 'Sessions', 'Última partida: {d}': 'Last played: {d}', 'Moderar: limpiar perfil': 'Moderate: clear profile', '¿Quitar la foto y la descripción de {u}?': "Remove {u}'s photo and description?", 'Perfil limpiado': 'Profile cleared',
  'Perfil público': 'Public profile', 'Lo que ven los demás': 'What others see', 'DESCRIPCIÓN': 'DESCRIPTION', 'Cuenta algo sobre ti…': 'Say something about yourself…', 'JUEGO FAVORITO (fondo de tu perfil)': 'FAVOURITE GAME (your profile background)', 'El más reciente': 'Most recent', 'Guardar perfil': 'Save profile', 'Perfil guardado': 'Profile saved',
  'Tu foto solo se ve en este equipo.': 'Your photo is only visible on this computer.', 'Mostrarla a los demás': 'Show it to others', 'Al cambiar la foto, la verán los demás jugadores.': 'When you change your photo, other players will see it.',
  'Efectos visuales': 'Visual effects', 'Fondo animado, relieve en las portadas y transiciones. Se detienen solos mientras juegas.': 'Animated background, cover depth and transitions. They stop on their own while you play.',
  'Sonidos': 'Sounds', 'Un aviso suave con mensajes, amigos y logros. Nunca suena mientras juegas.': 'A soft chime for messages, friends and achievements. Never plays while you are in a game.',
  'Ahora sois amigos': 'You are now friends', 'Solicitud enviada a {u}': 'Request sent to {u}', 'Para amigos y chat, cierra sesión y vuelve a entrar marcando "Recordar sesión".': 'For friends and chat, sign out and sign back in with "Remember me" checked.',
  'Hoy': 'Today',
});

const social = (name, args = {}) => invoke('social', { name, args });
const same = (a, b) => String(a || '').toLowerCase() === String(b || '').toLowerCase();
function avatarHtml(p, cls = '') {
  const frame = String(p.frame || '').replace(/[^a-z]/g, '');
  return `<span class="avatar ${cls}${frame ? ' frame-' + frame : ''}">${esc((p.username || p.name || '?').charAt(0).toUpperCase())}${p.avatar ? `<img class="av-img" src="${esc(p.avatar)}" alt="" loading="lazy">` : ''}</span>`;
}
const stateCls = (p) => (p.playing ? 'st-play' : p.online ? 'st-on' : 'st-off');
function ago(iso) {
  const m = Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  return m < 60 ? m + ' min' : m < 1440 ? Math.round(m / 60) + ' h' : Math.round(m / 1440) + ' d';
}
function stateText(p) {
  if (p.playing) return p.game ? trf('Jugando a {g}', { g: p.game }) : tr('Jugando ahora');
  if (p.online) return tr('En línea');
  return p.last_seen ? trf('Visto hace {t}', { t: ago(p.last_seen) }) : tr('Desconectado');
}

// ======================= AMIGOS =======================
async function loadFriends() {
  let list;
  try { list = await social('friends_list'); } catch {
    // Base de datos sin el SQL de la v1.2.0: lista sencilla de siempre.
    try {
      const [rows, on] = await Promise.all([invoke('my_friends'), invoke('online_list').catch(() => [])]);
      const names = new Set((on || []).map((o) => (typeof o === 'string' ? o : o.name)));
      list = (rows || []).map((f) => ({ ...f, online: f.status === 'accepted' && (f.playing || names.has(f.username)) }));
    } catch (err) { setHtml($('frList'), `<div class="fr-empty">${esc(tr(errMsg(err)))}</div>`); return; }
  }
  if (!me) return;
  const before = friends;
  friends = Array.isArray(list) ? list : [];
  if (friendsReady) announce(before);
  friendsReady = true;
  notif.friendReqs = friends.filter((f) => f.incoming && f.status === 'pending').length;
  if (friends.some((f) => f.status === 'accepted')) award('ach_friend');
  renderFriends(); renderBell();
}
// Avisa de lo que ha cambiado desde la última vez.
function announce(before) {
  friends.forEach((f) => {
    const old = before.find((b) => b.friendship_id === f.friendship_id);
    if (f.incoming && !old) popup({ icon: avatarHtml(f), title: trf('{u} quiere ser tu amigo', { u: f.username }), text: tr('Pulsa para verlo'), sound: 'friend', go: () => openFriends(true) });
    if (f.status !== 'accepted' || !old) return;
    if (f.playing && !old.playing) popup({ icon: avatarHtml(f), title: f.username, text: stateText(f), cls: 'st-play', go: () => openPlayer(f.username) });
    else if (f.online && !old.online && old.status === 'accepted') popup({ icon: avatarHtml(f), title: f.username, text: tr('está en línea'), cls: 'st-on', sound: 'friend', go: () => openPlayer(f.username) });
  });
}
async function loadUnread() {
  let u;
  try { u = await invoke('unread_dms') || {}; } catch { return; }
  const next = {};
  (u.senders || []).forEach((s) => {
    if (s.id === chatWith && chatVisible()) { invoke('dm_mark_read', { with: s.id }).catch(() => {}); return; }
    next[s.id] = s.n;
    if (friendsReady && s.n > (unread[s.id] || 0)) popup({ icon: avatarHtml(friends.find((f) => f.other_id === s.id) || s), title: trf('{u} te ha escrito', { u: s.username }), text: trf('{n} mensaje(s) sin leer', { n: s.n }), sound: 'msg', go: () => openDm(s.id, s.username) });
  });
  unread = next;
  notif.dms = (u.senders || []).filter((s) => next[s.id]);
  notif.dmTotal = notif.dms.reduce((a, s) => a + s.n, 0);
  renderFriends(); renderChatTabs(); renderBell();
}

function friendRow(f) {
  const pend = f.status !== 'accepted', n = unread[f.other_id];
  const sub = pend ? tr(f.incoming ? 'Quiere ser tu amigo' : 'Solicitud enviada') : stateText(f);
  const btns = pend
    ? (f.incoming ? `<button class="fr-b yes" data-yes="${f.friendship_id}" title="${tr('Aceptar')}" aria-label="${tr('Aceptar')}">✓</button>` : '') + `<button class="fr-b no" data-no="${f.friendship_id}" title="${tr(f.incoming ? 'Rechazar' : 'Cancelar solicitud')}" aria-label="${tr(f.incoming ? 'Rechazar' : 'Cancelar solicitud')}">×</button>`
    : (n ? `<span class="fr-n">${n > 9 ? '9+' : n}</span>` : '') + `<button class="fr-b" data-prof="${esc(f.username)}" title="${tr('Ver perfil')}" aria-label="${tr('Ver perfil')}"><svg viewBox="0 0 16 16"><circle cx="8" cy="5.5" r="2.6"/><path d="M3 13.5c0-2.6 2.2-4.2 5-4.2s5 1.6 5 4.2"/></svg></button>`;
  return `<div class="fr ${pend ? 'st-off' : stateCls(f)}" data-fr="${f.friendship_id}">
    <button class="fr-main" data-${pend ? 'prof' : 'chat'}="${esc(pend ? f.username : f.other_id)}">${avatarHtml(f)}<span class="fr-t">${colorSpan('fr-name', f.username, f.color)}<span class="fr-sub">${esc(sub)}</span></span></button>${btns}</div>`;
}
let found = [];
function renderFriends() {
  const acc = friends.filter((f) => f.status === 'accepted'), on = acc.filter((f) => f.online || f.playing).length;
  $('frCount').textContent = on ? trf('{n} en línea', { n: on }) : tr('Nadie en línea');
  $('frBtn').classList.toggle('has-on', on > 0);
  const alerts = notif.friendReqs + notif.dmTotal;
  $('frAlert').textContent = alerts > 9 ? '9+' : alerts || '';
  $('frAlert').classList.toggle('hidden', !alerts);
  const q = $('frSearch').value.trim(), match = (f) => !q || f.username.toLowerCase().includes(q.toLowerCase());
  const group = (title, list, always) => (list.length || always ? `<div class="fr-g">${tr(title)}<span>${list.length}</span></div>${list.map(friendRow).join('')}` : '');
  let html = group('Solicitudes', friends.filter((f) => f.status === 'pending' && f.incoming && match(f)))
    + group('Jugando', acc.filter((f) => f.playing && match(f))) + group('En línea', acc.filter((f) => f.online && !f.playing && match(f)))
    + group('Desconectados', acc.filter((f) => !f.online && !f.playing && match(f))) + group('Enviadas', friends.filter((f) => f.status === 'pending' && !f.incoming && match(f)));
  if (q.length >= 2) {
    const others = found.filter((p) => !friends.some((f) => same(f.username, p.username)));
    if (others.length) html += `<div class="fr-g">${tr('Jugadores')}<span>${others.length}</span></div>` + others.map((p) => `<div class="fr st-off"><button class="fr-main" data-prof="${esc(p.username)}">${avatarHtml(p)}<span class="fr-t">${colorSpan('fr-name', p.username, p.color)}</span></button><button class="fr-b yes" data-add="${esc(p.username)}" title="${tr('Añadir amigo')}" aria-label="${tr('Añadir amigo')}">+</button></div>`).join('');
    // Los perfiles privados no salen al buscar, pero sí se les puede añadir por su nombre exacto.
    if (![...friends, ...found].some((p) => same(p.username, q)) && !same(q, me)) html += `<button class="fr-send" data-add="${esc(q)}">${trf('Enviar solicitud a "{u}"', { u: esc(q) })}</button>`;
  } else if (!friends.length) html = `<div class="fr-empty"><b>${tr('Aún no tienes amigos.')}</b><br>${tr('Busca a alguien por su nombre arriba, o mira quién está en Comunidad.')}</div>`;
  setHtml($('frList'), html);
}
let searchTimer = null;
$('frSearch').addEventListener('input', () => {
  clearTimeout(searchTimer); found = found.filter((p) => p.username.toLowerCase().startsWith($('frSearch').value.trim().toLowerCase()));
  renderFriends();
  const q = $('frSearch').value.trim();
  if (q.length >= 2) searchTimer = setTimeout(async () => {
    try { const r = await social('search_players', { p_q: q }); if ($('frSearch').value.trim() === q) { found = r || []; renderFriends(); } } catch { /* se puede añadir por nombre */ }
  }, 300);
});
function openFriends(on) {
  const open = on === undefined ? $('friendsPanel').classList.contains('hidden') : on;
  $('friendsPanel').classList.toggle('hidden', !open);
  $('shell').classList.toggle('with-friends', open);
  $('frBtn').classList.toggle('on', open);
  localStorage.setItem('friendsOpen', open ? '1' : '0');
  if (open) loadFriends();
}
$('frBtn').addEventListener('click', () => openFriends());
$('frClose').addEventListener('click', () => openFriends(false));

async function addFriend(username) {
  try {
    const r = await invoke('friend_request', { username });
    if (typeof r === 'string' && r !== 'ok') return toast(tr(r), 'err');
    toast(trf('Solicitud enviada a {u}', { u: username }), 'ok');
    $('frSearch').value = ''; found = [];
  } catch (err) { toast(errMsg(err), 'err'); }
  await loadFriends(); refreshPlayer();
}
async function respond(id, accept) {
  try { await invoke('friend_respond', { id: Number(id), accept }); if (accept) toast(tr('Ahora sois amigos'), 'ok'); } catch (err) { toast(errMsg(err), 'err'); }
  await loadFriends(); refreshPlayer();
}
function removeFriend(f) { if (confirm(trf('¿Quitar a {u} de tus amigos?', { u: f.username }))) respond(f.friendship_id, false); }

$('frList').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  const d = b.dataset;
  if (d.yes) respond(d.yes, true);
  else if (d.no) respond(d.no, false);
  else if (d.add) addFriend(d.add);
  else if (d.prof) openPlayer(d.prof);
  else if (d.chat) { const f = friends.find((x) => x.other_id === d.chat); if (f) openDm(f.other_id, f.username); }
});
// Clic derecho sobre un amigo: menú rápido.
$('frList').addEventListener('contextmenu', (e) => {
  const row = e.target.closest('[data-fr]'); if (!row) return;
  const f = friends.find((x) => String(x.friendship_id) === row.dataset.fr); if (!f || f.status !== 'accepted') return;
  const m = $('frMenu');
  m.innerHTML = `<button data-a="chat">${tr('Enviar mensaje')}</button><button data-a="prof">${tr('Ver perfil')}</button><button class="danger" data-a="del">${tr('Quitar amigo')}</button>`;
  m.classList.remove('hidden');
  m.style.left = Math.min(e.clientX, innerWidth - 200) + 'px'; m.style.top = Math.min(e.clientY, innerHeight - 130) + 'px';
  m.onclick = (ev) => { const a = ev.target.dataset.a; m.classList.add('hidden'); if (a === 'chat') openDm(f.other_id, f.username); if (a === 'prof') openPlayer(f.username); if (a === 'del') removeFriend(f); };
});
document.addEventListener('click', (e) => { if (!e.target.closest('#frMenu')) $('frMenu').classList.add('hidden'); });

// ======================= CHAT PRIVADO =======================
const chatVisible = () => !$('chatPop').classList.contains('hidden') && !document.hidden;
function openDm(id, name) {
  if (!chats.some((c) => c.id === id)) { chats.push({ id, name }); if (chats.length > 5) chats.shift(); }
  if (chatWith !== id) {
    // Cada chat guarda su propio borrador: nunca pasa al de otra persona.
    const old = chats.find((c) => c.id === chatWith); if (old) old.draft = $('dmInput').value;
    $('dmInput').value = chats.find((c) => c.id === id).draft || '';
  }
  chatWith = id; delete unread[id];
  $('chatPop').classList.remove('hidden');
  setHtml($('dmBox'), '');
  renderChatTabs(); renderFriends(); loadDm(true);
  invoke('dm_mark_read', { with: id }).then(loadUnread).catch(() => {});
  clearInterval(chatTimer); chatTimer = setInterval(() => { if (chatVisible()) loadDm(); }, 3000);
  $('dmInput').focus();
}
function closeChat(id) {
  chats = id ? chats.filter((c) => c.id !== id) : [];
  if (!chats.length) { chatWith = null; $('dmInput').value = ''; clearInterval(chatTimer); $('chatPop').classList.add('hidden'); return; }
  if (chatWith === id) openDm(chats[chats.length - 1].id, chats[chats.length - 1].name); else renderChatTabs();
}
function renderChatTabs() {
  setHtml($('chatTabs'), chats.map((c) => {
    const f = friends.find((x) => x.other_id === c.id) || { username: c.name };
    return `<div class="ct${c.id === chatWith ? ' on' : ''} ${stateCls(f)}"><button class="ct-main" data-tab="${esc(c.id)}">${avatarHtml(f, 'xs')}<span>${esc(c.name)}</span>${unread[c.id] ? '<i class="ct-dot"></i>' : ''}</button><button class="ct-x" data-close="${esc(c.id)}" title="${tr('Cerrar chat')}" aria-label="${tr('Cerrar chat')}">×</button></div>`;
  }).join(''));
  const f = friends.find((x) => x.other_id === chatWith);
  $('chatState').textContent = f ? stateText(f) : '';
}
$('chatTabs').addEventListener('click', (e) => {
  const x = e.target.closest('[data-close]'), t = e.target.closest('[data-tab]');
  if (x) return closeChat(x.dataset.close);
  if (t) { const c = chats.find((k) => k.id === t.dataset.tab); if (c) openDm(c.id, c.name); }
});
$('btnChatClose').addEventListener('click', () => closeChat());
$('btnChatProfile').addEventListener('click', () => { const c = chats.find((k) => k.id === chatWith); if (c) openPlayer(c.name); });
async function loadDm(jump) {
  const id = chatWith; if (!id) return;
  try {
    const rows = await invoke('dm_history', { with: id }) || [];
    if (id !== chatWith) return; // se ha cambiado de pestaña mientras cargaba
    const c = chats.find((k) => k.id === id);
    drawMessages($('dmBox'), rows.slice().reverse(), { empty: trf('Di hola a {u}.', { u: c ? c.name : '' }), jump });
  } catch (err) { if (id === chatWith) setHtml($('dmBox'), `<span class="muted">${esc(errMsg(err))}</span>`); }
}
$('dmForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const body = $('dmInput').value.trim(), to = chatWith; if (!to || !body) return;
  $('dmInput').value = '';
  try { await invoke('dm_send', { to, body }); await loadDm(true); }
  catch (err) { // no se pierde lo escrito
    toast(errMsg(err), 'err');
    const c = chats.find((k) => k.id === to);
    if (chatWith === to) { if (!$('dmInput').value) $('dmInput').value = body; } else if (c && !c.draft) c.draft = body;
  }
});

/** Pinta una conversación agrupando los mensajes seguidos de la misma persona. */
function drawMessages(box, rows, { global = false, empty = '', jump = false } = {}) {
  const atBottom = jump || box.scrollHeight - box.scrollTop - box.clientHeight < 70;
  const mod = global && (isOwner() || perms.can_moderate);
  let prev = null, day = '';
  const html = rows.map((m) => {
    const d = new Date(m.created_at), ok = !isNaN(d.getTime()), dKey = ok ? d.toDateString() : '';
    const head = dKey && dKey !== day ? `<div class="m-day">${dKey === new Date().toDateString() ? tr('Hoy') : esc(fmtDate(d))}</div>` : '';
    const who = global ? m.username : String(m.mine), first = !!head || !prev || prev.who !== who || d - prev.d > 300000;
    day = dKey || day; prev = { who, d };
    const time = ok ? d.toLocaleTimeString(dLocale(), { hour: '2-digit', minute: '2-digit' }) : '';
    const body = m.deleted ? `<i>${tr('mensaje borrado')}</i>` : esc(m.body);
    const tools = mod && !m.deleted ? `<span class="msg-mod"><button data-delmsg="${m.id}" title="${tr('Borrar')}">×</button><button data-ban="${esc(m.username)}" title="${tr('Silenciar 10 min')}">🔇</button></span>` : '';
    if (!global) return `${head}<div class="m${m.mine ? ' mine' : ''}${first ? ' first' : ''}" title="${time}"><span class="m-b">${body}</span>${first ? `<time>${time}</time>` : ''}</div>`;
    return first
      ? `${head}<div class="g first"><button class="g-av" data-prof="${esc(m.username)}">${avatarHtml(m)}</button><div class="g-c"><button class="g-who" data-prof="${esc(m.username)}">${colorSpan('', m.username || tr('Jugador'), m.color)}</button><time>${time}</time><div class="g-b${m.deleted ? ' muted' : ''}">${body}${tools}</div></div></div>`
      : `<div class="g" title="${time}"><div class="g-c"><div class="g-b${m.deleted ? ' muted' : ''}">${body}${tools}</div></div></div>`;
  }).join('') || `<div class="m-empty">${esc(empty)}</div>`;
  setHtml(box, html);
  if (atBottom) box.scrollTop = box.scrollHeight;
}

// ======================= PERFIL DE JUGADOR =======================
// Nivel: crece con las horas jugadas y los logros; cada nivel cuesta más que el anterior.
function levelOf(p) {
  const xp = (p.total_seconds || 0) / 36 + (p.achievements || []).length * 150;
  const n = Math.floor(Math.sqrt(xp / 100)) + 1, from = (n - 1) ** 2 * 100, to = n ** 2 * 100;
  return { n, pct: Math.round((xp - from) / (to - from) * 100) };
}
async function openPlayer(name) {
  if (!name) return;
  switchView('player');
  if (!player || !same(player.username, name)) { player = null; setHtml($('playerView'), `<div class="pl-wait"><div class="emblem"></div></div>`); }
  await fetchPlayer(name);
}
async function fetchPlayer(name) {
  try {
    const p = await social('player_profile', { p_username: name });
    if (!viewOpen('player')) return;
    if (p.missing) { player = null; setHtml($('playerView'), `<div class="pl-msg">${tr('No se encuentra a ese jugador.')}</div>`); return; }
    player = p;
    if (p.relation === 'me') { mine = p; loadStats(); }
    renderPlayer();
  } catch (err) {
    if (!viewOpen('player')) return;
    if (same(name, me)) switchView('profile'); // sin perfil online: la ficha local de siempre
    else setHtml($('playerView'), `<div class="pl-msg">${esc(errMsg(err))}</div>`);
  }
}
const viewOpen = (v) => !document.querySelector(`.view[data-view="${v}"]`).classList.contains('hidden');
function refreshPlayer() { if (player && viewOpen('player')) fetchPlayer(player.username); }

function renderPlayer() {
  const p = player; if (!p) return;
  const isMe = p.relation === 'me', local = isMe && !p.avatar && hasAvatar;
  const favs = (p.games || []).map((g) => g.game);
  const art = gameOf(p.fav_game) || gameOf(favs[0]) || gameOf('eclipse') || games[0];
  const b = (a, t, c) => `<button class="btn ${c}" data-p="${a}">${tr(t)}</button>`;
  const btns = isMe ? b('edit', 'Editar perfil', 'gold')
    : { friend: b('chat', 'Enviar mensaje', 'gold') + b('del', 'Quitar amigo', 'ghost'), in: b('yes', 'Aceptar solicitud', 'gold') + b('no', 'Rechazar', 'ghost'), out: b('no', 'Cancelar solicitud', 'ghost'), none: b('add', 'Añadir amigo', 'gold') }[p.relation] || '';
  const lv = levelOf(p), have = new Set(p.achievements || []);
  const top = `<div class="pl-hero"><div class="hero-art">${art ? artOf(art, 'hero') : ''}</div>
    <div class="pl-top"><div class="pl-av ${p.visible ? stateCls(p) : 'st-off'}">${avatarHtml(p, 'xl')}</div>
      <div class="pl-id"><h2>${colorSpan('', p.username, p.color)}</h2>
        ${p.visible ? `<div class="pl-state ${stateCls(p)}">${esc(stateText(p))}</div>` : ''}
        ${p.bio ? `<p class="pl-bio">${esc(p.bio)}</p>` : ''}</div>
      ${p.visible ? `<div class="pl-lv"><span>${trf('Nivel {n}', { n: `<b>${lv.n}</b>` })}</span><div class="pbar"><div class="pfill" style="width:${lv.pct}%"></div></div></div>` : ''}
      <div class="pl-btns">${btns}</div></div></div>`;
  if (!p.visible) { setHtml($('playerView'), top + `<div class="pl-msg"><b>${tr('Este perfil es privado.')}</b><br>${tr('Solo sus amigos pueden ver a qué juega.')}</div>`); scene.game(art); return; }
  const gamesHtml = (p.games || []).filter((x) => x.seconds && gameOf(x.game)).map((x) => {
    const g = gameOf(x.game);
    return `<button class="pl-game" data-game="${esc(g.slug)}"><span class="pl-cover">${artOf(g, 'cover')}</span><span><b>${esc(g.title)}</b><span class="muted">${fmtPlaytime(x.seconds)} ${tr('en total')}</span>${x.last_played ? `<span class="muted">${trf('Última partida: {d}', { d: fmtAgo(new Date(x.last_played).getTime() / 1000) })}</span>` : ''}</span></button>`;
  }).join('') || `<p class="muted">${tr('Todavía no ha jugado a nada.')}</p>`;
  const achHtml = ACHS.map((a) => { const t = ACH_TEXT[a.code]; return `<span class="pl-ach${have.has(a.code) ? ' on' : ''}" title="${esc(tr(t.t))} — ${esc(tr(t.d))}">${a.icon}</span>`; }).join('');
  const frHtml = (p.friends || []).map((f) => `<button data-prof="${esc(f.username)}">${avatarHtml(f)}<span>${esc(f.username)}</span></button>`).join('') || `<p class="muted">${tr('Todavía no hay amigos que mostrar.')}</p>`;
  const mod = !isMe && (isOwner() || perms.can_moderate) ? `<button class="link danger" data-p="mod">${tr('Moderar: limpiar perfil')}</button>` : '';
  setHtml($('playerView'), top + (local ? `<div class="update-note pl-note"><span class="un-text">${tr('Tu foto solo se ve en este equipo.')}</span><button class="un-btn" data-p="pub">${tr('Mostrarla a los demás')}</button></div>` : '')
    + `<div class="pl-cols"><div class="pl-main"><h3>${tr('Actividad')}</h3>${gamesHtml}</div>
      <aside class="pl-side"><div class="pl-nums"><div><b>${fmtPlaytime(p.total_seconds)}</b><span>${tr('Horas jugadas')}</span></div><div><b>${p.times_played}</b><span>${tr('Partidas')}</span></div></div>
        <h3>${tr('Logros')} <span class="muted">${ACHS.filter((a) => have.has(a.code)).length}/${ACHS.length}</span></h3><div class="pl-achs">${achHtml}</div>
        <h3>${tr('Amigos')} <span class="muted">${(p.friends || []).length}</span></h3><div class="pl-friends">${frHtml}</div>
        ${p.since ? `<p class="muted">${trf('Miembro desde {d}', { d: fmtDate(p.since) })}</p>` : ''}${mod}</aside></div>`);
  scene.game(art);
}
$('playerView').addEventListener('click', async (e) => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.prof) return openPlayer(b.dataset.prof);
  if (b.dataset.game) return openGame(b.dataset.game);
  const p = player; if (!p) return;
  switch (b.dataset.p) {
    case 'edit': return switchView('profile');
    case 'chat': return openDm(p.id, p.username);
    case 'add': return addFriend(p.username);
    case 'yes': return respond(p.friendship_id, true);
    case 'no': return respond(p.friendship_id, false);
    case 'del': return removeFriend(p);
    case 'pub': return publishAvatar(await invoke('get_avatar')).then(refreshPlayer);
    case 'mod':
      if (!confirm(trf('¿Quitar la foto y la descripción de {u}?', { u: p.username }))) return;
      try { await social('mod_clear_profile', { p_username: p.username }); toast(tr('Perfil limpiado'), 'ok'); } catch (err) { toast(errMsg(err), 'err'); }
      return refreshPlayer();
  }
});

// ======================= MI PERFIL =======================
/** Reduce la foto a 256×256 y la publica. */
async function publishAvatar(dataUrl) {
  if (!dataUrl) return;
  try {
    const img = new Image(); img.src = dataUrl; await img.decode();
    const c = document.createElement('canvas'); c.width = c.height = 256;
    const s = Math.min(img.naturalWidth, img.naturalHeight);
    c.getContext('2d').drawImage(img, (img.naturalWidth - s) / 2, (img.naturalHeight - s) / 2, s, s, 0, 0, 256, 256);
    const url = await invoke('publish_avatar', { data: c.toDataURL('image/webp', 0.88) });
    if (mine) mine.avatar = url;
  } catch (err) { toast(errMsg(err), 'err'); }
}
async function loadMine() {
  try { mine = await social('player_profile', { p_username: me }); } catch { return; }
  if (!mine) return;
  // La privacidad se guarda también en la cuenta para que se respete en el perfil.
  if (mine.is_public !== isPublicProfile()) social('save_profile', { p: { is_public: isPublicProfile() } }).catch(() => {});
  if (mine.avatar && !hasAvatar) { applyAvatar(mine.avatar); applyCosmetics(); }
}
function fillMyProfile() {
  setHtml($('mpGame'), `<option value="">${tr('El más reciente')}</option>` + games.filter((g) => g.status !== 'hidden').map((g) => `<option value="${esc(g.slug)}">${esc(g.title)}</option>`).join(''));
  $('mpBio').value = (mine && mine.bio) || ''; $('mpGame').value = (mine && mine.fav_game) || '';
}
$('btnMpSave').addEventListener('click', async () => {
  setStatus($('mpStatus'), 'busy', tr('Guardando…'));
  const p = { bio: $('mpBio').value.trim(), fav_game: $('mpGame').value };
  try { await social('save_profile', { p }); mine = { ...(mine || {}), ...p }; setStatus($('mpStatus'), '', ''); toast(tr('Perfil guardado'), 'ok'); openPlayer(me); }
  catch (err) { setStatus($('mpStatus'), 'err', errMsg(err)); }
});
/** Junta las horas de este equipo con las guardadas en la cuenta. */
async function syncPlays() {
  if (!Object.keys(plays).length) return;
  try {
    const server = await social('sync_game_time', { p: plays });
    for (const g in server) { const l = plays[g] || { seconds: 0, launches: 0, last_played: 0 }; plays[g] = { ...l, seconds: Math.max(l.seconds, server[g].seconds), last_played: Math.max(l.last_played, server[g].last_played) }; }
    renderAll(); renderMyGames();
  } catch { /* sin sesión recordada: solo las de este equipo */ }
}

// ======================= COMUNIDAD =======================
async function loadOnlineList() {
  const box = $('onlineList');
  let items;
  try { items = await social('online_players'); } catch {
    try { items = ((isStaff() ? await invoke('online_list_admin') : await invoke('online_list')) || []).map((r) => (typeof r === 'string' ? { name: r } : r)).map((r) => (r.name === 'Jugador anónimo' ? { ...r, name: null } : r)); }
    catch { setHtml(box, `<span class="muted">${tr('No se pudo cargar la lista.')}</span>`); return; }
  }
  $('comCount').textContent = (items || []).length;
  setHtml(box, (items || []).map((p) => {
    const x = { ...p, username: p.name || tr('Jugador anónimo'), online: true };
    return `<button class="on-card ${stateCls(x)}"${p.name ? ` data-prof="${esc(p.name)}"` : ' disabled'}>${avatarHtml(p.name ? x : { username: '?' })}<span class="fr-t">${colorSpan('fr-name', x.username, p.color)}<span class="fr-sub">${esc(stateText(x))}${p.hidden && p.name ? ' · ' + tr('oculto') : ''}</span></span></button>`;
  }).join('') || `<span class="muted">${tr('No hay nadie conectado ahora mismo.')}</span>`);
}
async function loadChat(jump) {
  let rows;
  try { rows = await social('community_feed'); } catch {
    try { rows = await invoke('community_history'); } catch (err) { setHtml($('chatBox'), `<span class="muted">${esc(errMsg(err))}</span>`); return; }
  }
  drawMessages($('chatBox'), (rows || []).slice().reverse(), { global: true, empty: tr('Sé el primero en escribir.'), jump: jump === true });
}
['onlineList', 'chatBox'].forEach((id) => $(id).addEventListener('click', (e) => { const b = e.target.closest('[data-prof]'); if (b) openPlayer(b.dataset.prof); }));

// ======================= ARRANQUE Y CIERRE =======================
function startSocial() {
  stopSocial();
  loadFriends().then(loadUnread); loadMine();
  friendsTimer = setInterval(async () => { await loadFriends(); await loadUnread(); if (viewOpen('player')) refreshPlayer(); }, 15000);
  openFriends(localStorage.getItem('friendsOpen') === '1');
}
function stopSocial() {
  clearInterval(friendsTimer); closeChat();
  friends = []; friendsReady = false; unread = {}; player = null; mine = null; found = [];
  $('pops').innerHTML = ''; setHtml($('frList'), '');
}

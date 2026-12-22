'use strict';
// STUDIO ECLIPSE — amigos, chat privado en ventana flotante y perfiles de jugador.

let friends = [];       // amigos y solicitudes
let friendsReady = false; // true tras la primera carga (evita avisar de todos al entrar)
let unread = {};        // id de amigo -> mensajes sin leer
let chats = [];         // pestañas de chat abiertas: { id, name }
let chatWith = null;    // id del chat activo
let player = null;      // perfil que se está viendo
let mine = null;        // mi perfil online
let groups = [];        // mis grupos, con sus miembros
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
  'Grupos': 'Groups', 'Crear grupo': 'Create group', 'Nombre del grupo': 'Group name', '¿A quién añades?': 'Who do you want to add?', 'Crear': 'Create', 'Añade primero a algún amigo.': 'Add a friend first.', '{n} personas': '{n} people', '{n} en línea ahora': '{n} online now',
  'Miembros': 'Members', 'Añadir amigos': 'Add friends', 'Añadir': 'Add', 'Sacar del grupo': 'Remove from group', 'Salir del grupo': 'Leave group', '¿Salir de {g}?': 'Leave {g}?', '¿Sacar a {u} del grupo?': 'Remove {u} from the group?', 'Creador': 'Creator', 'Opciones': 'Options', 'Invitar': 'Invite', 'Todos tus amigos ya están en el grupo.': 'All your friends are already in the group.', 'Grupo creado': 'Group created',
  'Invitar a jugar': 'Invite to play', '¿A qué juego?': 'Which game?', 'Invitación enviada': 'Invitation sent', '{u} te invita a jugar': '{u} invites you to play', 'Te invita a jugar': 'Invites you to play', 'Has invitado a jugar': 'You sent an invitation', 'JUGAR': 'PLAY', 'Ver juego': 'View game', 'No hay ningún juego disponible.': 'There are no games available.', '{n} de los juegos': '{n} from games',
});

const social = (name, args = {}) => invoke('social', { name, args });
const same = (a, b) => String(a || '').toLowerCase() === String(b || '').toLowerCase();
function avatarHtml(p, cls = '') {
  const frame = String(p.frame || '').replace(/[^a-z]/g, '');
  return `<span class="avatar ${cls}${frame ? ' frame-' + frame : ''}">${esc((p.username || p.name || '?').charAt(0).toUpperCase())}${p.avatar ? `<img class="av-img" src="${esc(p.avatar)}" alt="" loading="lazy">` : ''}</span>`;
}
const stateCls = (p) => (p.playing ? 'st-play' : p.online ? (p.mode === 'dnd' ? 'st-dnd' : p.mode === 'away' ? 'st-away' : 'st-on') : 'st-off');
function ago(iso) {
  const m = Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  return m < 60 ? m + ' min' : m < 1440 ? Math.round(m / 60) + ' h' : Math.round(m / 1440) + ' d';
}
function stateText(p) {
  if (p.playing && p.activity) return `${p.game}: ${p.activity}`;
  if (p.playing) return p.game ? trf('Jugando a {g}', { g: p.game }) : tr('Jugando ahora');
  if (p.online) return tr(p.mode === 'dnd' ? 'No molestar' : p.mode === 'away' ? 'Ausente' : 'En línea');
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
  try { groups = await social('groups_list') || []; } catch { groups = []; }
  if (friendsReady) announce(before);
  friendsReady = true;
  notif.friendReqs = friends.filter((f) => f.incoming && f.status === 'pending').length;
  checkAchs();
  renderFriends(); renderChatTabs(); renderBell();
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
  let list;
  try { const r = await social('inbox'); readInbox(r); list = [...r.dms, ...r.groups.map((g) => ({ ...g, group: true }))]; }
  catch { try { list = ((await invoke('unread_dms')) || {}).senders || []; } catch { return; } }
  const next = {};
  list = list.filter((s) => {
    const id = s.group ? 'g' + s.id : s.id;
    if (id === chatWith && chatVisible()) { if (!s.group) invoke('dm_mark_read', { with: id }).catch(() => {}); return false; }
    next[id] = s.n;
    if (friendsReady && s.n > (unread[id] || 0)) {
      const open = () => openDm(id, s.username), icon = s.group ? ico('users') : avatarHtml(friends.find((f) => f.other_id === id) || s);
      if (s.invite) popup({ icon, title: trf('{u} te invita a jugar', { u: s.username }), text: gameTitle(s.invite), cls: 'st-play', sound: 'friend', go: open });
      else popup({ icon, title: trf('{u} te ha escrito', { u: s.username }), text: trf('{n} mensaje(s) sin leer', { n: s.n }), sound: 'msg', go: open });
    }
    return true;
  });
  unread = next;
  notif.dms = list;
  notif.dmTotal = list.reduce((a, s) => a + s.n, 0);
  renderFriends(); renderChatTabs(); renderBell();
}

function friendRow(f) {
  const pend = f.status !== 'accepted', n = unread[f.other_id];
  const sub = pend ? tr(f.incoming ? 'Quiere ser tu amigo' : 'Solicitud enviada') : f.online && !f.playing && f.status_text ? f.status_text : stateText(f);
  const btns = pend
    ? (f.incoming ? `<button class="fr-b yes" data-yes="${f.friendship_id}" title="${tr('Aceptar')}" aria-label="${tr('Aceptar')}">✓</button>` : '') + `<button class="fr-b no" data-no="${f.friendship_id}" title="${tr(f.incoming ? 'Rechazar' : 'Cancelar solicitud')}" aria-label="${tr(f.incoming ? 'Rechazar' : 'Cancelar solicitud')}">×</button>`
    : (n ? `<span class="fr-n">${n > 9 ? '9+' : n}</span>` : '') + `<button class="fr-b" data-prof="${esc(f.username)}" title="${tr('Ver perfil')}" aria-label="${tr('Ver perfil')}"><svg viewBox="0 0 16 16"><circle cx="8" cy="5.5" r="2.6"/><path d="M3 13.5c0-2.6 2.2-4.2 5-4.2s5 1.6 5 4.2"/></svg></button>`;
  return `<div class="fr ${pend ? 'st-off' : stateCls(f)}" data-fr="${f.friendship_id}">${plateHtml(f.plate)}
    <button class="fr-main" data-${pend ? 'prof' : 'chat'}="${esc(pend ? f.username : f.other_id)}">${avatarHtml(f)}<span class="fr-t">${colorSpan('fr-name', f.username, f.color)}<span class="fr-sub">${esc(sub)}</span></span></button>${btns}</div>`;
}
function groupRow(g) {
  const on = g.members.filter((m) => m.online).length, n = unread['g' + g.id];
  return `<div class="fr ${g.members.some((m) => m.playing) ? 'st-play' : on > 1 ? 'st-on' : 'st-off'}"><button class="fr-main" data-group="${g.id}"><span class="gr-ico">${ico('users')}</span><span class="fr-t"><span class="fr-name">${esc(g.name)}</span><span class="fr-sub">${trf('{n} personas', { n: g.members.length })}${on ? ' · ' + trf('{n} en línea', { n: on }) : ''}</span></span></button>${n ? `<span class="fr-n">${n > 9 ? '9+' : n}</span>` : ''}</div>`;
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
    + (groups.length || acc.length ? `<div class="fr-g">${tr('Grupos')}<button data-newgroup title="${tr('Crear grupo')}" aria-label="${tr('Crear grupo')}">${ico('plus')}</button></div>${groups.filter((g) => !q || g.name.toLowerCase().includes(q.toLowerCase())).map(groupRow).join('')}` : '')
    + group('Jugando', acc.filter((f) => f.playing && match(f))) + group('En línea', acc.filter((f) => f.online && !f.playing && match(f)))
    + group('Desconectados', acc.filter((f) => !f.online && !f.playing && match(f))) + group('Enviadas', friends.filter((f) => f.status === 'pending' && !f.incoming && match(f)));
  if (q.length >= 2) {
    const others = found.filter((p) => !friends.some((f) => same(f.username, p.username)));
    if (others.length) html += `<div class="fr-g">${tr('Jugadores')}<span>${others.length}</span></div>` + others.map((p) => `<div class="fr st-off"><button class="fr-main" data-prof="${esc(p.username)}">${avatarHtml(p)}<span class="fr-t">${colorSpan('fr-name', p.username, p.color)}</span></button><button class="fr-b yes" data-add="${esc(p.username)}" title="${tr('Añadir amigo')}" aria-label="${tr('Añadir amigo')}">+</button></div>`).join('');
    // Los perfiles privados no salen al buscar, pero sí se les puede añadir por su nombre exacto.
    if (![...friends, ...found].some((p) => same(p.username, q)) && !same(q, me)) html += `<button class="fr-send" data-add="${esc(q)}">${trf('Enviar solicitud a "{u}"', { u: esc(q) })}</button>`;
  } else if (!friends.length) html = `<div class="fr-empty"><b>${tr('Aún no tienes amigos.')}</b><br>${tr('Busca a alguien por su nombre arriba, o mira quién está en Comunidad.')}</div>`;
  setHtml($('frList'), html); renderMeRow();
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
async function removeFriend(f) { if (await ask(trf('¿Quitar a {u} de tus amigos?', { u: f.username }), { ok: tr('Quitar amigo'), danger: true })) respond(f.friendship_id, false); }

$('frList').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  const d = b.dataset;
  if (d.yes) respond(d.yes, true);
  else if (d.no) respond(d.no, false);
  else if (d.add) addFriend(d.add);
  else if (d.prof) openPlayer(d.prof);
  else if ('newgroup' in d) newGroup();
  else if (d.group) { const g = groups.find((x) => String(x.id) === d.group); if (g) openDm('g' + g.id, g.name); }
  else if (d.chat) { const f = friends.find((x) => x.other_id === d.chat); if (f) openDm(f.other_id, f.username); }
});
// Clic derecho sobre un amigo: menú rápido.
$('frList').addEventListener('contextmenu', (e) => {
  const row = e.target.closest('[data-fr]'); if (!row) return;
  const f = friends.find((x) => String(x.friendship_id) === row.dataset.fr); if (!f || f.status !== 'accepted') return;
  const m = $('frMenu');
  m.innerHTML = `<button data-a="chat">${tr('Enviar mensaje')}</button><button data-a="inv">${tr('Invitar a jugar')}</button><button data-a="grp">${tr('Invitar a un grupo')}</button><button data-a="gift">${tr('Hacer un regalo')}</button><button data-a="prof">${tr('Ver perfil')}</button><button class="danger" data-a="del">${tr('Quitar amigo')}</button><button class="danger" data-a="blk">${tr('Bloquear')}</button>`;
  m.classList.remove('hidden');
  m.style.left = Math.min(e.clientX, innerWidth - 200) + 'px'; m.style.top = Math.min(e.clientY, innerHeight - 250) + 'px';
  m.onclick = (ev) => { const a = ev.target.dataset.a; m.classList.add('hidden'); if (a === 'chat') openDm(f.other_id, f.username); if (a === 'inv') invite(f.other_id); if (a === 'grp') inviteToGroup(f.other_id, f.username); if (a === 'prof') openPlayer(f.username); if (a === 'del') removeFriend(f); if (a === 'gift') giftTo(f.other_id, f.username); if (a === 'blk') blockUser(f.username, true); };
});
document.addEventListener('click', (e) => { if (!e.target.closest('#frMenu')) $('frMenu').classList.add('hidden'); });

// ======================= GRUPOS E INVITACIONES =======================
const pickList = (list) => `<div class="picks">${list.map((f) => `<label>${avatarHtml(f, 'sm')}<span>${esc(f.username)}</span><input type="checkbox" value="${esc(f.other_id)}"></label>`).join('')}</div>`;
const picked = () => [...$('sheet').querySelectorAll('.picks input:checked')].map((x) => x.value);
const accepted = () => friends.filter((f) => f.status === 'accepted');
function newGroup() {
  sheet({ title: tr('Crear grupo'), cls: 'narrow', body: `<label class="field"><span>${tr('Nombre del grupo')}</span><input id="grName" maxlength="40"></label><h4>${tr('¿A quién añades?')}</h4>${accepted().length ? pickList(accepted()) : `<p class="muted">${tr('Añade primero a algún amigo.')}</p>`}`, foot: `<span class="grow"></span><button class="btn gold" data-s="ok">${tr('Crear')}</button>` }, async (_, b) => {
    b.disabled = true;
    try { const name = $('grName').value.trim(), id = await social('group_create', { p_name: name, p_users: picked() }); closeSheet(); toast(tr('Grupo creado'), 'ok'); await loadFriends(); openDm('g' + id, name); }
    catch (err) { b.disabled = false; toast(errMsg(err), 'err'); }
  });
}
function groupOptions(g) {
  const out = accepted().filter((f) => !g.members.some((m) => m.id === f.other_id));
  sheet({ title: g.name, cls: 'narrow', body: `${g.mine ? `<div class="field-row top"><input id="grName" class="in" maxlength="40" value="${esc(g.name)}"><button class="btn ghost sm" data-s="name">${tr('Guardar')}</button></div>` : ''}
    <h4>${tr('Miembros')} · ${g.members.length}</h4><div class="mem">${g.members.map((m) => `<div class="${stateCls(m)}"><button class="fr-main" data-s="prof:${esc(m.username)}">${avatarHtml(m, 'sm')}<span class="fr-t"><b>${esc(m.username)}</b><span class="fr-sub">${m.online ? esc(stateText(m)) : ''}</span></span></button>${m.owner ? `<i class="tag2">${tr('Creador')}</i>` : g.mine ? `<button class="fr-b no" data-s="kick:${esc(m.id)}" title="${tr('Sacar del grupo')}" aria-label="${tr('Sacar del grupo')}">×</button>` : ''}</div>`).join('')}</div>
    <h4>${tr('Añadir amigos')}</h4>${out.length ? pickList(out) + `<button class="btn ghost sm" data-s="add">${tr('Añadir')}</button>` : `<p class="muted">${tr('Todos tus amigos ya están en el grupo.')}</p>`}`, foot: `<button class="link danger" data-s="leave">${tr('Salir del grupo')}</button>` }, async (a, b) => {
    const [act, arg] = a.split(':');
    if (act === 'prof') { closeSheet(); return openPlayer(arg); }
    try {
      if (act === 'leave') { if (!await ask(trf('¿Salir de {g}?', { g: g.name }), { danger: true, ok: tr('Salir del grupo') })) return; await social('group_leave', { p_group: g.id }); closeSheet(); closeChat('g' + g.id); return loadFriends(); }
      if (act === 'kick') { const m = g.members.find((x) => x.id === arg); if (!await ask(trf('¿Sacar a {u} del grupo?', { u: m.username }), { danger: true })) return; await social('group_leave', { p_group: g.id, p_user: arg }); }
      b.disabled = true;
      if (act === 'add') for (const u of picked()) await social('group_add', { p_group: g.id, p_user: u });
      if (act === 'name') { const name = $('grName').value.trim(); await social('group_rename', { p_group: g.id, p_name: name }); const c = chats.find((x) => x.id === 'g' + g.id); if (c) c.name = name; }
      await loadFriends(); const n = groups.find((x) => x.id === g.id); if (n) groupOptions(n); else closeSheet();
    } catch (err) { b.disabled = false; toast(errMsg(err), 'err'); }
  });
}
/** Invita a un amigo (id) o a un grupo ('g' + id). Si hay varios juegos, pregunta a cuál. */
function invite(to) {
  const live = games.filter((g) => g.status === 'live'), group = to[0] === 'g' ? Number(to.slice(1)) : null;
  const send = async (slug) => {
    try { await social('send_invite', { p_to: group ? null : to, p_group: group, p_game: slug }); closeSheet(); toast(tr('Invitación enviada'), 'ok'); if (chatWith === to) loadDm(true); }
    catch (err) { toast(errMsg(err), 'err'); }
  };
  if (!live.length) return toast(tr('No hay ningún juego disponible.'), 'err');
  if (live.length === 1) return send(live[0].slug);
  sheet({ title: tr('¿A qué juego?'), cls: 'narrow', body: `<div class="inv-g">${live.map((g) => `<button data-s="${esc(g.slug)}"><span class="pl-cover">${artOf(g, 'cover')}</span><b>${esc(g.title)}</b></button>`).join('')}</div>` }, send);
}
function acceptInvite(slug) {
  if (!gameOf(slug)) return;
  openGame(slug);
  if (catOf(slug).installed && !running.includes(slug) && installing !== slug) playGame(slug);
}

// ======================= CHAT PRIVADO =======================
const chatVisible = () => !$('chatPop').classList.contains('hidden') && !document.hidden;
function openDm(id, name) {
  if (!chats.some((c) => c.id === id)) { chats.push({ id, name }); if (chats.length > 5) chats.shift(); }
  if (chatWith !== id) {
    // Cada chat guarda su propio borrador: nunca pasa al de otra persona.
    const old = chats.find((c) => c.id === chatWith); if (old) old.draft = $('dmInput').value;
    setPic('dm', null); setCompose('dm', null); $('dmInput').value = chats.find((c) => c.id === id).draft || '';
  }
  chatWith = id; delete unread[id];
  $('chatPop').classList.remove('hidden');
  setHtml($('dmBox'), '');
  renderChatTabs(); renderFriends(); loadDm(true);
  if (id[0] !== 'g') invoke('dm_mark_read', { with: id }).then(loadUnread).catch(() => {});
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
    const f = friends.find((x) => x.other_id === c.id) || { username: c.name }, grp = c.id[0] === 'g';
    return `<div class="ct${c.id === chatWith ? ' on' : ''} ${stateCls(f)}"><button class="ct-main" data-tab="${esc(c.id)}">${grp ? ico('users') : avatarHtml(f, 'xs')}<span>${esc(c.name)}</span>${unread[c.id] ? '<i class="ct-dot"></i>' : ''}</button><button class="ct-x" data-close="${esc(c.id)}" title="${tr('Cerrar chat')}" aria-label="${tr('Cerrar chat')}">×</button></div>`;
  }).join(''));
  const f = friends.find((x) => x.other_id === chatWith), g = groups.find((x) => 'g' + x.id === chatWith);
  $('chatState').textContent = g ? trf('{n} personas', { n: g.members.length }) + ' · ' + trf('{n} en línea', { n: g.members.filter((m) => m.online).length }) : f ? stateText(f) : '';
  $('btnChatProfile').textContent = tr(g ? 'Opciones' : 'Ver perfil');
}
$('chatTabs').addEventListener('click', (e) => {
  const x = e.target.closest('[data-close]'), t = e.target.closest('[data-tab]');
  if (x) return closeChat(x.dataset.close);
  if (t) { const c = chats.find((k) => k.id === t.dataset.tab); if (c) openDm(c.id, c.name); }
});
$('btnChatClose').addEventListener('click', () => closeChat());
$('btnChatInvite').addEventListener('click', () => { if (chatWith) invite(chatWith); });
$('btnChatProfile').addEventListener('click', () => { const g = groups.find((x) => 'g' + x.id === chatWith); if (g) return groupOptions(g); const c = chats.find((k) => k.id === chatWith); if (c) openPlayer(c.name); });
let dmRows = [], dmBusy = false;
async function loadDm(jump) {
  const id = chatWith; if (!id) return;
  try {
    const grp = id[0] === 'g';
    const rows = (grp ? await social('group_feed', { p_group: Number(id.slice(1)) }) : await social('dm_feed', { p_with: id }).catch(() => invoke('dm_history', { with: id }))) || [];
    if (id !== chatWith) return; // se ha cambiado de pestaña mientras cargaba
    const c = chats.find((k) => k.id === id);
    dmRows = rows.slice().reverse();
    drawMessages($('dmBox'), dmRows, { global: grp, kind: grp ? 'group' : 'dm', empty: trf('Di hola a {u}.', { u: c ? c.name : '' }), jump });
  } catch (err) { if (id === chatWith) setHtml($('dmBox'), `<span class="muted">${esc(errMsg(err))}</span>`); }
}
$('dmForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const body = $('dmInput').value.trim(), to = chatWith; if (!to || dmBusy || (!body && !pics.dm)) return;
  const ed = compose.dm && compose.dm.edit;
  if (ed) { try { await social('msg_edit', { p_kind: to[0] === 'g' ? 'group' : 'dm', p_id: Number(ed), p_body: body }); setCompose('dm', null); loadDm(); } catch (err) { toast(errMsg(err), 'err'); } return; }
  if (pics.dm) {
    dmBusy = true;
    try { const image = await sentPic('dm'); await social('send_image', { p_to: to[0] === 'g' ? null : to, p_group: to[0] === 'g' ? Number(to.slice(1)) : null, p_body: body, p_image: image }); if (chatWith === to) { setPic('dm', null); $('dmInput').value = ''; await loadDm(true); } }
    catch (err) { toast(errMsg(err), 'err'); }
    dmBusy = false; return;
  }
  $('dmInput').value = '';
  try { await (to[0] === 'g' ? social('group_send', { p_group: Number(to.slice(1)), p_body: body }) : invoke('dm_send', { to, body })); await loadDm(true); }
  catch (err) { // no se pierde lo escrito
    toast(errMsg(err), 'err');
    const c = chats.find((k) => k.id === to);
    if (chatWith === to) { if (!$('dmInput').value) $('dmInput').value = body; } else if (c && !c.draft) c.draft = body;
  }
});

/** Pinta una conversación agrupando los mensajes seguidos de la misma persona. */
function drawMessages(box, rows, { global = false, tools = false, kind = 'dm', empty = '', jump = false, before = '', newFrom = 0 } = {}) {
  const atBottom = jump || box.scrollHeight - box.scrollTop - box.clientHeight < 70, mod = tools && canMod(), sql = kind !== 'chat' || !chatLegacy;
  const bin = mod && kind === 'chat' && showDel;
  rows = rows.filter((m) => !m.deleted || bin); // un mensaje borrado desaparece; el equipo puede pedir verlos
  let prev = null, day = '', cut = !newFrom;
  const act = (a, m, i, t) => `<button data-act="${a}" data-id="${m.id}" title="${tr(t)}" aria-label="${tr(t)}">${ico(i)}</button>`;
  const last = rows.filter((m) => m.mine).pop();
  const html = rows.map((m) => {
    const d = new Date(m.created_at), ok = !isNaN(d.getTime()), dKey = ok ? d.toDateString() : '';
    let head = dKey && dKey !== day ? `<div class="m-day">${dKey === new Date().toDateString() ? tr('Hoy') : esc(fmtDate(d))}</div>` : '';
    if (!cut && Number(m.id) > newFrom && !m.mine) { cut = true; head += `<div class="m-new"><span>${tr('Nuevos mensajes')}</span></div>`; }
    const who = global ? m.username : String(m.mine), first = !!head || !!m.reply || !prev || prev.who !== who || d - prev.d > 300000;
    day = dKey || day; prev = { who, d };
    const time = ok ? d.toLocaleTimeString(dLocale(), { hour: '2-digit', minute: '2-digit' }) : '';
    const inv = !m.deleted && m.invite && gameOf(m.invite), here = inv && catOf(m.invite).installed;
    const body = m.deleted ? `<span class="was">${okImg(m.image) ? `${ico('image')} ` : ''}${esc(m.body || '')}</span> <small class="ed">${m.by ? trf('Lo borró {u}', { u: esc(m.by) }) : tr('mensaje borrado')}</small>` : inv ? `<span class="inv"><span class="pop-cover">${artOf(inv, 'cover')}</span><span><small>${tr(m.mine ? 'Has invitado a jugar' : 'Te invita a jugar')}</small><b>${esc(inv.title)}</b>${m.mine ? '' : `<button class="btn gold sm" data-inv="${esc(m.invite)}">${tr(here ? 'JUGAR' : 'Ver juego')}</button>`}</span></span>` : `${m.image && okImg(m.image) ? `<button class="ci" data-img="${esc(m.image)}" aria-label="${tr('Ver en grande')}"><img src="${esc(m.image)}" alt="${tr('Imagen')}" loading="lazy"></button>` : ''}${fmtMsg(m.body)}${m.edited_at ? ` <small class="ed">(${tr('editado')})</small>` : ''}`;
    const groupBoss = kind === 'group' && (groups.find((g) => 'g' + g.id === chatWith) || {}).mine;
    const t = m.deleted ? (bin ? act('undel', m, 'reply', 'Recuperar') : '') : (tools && sql ? act('react', m, 'smile', 'Reaccionar') + act('reply', m, 'reply', 'Responder') : '') + (m.mine && sql && !inv && m.body && 'deleted' in m ? act('edit', m, 'pen', 'Editar') : '')
      + (mod && sql ? act('pin', m, 'pin', m.pinned ? 'Quitar de fijados' : 'Fijar') : '') + (tools && !m.mine ? act('rep', m, 'flag', 'Reportar') : '') + (mod && !m.mine ? act('mute', m, 'lock', 'Moderar') : '')
      + ((m.mine && sql && 'deleted' in m) || mod || groupBoss ? act('del', m, 'trash', 'Borrar') : '');
    const btns = t ? `<span class="m-act">${t}</span>` : '';
    if (!global) return `${head}<div class="m${m.mine ? ' mine' : ''}${first ? ' first' : ''}" data-mid="${m.id}" title="${time}"><span class="m-b${inv ? ' m-inv' : ''}${m.deleted ? ' gone' : ''}">${body}</span>${btns}${first ? `<time>${time}</time>` : ''}</div>${m === last && m.seen ? `<div class="m-seen">${tr('Visto')}</div>` : ''}`;
    const reacts = !m.deleted && m.reacts ? `<div class="rx">${m.reacts.map((r) => `<button class="${r.me ? 'on' : ''}" data-act="emo" data-id="${m.id}" data-x="${esc(r.e)}">${esc(r.e)} <b>${r.n}</b></button>`).join('')}</div>` : '';
    const quote = m.reply ? `<button class="qt" data-jump="${m.reply.id}">${ico('reply')}<b>${esc(m.reply.username)}</b> ${m.reply.body ? esc(plain(m.reply.body)) : `<i>${tr('mensaje no disponible')}</i>`}</button>` : '';
    const main = `<div class="g-b${m.deleted ? ' muted' : ''}${!m.deleted && jumbo(m.body) ? ' jumbo' : ''}">${m.pinned && !m.deleted ? `<span class="pd" title="${tr('Fijados')}">${ico('pin')}</span>` : ''}${body}</div>${reacts}`;
    return `${head}<div class="g${first ? ' first' : ''}${m.ping && !m.deleted ? ' ping' : ''}" data-mid="${m.id}" title="${first ? '' : time}">${first ? `<button class="g-av" data-card="${esc(m.username)}">${avatarHtml(m)}</button>` : ''}<div class="g-c">${quote}${first ? `<button class="g-who" data-card="${esc(m.username)}">${colorSpan('', m.username || tr('Jugador'), m.color)}</button>${topRole(m.username) ? roleChip(topRole(m.username)) : m.role ? `<i class="tag2">${m.role === 'owner' ? 'Owner' : tr('Equipo')}</i>` : ''}${m.title ? `<span class="ttl">${esc(titleText(m.title))}</span>` : ''}<time>${time}</time>` : ''}${main}</div>${btns}</div>`;
  }).join('') || `<div class="m-empty">${esc(empty)}</div>`;
  setHtml(box, before + html);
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
  navWho = name;
  switchView('player');
  if (!player || !same(player.username, name)) { player = null; wall = null; wallDraft = ''; setHtml($('playerView'), `<div class="pl-wait"><div class="emblem"></div></div>`); }
  await fetchPlayer(name);
}
async function fetchPlayer(name) {
  try {
    const p = same(name, me) ? await myProfile() : await social('player_profile', { p_username: name });
    if (!viewOpen('player')) return;
    if (!p) return switchView('profile');
    if (p.missing) { player = null; setHtml($('playerView'), `<div class="pl-msg">${tr('No se encuentra a ese jugador.')}</div>`); return; }
    player = p;
    if (p.relation === 'me') { mine = p; loadStats(); renderMeCard(); }
    renderPlayer(); loadWall(p.username);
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
  const btns = isMe ? b('edit', 'Editar perfil', 'gold') + b('ach', 'Logros', 'ghost')
    : { friend: b('chat', 'Enviar mensaje', 'gold') + b('inv', 'Invitar a jugar', 'ghost') + b('grp', 'Invitar a un grupo', 'ghost') + b('gift', 'Regalar', 'ghost'), in: b('yes', 'Aceptar solicitud', 'gold') + b('no', 'Rechazar', 'ghost'), out: b('no', 'Cancelar solicitud', 'ghost'), none: p.blocked ? b('unblk', 'Desbloquear', 'ghost') : b('add', 'Añadir amigo', 'gold') }[p.relation] || '';
  const lv = levelOf(p), have = new Set(p.achievements || []);
  const top = `${p.effect ? `<div class="pl-fx">${efxHtml(p.effect)}</div>` : ''}<div class="pl-hero"><div class="hero-art${p.banner ? ' bn-' + token(p.banner) : ''}">${art && !p.banner ? artOf(art, 'hero') : ''}</div>
    <div class="pl-top"><div class="pl-av ${p.visible ? stateCls(p) : 'st-off'}">${avatarHtml(p, 'xl')}</div>
      <div class="pl-id"><h2>${colorSpan('', p.username, p.color)}</h2>${p.title ? `<span class="ttl">${esc(titleText(p.title))}</span>` : ''}
        ${roleChips(p.username)}
        ${p.visible ? `<div class="pl-state ${stateCls(p)}">${esc(stateText(p))}</div>` : ''}
        ${p.status_text ? `<p class="uc-q">${esc(p.status_text)}</p>` : ''}${p.bio ? `<p class="pl-bio">${esc(p.bio)}</p>` : ''}</div>
      ${p.visible ? `<div class="pl-lv"><span>${trf('Nivel {n}', { n: `<b>${lv.n}</b>` })}</span><div class="pbar"><div class="pfill" style="width:${lv.pct}%"></div></div></div>` : ''}
      <div class="pl-btns">${btns}</div></div></div>`;
  if (!p.visible) { setHtml($('playerView'), top + `<div class="pl-msg"><b>${tr('Este perfil es privado.')}</b><br>${tr('Solo sus amigos pueden ver a qué juega.')}</div>`); scene.game(art); return; }
  const gamesHtml = (p.games || []).filter((x) => x.seconds && gameOf(x.game)).map((x) => {
    const g = gameOf(x.game);
    return `<button class="pl-game" data-game="${esc(g.slug)}"><span class="pl-cover">${artOf(g, 'cover')}</span><span><b>${esc(g.title)}</b><span class="muted">${fmtPlaytime(x.seconds)} ${tr('en total')}</span>${x.last_played ? `<span class="muted">${trf('Última partida: {d}', { d: fmtAgo(new Date(x.last_played).getTime() / 1000) })}</span>` : ''}</span></button>`;
  }).join('') || `<p class="muted">${tr('Todavía no ha jugado a nada.')}</p>`;
  const achHtml = ACHS.map((a) => `<span class="pl-ach${have.has(a.code) ? ' on' : ''}" title="${esc(tr(a.t))}: ${esc(tr(a.d))}">${ico(a.icon)}</span>`).join('');
  const frHtml = (p.friends || []).map((f) => `<button data-prof="${esc(f.username)}">${avatarHtml(f)}<span>${esc(f.username)}</span></button>`).join('') || `<p class="muted">${tr('Todavía no hay amigos que mostrar.')}</p>`;
  const mod = isMe ? '' : `<div class="pl-more">${p.relation === 'friend' ? `<button class="link danger" data-p="del">${tr('Quitar amigo')}</button>` : ''}<button class="link" data-p="rep">${tr('Reportar')}</button>${p.blocked ? '' : `<button class="link" data-p="blk">${tr('Bloquear')}</button>`}${canMod() ? `<button class="link" data-p="mode">${tr('Editar perfil')}</button>` : ''}${canMod() || canStats() ? `<button class="link" data-p="mod">${tr('Moderar')}</button>` : ''}</div>`;
  const typing = document.activeElement && document.activeElement.id === 'wallText';
  setHtml($('playerView'), top + (local ? `<div class="update-note pl-note"><span class="un-text">${tr('Tu foto solo se ve en este equipo.')}</span><button class="un-btn" data-p="pub">${tr('Mostrarla a los demás')}</button></div>` : '')
    + `<div class="pl-cols"><div class="pl-main">${showcaseHtml(p)}<h3>${tr('Actividad')}</h3>${gamesHtml}${profileShots(p)}${wallHtml(p)}</div>
      <aside class="pl-side"><div class="pl-nums"><div><b>${fmtPlaytime(p.total_seconds)}</b><span>${tr('Horas jugadas')}</span></div><div><b>${p.times_played}</b><span>${tr('Partidas')}</span></div></div>
        <h3>${tr('Logros')} <span class="muted">${ACHS.filter((a) => have.has(a.code)).length}/${ACHS.length}</span></h3><div class="pl-achs">${achHtml}</div>${p.game_achs ? `<p class="muted sm pad-t">${trf('{n} de los juegos', { n: `+${p.game_achs}` })}</p>` : ''}
        <h3>${tr('Amigos')} <span class="muted">${(p.friends || []).length}</span></h3><div class="pl-friends">${frHtml}</div>
        ${p.since ? `<p class="muted">${trf('Miembro desde {d}', { d: fmtDate(p.since) })}</p>` : ''}${mod}</aside></div>`);
  if ($('wallText') && $('wallText').value !== wallDraft) { $('wallText').value = wallDraft; if (typing) $('wallText').focus(); }
  scene.game(art);
}
$('playerView').addEventListener('click', async (e) => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.prof) return openPlayer(b.dataset.prof);
  if (b.dataset.pshot) return openPlayerShot(b.dataset.pshot);
  if (b.dataset.game) return openGame(b.dataset.game);
  const p = player; if (!p) return;
  switch (b.dataset.p) {
    case 'edit': return switchView('profile');
    case 'show': return editShowcase();
    case 'chat': return openDm(p.id, p.username);
    case 'inv': return invite(p.id);
    case 'grp': return inviteToGroup(p.id, p.username);
    case 'mode': return editPlayer(p.username);
    case 'rep': return reportPlayer(p.username);
    case 'ach': return switchView('achievements');
    case 'add': return addFriend(p.username);
    case 'yes': return respond(p.friendship_id, true);
    case 'no': return respond(p.friendship_id, false);
    case 'del': return removeFriend(p);
    case 'pub': return publishAvatar(await invoke('get_avatar')).then(refreshPlayer);
    case 'mod': return managePlayer(p.username);
    case 'gift': return giftTo(p.id, p.username);
    case 'blk': return blockUser(p.username, true);
    case 'unblk': return blockUser(p.username, false);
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
/** Mi ficha, buscada por mi cuenta. Si el nombre de este equipo no era el bueno, se corrige. */
async function myProfile() {
  let p;
  try { p = await invoke('my_profile'); }
  catch { p = await social('player_profile', { p_username: me }); } // sin el SQL nuevo, por nombre
  if (!p || p.relation !== 'me') return null; // es otra cuenta con el mismo nombre
  if (p.username !== me) { me = p.username; paintMyName(); pingPresence(); renderEconomy(); renderAll(); }
  return p;
}
async function loadMine() {
  try { mine = await myProfile(); } catch { return; }
  if (!mine) return;
  // La privacidad se guarda también en la cuenta para que se respete en el perfil.
  if (mine.is_public !== isPublicProfile()) social('save_profile', { p: { is_public: isPublicProfile() } }).catch(() => {});
  if (mine.avatar && !hasAvatar) applyAvatar(mine.avatar);
  applyCosmetics();
}
function fillMyProfile() {
  setHtml($('mpGame'), `<option value="">${tr('El más reciente')}</option>` + games.filter((g) => g.status !== 'hidden').map((g) => `<option value="${esc(g.slug)}">${esc(g.title)}</option>`).join(''));
  $('mpBio').value = (mine && mine.bio) || ''; $('mpGame').value = (mine && mine.fav_game) || '';
  renderMeCard();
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
    return `<button class="on-card ${stateCls(x)}"${p.name ? ` data-prof="${esc(p.name)}"` : ' disabled'}>${plateHtml(p.plate)}${avatarHtml(p.name ? x : { username: '?' })}<span class="fr-t">${colorSpan('fr-name', x.username, p.color)}<span class="fr-sub">${esc(p.status_text && !p.playing ? p.status_text : stateText(x))}${p.hidden && p.name ? ' · ' + tr('oculto') : ''}</span></span></button>`;
  }).join('') || `<span class="muted">${tr('No hay nadie conectado ahora mismo.')}</span>`);
}
$('onlineList').addEventListener('click', (e) => { const b = e.target.closest('[data-prof]'); if (b) openCard(b.dataset.prof, b); });

// ======================= ARRANQUE Y CIERRE =======================
function startSocial() {
  stopSocial();
  loadFriends().then(loadUnread); loadMine();
  friendsTimer = setInterval(async () => { await loadFriends(); await loadUnread(); if (viewOpen('player')) refreshPlayer(); }, 15000);
  openFriends(localStorage.getItem('friendsOpen') === '1');
}
function stopSocial() {
  clearInterval(friendsTimer); closeChat();
  channels = []; feed = { rows: [], pins: [], typing: [] }; older = []; online = []; compose.chat = compose.dm = null; mentionTop = null; pendingSheets = []; lastNotice = 0; wall = null; wallDraft = ''; giftFor = null; myMode = 'on'; myText = ''; notif.mentions = []; notif.wall = 0; $('chatInput').value = '';
  friends = []; groups = []; friendsReady = false; unread = {}; player = null; mine = null; found = [];
  $('pops').innerHTML = ''; setHtml($('frList'), '');
}

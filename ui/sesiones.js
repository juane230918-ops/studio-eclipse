'use strict';
// STUDIO ECLIPSE — cooperativo: crear una partida, unirse y ver las de los amigos.
// El launcher solo guarda la lista y abre el juego; la conexión la hace el propio juego.
Object.assign(EN, {
  'Jugar juntos': 'Play together', 'Hasta {n} jugadores. Cada uno en su casa.': 'Up to {n} players. Each at their own home.', 'Crear partida': 'Create game', 'Crear solo con código': 'Create with code only',
  'No sale en la lista de tus amigos: solo entra quien tenga el código o tu invitación.': 'It will not show in your friends list: only people with the code or your invite can join.',
  'Código de la partida': 'Game code', 'Entrar': 'Join', 'Partida de {u}': "{u}'s game", 'Unirse': 'Join', 'Unirse a la partida de {u}': "Join {u}'s game", 'Llena': 'Full', '{n} de {m}': '{n} of {m}',
  'Ninguno de tus amigos tiene una partida abierta.': 'None of your friends have an open game.', 'Tu partida': 'Your game', 'Estás en la partida de {u}': "You are in {u}'s game", 'Copiar código': 'Copy code',
  'Invitar a un amigo': 'Invite a friend', 'Al cerrar el juego, la partida se cierra para todos.': 'When you close the game, it ends for everyone.', 'Instala el juego para crear una partida o unirte.': 'Install the game to create or join.',
  'Actualiza el juego para poder jugar juntos.': 'Update the game to play together.', 'Abriendo la partida…': 'Opening the game…', 'El código tiene 6 letras y números.': 'The code has 6 letters and numbers.',
  '{u} ha abierto una partida': '{u} opened a game', '{g} · {n} de {m}. Pulsa para verla.': '{g} · {n} of {m}. Click to see it.', 'Esa partida ya no está abierta.': 'That game is no longer open.',
  'Cierra antes el juego que tienes abierto.': 'Close the game you have open first.', '¿A quién invitas?': 'Who do you want to invite?', 'No tienes amigos en línea ahora mismo.': 'None of your friends are online right now.', 'Invitado': 'Invited',
  'COOPERATIVO': 'CO-OP', 'No tiene': 'None', '{n} jugadores': '{n} players', 'Datos de Epic guardados. Los jugadores no tienen que escribir nada.': 'Epic details saved. Players do not have to type anything.', 'Sin datos de Epic: se juega por Radmin VPN o en la misma casa.': 'No Epic details: play over Radmin VPN or at the same home.', 'Hasta {n} jugadores. Todos con Radmin VPN abierto y en la misma red.': 'Up to {n} players. Everyone needs Radmin VPN open and on the same network.', 'No veo Radmin VPN abierto: solo podrán entrar desde tu misma casa.': 'Radmin VPN does not seem to be open: only people at your home can join.', 'Abre Radmin VPN y entra en la misma red que tu amigo para unirte.': 'Open Radmin VPN and join the same network as your friend.', 'La partida todavía se está abriendo. Prueba en unos segundos.': 'The game is still opening. Try again in a few seconds.', 'Tu amigo no tiene Radmin VPN abierto. Pídele que lo abra y cree la partida otra vez.': 'Your friend does not have Radmin VPN open. Ask them to open it and create the game again.', 'No hay conexión de red en este PC.': 'This PC has no network connection.', 'Desde la build': 'From build',
  'Cargar epic.cfg': 'Load epic.cfg', 'Escribirlos a mano': 'Type them in', 'Datos listos. Pulsa Guardar.': 'Details ready. Click Save.', 'Ese archivo no tiene los cinco datos de Epic.': 'That file does not have the five Epic details.', 'Faltan datos de Epic: son cinco.': 'Epic details are missing: there are five.',
  'No hay ninguna partida abierta con ese código': 'There is no open game with that code', 'La partida está llena': 'The game is full', 'Esa partida es la tuya': 'That game is yours', 'Ese juego no tiene cooperativo': 'That game has no co-op',
  'Partidas con amigos': 'Games with friends', 'Crea una partida o únete a la de un amigo desde el launcher, sin copiar nada.': 'Create a game or join a friend from the launcher, with nothing to copy.',
});

let sesions = [], mySes = null, sesBusy = false, sesTold = new Set(), sesFirst = true;
/** Plazas del juego, o 0 si no tiene cooperativo o la versión instalada todavía no entiende las partidas del launcher. */
function coopOf(slug) {
  const g = gameOf(slug) || {}, i = catOf(slug).installed;
  return g.coop_desde > 0 && !(i && i.build >= g.coop_desde) ? 0 : Number(g.coop) || 0;
}
const anyCoop = () => games.some((g) => coopOf(g.slug) > 1);
/** Lo que se compara entre jugadores. En ECLIPSE dos builds pueden llevar la misma versión, así que cuenta también la build. */
const verOf = (slug) => { const i = catOf(slug).installed; return i ? i.version + (i.build ? ` (build ${i.build})` : '') : ''; };

async function loadSes() {
  if (!me || !anyCoop()) { sesions = []; return; }
  const who = me;
  try {
    const l = await social('sesiones_lista', {}); if (who !== me) return;
    sesions = Array.isArray(l) ? l.filter((s) => coopOf(s.game) > 1) : [];
    if (sesFirst) sesions.forEach((s) => sesTold.add(s.codigo)); // al entrar no se avisa de lo que ya había
    sesFirst = false; tellSes();
  } catch { /* sin conexión: se queda lo último */ }
  paintCoop(); renderFriends();
}
/** Un solo aviso por partida, y nunca mientras se juega. */
function tellSes() {
  if (!calm() || myMode === 'dnd') return;
  const s = sesions.find((x) => !sesTold.has(x.codigo) && x.n < x.max); if (!s) return;
  sesTold.add(s.codigo);
  popup({ icon: `<span class="pop-cover">${artOf(gameOf(s.game), 'cover')}</span>`, title: trf('{u} ha abierto una partida', { u: s.host }), text: trf('{g} · {n} de {m}. Pulsa para verla.', { g: gameTitle(s.game), n: s.n, m: s.max }), sound: 'friend', ms: 8000, go: () => openGame(s.game) });
}
async function beatSes() {
  if (!mySes || !me) return;
  const c = mySes.codigo;
  try { const s = await social('sesion_latido', { p_codigo: c }); if (mySes && mySes.codigo === c) { mySes = s || null; paintCoop(); } } catch { /* se reintenta */ }
}
setInterval(() => { if (me && !document.hidden) loadSes(); }, 20000);
setInterval(beatSes, 30000);

// ======================= ENTRAR =======================
/** Lo que impide jugar ahora, o vacío si se puede. */
function coopStop(slug) {
  if (running.length) return tr('Cierra antes el juego que tienes abierto.');
  const c = catOf(slug);
  if (!c.installed) return tr('Instala el juego para crear una partida o unirte.');
  return c.update_available || installing === slug ? tr('Actualiza el juego para poder jugar juntos.') : '';
}
async function startSes(slug, action, get) {
  if (sesBusy) return;
  const stop = coopStop(slug); if (stop) { openGame(slug); return toast(stop, 'err'); }
  sesBusy = true; paintCoop();
  try {
    // Todos tienen que llevar la misma versión: se mira ahora si hay una nueva, sin esperar a la próxima revisión.
    try { const [c] = await invoke('get_catalogs', { games: [slug], offline: false }); if (c) cats[slug] = { ...c, checked: true }; } catch { /* sin conexión: se intenta con lo que hay */ }
    const late = coopStop(slug); if (late) { openGame(slug); renderAll(); throw { message: late }; }
    const s = await get();
    let via;
    try { via = await invoke('play_coop', { game: slug, action, code: s.codigo, max: s.max }); }
    catch (err) { social('sesion_salir', {}).catch(() => {}); throw err; }
    mySes = s; sesTold.add(s.codigo);
    if (!running.includes(slug)) running.push(slug);
    holdDownloads(); delete lines[slug]; toast(tr('Abriendo la partida…'), 'ok');
    if (via === 'casa' && action === 'crear') toast(tr('No veo Radmin VPN abierto: solo podrán entrar desde tu misma casa.'), 'err');
    pingPresence(); award('ach_firstplay'); loadPlays(); openGame(slug);
  } catch (err) { toast(errMsg(err), 'err'); loadSes(); }
  sesBusy = false; paintCoop();
}
const createSes = (slug, priv) => startSes(slug, 'crear', () => social('sesion_crear', { p_game: slug, p_priv: !!priv, p_version: verOf(slug) }));
const joinSes = (s) => startSes(s.game, 'unirse', () => social('sesion_unirse', { p_codigo: s.codigo, p_version: verOf(s.game) }));
/** Con un código escrito a mano: primero se mira de qué juego es. */
async function joinCode(text) {
  const c = String(text).toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (c.length !== 6) return toast(tr('El código tiene 6 letras y números.'), 'err');
  if (sesBusy) return;
  try { const s = await social('sesion_unirse', { p_codigo: c, p_version: '' }); if (!gameOf(s.game)) throw { message: tr('Ese juego no tiene cooperativo') }; await joinSes(s); }
  catch (err) { toast(errMsg(err), 'err'); }
}
/** Al pulsar JUGAR en una invitación del chat: si quien invita tiene una partida abierta, se entra en ella. */
async function joinInvite(slug, from) {
  if (coopOf(slug) < 2) return false;
  if (mySes && mySes.game === slug) return true;
  await loadSes();
  const s = sesions.find((x) => x.game === slug && same(x.host, from || ''));
  if (!s) { openGame(slug); toast(tr('Esa partida ya no está abierta.'), 'err'); return true; }
  await joinSes(s); return true;
}
/** El juego se ha cerrado. */
function endSes(slug) {
  if (!mySes || mySes.game !== slug) return;
  mySes = null; social('sesion_salir', {}).catch(() => {}).then(loadSes); paintCoop();
}
function inviteSheet() {
  const s = mySes, l = friends.filter((f) => f.status === 'accepted' && (f.online || f.playing) && !s.con.some((u) => same(u, f.username)));
  if (!l.length) return toast(tr('No tienes amigos en línea ahora mismo.'));
  sheet({ title: tr('¿A quién invitas?'), cls: 'narrow', body: `<div class="co-inv">${l.map((f) => `<div class="co-s">${avatarHtml(f, 'sm')}<span class="co-t"><b>${esc(f.username)}</b><small>${esc(stateText(f))}</small></span><button class="btn gold sm" data-s="${esc(f.other_id)}">${tr('Invitar')}</button></div>`).join('')}</div>` }, async (id, b) => {
    b.disabled = true;
    try { await social('send_invite', { p_to: id, p_group: null, p_game: s.game }); b.textContent = tr('Invitado'); play('friend'); }
    catch (err) { b.disabled = false; toast(errMsg(err), 'err'); }
  });
}

// ======================= FICHA DEL JUEGO =======================
function paintCoop() {
  const box = $('gpCoop'), max = coopOf(cur), on = max > 1 && !!me; box.classList.toggle('hidden', !on);
  if (!on) return;
  const typed = $('coCode') ? $('coCode').value : '', focus = document.activeElement === $('coCode');
  const dots = (s) => `<span class="co-d" title="${trf('{n} de {m}', { n: s.n, m: s.max })}">${s.max > 8 ? `${s.n}/${s.max}` : Array.from({ length: s.max }, (_, i) => `<i${i < s.n ? ' class="on"' : ''}></i>`).join('')}</span>`;
  let html;
  if (mySes && mySes.game === cur) {
    const s = mySes, others = s.con.filter((u) => !same(u, me));
    html = `<div class="co-my"><div><h3>${s.mine ? tr('Tu partida') : trf('Estás en la partida de {u}', { u: esc(s.host) })}</h3><p>${trf('{n} de {m}', { n: s.n, m: s.max })}${others.length ? ' · ' + esc(others.join(', ')) : ''}</p>${s.mine ? `<small>${tr('Al cerrar el juego, la partida se cierra para todos.')}</small>` : ''}</div>
      <button class="co-code" data-co="copy" title="${tr('Copiar código')}" aria-label="${tr('Copiar código')}">${[...s.codigo].map((c) => `<b>${esc(c)}</b>`).join('')}</button>${dots(s)}<button class="btn gold sm" data-co="invite">${tr('Invitar a un amigo')}</button></div>`;
  } else {
    const stop = coopStop(cur), dis = stop || sesBusy ? ' disabled' : '', l = sesions.filter((s) => s.game === cur);
    html = `<div class="co-h"><div><h3>${tr('Jugar juntos')}</h3><p>${stop && !running.length ? stop : trf((gameOf(cur) || {}).coop_epic ? 'Hasta {n} jugadores. Cada uno en su casa.' : 'Hasta {n} jugadores. Todos con Radmin VPN abierto y en la misma red.', { n: max })}</p></div><button class="btn gold" data-co="new"${dis}>${tr('Crear partida')}</button><button class="btn ghost sm" data-co="priv" title="${tr('No sale en la lista de tus amigos: solo entra quien tenga el código o tu invitación.')}"${dis}>${tr('Crear solo con código')}</button></div>
      <div class="co-l">${l.map((s) => `<div class="co-s">${avatarHtml({ username: s.host, avatar: s.avatar }, 'sm')}<span class="co-t"><b>${trf('Partida de {u}', { u: esc(s.host) })}</b><small>${esc(s.con.filter((u) => !same(u, s.host)).join(', ')) || trf('{n} de {m}', { n: s.n, m: s.max })}</small></span>${dots(s)}<button class="btn gold sm" data-co="join" data-c="${esc(s.codigo)}"${s.n >= s.max ? ' disabled' : dis}>${tr(s.n >= s.max ? 'Llena' : 'Unirse')}</button></div>`).join('') || `<span class="muted">${tr('Ninguno de tus amigos tiene una partida abierta.')}</span>`}</div>
      <form class="co-f" id="coForm"><input class="in" id="coCode" maxlength="9" placeholder="${tr('Código de la partida')}" aria-label="${tr('Código de la partida')}" autocomplete="off" spellcheck="false"${dis}><button class="btn ghost sm"${dis}>${tr('Entrar')}</button></form>`;
  }
  setHtml(box, html);
  if ($('coCode') && typed && !$('coCode').value) $('coCode').value = typed;
  if (focus && $('coCode') && document.activeElement !== $('coCode')) $('coCode').focus();
}
$('gpCoop').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-co]'); if (!b) return;
  const k = b.dataset.co;
  if (k === 'new' || k === 'priv') return createSes(cur, k === 'priv');
  if (k === 'join') { const s = sesions.find((x) => x.codigo === b.dataset.c); return s && joinSes(s); }
  if (k === 'invite') return mySes && inviteSheet();
  if (k === 'copy' && mySes) { try { await navigator.clipboard.writeText(mySes.codigo); toast(tr('Código copiado'), 'ok'); } catch { toast(mySes.codigo); } }
});
$('gpCoop').addEventListener('submit', (e) => { e.preventDefault(); joinCode($('coCode').value); });
/** Botón junto al amigo que tiene una partida a la que puedo entrar. */
function sesBtn(f) {
  const s = sesions.find((x) => same(x.host, f.username) && x.n < x.max);
  return s && !mySes && !running.length ? `<button class="fr-b co-j" data-ses="${esc(s.codigo)}" title="${esc(trf('Unirse a la partida de {u}', { u: f.username }))}" aria-label="${esc(trf('Unirse a la partida de {u}', { u: f.username }))}">${ico('pad')}</button>` : '';
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-ses]'); if (!b) return;
  e.stopPropagation(); const s = sesions.find((x) => x.codigo === b.dataset.ses); if (s) joinSes(s);
}, true);

// ======================= EDITOR (owner) =======================
const EPIC = [['product_id', 'Product ID'], ['sandbox_id', 'Sandbox ID'], ['deployment_id', 'Deployment ID'], ['client_id', 'Client ID'], ['client_secret', 'Client Secret']];
let geCoop0 = 0, geDesde0 = 0;
function fillCoop(g) {
  geCoop0 = g ? Number(g.coop) || 0 : 0; geDesde0 = g ? Number(g.coop_desde) || 0 : 0; $('geDesde').value = geDesde0 || '';
  $('geCoop').innerHTML = [0, 2, 3, 4, 5, 6, 8, 10, 12, 16].concat(geCoop0).filter((n, i, a) => a.indexOf(n) === i && (n <= 4 || !g || g.slug !== ECL)).sort((a, b) => a - b).map((n) => `<option value="${n}">${n ? trf('{n} jugadores', { n }) : tr('No tiene')}</option>`).join('');
  $('geCoop').value = String(geCoop0);
  $('geEpicF').innerHTML = EPIC.map(([k, n]) => `<label class="field"><span>${n}</span><input id="ge_${k}" maxlength="200" spellcheck="false" autocomplete="off"${k === 'client_secret' ? ' type="password"' : ''}></label>`).join('');
  $('geEpicMan').open = false; $('geEpicFile').value = '';
  epicLine(false); paintGeCoop();
  if (g && geCoop0) social('juego_coop', { p_slug: g.slug }).then((r) => { if (editing === g && !epicTyped()) epicLine(r && r.datos); }).catch(() => {});
}
const epicLine = (has) => { $('geEpicOk').textContent = tr(has ? 'Datos de Epic guardados. Los jugadores no tienen que escribir nada.' : 'Sin datos de Epic: se juega por Radmin VPN o en la misma casa.'); $('geEpicOk').className = has ? 'ok' : 'muted'; };
const epicTyped = () => EPIC.some(([k]) => $('ge_' + k).value.trim());
// Solo ECLIPSE se publica por builds.
const paintGeCoop = () => { const no = $('geCoop').value === '0'; $('geEpic').classList.toggle('hidden', no); $('geDesdeW').classList.toggle('hidden', no || !editing || editing.slug !== ECL); };
$('geCoop').addEventListener('change', paintGeCoop);
$('btnGeEpic').addEventListener('click', () => $('geEpicFile').click());
$('geEpicFile').addEventListener('change', async () => {
  const f = $('geEpicFile').files[0]; if (!f) return;
  const t = f.size < 20000 ? await f.text() : '', v = {};
  for (const m of t.matchAll(/^\s*(\w+)\s*=\s*"?([^"\r\n]*)"?\s*$/gm)) v[m[1]] = m[2].trim();
  if (!EPIC.every(([k]) => v[k])) return toast(tr('Ese archivo no tiene los cinco datos de Epic.'), 'err');
  EPIC.forEach(([k]) => { $('ge_' + k).value = v[k]; });
  $('geEpicOk').textContent = tr('Datos listos. Pulsa Guardar.'); $('geEpicOk').className = 'ok';
});
const geDesde = () => Math.max(0, parseInt($('geDesde').value, 10) || 0);
const readCoop = () => [$('geCoop').value, geDesde(), ...EPIC.map(([k]) => $('ge_' + k).value.trim())];
const coopBad = () => $('geCoop').value !== '0' && epicTyped() && !EPIC.every(([k]) => $('ge_' + k).value.trim());
async function saveCoop(slug) {
  const max = Number($('geCoop').value), d = max && epicTyped() ? Object.fromEntries(EPIC.map(([k]) => [k, $('ge_' + k).value.trim()])) : null;
  if (max === geCoop0 && geDesde() === geDesde0 && !d) return;
  await social('juego_coop', { p_slug: slug, p_max: max, p_datos: d, p_desde: geDesde() });
}
function resetSes() { sesions = []; mySes = null; sesBusy = false; sesTold = new Set(); sesFirst = true; }

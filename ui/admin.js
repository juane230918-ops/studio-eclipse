'use strict';
// STUDIO ECLIPSE — panel del equipo: resumen, versiones, logros de juego, jugadores, moderación, permisos y economía.
// Cada función del servidor vuelve a comprobar los permisos; ocultar una sección es solo comodidad.

let adminUnlocked = false;
let players = [], gaGame = 'eclipse';

Object.assign(EN, {
  'Registro': 'Activity log', 'Canales y palabras': 'Channels and words', 'Avisar a todos': 'Notify everyone', '1 año': '1 year', 'Actuar': 'Actions', 'Enviar advertencia': 'Send a warning', 'Ver sus mensajes': 'See their messages', 'Ver su historial': 'See their history', 'Borrar mensajes de 24 h': 'Delete messages from the last 24 h', '¿Borrar todos los mensajes de {u} de las últimas 24 horas?': 'Delete all messages from {u} in the last 24 hours?', '{n} mensajes borrados': '{n} messages deleted',
  'Advertir a {u}': 'Warn {u}', 'Le saldrá una ventana la próxima vez que abra el launcher.': 'They will see a window the next time they open the launcher.', 'Le saldrá una ventana a todos los que entren en las próximas 24 horas.': 'Everyone who comes in during the next 24 hours will see a window.', 'Mensaje': 'Message', 'Aviso enviado': 'Notice sent', 'Mensajes de {u}': 'Messages from {u}', 'Recuperar': 'Restore', 'No ha escrito nada.': 'They have not written anything.', 'ninguno': 'none',
  'silenció a {u} ({d})': 'muted {u} ({d})', 'quitó el silencio a {u}': 'unmuted {u}', 'limpió el perfil de {u}': 'cleared the profile of {u}', 'borró un mensaje de {u}: {d}': 'deleted a message from {u}: {d}', 'recuperó un mensaje de {u}: {d}': 'restored a message from {u}: {d}', 'borró {d} mensajes de {u}': 'deleted {d} messages from {u}', 'fijó un mensaje de {u}: {d}': 'pinned a message from {u}: {d}', 'quitó de fijados un mensaje de {u}: {d}': 'unpinned a message from {u}: {d}', 'advirtió a {u}: {d}': 'warned {u}: {d}', 'borró un comentario de {u}: {d}': 'deleted a comment from {u}: {d}',
  'cambió las palabras prohibidas ({d} en total)': 'changed the banned words ({d} in total)', 'guardó el canal {u}': 'saved the channel {u}', 'borró el canal {u}': 'deleted the channel {u}', 'vació el canal {u} ({d} mensajes)': 'emptied the channel {u} ({d} messages)', 'avisó a todos: {d}': 'notified everyone: {d}', 'cambió los permisos de {u}: {d}': 'changed the permissions of {u}: {d}', 'sacó del equipo a {u}': 'removed {u} from the team', 'dio {d} monedas a {u}': 'gave {d} coins to {u}', 'guardó la temporada {d}': 'saved the season {d}',
  'publicó la noticia "{d}"': 'published the news "{d}"', 'editó la noticia "{d}"': 'edited the news "{d}"', 'borró la noticia "{d}"': 'deleted the news "{d}"', 'añadió el juego {d}': 'added the game {d}', 'editó el juego {d}': 'edited the game {d}', 'borró el juego {d}': 'deleted the game {d}', 'creó el logro "{d}" en {u}': 'created the achievement "{d}" in {u}', 'editó el logro "{d}" en {u}': 'edited the achievement "{d}" in {u}', 'borró el logro "{d}" de {u}': 'deleted the achievement "{d}" from {u}',
  'Todo': 'All', 'Moderación y chat': 'Moderation and chat', 'Monedas y pase': 'Coins and pass', 'Contenido': 'Content', 'Buscar por persona o texto…': 'Search by person or text…', 'Ver más': 'See more', 'No hay nada en el registro con ese filtro.': 'There is nothing in the log with that filter.', 'Todo lo que hace el equipo queda apuntado aquí.': 'Everything the team does is noted here.',
  'Nuevo canal': 'New channel', 'Editar canal': 'Edit channel', 'Solo equipo': 'Team only', 'Lento {n} s': 'Slow {n} s', '{n} mensajes': '{n} messages', 'Palabras prohibidas': 'Banned words', 'Un mensaje con alguna de estas palabras no se envía. Sepáralas con comas. Al equipo no se le aplica.': 'A message with any of these words is not sent. Separate them with commas. It does not apply to the team.', 'Sin límite': 'No limit', 'De qué va': 'Topic', 'Tiempo entre mensajes': 'Time between messages', 'Posición en la lista': 'Position in the list', 'Solo puede escribir el equipo': 'Only the team can write', 'Borrar canal': 'Delete channel', 'Vaciar': 'Empty', '¿Borrar #{c} y todos sus mensajes? No se puede deshacer.': 'Delete #{c} and all its messages? This cannot be undone.', '¿Borrar todos los mensajes de #{c}?': 'Delete all messages in #{c}?',
  'Resumen': 'Overview', 'Publicar versión': 'Publish version', 'Logros de juego': 'Game achievements', 'Jugadores': 'Players', 'Moderación': 'Moderation', 'Equipo': 'Team', 'Economía': 'Economy', 'Juegos': 'Games', 'Personas': 'People',
  'Cuentas': 'Accounts', '{n} nuevas esta semana': '{n} new this week', 'Conectados': 'Online', '{n} jugando': '{n} playing', 'Horas jugadas': 'Hours played', '{n} jugadores activos esta semana': '{n} active players this week', 'Mensajes hoy': 'Messages today', 'en el chat global': 'in global chat',
  'Reportes sin revisar': 'Unreviewed reports', 'No hay reportes pendientes.': 'No pending reports.', 'Revisar': 'Review', 'Temporada actual': 'Current season', 'No hay temporada activa.': 'No active season.', 'Accesos rápidos': 'Shortcuts', 'Escribir una noticia': 'Write a news post', 'Añadir un juego': 'Add a game',
  'Buscar jugador…': 'Search player…', 'Horas': 'Hours', 'Partidas': 'Sessions', 'Última vez': 'Last seen', 'Monedas': 'Coins', 'Nadie coincide con esa búsqueda.': 'Nobody matches that search.', 'Silenciado': 'Muted', 'Se muestran los 100 primeros, por horas jugadas.': 'Showing the top 100 by hours played.',
  'Registrado': 'Joined', 'Silenciar en el chat': 'Mute in chat', '10 min': '10 min', '1 hora': '1 hour', '1 día': '1 day', '7 días': '7 days', 'Quitar silencio': 'Unmute', 'Silenciado hasta {d}': 'Muted until {d}', '{u} silenciado': '{u} muted', 'Silencio quitado': 'Unmuted', 'Limpiar foto y descripción': 'Clear photo and description', 'Dar o quitar monedas': 'Give or take coins', 'Aplicar': 'Apply', 'Permisos del equipo': 'Team permissions', 'Añadir al equipo': 'Add to team',
  'Reportes': 'Reports', 'Silenciados ahora': 'Muted now', 'Nadie está silenciado.': 'Nobody is muted.', 'Historial': 'History', 'Todavía no hay acciones registradas.': 'No actions recorded yet.', 'Reportado por {u}': 'Reported by {u}', 'Marcar como revisado': 'Mark as reviewed', 'Ver jugador': 'View player', 'Reporte revisado': 'Report reviewed',
  '{by} silenció a {u} ({d})': '{by} muted {u} ({d})', '{by} quitó el silencio a {u}': '{by} unmuted {u}', '{by} limpió el perfil de {u}': '{by} cleared the profile of {u}', '{by} borró un mensaje de {u}: {d}': '{by} deleted a message by {u}: {d}', 'Alguien': 'Someone',
  'Insultos o acoso': 'Insults or harassment', 'Spam': 'Spam', 'Foto o nombre inapropiado': 'Inappropriate photo or name', 'Trampas': 'Cheating', 'Otro motivo': 'Other reason',
  'Ver estadísticas': 'View stats', 'Publicar noticias': 'Post news', 'Moderar': 'Moderate', 'Quitar del equipo': 'Remove from team', 'Guardado': 'Saved', 'Añade a alguien por su nombre y elige qué puede hacer. Publicar versiones siempre es solo tuyo.': 'Add someone by name and choose what they can do. Publishing versions is always yours alone.', 'Todavía no hay nadie en tu equipo.': 'There is nobody on your team yet.',
  'Nuevo logro': 'New achievement', 'Editar logro': 'Edit achievement', 'Nombre': 'Name', 'Descripción': 'Description', 'Código (el que usa el juego)': 'Code (used by the game)', 'Monedas (0 a 500)': 'Coins (0 to 500)', 'Secreto: no se ve hasta conseguirlo': 'Secret: hidden until unlocked', 'Guardar': 'Save', 'Borrar': 'Delete', '¿Borrar el logro {a}? Se quitará a quienes lo tengan.': 'Delete the achievement {a}? Players who have it will lose it.', 'Este juego todavía no tiene logros.': 'This game has no achievements yet.', 'Secreto': 'Secret',
  'Vincular el juego con el launcher': 'Link the game to the launcher', 'Descargar studio_link.gd': 'Download studio_link.gd', 'Guardado en {p}': 'Saved to {p}',
  'Reportar a {u}': 'Report {u}', '¿Quieres añadir algo?': 'Anything to add?', 'Enviar reporte': 'Send report', 'Gracias. El equipo lo revisará.': 'Thank you. The team will review it.', 'Reportar': 'Report', 'No se pudo guardar.': 'Could not save.',
  'Temporada del pase': 'Pass season', 'Nombre de la temporada': 'Season name', 'Días que dura desde hoy': 'Days from today', 'Guardar cambios': 'Save changes', 'Empezar temporada nueva': 'Start new season', '¿Terminar la temporada actual y empezar "{s}"? El nivel del pase de todos vuelve a cero.': 'End the current season and start "{s}"? Everyone\'s pass level goes back to zero.', 'Temporada guardada': 'Season saved', 'Termina el {d}': 'Ends on {d}',
});

const canStats = () => isOwner() || perms.can_stats;
const canMod = () => isOwner() || perms.can_moderate;
const SEC_OK = { overview: () => isStaff(), publish: () => isOwner() || adminUnlocked, gameach: () => isOwner(), players: () => canStats() || canMod(), moderation: canMod, chatcfg: canMod, audit: canMod, team: () => isOwner(), economy: () => isOwner() };
const ADMIN_LOAD = { overview: loadOverview, publish: enterPublish, gameach: loadGameAchs, players: () => loadPlayers(), moderation: loadModeration, chatcfg: loadChatCfg, audit: () => loadAudit(), team: loadTeam, economy: loadEconomyAdmin };

function enterAdmin(sec) {
  const first = Object.keys(SEC_OK).find((s) => SEC_OK[s]());
  $('adminGate').classList.toggle('hidden', !!first); $('adminTools').classList.toggle('hidden', !first);
  if (!first) return;
  const open = sec && SEC_OK[sec] && SEC_OK[sec]() ? sec : first;
  document.querySelectorAll('#adminNav [data-sec]').forEach((b) => b.classList.toggle('hidden', !SEC_OK[b.dataset.sec]()));
  document.querySelectorAll('#adminNav .sn-g').forEach((g) => { let n = g.nextElementSibling, any = false; while (n && !n.classList.contains('sn-g')) { any = any || !n.classList.contains('hidden'); n = n.nextElementSibling; } g.classList.toggle('hidden', !any); });
  showSec('admin', open);
  ADMIN_LOAD[open]();
}
const fail = (box, err) => setHtml(box, `<div class="empty">${ico('lock')}<p>${esc(errMsg(err))}</p></div>`);

// ======================= RESUMEN =======================
async function loadOverview() {
  const box = $('ovBox');
  let o; try { o = await social('admin_overview'); } catch (err) { return fail(box, err); }
  $('modBadge').textContent = o.reports || ''; $('modBadge').classList.toggle('hidden', !o.reports);
  const n = (v) => Math.round(v).toLocaleString(dLocale());
  const kpi = (t, v, sub, sec) => `<${SEC_OK[sec] && SEC_OK[sec]() ? `button data-to="${sec}"` : 'div'} class="kpi"><span>${tr(t)}</span><b>${n(v)}</b><small>${sub}</small></${SEC_OK[sec] && SEC_OK[sec]() ? 'button' : 'div'}>`;
  setHtml(box, `<div class="kpis">${kpi('Cuentas', o.users, trf('{n} nuevas esta semana', { n: n(o.new7) }), 'players')}${kpi('Conectados', o.online, trf('{n} jugando', { n: n(o.playing) }))}${kpi('Horas jugadas', o.hours, trf('{n} jugadores activos esta semana', { n: n(o.active7) }), 'players')}${kpi('Mensajes hoy', o.messages, tr('en el chat global'))}</div>
    ${canMod() ? `<div class="line"><span class="line-i${o.reports ? ' warn' : ''}">${ico('flag')}</span><span><b>${o.reports ? `${tr('Reportes sin revisar')}: ${n(o.reports)}` : tr('No hay reportes pendientes.')}</b></span>${o.reports ? `<button class="btn gold sm" data-to="moderation">${tr('Revisar')}</button>` : ''}</div>` : ''}
    <div class="line"><span class="line-i">${ico('star')}</span><span><b>${tr('Temporada actual')}</b><small>${o.season ? esc(o.season.name) + ' · ' + daysLeft(o.season.ends_at) : tr('No hay temporada activa.')}</small></span>${isOwner() ? `<button class="btn ghost sm" data-to="economy">${tr('Editar')}</button>` : ''}</div>
    <h3>${tr('Accesos rápidos')}</h3><div class="quick">${isOwner() || perms.can_news ? `<button data-q="news">${ico('pen')}${tr('Escribir una noticia')}</button>` : ''}${isOwner() ? `<button data-q="game">${ico('pad')}${tr('Añadir un juego')}</button><button data-to="publish">${ico('download')}${tr('Publicar versión')}</button><button data-q="cast">${ico('horn')}${tr('Avisar a todos')}</button>` : ''}</div>`);
}
$('ovBox').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.to) switchView('admin', b.dataset.to);
  if (b.dataset.q === 'news') { switchView('news'); openComposer(null); }
  if (b.dataset.q === 'game') openEditor(null);
  if (b.dataset.q === 'cast') sendNotice('');
});

// ======================= PUBLICAR =======================
function enterPublish() { if (!$('newsRows').children.length) addNewsRow(); updateSignLock(); fillGameSelects(); loadEclVersions(); loadTesters(); }

// ======================= LOGROS DE JUEGO =======================
async function loadGameAchs() {
  setHtml($('gaGame'), games.map((g) => `<option value="${esc(g.slug)}">${esc(g.title)}</option>`).join(''));
  if (!gameOf(gaGame) && games[0]) gaGame = games[0].slug;
  $('gaGame').value = gaGame;
  try { gameAchs = await social('game_achs') || []; } catch (err) { return fail($('gaList'), err); }
  renderGameAchs();
}
function renderGameAchs() {
  setHtml($('gaList'), gameAchs.filter((a) => a.game === gaGame).map((a) => `<button class="row" data-code="${esc(a.code)}"><span class="ac-ico">${ico(a.secret ? 'lock' : 'medal')}</span><span class="row-t"><b>${esc(a.title)}</b><small>${esc(a.descr)}</small></span><code>${esc(a.code)}</code>${coinHtml(a.coins)}</button>`).join('') || `<div class="empty">${ico('medal')}<p>${tr('Este juego todavía no tiene logros.')}</p></div>`);
  const ex = gameAchs.find((a) => a.game === gaGame);
  $('gaCode').textContent = `Studio.unlock("${ex ? ex.code : 'hidra'}")\nStudio.activity("Explorando El Bastión")`;
}
$('gaGame').addEventListener('change', () => { gaGame = $('gaGame').value; renderGameAchs(); });
$('gaList').addEventListener('click', (e) => { const b = e.target.closest('[data-code]'); if (b) editAch(gameAchs.find((a) => a.game === gaGame && a.code === b.dataset.code)); });
$('btnGaAdd').addEventListener('click', () => editAch(null));
function editAch(a) {
  const f = (id, label, v, x = '') => `<label class="field"><span>${tr(label)}</span><input id="${id}" value="${esc(v)}" ${x}></label>`;
  sheet({ title: tr(a ? 'Editar logro' : 'Nuevo logro'), cls: 'narrow', body: f('eaT', 'Nombre', a ? a.title : '', 'maxlength="60"') + f('eaD', 'Descripción', a ? a.descr : '', 'maxlength="160"') + f('eaC', 'Código (el que usa el juego)', a ? a.code : '', `maxlength="40" spellcheck="false" ${a ? 'disabled' : ''}`) + f('eaM', 'Monedas (0 a 500)', a ? a.coins : 50, 'type="number" min="0" max="500"') + f('eaX', 'XP para el pase (0 a 500)', a ? a.xp || 0 : 0, 'type="number" min="0" max="500"') + `<label class="check"><input type="checkbox" id="eaS" ${a && a.secret ? 'checked' : ''}> ${tr('Secreto: no se ve hasta conseguirlo')}</label>`,
    foot: `${a ? `<button class="link danger" data-s="del">${tr('Borrar')}</button>` : ''}<span class="grow"></span><button class="btn gold" data-s="save">${tr('Guardar')}</button>` }, async (act, b) => {
    try {
      if (act === 'del') { if (!await ask(trf('¿Borrar el logro {a}? Se quitará a quienes lo tengan.', { a: a.title }), { danger: true, ok: tr('Borrar') })) return; await social('game_ach_delete', { p_game: gaGame, p_code: a.code }); }
      else { b.disabled = true; await social('game_ach_save', { p: { game: gaGame, code: $('eaC').value.trim(), title: $('eaT').value.trim(), descr: $('eaD').value.trim(), coins: Math.round(Number($('eaM').value)) || 0, xp: Math.round(Number($('eaX').value)) || 0, secret: $('eaS').checked, sort: a ? a.sort : gameAchs.length } }); }
      closeSheet(); loadGameAchs();
    } catch (err) { b.disabled = false; toast(errMsg(err), 'err'); }
  });
  // El código se propone solo a partir del nombre.
  if (!a) { let own = false; $('eaC').addEventListener('input', () => { own = true; }); $('eaT').addEventListener('input', () => { if (!own) $('eaC').value = $('eaT').value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 40); }); }
}
$('btnLinkScript').addEventListener('click', async () => {
  const dir = await pickPath({ directory: true }); if (!dir) return;
  try { toast(trf('Guardado en {p}', { p: await invoke('save_link_script', { dir }) }), 'ok'); } catch (err) { toast(errMsg(err), 'err'); }
});

// ======================= JUGADORES =======================
async function loadPlayers(quiet) {
  const q = $('plSearch').value.trim();
  try { const r = await social('players_admin', { p_q: q }); if ($('plSearch').value.trim() !== q) return; players = r || []; } catch (err) { if (!quiet) fail($('plTable'), err); return; }
  setHtml($('plTable'), players.length ? `<table class="tbl"><thead><tr><th>${tr('Jugador')}</th><th>${tr('Horas')}</th><th>${tr('Partidas')}</th><th>${tr('Monedas')}</th><th>${tr('Última vez')}</th></tr></thead><tbody>${players.map((p) => `<tr data-u="${esc(p.username)}" tabindex="0"><td><span class="td-u">${avatarHtml(p, 'sm')}<b>${esc(p.username)}</b>${p.role ? `<i class="tag2">${p.role === 'owner' ? 'Owner' : tr('Equipo')}</i>` : ''}${p.muted ? `<i class="tag2 bad">${tr('Silenciado')}</i>` : ''}</span></td><td>${fmtPlaytime(p.seconds)}</td><td>${p.times}</td><td>${p.coins}</td><td>${fmtDate(p.last_played)}</td></tr>`).join('')}</tbody></table>${players.length >= 100 ? `<p class="muted sm pad-t">${tr('Se muestran los 100 primeros, por horas jugadas.')}</p>` : ''}` : `<div class="empty">${ico('users')}<p>${tr('Nadie coincide con esa búsqueda.')}</p></div>`);
}
let plTimer = null;
$('plSearch').addEventListener('input', () => { clearTimeout(plTimer); plTimer = setTimeout(loadPlayers, 250); });
const plOpen = (e) => { const r = e.target.closest('[data-u]'); if (r) managePlayer(r.dataset.u); };
$('plTable').addEventListener('click', plOpen);
$('plTable').addEventListener('keydown', (e) => { if (e.key === 'Enter') plOpen(e); });

async function managePlayer(username) {
  let p = players.find((x) => same(x.username, username));
  if (!p) { try { p = (await social('players_admin', { p_q: username }) || []).find((x) => same(x.username, username)); } catch (err) { return toast(errMsg(err), 'err'); } }
  if (!p) return openPlayer(username);
  const cell = (t, v) => `<div><b>${v}</b><span>${tr(t)}</span></div>`, protectedUser = p.role === 'owner' && !isOwner();
  sheet({ title: p.username, cls: 'narrow', body: `<div class="mp-h">${avatarHtml(p, 'lg')}<div class="pl-nums">${cell('Horas jugadas', fmtPlaytime(p.seconds))}${cell('Partidas', p.times)}${cell('Monedas', p.coins)}${cell('Registrado', fmtDate(p.since))}</div></div>
    ${canMod() && !protectedUser ? `<h4>${tr('Silenciar en el chat')}</h4>${p.muted ? `<p class="muted">${trf('Silenciado hasta {d}', { d: new Date(p.muted).toLocaleString(dLocale(), { dateStyle: 'medium', timeStyle: 'short' }) })}</p>` : ''}<div class="quick sm">${[[10, '10 min'], [60, '1 hora'], [1440, '1 día'], [10080, '7 días'], [525600, '1 año']].map(([m, t]) => `<button data-s="m${m}">${tr(t)}</button>`).join('')}${p.muted ? `<button data-s="m0">${tr('Quitar silencio')}</button>` : ''}</div>
      <h4>${tr('Actuar')}</h4><div class="quick sm"><button data-s="warn">${ico('flag')}${tr('Enviar advertencia')}</button><button data-s="msgs">${ico('chat')}${tr('Ver sus mensajes')}</button><button data-s="hist">${ico('clock')}${tr('Ver su historial')}</button><button data-s="purge">${ico('trash')}${tr('Borrar mensajes de 24 h')}</button><button data-s="edit">${ico('pen')}${tr('Editar perfil')}</button><button data-s="clear">${ico('image')}${tr('Limpiar foto y descripción')}</button></div>` : ''}
    ${playerPowers(p)}${isOwner() ? `<h4>${tr('Dar o quitar monedas')}</h4><div class="field-row"><input id="mpCoins" class="in" type="number" step="50" value="100"><button class="btn ghost sm" data-s="coins">${tr('Aplicar')}</button></div>` : ''}`,
    foot: `<button class="btn ghost" data-s="prof">${tr('Ver perfil')}</button><span class="grow"></span>` }, async (a, b) => {
    if (a === 'prof') { closeSheet(); return openPlayer(p.username); }
    if (a === 'edit') return editPlayer(p.username);
    if (a === 'warn') return sendNotice(p.username);
    if (a === 'msgs') return showMessages(p.username);
    if (a === 'hist') { closeSheet(); auQ = p.username; auKind = ''; return switchView('admin', 'audit'); }
    b.disabled = true;
    try {
      if (await playerPower(a, p, b)) { b.disabled = false; return; }
      if (a === 'purge' && await ask(trf('¿Borrar todos los mensajes de {u} de las últimas 24 horas?', { u: p.username }), { danger: true, ok: tr('Borrar') })) toast(trf('{n} mensajes borrados', { n: await social('mod_purge', { p_username: p.username, p_hours: 24 }) }), 'ok');
      if (/^m\d/.test(a)) { await mute(p.username, Number(a.slice(1))); closeSheet(); }
      if (a === 'clear' && await ask(trf('¿Quitar la foto y la descripción de {u}?', { u: p.username }), { danger: true })) { await social('mod_clear_profile', { p_username: p.username }); toast(tr('Perfil limpiado'), 'ok'); }
      if (a === 'coins') await giveCoins(p.username, Number($('mpCoins').value));
      if (viewOpen('admin')) ADMIN_LOAD[secs.admin]();
    } catch (err) { toast(errMsg(err), 'err'); }
    b.disabled = false;
  });
}
async function mute(username, minutes) { await invoke('chat_ban', { username, minutes }); toast(minutes ? trf('{u} silenciado', { u: username }) : tr('Silencio quitado'), 'ok'); }
async function giveCoins(username, amount) {
  if (!Number.isInteger(amount) || !amount || Math.abs(amount) > 100000) throw { message: tr('Escribe una cantidad entre -100000 y 100000.') };
  const r = await invoke('admin_grant_coins', { username, amount });
  if (!r || !r.ok) throw { message: tr('No existe ese usuario.') };
  toast(trf('Hecho. Saldo actual: {n} monedas.', { n: r.coins }), 'ok'); loadProgress();
}

// ======================= MODERACIÓN =======================
const REASONS = ['Insultos o acoso', 'Spam', 'Foto o nombre inapropiado', 'Trampas', 'Otro motivo'];
async function loadModeration() {
  let q; try { q = await social('mod_queue'); } catch (err) { return fail($('modBox'), err); }
  $('modBadge').textContent = q.reports.length || ''; $('modBadge').classList.toggle('hidden', !q.reports.length);
  const when = (d) => new Date(d).toLocaleString(dLocale(), { dateStyle: 'short', timeStyle: 'short' });
  setHtml($('modBox'), `<h3>${tr('Reportes')}</h3>${q.reports.map((r) => `<div class="rep">${avatarHtml(r)}<div class="rep-t"><b>${esc(r.username)}</b> <i class="tag2 bad">${esc(tr(r.reason))}</i>${r.context ? `<blockquote>${esc(r.context)}</blockquote>` : ''}<small>${trf('Reportado por {u}', { u: esc(r.by || tr('Alguien')) })} · ${when(r.created_at)}</small></div><div class="rep-b"><button class="btn gold sm" data-see="${esc(r.username)}">${tr('Ver jugador')}</button><button class="btn ghost sm" data-ok="${r.id}">${tr('Marcar como revisado')}</button></div></div>`).join('') || `<p class="muted">${tr('No hay reportes pendientes.')}</p>`}
    <h3>${tr('Silenciados ahora')}</h3>${q.muted.map((m) => `<div class="row">${avatarHtml(m, 'sm')}<span class="row-t"><b>${esc(m.username)}</b><small>${trf('Silenciado hasta {d}', { d: when(m.until) })}</small></span><button class="btn ghost sm" data-un="${esc(m.username)}">${tr('Quitar silencio')}</button></div>`).join('') || `<p class="muted">${tr('Nadie está silenciado.')}</p>`}`);
}
$('modBox').addEventListener('click', async (e) => {
  const d = (e.target.closest('button') || {}).dataset; if (!d) return;
  if (d.see) return managePlayer(d.see);
  try {
    if (d.ok) { await social('report_resolve', { p_id: Number(d.ok) }); toast(tr('Reporte revisado'), 'ok'); }
    if (d.un) await mute(d.un, 0);
    loadModeration();
  } catch (err) { toast(errMsg(err), 'err'); }
});

// ======================= AVISOS DEL EQUIPO =======================
/** Sin nombre, el aviso llega a todo el mundo. */
function sendNotice(username) {
  sheet({ title: username ? trf('Advertir a {u}', { u: username }) : tr('Avisar a todos'), cls: 'narrow', body: `<p class="muted">${tr(username ? 'Le saldrá una ventana la próxima vez que abra el launcher.' : 'Le saldrá una ventana a todos los que entren en las próximas 24 horas.')}</p><label class="field"><span>${tr('Mensaje')}</span><textarea id="ntText" rows="4" maxlength="400"></textarea></label>`, foot: `<span class="grow"></span><button class="btn gold" data-s="send">${tr('Enviar')}</button>` }, async (_, b) => {
    const body = $('ntText').value.trim(); if (!body) return $('ntText').focus();
    b.disabled = true;
    try { await (username ? social('mod_warn', { p_username: username, p_body: body }) : social('broadcast', { p_body: body })); closeSheet(); toast(tr('Aviso enviado'), 'ok'); } catch (err) { b.disabled = false; toast(errMsg(err), 'err'); }
  });
}
/** Mensajes de un jugador, con los borrados, para revisar un reporte. */
async function showMessages(username) {
  let r; try { r = await social('mod_messages', { p_username: username }) || []; } catch (err) { return toast(errMsg(err), 'err'); }
  sheet({ title: trf('Mensajes de {u}', { u: username }), body: `<div class="log">${r.map((m) => `<div class="${m.deleted ? 'gone' : ''}"><time>${logWhen(m.created_at)}</time><span><i class="tag2">#${esc(m.channel)}</i> ${esc(m.body)}${okImg(m.image) ? ` <button class="lnk" data-s="i${m.id}">${tr('Ver imagen')}</button>` : ''}</span><button class="link${m.deleted ? '' : ' danger'}" data-s="${m.deleted ? 'r' : 'd'}${m.id}">${tr(m.deleted ? 'Recuperar' : 'Borrar')}</button></div>`).join('') || `<p class="muted">${tr('No ha escrito nada.')}</p>`}</div>` }, async (a, b) => {
    if (a[0] === 'i') return bigImage(r.find((m) => String(m.id) === a.slice(1)).image);
    b.disabled = true;
    try { await (a[0] === 'r' ? social('mod_restore', { p_id: Number(a.slice(1)) }) : social('chat_delete', { p_id: Number(a.slice(1)) })); showMessages(username); } catch (err) { b.disabled = false; toast(errMsg(err), 'err'); }
  });
}
const logWhen = (d) => new Date(d).toLocaleString(dLocale(), { dateStyle: 'short', timeStyle: 'short' });

// ======================= REGISTRO =======================
const LOG = { mute: ['lock', 'silenció a {u} ({d})'], unmute: ['lock', 'quitó el silencio a {u}'], clear: ['image', 'limpió el perfil de {u}'], delete: ['trash', 'borró un mensaje de {u}: {d}'], restore: ['reply', 'recuperó un mensaje de {u}: {d}'], purge: ['trash', 'borró {d} mensajes de {u}'], pin: ['pin', 'fijó un mensaje de {u}: {d}'], unpin: ['pin', 'quitó de fijados un mensaje de {u}: {d}'], warn: ['flag', 'advirtió a {u}: {d}'], shot_del: ['trash', 'borró una captura de {u}: {d}'], review_del: ['trash', 'borró una reseña de {u}: {d}'], comment_del: ['trash', 'borró un comentario de {u}: {d}'], event: ['cal', 'guardó el evento "{d}"'], event_del: ['cal', 'borró el evento "{d}"'], poll: ['cal', 'publicó la encuesta "{d}"'], poll_del: ['cal', 'borró la encuesta "{d}"'], promo: ['gift', 'creó el código {d}'], promo_del: ['gift', 'borró el código {d}'], wall: ['trash', 'borró un comentario de {u}: {d}'],
  words: ['lock', 'cambió las palabras prohibidas ({d} en total)'], channel: ['hash', 'guardó el canal {u}'], channel_del: ['hash', 'borró el canal {u}'], channel_clear: ['hash', 'vació el canal {u} ({d} mensajes)'], broadcast: ['horn', 'avisó a todos: {d}'], role: ['users', 'cambió los permisos de {u}: {d}'], role_del: ['users', 'sacó del equipo a {u}'], coins: ['gem', 'dio {d} monedas a {u}'], season: ['star', 'guardó la temporada {d}'],
  news: ['news', 'publicó la noticia "{d}"'], news_edit: ['news', 'editó la noticia "{d}"'], news_del: ['news', 'borró la noticia "{d}"'], game: ['pad', 'añadió el juego {d}'], game_edit: ['pad', 'editó el juego {d}'], game_del: ['pad', 'borró el juego {d}'], ach: ['medal', 'creó el logro "{d}" en {u}'], ach_edit: ['medal', 'editó el logro "{d}" en {u}'], ach_del: ['medal', 'borró el logro "{d}" de {u}'] };
const mins = (m) => (m < 60 ? m + ' min' : m < 1440 ? Math.round(m / 60) + ' h' : Math.round(m / 1440) + ' d');
function logText(l) {
  let d = l.detail; if (l.action === 'mute') d = mins(Number(d)); if (l.action === 'role') d = d ? d.split(',').map((k) => tr((PERMS.find((x) => x[0] === k) || ['', k])[1])).join(', ') : tr('ninguno');
  if (l.action === 'grant') d = powerText(d);
  return LOG[l.action] ? trf(LOG[l.action][1], { u: l.target, d }) : `${l.action} ${l.target} ${d}`;
}
let auQ = '', auKind = '', auRows = [];
async function loadAudit(more) {
  $('auSearch').value = auQ;
  document.querySelectorAll('#auKind button').forEach((b) => { b.classList.toggle('on', b.dataset.k === auKind); b.classList.toggle('hidden', !isOwner() && b.dataset.k !== '' && b.dataset.k !== 'chat'); });
  const q = auQ, k = auKind; let r;
  try { r = await social('audit_log', { p_kind: k, p_q: q, p_before: more && auRows.length ? auRows[auRows.length - 1].id : null }) || []; } catch (err) { return fail($('auList'), err); }
  if (q !== auQ || k !== auKind) return;
  auRows = more ? [...auRows, ...r] : r;
  let day = '';
  setHtml($('auList'), auRows.map((l) => {
    const d = new Date(l.created_at), dk = d.toDateString(), head = dk !== day ? `<h4>${dk === new Date().toDateString() ? tr('Hoy') : esc(fmtDate(d))}</h4>` : ''; day = dk;
    return `${head}<div class="au"><span class="line-i">${ico((LOG[l.action] || ['star'])[0])}</span><span><b>${esc(l.by || tr('Alguien'))}</b> ${esc(logText(l))}</span><time>${d.toLocaleTimeString(dLocale(), { hour: '2-digit', minute: '2-digit' })}</time></div>`;
  }).join('') + (r.length === 50 ? `<button class="more" data-more>${tr('Ver más')}</button>` : '') || `<div class="empty">${ico('clock')}<p>${tr('No hay nada en el registro con ese filtro.')}</p></div>`);
}
let auTimer = null;
$('auSearch').addEventListener('input', () => { auQ = $('auSearch').value.trim(); clearTimeout(auTimer); auTimer = setTimeout(loadAudit, 300); });
$('auKind').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { auKind = b.dataset.k; loadAudit(); } });
$('auList').addEventListener('click', (e) => { if (e.target.closest('[data-more]')) loadAudit(true); });

// ======================= CANALES Y PALABRAS =======================
let chCfg = null;
async function loadChatCfg() {
  try { chCfg = await social('chat_admin'); } catch (err) { return fail($('chCfg'), err); }
  setHtml($('chCfg'), `<div class="h-row"><h3>${tr('Canales')}</h3>${isOwner() ? `<button class="btn gold sm" data-new>${tr('Nuevo canal')}</button>` : ''}</div>${chCfg.channels.map((c) => `<${isOwner() ? `button data-ch="${esc(c.slug)}"` : 'div'} class="row"><span class="ac-ico">${ico(c.role_id ? 'lock' : c.staff ? 'horn' : 'hash')}</span><span class="row-t"><b>${esc(tr(c.name))}</b><small>${esc(tr(c.topic))}</small></span>${c.role_id && roleOf(c.role_id) ? roleChip(roleOf(c.role_id)) : ''}${c.staff ? `<i class="tag2">${tr('Solo equipo')}</i>` : ''}${c.slow ? `<i class="tag2">${trf('Lento {n} s', { n: c.slow })}</i>` : ''}<small class="muted">${trf('{n} mensajes', { n: c.n })}</small></${isOwner() ? 'button' : 'div'}>`).join('')}
    <h3>${tr('Palabras prohibidas')}</h3><p class="muted">${tr('Un mensaje con alguna de estas palabras no se envía. Sepáralas con comas. Al equipo no se le aplica.')}</p><textarea id="wdText" class="in" rows="3" maxlength="6000" spellcheck="false">${esc(chCfg.words.join(', '))}</textarea><div class="action-row"><button class="btn gold sm" data-words>${tr('Guardar')}</button></div>`);
}
$('chCfg').addEventListener('click', async (e) => {
  const b = e.target.closest('button'); if (!b) return;
  if ('new' in b.dataset) return editChannel(null);
  if (b.dataset.ch) return editChannel(chCfg.channels.find((c) => c.slug === b.dataset.ch));
  b.disabled = true;
  try { await social('words_save', { p_words: $('wdText').value.split(/[,\n]/).map((w) => w.trim()).filter(Boolean) }); toast(tr('Guardado'), 'ok'); $('chCfg')._html = ''; loadChatCfg(); } catch (err) { b.disabled = false; toast(errMsg(err), 'err'); }
});
function editChannel(c) {
  const slow = [[0, 'Sin límite'], [5, '5 s'], [10, '10 s'], [30, '30 s'], [60, '1 min'], [300, '5 min']];
  sheet({ title: tr(c ? 'Editar canal' : 'Nuevo canal'), cls: 'narrow', body: `<label class="field"><span>${tr('Nombre')}</span><input id="ecName" maxlength="30" value="${c ? esc(c.name) : ''}"></label><label class="field"><span>${tr('De qué va')}</span><input id="ecTopic" maxlength="120" value="${c ? esc(c.topic) : ''}"></label><label class="field"><span>${tr('Tiempo entre mensajes')}</span><select id="ecSlow" class="in">${slow.map(([v, t]) => `<option value="${v}" ${c && c.slow === v ? 'selected' : ''}>${tr(t)}</option>`).join('')}</select></label><label class="field"><span>${tr('Posición en la lista')}</span><input id="ecSort" type="number" min="0" max="99" value="${c ? c.sort : chCfg.channels.length}"></label><label class="check"><input type="checkbox" id="ecStaff" ${c && c.staff ? 'checked' : ''}> ${tr('Solo puede escribir el equipo')}</label>${roles.length && !(c && c.slug === 'general') ? `<label class="field"><span>${tr('Quién lo ve')}</span><select id="ecRole" class="in"><option value="">${tr('Todo el mundo')}</option>${roles.map((r) => `<option value="${r.id}" ${c && c.role_id === r.id ? 'selected' : ''}>${trf('Solo el rol {r}', { r: esc(tr(r.name)) })}</option>`).join('')}</select></label>` : ''}`,
    foot: `${c ? `${c.slug !== 'general' ? `<button class="link danger" data-s="del">${tr('Borrar canal')}</button>` : ''}<button class="link danger" data-s="clear">${tr('Vaciar')}</button>` : ''}<span class="grow"></span><button class="btn gold" data-s="save">${tr('Guardar')}</button>` }, async (a, b) => {
    try {
      if (a === 'del') { if (!await ask(trf('¿Borrar #{c} y todos sus mensajes? No se puede deshacer.', { c: tr(c.name) }), { danger: true, ok: tr('Borrar canal') })) return; await social('channel_delete', { p_slug: c.slug }); }
      else if (a === 'clear') { if (!await ask(trf('¿Borrar todos los mensajes de #{c}?', { c: tr(c.name) }), { danger: true, ok: tr('Vaciar') })) return; await social('channel_clear', { p_slug: c.slug }); }
      else {
        const name = $('ecName').value.trim(); if (!name) return $('ecName').focus();
        b.disabled = true;
        await social('channel_save', { p: { slug: c ? c.slug : name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 24).replace(/-$/, ''), name, topic: $('ecTopic').value.trim(), slow: Number($('ecSlow').value), staff: $('ecStaff').checked, role_id: $('ecRole') ? Number($('ecRole').value) || null : (c && c.role_id) || null, sort: Math.round(Number($('ecSort').value)) || 0 } });
      }
      closeSheet(); loadChatCfg(); loadChannels();
    } catch (err) { b.disabled = false; toast(errMsg(err), 'err'); }
  });
}

// ======================= EQUIPO =======================
const PERMS = [['can_stats', 'Ver estadísticas'], ['can_news', 'Publicar noticias'], ['can_moderate', 'Moderar']];
async function loadTeam() {
  let rows; try { rows = await invoke('team_list') || []; } catch (err) { return fail($('teamList'), err); }
  setHtml($('teamList'), rows.map((r) => `<div class="row team" data-user="${esc(r.username)}"><b>${esc(r.username)}</b>${PERMS.map(([k, t]) => `<label class="pm"><input type="checkbox" class="switch" data-p="${k}" ${r[k] ? 'checked' : ''}><span>${tr(t)}</span></label>`).join('')}<button class="fr-b no" data-rm title="${tr('Quitar del equipo')}" aria-label="${tr('Quitar del equipo')}">×</button></div>`).join('') || `<div class="empty">${ico('users')}<p>${tr('Todavía no hay nadie en tu equipo.')}</p></div>`);
}
const setRole = async (username, stats, news, moderate) => { const r = await invoke('set_role', { username, stats, news, moderate }); if (typeof r === 'string' && r !== 'ok') throw { message: tr(r) }; };
$('teamForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const u = $('teamUser').value.trim(); if (!u) return;
  try { await setRole(u, true, true, true); $('teamUser').value = ''; toast(trf('Permisos dados a {u}.', { u }), 'ok'); loadTeam(); } catch (err) { toast(errMsg(err), 'err'); }
});
$('teamList').addEventListener('change', async (e) => {
  const row = e.target.closest('[data-user]'), on = (k) => row.querySelector(`[data-p="${k}"]`).checked;
  try { await setRole(row.dataset.user, on('can_stats'), on('can_news'), on('can_moderate')); toast(tr('Guardado'), 'ok'); } catch (err) { e.target.checked = !e.target.checked; toast(errMsg(err), 'err'); }
});
$('teamList').addEventListener('click', async (e) => {
  if (!e.target.closest('[data-rm]')) return;
  const u = e.target.closest('[data-user]').dataset.user;
  if (!await ask(trf('¿Quitar los permisos de {u}?', { u }), { danger: true })) return;
  try { await invoke('remove_role', { username: u }); $('teamList')._html = ''; loadTeam(); } catch (err) { toast(errMsg(err), 'err'); }
});

// ======================= ECONOMÍA =======================
async function loadEconomyAdmin() {
  loadPromos();
  await loadPass();
  $('ssName').value = pass ? pass.season : ''; $('ssDays').value = pass ? Math.max(1, Math.ceil((new Date(pass.ends_at) - Date.now()) / 86400000)) : 60;
  $('ssInfo').textContent = pass ? trf('Termina el {d}', { d: fmtDate(pass.ends_at) }) : passErr || tr('No hay temporada activa.');
  $('btnSsSave').disabled = !pass;
}
async function saveSeason(fresh) {
  const name = $('ssName').value.trim(), days = Math.round(Number($('ssDays').value));
  if (fresh && pass && !await ask(trf('¿Terminar la temporada actual y empezar "{s}"? El nivel del pase de todos vuelve a cero.', { s: name }), { danger: true })) return;
  try { await social('season_save', { p_name: name, p_days: days, p_new: fresh }); toast(tr('Temporada guardada'), 'ok'); loadEconomyAdmin(); } catch (err) { toast(errMsg(err), 'err'); }
}
$('btnSsSave').addEventListener('click', () => saveSeason(false));
$('btnSsNew').addEventListener('click', () => saveSeason(true));
$('btnGrantCoins').addEventListener('click', async () => {
  $('btnGrantCoins').disabled = true;
  try { await giveCoins($('gcUser').value.trim(), Number($('gcAmount').value)); } catch (err) { toast(errMsg(err), 'err'); }
  $('btnGrantCoins').disabled = false;
});

// ======================= REPORTAR (cualquier jugador) =======================
function reportPlayer(username, context = '') {
  sheet({ title: trf('Reportar a {u}', { u: username }), cls: 'narrow', body: `<div class="radio">${REASONS.map((r, i) => `<label><input type="radio" name="rr" value="${esc(r)}" ${i ? '' : 'checked'}> ${tr(r)}</label>`).join('')}</div><label class="field"><span>${tr('¿Quieres añadir algo?')}</span><textarea id="rrText" rows="3" maxlength="300"></textarea></label>${context ? `<blockquote>${esc(context)}</blockquote>` : ''}`, foot: `<span class="grow"></span><button class="btn gold" data-s="send">${tr('Enviar reporte')}</button>` }, async (_, b) => {
    b.disabled = true;
    try { await social('report_player', { p_username: username, p_reason: $('sheet').querySelector('[name=rr]:checked').value, p_context: [context, $('rrText').value.trim()].filter(Boolean).join('\n') }); closeSheet(); toast(tr('Gracias. El equipo lo revisará.'), 'ok'); }
    catch (err) { b.disabled = false; toast(errMsg(err), 'err'); }
  });
}

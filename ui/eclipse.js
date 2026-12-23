'use strict';
// STUDIO ECLIPSE — ECLIPSE: actualización automática, verificar y reparar, vuelta atrás y versiones (owner).
Object.assign(EN, {
  'Nueva build de ECLIPSE: v{v} (build {b})': 'New ECLIPSE build: v{v} (build {b})', 'Ya la reciben todos. Pulsa para verla': 'Everyone gets it now. Click to see it', 'Está en pruebas. Pulsa para verla': 'It is in testing. Click to see it',
  'Verificar y reparar': 'Verify and repair', 'Volver a la versión anterior (v{v})': 'Go back to the previous version (v{v})',
  'Hay una versión nueva. Se instalará al cerrar ECLIPSE.': 'There is a new version. It will be installed when you close ECLIPSE.',
  'ECLIPSE está dañado. Se está descargando de nuevo…': 'ECLIPSE is damaged. Downloading it again…',
  '¿Volver a ECLIPSE v{v}? Tus partidas no se tocan, pero una versión más antigua podría no entender una partida guardada con la nueva.': 'Go back to ECLIPSE v{v}? Your saves are not touched, but an older version may not understand a game saved with the new one.',
  'ECLIPSE no ha arrancado bien tras actualizarse. ¿Volver a la versión anterior (v{v})? Tus partidas no se tocan.': 'ECLIPSE did not start properly after updating. Go back to the previous version (v{v})? Your saves are not touched.',
  'Volver': 'Go back', 'Seguir con esta': 'Keep this one', 'Ahora tienes ECLIPSE v{v}.': 'You now have ECLIPSE v{v}.',
  'Actualizar los juegos automáticamente': 'Update games automatically', 'Descarga sola la versión nueva. Si estás jugando, espera a que cierres el juego.': 'Downloads the new version by itself. If you are playing, it waits until you close the game.',
  'Recibir versiones de prueba': 'Get test versions', 'Solo tu cuenta las ve.': 'Only your account can see them.',
  'Versiones de ECLIPSE': 'ECLIPSE versions', 'Se publican desde GitHub Actions. Aquí decides quién las recibe.': 'They are published from GitHub Actions. Here you decide who gets them.',
  'solo probadores': 'testers only', 'todos': 'everyone', 'Pasar a estable': 'Move to stable', 'Pasar a pruebas': 'Move to testing', 'Retirar': 'Withdraw', 'Activar': 'Activate', 'Pruebas': 'Testing', 'Estable': 'Stable', 'Retirada': 'Withdrawn',
  '¿Dar el build {b} a todos los jugadores?': 'Give build {b} to all players?', 'Todavía no hay versiones.': 'There are no versions yet.',
  'Clave de firma': 'Signing key', 'Clave de firma incorrecta.': 'Wrong signing key.',
  '🔒 Para <b>publicar y firmar</b> una versión necesitas tu clave de firma.': '🔒 To <b>publish and sign</b> a version you need your signing key.',
  'El servidor de STUDIO ECLIPSE no responde: puede estar en pausa. Puedes jugar a la versión instalada; las descargas volverán cuando se reactive.': 'The STUDIO ECLIPSE server is not responding: it may be paused. You can play the installed version; downloads will return when it is back.',
  'La descarga está dañada y se ha borrado. Tu juego sigue como estaba. Pulsa REINTENTAR.': 'The download is damaged and has been deleted. Your game is as it was. Press RETRY.',
  'ECLIPSE está abierto. Ciérralo e inténtalo de nuevo.': 'ECLIPSE is open. Close it and try again.', 'ECLIPSE ya está abierto.': 'ECLIPSE is already open.', 'Todo correcto: ECLIPSE está intacto.': 'All good: ECLIPSE is intact.',
});
const ECL = 'eclipse';
let eclSet = null, eclTried = 0, eclTimer = null;
async function autoEclipse() {
  clearTimeout(eclTimer);
  if (!eclSet) try { eclSet = await invoke('eclipse_settings') || { auto: true, canal: 'estable' }; } catch { return; }
  paintEclSet(); autoOthers();
  const c = catOf(ECL);
  if (!me || !eclSet.auto || !c.checked || !c.update_available || eclTried === c.build || installing === ECL || queue.includes(ECL)) return;
  let open = running.includes(ECL);
  if (!open) try { open = await invoke('eclipse_open'); } catch { /* se comprobará al instalar */ }
  if (open) { line(ECL, '', tr('Hay una versión nueva. Se instalará al cerrar ECLIPSE.')); renderGame(); eclTimer = setTimeout(autoEclipse, 10000); return; }
  eclTried = c.build; // un intento por versión: si falla o se pausa, manda el jugador
  enqueue(ECL);
}
/** Los demás juegos también se actualizan solos, cuando no se está jugando. Un intento por versión. */
const autoTried = {};
function autoOthers() {
  if (!me || !eclSet || !eclSet.auto || running.length) return;
  for (const g of games) {
    const c = catOf(g.slug), s = g.slug;
    if (s === ECL || !c.checked || !c.update_available || autoTried[s] === c.version || installing === s || queue.includes(s) || paused.has(s)) continue;
    autoTried[s] = c.version; enqueue(s);
  }
}
function paintEclSet() {
  $('setEclAuto').checked = eclSet.auto; $('setEclTest').checked = eclSet.canal === 'pruebas';
  $('rowEclTest').classList.toggle('hidden', !canTest());
}
async function saveEclSet() {
  eclSet = { ...eclSet, auto: $('setEclAuto').checked, canal: $('setEclTest').checked ? 'pruebas' : 'estable' };
  try { await invoke('eclipse_settings_save', { auto: eclSet.auto, canal: eclSet.canal }); eclTried = 0; await checkEclVersion(); } catch (err) { toast(errMsg(err), 'err'); }
}
$('setEclAuto').addEventListener('change', saveEclSet);
$('setEclTest').addEventListener('change', saveEclSet);
/** Pregunta por ECLIPSE y por los juegos instalados. */
async function checkEclVersion() {
  if (!me || installing === ECL) return;
  const l = [ECL, ...games.map((g) => g.slug).filter((s) => s !== ECL && s !== installing && catOf(s).installed)];
  try { (await invoke('get_catalogs', { games: l, offline: false })).forEach((c) => { cats[c.game] = { ...c, checked: true }; }); } catch { return; }
  renderAll(); autoEclipse();
}
setInterval(checkEclVersion, 3600000);

async function repairEclipse() {
  $('libStatus').classList.remove('hidden');
  line(ECL, 'busy', tr('Revisando los archivos…')); checking = ECL;
  let v; try { v = await invoke('verify_game', { game: ECL }); } catch (err) { v = { ok: false, err }; }
  checking = null;
  if (v.ok) return line(ECL, 'ok', tr(v.message));
  if (v.err && v.err.code !== 'NOT_INSTALLED') return line(ECL, 'err', errMsg(v.err));
  toast(tr('ECLIPSE está dañado. Se está descargando de nuevo…')); enqueue(ECL, true);
}
// Canal de la versión instalada (o de la que se instalaría).
function eclChannel(c) {
  const ch = c.installed && c.installed.build !== c.build ? chans()[c.installed.build] : c.channel;
  return ch === 'pruebas' ? tr('Pruebas') + ' · ' + tr('solo probadores') : ch === 'estable' ? tr('Estable') + ' · ' + tr('todos') : '';
}
async function backEclipse(failed) {
  const v = catOf(ECL).previous; if (!v) return;
  if (!await ask(trf(failed ? 'ECLIPSE no ha arrancado bien tras actualizarse. ¿Volver a la versión anterior (v{v})? Tus partidas no se tocan.' : '¿Volver a ECLIPSE v{v}? Tus partidas no se tocan, pero una versión más antigua podría no entender una partida guardada con la nueva.', { v }), { ok: tr('Volver') })) return;
  try { const i = await invoke('eclipse_rollback'); line(ECL, 'ok', trf('Ahora tienes ECLIPSE v{v}.', { v: i.version })); } catch (err) { line(ECL, 'err', errMsg(err)); toast(errMsg(err), 'err'); }
  await refreshCats(); loadStorage();
}

// ---------- Versiones (owner) ----------
// Aviso de build nueva: el loader del owner mira cada pocos minutos si se ha publicado otra.
const buildKey = () => 'buildSeen:' + me, seenBuild = () => Number(localStorage.getItem(buildKey())) || 0;
let buildTold = 0;
function buildsSeen(l) { if (l.length) localStorage.setItem(buildKey(), Math.max(seenBuild(), l[0].build)); $('buildBadge').classList.add('hidden'); }
async function watchBuilds() {
  if (!me || !isOwner()) return $('buildBadge').classList.add('hidden');
  let l; try { l = await invoke('eclipse_versions') || []; } catch { return; }
  const v = l[0]; if (!v || !me) return;
  if (localStorage.getItem(buildKey()) === null) return buildsSeen(l); // la primera vez no hay nada que comparar
  const fresh = v.build > seenBuild(); $('buildBadge').classList.toggle('hidden', !fresh);
  if (!fresh || buildTold === v.build) return;
  buildTold = v.build;
  popup({ icon: ico('download'), title: trf('Nueva build de ECLIPSE: v{v} (build {b})', { v: v.version, b: v.build }), text: tr(v.canal === 'estable' ? 'Ya la reciben todos. Pulsa para verla' : 'Está en pruebas. Pulsa para verla'), ms: 20000, sound: 'done', go: () => switchView('admin', 'publish') });
  checkEclVersion();
}
setInterval(watchBuilds, 3 * 60000);
async function loadEclVersions() {
  let l; try { l = await invoke('eclipse_versions') || []; } catch (err) { return fail($('eclVers'), err); }
  $('eclVers')._list = l; const seen = seenBuild(); buildsSeen(l);
  setHtml($('eclVers'), l.map((v) => `<div class="row"><span class="row-t"><b>v${esc(v.version)} · build ${v.build}${v.build > seen ? ` <i class="tag2">${tr('Nueva')}</i>` : ''}</b><small>${fmtBytes(v.tamano)} · ${esc(fmtDate(v.creada))}</small><small class="${v.fallos ? 'bad' : ''}">${useText(v)}</small>${opinText(v)}</span><i class="tag2">${tr(!v.activa ? 'Retirada' : v.canal === 'estable' ? 'Estable' : 'Pruebas')}</i><button class="btn ghost sm" data-canal="${v.build}">${tr(v.canal === 'estable' ? 'Pasar a pruebas' : 'Pasar a estable')}</button><button class="btn ghost sm" data-activa="${v.build}">${tr(v.activa ? 'Retirar' : 'Activar')}</button></div>`).join('') || `<p class="muted">${tr('Todavía no hay versiones.')}</p>`);
}
$('eclVers').addEventListener('click', async (e) => {
  const b = e.target.closest('button'); if (!b) return;
  const v = $('eclVers')._list.find((x) => String(x.build) === (b.dataset.canal || b.dataset.activa)); if (!v) return;
  const canal = b.dataset.canal ? (v.canal === 'estable' ? 'pruebas' : 'estable') : v.canal, activa = b.dataset.activa ? !v.activa : v.activa;
  if (canal === 'estable' && activa && !await ask(trf('¿Dar el build {b} a todos los jugadores?', { b: v.build }))) return;
  b.disabled = true;
  try { await invoke('eclipse_version_set', { build: v.build, canal, activa }); } catch (err) { toast(errMsg(err), 'err'); }
  $('eclVers')._html = ''; loadEclVersions(); checkEclVersion();
});

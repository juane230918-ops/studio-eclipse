'use strict';
// STUDIO ECLIPSE — datos del feedback, cierres por error del juego e ideas con votos.
Object.assign(EN, {
  'El launcher': 'The launcher', 'Se enviará con tu mensaje: {d}': 'Sent with your message: {d}', '{g} sin instalar': '{g} not installed', 'Adjuntar el registro del juego': 'Attach the game log', 'Ayuda a encontrar el fallo. Es lo último que anotó ECLIPSE; se quita el nombre de tu carpeta personal.': 'Helps find the bug. It is the last thing ECLIPSE wrote down; the name of your personal folder is removed.',
  'ECLIPSE se ha cerrado por un error': 'ECLIPSE closed because of an error', 'Pulsa para contarnos qué estabas haciendo': 'Click to tell us what you were doing',
  'Probar versiones': 'Try versions', 'Recibe las versiones de prueba de ECLIPSE antes que nadie.': 'Gets ECLIPSE test versions before anyone else.',
  'Llegan antes que a nadie y pueden tener fallos.': 'They arrive before anyone else gets them and may have bugs.', 'Ya eres probador de ECLIPSE': 'You are now an ECLIPSE tester', 'Pulsa para activar las versiones de prueba': 'Click to turn on test versions',
  '{n} jugadores · {p} partidas · {f} con error': '{n} players · {p} sessions · {f} with errors', 'Aún no la ha jugado nadie': 'Nobody has played it yet',
  'Mejor feedback': 'Better feedback', 'Tus mensajes llevan la versión del juego y tu sistema, y puedes adjuntar el registro.': 'Your messages include the game version and your system, and you can attach the log.', 'Probadores': 'Testers', 'Quien tenga el rol recibe las versiones de prueba de ECLIPSE antes que nadie.': 'Anyone with the role gets ECLIPSE test versions before everyone else.',
  'Enviar un mensaje': 'Send a message', 'Ideas': 'Ideas', 'Propón ideas y vota las de los demás. Las más votadas suben.': 'Suggest ideas and vote for others. The most voted go up.', 'Proponer una idea': 'Suggest an idea', 'Tu idea': 'Your idea', 'Cuéntala en una frase': 'Say it in one sentence', 'Explícala un poco más (opcional)': 'Explain a bit more (optional)', 'Publicar idea': 'Publish idea', 'Idea publicada': 'Idea published',
  'Todas': 'All', 'Nueva': 'New', 'Planeada': 'Planned', 'En marcha': 'In progress', 'Hecha': 'Done', 'Descartada': 'Discarded', 'Todavía no hay ideas. ¡Propón la primera!': 'There are no ideas yet. Suggest the first one!', 'No hay ideas aquí.': 'No ideas here.', 'Votar': 'Vote', 'Quitar mi voto': 'Remove my vote', '¿Borrar esta idea?': 'Delete this idea?', 'Estado de la idea': 'Idea status', 'borró una idea de {u}: {d}': 'deleted an idea by {u}: {d}',
});
LOG.idea_del = ['trash', 'borró una idea de {u}: {d}'];

// ======================= DATOS DEL MENSAJE =======================
let fbInfo = null, fbAsk = 0;
/** Enseña lo que se va a adjuntar antes de enviarlo. */
async function loadFbInfo() {
  const game = $('fbGame').value, n = ++fbAsk; let i = null;
  try { i = await invoke('feedback_info', { game: game || 'eclipse' }); } catch { /* se enviará sin datos */ }
  if (n !== fbAsk) return;
  fbInfo = i;
  const about = game ? (i && i.version ? `${gameTitle(game)} ${i.version}` : trf('{g} sin instalar', { g: gameTitle(game) })) : `${tr('El launcher')} v${appVersion}`;
  $('fbVer').textContent = trf('Se enviará con tu mensaje: {d}', { d: [about, i && i.sistema].filter(Boolean).join(' · ') });
  paintFbLog();
}
function paintFbLog() { $('fbLogRow').classList.toggle('hidden', !(fbInfo && fbInfo.registro && fbKind === 'bug' && $('fbGame').value === 'eclipse')); }
$('fbGame').addEventListener('change', loadFbInfo);
document.querySelectorAll('.fb-kind').forEach((b) => b.addEventListener('click', paintFbLog));
const fbData = () => { const game = $('fbGame').value; return { game, title: game ? gameTitle(game) : '', log: $('fbLog').checked && !$('fbLogRow').classList.contains('hidden') }; };

/** ECLIPSE se ha cerrado mal: un aviso pequeño, sin tapar nada. No se envía nada solo. */
function eclipseCrashed() {
  popup({ icon: ico('flag'), title: tr('ECLIPSE se ha cerrado por un error'), text: tr('Pulsa para contarnos qué estabas haciendo'), ms: 15000, go: () => { fbTab('msg'); openFeedback('bug'); $('fbGame').value = 'eclipse'; $('fbLog').checked = true; loadFbInfo(); } });
}

// ======================= PROBADORES =======================
const canTest = () => isOwner() || !!perms.can_test;
/** Avisa una vez a quien acaba de recibir el permiso. */
function tellTester() {
  const k = 'testerTold:' + me; if (isOwner() || !perms.can_test) return localStorage.removeItem(k);
  if (localStorage.getItem(k)) return; localStorage.setItem(k, '1');
  if (eclSet && eclSet.canal === 'pruebas') return;
  popup({ icon: ico('pad'), title: tr('Ya eres probador de ECLIPSE'), text: tr('Pulsa para activar las versiones de prueba'), ms: 12000, go: () => switchView('settings', 'games') });
}
const useText = (v) => (v.partidas ? trf('{n} jugadores · {p} partidas · {f} con error', { n: v.jugadores, p: v.partidas, f: v.fallos }) : tr('Aún no la ha jugado nadie'));

// ======================= IDEAS =======================
const STATES = { nueva: 'Nueva', planeada: 'Planeada', en_marcha: 'En marcha', hecha: 'Hecha', descartada: 'Descartada' };
let ideas = null, ideaFilter = '';
function fbTab(t) {
  document.querySelectorAll('#fbTabs button').forEach((b) => b.classList.toggle('on', b.dataset.t === t));
  $('fbCard').classList.toggle('hidden', t !== 'msg'); $('ideasBox').classList.toggle('hidden', t !== 'ideas');
  if (t === 'ideas') loadIdeas();
}
$('fbTabs').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) fbTab(b.dataset.t); });
async function loadIdeas() {
  try { ideas = await social('ideas_list') || []; } catch (err) { return fail($('ideasList'), err); }
  renderIdeas();
}
function renderIdeas() {
  const open = (i) => !['hecha', 'descartada'].includes(i.estado), l = ideas.filter((i) => (ideaFilter ? i.estado === ideaFilter : i.estado !== 'descartada'));
  setHtml($('ideasFilter'), ['', ...Object.keys(STATES)].filter((s) => !s || s === ideaFilter || ideas.some((i) => i.estado === s)).map((s) => `<button class="chip-b${s === ideaFilter ? ' on' : ''}" data-f="${s}">${tr(s ? STATES[s] : 'Todas')}</button>`).join(''));
  setHtml($('ideasList'), l.map((i) => `<div class="idea"><button class="id-v${i.votada ? ' on' : ''}" data-vote="${i.id}" aria-pressed="${i.votada}" title="${tr(i.votada ? 'Quitar mi voto' : 'Votar')}" ${open(i) ? '' : 'disabled'}>${ico('up')}<b>${i.votos}</b></button>
    <div class="id-t"><b>${esc(i.title)}</b>${i.body ? `<p>${esc(i.body)}</p>` : ''}<small>${esc(i.username)} · ${esc(fmtDate(i.created_at))}</small></div>
    <div class="id-r">${isOwner() ? `<select class="in" data-state="${i.id}" aria-label="${tr('Estado de la idea')}">${Object.entries(STATES).map(([k, t]) => `<option value="${k}"${k === i.estado ? ' selected' : ''}>${tr(t)}</option>`).join('')}</select>` : `<i class="tag2 st-${i.estado}">${tr(STATES[i.estado])}</i>`}${i.mia || canMod() ? `<button class="fr-b no" data-del="${i.id}" title="${tr('Borrar')}" aria-label="${tr('Borrar')}">×</button>` : ''}</div></div>`).join('')
    || `<div class="empty">${ico('star')}<p>${tr(ideas.length ? 'No hay ideas aquí.' : 'Todavía no hay ideas. ¡Propón la primera!')}</p></div>`);
}
$('ideasFilter').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { ideaFilter = b.dataset.f; renderIdeas(); } });
$('ideasList').addEventListener('click', async (e) => {
  const b = e.target.closest('button'); if (!b) return;
  const i = ideas.find((x) => String(x.id) === (b.dataset.vote || b.dataset.del)); if (!i) return;
  if (b.dataset.del && !await ask(tr('¿Borrar esta idea?'), { ok: tr('Borrar') })) return;
  b.disabled = true;
  try {
    if (b.dataset.del) { await social('idea_delete', { p_id: i.id }); ideas = ideas.filter((x) => x !== i); }
    else { const on = !i.votada; i.votos = await social('idea_vote', { p_id: i.id, p_on: on }); i.votada = on; } // no se reordena bajo el ratón
  } catch (err) { toast(errMsg(err), 'err'); b.disabled = false; }
  $('ideasList')._html = null; renderIdeas();
});
$('ideasList').addEventListener('change', async (e) => {
  const s = e.target.closest('[data-state]'); if (!s) return;
  const i = ideas.find((x) => String(x.id) === s.dataset.state);
  try { await social('idea_state', { p_id: i.id, p_estado: s.value }); i.estado = s.value; } catch (err) { toast(errMsg(err), 'err'); }
  $('ideasList')._html = null; renderIdeas();
});
$('btnIdea').addEventListener('click', () => sheet({ title: tr('Proponer una idea'), cls: 'narrow', body: `<label class="field"><span>${tr('Tu idea')}</span><input id="idTitle" class="in" maxlength="80" placeholder="${tr('Cuéntala en una frase')}"></label><label class="field"><span>${tr('Descripción')}</span><textarea id="idBody" class="in" rows="4" maxlength="600" placeholder="${tr('Explícala un poco más (opcional)')}"></textarea></label>`, foot: `<span class="grow"></span><button class="btn gold" data-s="ok">${tr('Publicar idea')}</button>` }, async (a, b) => {
  b.disabled = true;
  try { await social('idea_add', { p_title: $('idTitle').value, p_body: $('idBody').value }); closeSheet(); toast(tr('Idea publicada'), 'ok'); ideaFilter = ''; await loadIdeas(); } catch (err) { b.disabled = false; toast(errMsg(err), 'err'); }
}));

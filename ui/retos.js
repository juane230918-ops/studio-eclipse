'use strict';
// STUDIO ECLIPSE — v2.5: reto de la semana entre amigos.
Object.assign(EN, {
  'Reto de la semana': 'Weekly challenge', 'Juega 3 horas esta semana': 'Play 3 hours this week', 'Juega 4 días distintos, al menos 20 minutos cada uno': 'Play on 4 different days, at least 20 minutes each', 'Juega 1 hora y media en un solo día': 'Play an hour and a half in a single day', 'Entre tú y tus amigos, sumad 10 horas (30 minutos tuyos como mínimo)': 'You and your friends: add up 10 hours (at least 30 minutes yours)',
  'Acaba en {t}': 'Ends in {t}', 'Premio: {n} monedas': 'Prize: {n} coins', 'Si acabas primero y otro amigo también lo completa, +100 el lunes.': 'If you finish first and another friend completes it too, +100 on Monday.', 'Completado': 'Completed', 'Recoger {n} monedas': 'Collect {n} coins', 'Premio recogido: +{n} monedas': 'Prize collected: +{n} coins', 'Quedaste primero la semana pasada': 'You finished first last week', 'Premio del reto pendiente': 'Challenge prize waiting',
  '{n} de {m} días': '{n} of {m} days', '{n} de {m}': '{n} of {m}', '{n} días': '{n} days', '1 día': '1 day', 'Retar': 'Challenge', 'Retado': 'Challenged', 'Reto enviado a {u}': 'Challenge sent to {u}', 'Añade amigos para competir con ellos.': 'Add friends to compete with them.', 'Buscar amigos': 'Find friends', 'La próxima semana: {r}': 'Next week: {r}',
  '¡Reto de la semana completado!': 'Weekly challenge completed!', 'Pulsa para recoger tus monedas': 'Click to collect your coins', '⚔️ ¡Te reto! {r}. Yo llevo {v}. ¿Me ganas?': '⚔️ I challenge you! {r}. I am at {v}. Can you beat me?',
  'Cada lunes, un reto nuevo con tus amigos. Complétalo y gana monedas.': 'Every Monday, a new challenge with your friends. Complete it and win coins.', '¿Estable o en pruebas?': 'Stable or testing?', 'Junto a JUGAR, los probadores ven qué versión de ECLIPSE tienen.': 'Next to PLAY, testers see which ECLIPSE version they have.', 'Reta a un amigo': 'Challenge a friend', 'Un clic y le llega tu desafío por el chat.': 'One click and your challenge reaches them by chat.',
});
const RETOS = { horas: 'Juega 3 horas esta semana', dias: 'Juega 4 días distintos, al menos 20 minutos cada uno', maraton: 'Juega 1 hora y media en un solo día', equipo: 'Entre tú y tus amigos, sumad 10 horas (30 minutos tuyos como mínimo)' };
let reto = null, retoAll = false;
function paintEvBadge(live) {
  const n = (live === undefined ? evs.events.filter((e) => evState(e) === 'live').length : live) + (reto && reto.monedas ? 1 : 0);
  $('evBadge').textContent = n || ''; $('evBadge').classList.toggle('hidden', !n);
}
const retoVal = (n) => (reto.tipo === 'dias' ? (n === 1 ? tr('1 día') : trf('{n} días', { n })) : fmtPlaytime(n * 60));
async function loadReto() {
  if (!me) return; const who = me;
  let r; try { r = await social('reto_semana'); } catch { return; } // sin conexión o sin el SQL nuevo: no se enseña
  if (who !== me || !r || !RETOS[r.tipo]) return;
  reto = r; renderReto(); paintEvBadge();
  const k = 'retoTold:' + me + ':' + r.acaba, mine = r.filas.find((f) => f.yo);
  if (mine && mine.hecho && !r.cobrado && !localStorage.getItem(k)) { localStorage.setItem(k, '1'); popup({ icon: ico('trophy'), title: tr('¡Reto de la semana completado!'), text: tr('Pulsa para recoger tus monedas'), cls: 'ach-pop', sound: 'ach', ms: 9000, go: () => switchView('events') }); }
}
function renderReto() {
  if (!reto) return setHtml($('retoBox'), '');
  const rows = reto.filas, mine = rows.find((f) => f.yo), team = reto.tipo === 'equipo';
  const now = team ? rows.reduce((a, f) => a + f.minutos, 0) : mine.valor, pct = Math.min(100, Math.round(now / reto.meta * 100));
  const prog = reto.tipo === 'dias' ? trf('{n} de {m} días', { n: now, m: reto.meta }) : trf('{n} de {m}', { n: fmtPlaytime(now * 60), m: fmtPlaytime(reto.meta * 60) });
  const told = (f) => localStorage.getItem(`reto:${me}:${f.id}:${reto.acaba}`), show = retoAll ? rows : rows.filter((f, i) => i < 5 || f.yo);
  setHtml($('retoBox'), `<article class="reto"><div class="rt-h">${ico('trophy')}<span><small>${tr('Reto de la semana')} · ${trf('Acaba en {t}', { t: until(reto.acaba) })}</small><b>${tr(RETOS[reto.tipo])}</b></span>${reto.monedas ? `<button class="btn gold sm" data-cobrar>${trf('Recoger {n} monedas', { n: reto.monedas })}</button>` : mine.hecho ? `<i class="tag2">${tr('Completado')}</i>` : `<i class="rt-p">${trf('Premio: {n} monedas', { n: 200 })}</i>`}</div>
    <div class="pbar" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100"><div class="pfill" style="width:${pct}%"></div></div><p class="rt-n"><b>${prog}</b>${reto.primero ? `<span>${tr('Quedaste primero la semana pasada')}</span>` : rows.length > 1 ? `<span>${tr('Si acabas primero y otro amigo también lo completa, +100 el lunes.')}</span>` : ''}</p>
    ${rows.length > 1 ? show.map((f) => `<div class="rt-f${f.yo ? ' me' : ''}"><i>${f.puesto}</i><button class="rt-u" data-card="${esc(f.username)}">${avatarHtml(f, 'sm')}${colorSpan('', f.username, f.color)}</button>${f.hecho ? ico('check') : ''}<b>${retoVal(f.valor)}</b>${f.yo ? '<span class="rt-b"></span>' : `<button class="btn ghost sm rt-b" data-retar="${esc(f.id)}" ${told(f) ? 'disabled' : ''}>${tr(told(f) ? 'Retado' : 'Retar')}</button>`}</div>`).join('') + (show.length < rows.length ? `<button class="more" data-mas>${tr('Ver más')}</button>` : '') : `<p class="muted">${tr('Añade amigos para competir con ellos.')} <button class="link" data-amigos>${tr('Buscar amigos')}</button></p>`}
    <small class="rt-s">${trf('La próxima semana: {r}', { r: tr(RETOS[reto.siguiente] || '') })}</small></article>`);
}
$('retoBox').addEventListener('click', async (e) => {
  const b = e.target.closest('button'); if (!b || b.disabled) return;
  if ('mas' in b.dataset) { retoAll = true; return renderReto(); }
  if ('amigos' in b.dataset) { e.stopPropagation(); return openFriends(true); }
  if ('cobrar' in b.dataset) {
    b.disabled = true;
    try { const r = await social('reto_cobrar'); if (r.ganado) { progress.coins = r.coins; play('ach'); coinRain(); toast(trf('Premio recogido: +{n} monedas', { n: r.ganado }), 'ok'); renderEconomy(); } await loadReto(); } catch (err) { b.disabled = false; toast(errMsg(err), 'err'); }
    return;
  }
  const f = b.dataset.retar && reto.filas.find((x) => String(x.id) === b.dataset.retar); if (!f) return;
  b.disabled = true;
  try {
    await invoke('dm_send', { to: f.id, body: trf('⚔️ ¡Te reto! {r}. Yo llevo {v}. ¿Me ganas?', { r: tr(RETOS[reto.tipo]), v: retoVal(reto.filas.find((x) => x.yo).valor) }) });
    localStorage.setItem(`reto:${me}:${f.id}:${reto.acaba}`, '1'); toast(trf('Reto enviado a {u}', { u: f.username }), 'ok'); renderReto();
  } catch (err) { b.disabled = false; toast(errMsg(err), 'err'); }
});
document.querySelector('.nav-item[data-view="events"]').addEventListener('click', loadReto);
function startReto() { reto = null; retoAll = false; renderReto(); loadReto(); }
setInterval(() => { if (me && !document.hidden) loadReto(); }, 5 * 60000);

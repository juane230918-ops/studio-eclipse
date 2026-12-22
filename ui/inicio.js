'use strict';
// STUDIO ECLIPSE — primer uso guiado, buscador de Ajustes y Administración, avisos discretos y modo ligero.

Object.assign(EN, {
  'Hola, {u}': 'Hi, {u}', 'Elige una cara para empezar. Puedes cambiarla cuando quieras.': 'Pick a face to start with. You can change it whenever you want.', 'Elegir una foto…': 'Choose a photo…', 'Siguiente': 'Next', 'Seguir sin foto': 'Continue without a photo', 'Saltar': 'Skip',
  'Aquí empieza todo': 'This is where it begins', 'Se instala con un clic y se actualiza solo. Mientras descarga puedes seguir mirando el launcher.': 'It installs with one click and updates itself. You can keep looking around while it downloads.', 'Instalar más tarde': 'Install later',
  'Ya puedes jugar': 'You can play now', 'Ya casi está': 'Almost there', 'Mientras tanto, elige el color de tu launcher.': 'Meanwhile, pick the colour of your launcher.', 'Entrar': 'Go in', 'Avatar {n}': 'Avatar {n}',
  'Primeros pasos': 'First steps', 'Pon tu foto': 'Set your photo', 'Instala ECLIPSE': 'Install ECLIPSE', 'Juega tu primera partida': 'Play your first session', 'Añade un amigo': 'Add a friend', 'Quitar esta lista': 'Remove this list', 'Primeros pasos completados. ¡A jugar!': 'First steps completed. Time to play!',
  'Buscar en Ajustes…': 'Search settings…', 'Buscar en Administración…': 'Search administration…', 'Nada coincide con esa búsqueda.': 'Nothing matches that search.', 'Ajuste': 'Setting',
  'Launcher': 'Launcher', 'Tú': 'You', 'Avisos y privacidad': 'Notices and privacy', 'Chat': 'Chat', 'Estudio': 'Studio', 'Versiones': 'Versions', 'Temporada y monedas': 'Season and coins',
  'Puntos de novedades en el menú': 'News dots in the menu', 'Un punto discreto cuando hay algo nuevo. Los mensajes y las solicitudes se avisan siempre.': 'A discreet dot when there is something new. Messages and requests are always shown.', 'Hay novedades': 'There is something new',
  'Tu cuenta': 'Your account', 'Nombre de usuario, contraseña y cerrar sesión.': 'Username, password and sign out.', 'Tu estado': 'Your status', 'Disponible, ausente, ocupado o invisible.': 'Available, away, busy or invisible.', 'Cambiar': 'Change', 'Abrir': 'Open',
  'Modo ligero automático': 'Automatic light mode', 'Si el PC va justo, apaga los efectos por ti.': 'If the PC struggles, it turns effects off for you.', 'Tu PC iba justo y he apagado los efectos. Puedes volver a encenderlos en Ajustes.': 'Your PC was struggling, so effects are now off. You can turn them back on in Settings.',
  'Publicar otro juego a mano': 'Publish another game by hand', 'Bloquear la firma': 'Lock signing', 'Firma bloqueada': 'Signing locked', '(sin correo)': '(no email)',
});

// ======================= PRIMER USO =======================
const FACES = [44, 212, 265, 338, 155, 8];
let wlStep = -1, wlTimer = null, wlPic = '';
/** Un eclipse del color elegido, dibujado aquí mismo. */
function drawFace(hue) {
  const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = c.height = 256;
  const sky = g.createRadialGradient(128, 128, 20, 128, 128, 190);
  sky.addColorStop(0, `hsl(${hue} 45% 26%)`); sky.addColorStop(1, `hsl(${hue + 24} 48% 7%)`); g.fillStyle = sky; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 40; i++) { const a = i * 2.4, r = 70 + (i * 37) % 110; g.fillStyle = `hsl(${hue} 60% 90% / ${0.15 + (i % 5) / 8})`; g.beginPath(); g.arc(128 + Math.cos(a) * r, 128 + Math.sin(a) * r, 0.7 + (i % 3) * 0.6, 0, 7); g.fill(); }
  const glow = g.createRadialGradient(128, 128, 56, 128, 128, 118);
  glow.addColorStop(0, `hsl(${hue} 95% 82%)`); glow.addColorStop(0.18, `hsl(${hue} 85% 60% / .75)`); glow.addColorStop(1, `hsl(${hue} 80% 50% / 0)`); g.fillStyle = glow; g.beginPath(); g.arc(128, 128, 118, 0, 7); g.fill();
  g.fillStyle = '#080709'; g.beginPath(); g.arc(128, 128, 60, 0, 7); g.fill();
  const spark = g.createRadialGradient(171, 86, 0, 171, 86, 26); spark.addColorStop(0, '#fff'); spark.addColorStop(0.3, `hsl(${hue} 95% 85% / .8)`); spark.addColorStop(1, 'transparent'); g.fillStyle = spark; g.fillRect(140, 55, 62, 62);
  return c.toDataURL('image/png');
}
const stepsKey = () => 'pasos:' + me;
function maybeWelcome() {
  if (localStorage.getItem('welcomed') === '1') return;
  localStorage.setItem(stepsKey(), '1'); wlPic = ''; showWelcome(0); renderSteps();
}
function showWelcome(step) {
  wlStep = step; $('wlBox')._html = null; drawWelcome();
  $('welcomeOverlay').classList.remove('hidden');
  clearInterval(wlTimer); wlTimer = step ? setInterval(drawWelcome, 600) : null; // la descarga cambia sola
  const b = $('wlBox').querySelector('.btn.gold'); if (b) b.focus();
}
function closeWelcome() {
  localStorage.setItem('welcomed', '1'); clearInterval(wlTimer); wlTimer = null; wlStep = -1;
  $('welcomeOverlay').classList.add('hidden'); renderSteps();
}
function drawWelcome() {
  if (wlStep < 0) return;
  const s = stateOf('eclipse'), dots = `<div class="wl-d" aria-hidden="true">${[0, 1, 2].map((i) => `<i class="${i === wlStep ? 'on' : ''}"></i>`).join('')}</div>`;
  const art = `<div class="wl-art"><div class="hero-eclipse"></div></div>`;
  const pct = prog && prog.total > 0 ? Math.min(100, Math.round((prog.done / prog.total) * 100)) : 0;
  const live = s === 'installing' || s === 'queued' || s === 'paused';
  if (wlStep === 0) {
    setHtml($('wlBox'), `<h2>${trf('Hola, {u}', { u: esc(me) })}</h2><p class="muted">${tr('Elige una cara para empezar. Puedes cambiarla cuando quieras.')}</p>
      <div class="wl-f">${FACES.map((h, i) => `<button data-w="face" data-h="${h}" class="${wlPic === String(h) ? 'on' : ''}" aria-label="${trf('Avatar {n}', { n: i + 1 })}"><img src="${drawFace(h)}" alt=""></button>`).join('')}</div>
      <button class="btn ghost sm" data-w="photo">${ico('image')}${tr('Elegir una foto…')}</button>${dots}<button class="btn gold" data-w="1">${tr(wlPic ? 'Siguiente' : 'Seguir sin foto')}</button>`);
  } else if (wlStep === 1) {
    const can = s === 'install';
    setHtml($('wlBox'), `${art}<h2>${tr('Aquí empieza todo')}</h2><p class="muted">${tr('Se instala con un clic y se actualiza solo. Mientras descarga puedes seguir mirando el launcher.')}</p>${dots}
      ${can ? `<button class="btn gold" data-w="inst">${tr('INSTALAR')} ECLIPSE</button><button class="link" data-w="2">${tr('Instalar más tarde')}</button>` : `<button class="btn gold" data-w="2">${tr('Siguiente')}</button>`}`);
  } else {
    setHtml($('wlBox'), `${art}<h2>${tr(s === 'play' ? 'Ya puedes jugar' : 'Ya casi está')}</h2>${live ? `<div class="wl-p"><div class="pbar"><div class="pfill" style="width:${pct}%"></div></div><b>${pct}%</b></div>` : ''}
      <p class="muted">${tr('Mientras tanto, elige el color de tu launcher.')}</p><div class="thms">${Object.entries(THEMES).map(([k, t]) => `<button class="thm${k === themeNow() ? ' on' : ''}" data-w="theme" data-t="${k}" style="--c:${t[1]}" aria-label="${tr(t[0])}"></button>`).join('')}</div>${dots}
      ${s === 'play' ? `<button class="btn gold" data-w="play">${tr('JUGAR')}</button><button class="link" data-w="end">${tr('Entrar')}</button>` : `<button class="btn gold" data-w="end">${tr('Entrar')}</button>`}`);
  }
}
async function setFace(hue) {
  wlPic = String(hue); drawWelcome();
  const img = drawFace(hue);
  await invoke('set_avatar_data', { data: img }); applyAvatar(img); applyCosmetics(); await publishAvatar(img); award('ach_avatar'); renderSteps();
}
$('wlBox').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-w]'); if (!b) return;
  const w = b.dataset.w;
  try {
    if (w === 'face') await setFace(Number(b.dataset.h));
    else if (w === 'photo') { if (await chooseAvatar()) showWelcome(1); }
    else if (w === 'inst') { act('eclipse'); showWelcome(2); }
    else if (w === 'theme') { localStorage.setItem('theme', b.dataset.t); applyTheme(); scene.game(null); drawWelcome(); }
    else if (w === 'end') closeWelcome();
    else if (w === 'play') { closeWelcome(); act('eclipse'); }
    else showWelcome(Number(w));
  } catch (err) { toast(errMsg(err), 'err'); }
});
$('wlSkip').addEventListener('click', closeWelcome);

/** Lista de primeros pasos en la Biblioteca. Solo la ven las cuentas nuevas, hasta que la terminan o la quitan. */
function renderSteps() {
  const box = $('stepsBox'), on = !!me && localStorage.getItem(stepsKey()) === '1' && wlStep < 0;
  box.classList.toggle('hidden', !on); if (!on) return;
  const s = stateOf('eclipse'), list = [
    ['photo', 'Pon tu foto', hasAvatar], ['inst', 'Instala ECLIPSE', ['play', 'running', 'update'].includes(s)],
    ['play', 'Juega tu primera partida', !!(plays.eclipse && plays.eclipse.launches)], ['friend', 'Añade un amigo', friendCount() > 0]];
  const done = list.filter((x) => x[2]).length;
  if (done === list.length) { localStorage.removeItem(stepsKey()); box.classList.add('hidden'); if (box._html) toast(tr('Primeros pasos completados. ¡A jugar!'), 'ok'); return; }
  setHtml(box, `<div class="fs-h"><b>${tr('Primeros pasos')}</b><small>${done}/${list.length}</small><button class="md" data-f="x" title="${tr('Quitar esta lista')}" aria-label="${tr('Quitar esta lista')}">×</button></div>
    <div class="fs">${list.map(([k, t, ok]) => `<button data-f="${k}" class="${ok ? 'ok' : ''}"${ok ? ' disabled' : ''}><i>${ok ? '✓' : ''}</i>${tr(t)}</button>`).join('')}</div>`);
}
$('stepsBox').addEventListener('click', (e) => {
  const b = e.target.closest('[data-f]'); if (!b) return;
  const f = b.dataset.f;
  if (f === 'x') { localStorage.removeItem(stepsKey()); renderSteps(); }
  if (f === 'photo') chooseAvatar();
  if (f === 'inst') act('eclipse');
  if (f === 'play') { if (stateOf('eclipse') === 'play') act('eclipse'); else openGame('eclipse'); }
  if (f === 'friend') openFriends(true);
});

// ======================= BUSCADOR DE AJUSTES Y ADMINISTRACIÓN =======================
const plainTxt = (t) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
// Lo que se hace en cada sección de Administración y no se ve en su título.
const ADMIN_FIND = {
  overview: ['Reportes sin revisar', 'Avisar a todos', 'Escribir una noticia', 'Añadir un juego'], publish: ['Versiones de ECLIPSE', 'Probadores', 'Publicar otro juego a mano', 'Clave de firma'], gameach: ['Nuevo logro', 'Vincular el juego con el launcher'],
  players: ['Silenciar en el chat', 'Dar o quitar monedas', 'Limpiar foto y descripción'], moderation: ['Reportes', 'Silenciados ahora'], deleted: ['Mensajes borrados'], chatcfg: ['Nuevo canal', 'Palabras prohibidas'], audit: ['Historial'], team: ['Permisos sueltos', 'Equipo'],
  economy: ['Temporada del pase', 'Códigos canjeables', 'Monedas de prueba'],
};
/** Todo lo que se puede encontrar en una pantalla: [sección, texto, elemento]. */
function findables(view) {
  const v = document.querySelector(`.view[data-view="${view}"]`), out = [];
  v.querySelectorAll('.sec-nav [data-sec]').forEach((b) => {
    if (b.classList.contains('hidden')) return;
    const sec = b.dataset.sec, name = b.textContent.trim(); out.push({ sec, t: name, in: '', el: null });
    if (view === 'admin') return (ADMIN_FIND[sec] || []).filter((t) => tr(t) !== name).forEach((t) => out.push({ sec, t: tr(t), in: name, el: null }));
    v.querySelectorAll(`[data-secpane="${sec}"] :is(.toggle-row, .card:not(.rows))`).forEach((el) => {
      const h = el.querySelector('b, h3'), d = el.querySelector('small, p'); if (h && !el.classList.contains('hidden')) out.push({ sec, t: h.textContent.trim(), more: d ? d.textContent : '', in: name, el });
    });
  });
  return out;
}
const matches = (view, q) => findables(view).filter((x) => q.split(/\s+/).every((w) => plainTxt(x.t + ' ' + (x.more || '') + ' ' + x.in).includes(w)));
function goFound(view, x) {
  switchView(view, x.sec); if (!x.el) return;
  x.el.scrollIntoView({ block: 'center' }); x.el.classList.remove('found'); void x.el.offsetWidth; x.el.classList.add('found');
}
[['settings', 'Buscar en Ajustes…'], ['admin', 'Buscar en Administración…']].forEach(([view, ph]) => {
  const nav = document.querySelector(`.view[data-view="${view}"] .sec-nav`), box = document.createElement('div');
  box.className = 'sn-find'; box.innerHTML = `<input class="in" type="search" spellcheck="false" data-i18n-ph="${ph}" placeholder="${ph}" aria-label="${ph}"><div class="sn-res"></div>`;
  nav.prepend(box);
  const inp = box.firstChild, res = box.lastChild; let hits = [];
  const draw = () => {
    const q = plainTxt(inp.value.trim()); nav.classList.toggle('finding', !!q); hits = q ? matches(view, q).slice(0, 9) : [];
    res.innerHTML = !q ? '' : hits.map((x, i) => `<button data-n="${i}"><span>${esc(x.t)}${x.in ? `<small>${esc(x.in)}</small>` : ''}</span></button>`).join('') || `<p class="muted">${tr('Nada coincide con esa búsqueda.')}</p>`;
  };
  const open = (i) => { const x = hits[i]; if (!x) return; inp.value = ''; draw(); goFound(view, x); };
  inp.addEventListener('input', draw);
  inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') open(0); if (e.key === 'Escape') { e.stopPropagation(); inp.value = ''; draw(); } });
  res.addEventListener('click', (e) => { const b = e.target.closest('[data-n]'); if (b) open(b.dataset.n); });
});
/** Los ajustes también salen en el buscador general (Ctrl+K). */
const quickSettings = (q) => (q.length < 3 ? [] : [['settings', 'Ajuste', 'gear'], ...(isStaff() ? [['admin', 'Administración', 'lock']] : [])]
  .flatMap(([view, k, i]) => matches(view, q).filter((x) => x.in && plainTxt(x.t).includes(q)).map((x) => ({ t: x.t, k: tr(k), i: ico(i), f: () => goFound(view, x) }))));

// ======================= AVISOS DISCRETOS =======================
const applyDots = () => document.documentElement.classList.toggle('no-dots', localStorage.getItem('dots') === '0');
applyDots();
$('setDots').addEventListener('change', () => { localStorage.setItem('dots', $('setDots').checked ? '1' : '0'); applyDots(); });
$('btnSetAccount').addEventListener('click', () => switchView('profile', 'account'));
$('btnSetStatus').addEventListener('click', (e) => { e.stopPropagation(); $('profileBtn').click(); });

// ======================= MODO LIGERO =======================
// Mide de verdad: si el equipo es modesto y el fondo va a tirones dos veces seguidas, apaga los efectos.
const autoLight = () => localStorage.getItem('fxAuto') !== '0';
const modestPc = () => (navigator.hardwareConcurrency || 8) <= 4 || (navigator.deviceMemory || 8) <= 4;
const pace = { n: 0, ms: 0, bad: 0, warm: 0 };
function measureFrame(gap) {
  if (!autoLight() || !fxOn() || !modestPc() || gap > 1000) return;
  if (pace.warm < 90) { pace.warm++; return; } // el arranque siempre va cargado
  pace.n++; pace.ms += gap;
  if (pace.ms < 5000) return;
  pace.bad = pace.ms / pace.n > 50 ? pace.bad + 1 : 0; pace.n = pace.ms = 0; // menos de 20 imágenes por segundo
  if (pace.bad < 2) return;
  pace.bad = 0; localStorage.setItem('fx', '0'); scene.update(); $('setFx').checked = false;
  toast(tr('Tu PC iba justo y he apagado los efectos. Puedes volver a encenderlos en Ajustes.'));
}
$('setFxAuto').addEventListener('change', () => localStorage.setItem('fxAuto', $('setFxAuto').checked ? '1' : '0'));
$('setFx').addEventListener('change', () => { if ($('setFx').checked) { localStorage.setItem('fxAuto', '0'); $('setFxAuto').checked = false; } }); // si los quiere, manda quien juega
function loadQuiet() { $('setDots').checked = localStorage.getItem('dots') !== '0'; $('setFxAuto').checked = autoLight(); }

'use strict';
// STUDIO ECLIPSE — copias de las partidas, novedades al actualizar ECLIPSE y resumen de tu aventura.
Object.assign(EN, {
  'Copias de tus partidas': 'Copies of your saves', 'Se guarda una copia al terminar de jugar y antes de cada cambio de versión. El launcher nunca toca tus partidas originales.': 'A copy is kept when you finish playing and before every version change. The launcher never touches your original saves.',
  'Hacer una copia ahora': 'Make a copy now', 'Abrir las copias': 'Open the copies', 'Abrir mis partidas': 'Open my saves', 'Todavía no hay copias.': 'There are no copies yet.', 'Copia guardada': 'Copy saved', 'No hay nada nuevo que copiar.': 'There is nothing new to copy.',
  'Al terminar de jugar': 'After playing', 'Antes de cambiar de versión': 'Before changing version', 'Hecha por ti': 'Made by you', 'Cómo recuperar una copia': 'How to restore a copy',
  'Cierra ECLIPSE. Abre las copias, entra en la que quieras y copia su contenido en la carpeta de tus partidas.': 'Close ECLIPSE. Open the copies, go into the one you want and copy its contents into your saves folder.',
  'ECLIPSE se ha actualizado': 'ECLIPSE has been updated', 'Ya tienes la versión {v}': 'You now have version {v}', 'Ahora no': 'Not now', 'Versión {v}. Pulsa para ver las novedades': 'Version {v}. Click to see what is new',
  'Tu aventura': 'Your adventure', 'Una imagen con tus horas, tu nivel y tus logros.': 'An image with your hours, level and achievements.', 'Ver mi resumen': 'See my summary', 'Compartir en el chat': 'Share in chat', 'Copiar imagen': 'Copy image', 'Imagen copiada': 'Image copied', 'No se ha podido copiar la imagen.': 'The image could not be copied.',
  'Títulos de los juegos': 'Game titles', 'Cada juego puede tener su color, su tamaño o su propio logo.': 'Each game can have its own colour, size or logo.', 'Inventario nuevo': 'New inventory', 'Mira cómo te queda todo y cámbialo con un clic.': 'See how everything looks on you and change it with one click.',
  'Grupos para jugar': 'Groups to play', 'Invita a un amigo a un grupo y después al grupo a jugar.': 'Invite a friend to a group, then invite the group to play.', 'Tus partidas, a salvo': 'Your saves, safe', 'El launcher guarda copias de tus partidas de ECLIPSE.': 'The launcher keeps copies of your ECLIPSE saves.', 'Tus horas, nivel y logros en una imagen para compartir.': 'Your hours, level and achievements in an image to share.', 'ECLIPSE al día': 'ECLIPSE up to date', 'Se actualiza solo y puedes volver a la versión anterior.': 'It updates itself and you can go back to the previous version.',
  'TIEMPO JUGADO': 'TIME PLAYED', 'PARTIDAS': 'SESSIONS', 'NIVEL': 'LEVEL', 'LOGROS': 'ACHIEVEMENTS', 'AMIGOS': 'FRIENDS', 'El que más has jugado: {g}': 'Most played: {g}', 'Hasta el {d}': 'Up to {d}', 'Mi aventura en STUDIO ECLIPSE': 'My adventure at STUDIO ECLIPSE',
});

// ======================= COPIAS DE LAS PARTIDAS =======================
const SAVE_WHY = { partida: 'Al terminar de jugar', version: 'Antes de cambiar de versión', manual: 'Hecha por ti' };
async function loadSaves() {
  let l = []; try { l = await invoke('saves_list') || []; } catch { /* sin copias */ }
  setHtml($('savesList'), l.slice(0, 6).map((c) => `<div class="row"><span class="row-t"><b>${esc(new Date(c.at * 1000).toLocaleString(dLocale(), { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }))}</b><small>${tr(SAVE_WHY[c.motivo] || '')} · ${fmtBytes(c.bytes)}</small></span></div>`).join('') || `<p class="muted">${tr('Todavía no hay copias.')}</p>`);
  $('btnSavesOpen').disabled = !l.length;
}
$('btnSavesNow').addEventListener('click', async () => {
  const b = $('btnSavesNow'); b.disabled = true;
  try { const c = await invoke('saves_copy'); toast(tr(c ? 'Copia guardada' : 'No hay nada nuevo que copiar.'), c ? 'ok' : undefined); await loadSaves(); } catch (err) { toast(errMsg(err), 'err'); }
  b.disabled = false;
});
[['btnSavesOpen', false], ['btnSavesOrig', true]].forEach(([id, original]) => $(id).addEventListener('click', () => invoke('saves_open', { original }).catch((err) => toast(errMsg(err), 'err'))));

// ======================= NOVEDADES AL ACTUALIZAR ECLIPSE =======================
/** ¿ECLIPSE ha pasado a una versión más nueva? */
const eclipseNewer = (before) => { const i = catOf('eclipse').installed; return !!(before && i && i.build > (before.build || 0)); };
/** Se abre solo si se pulsa el aviso de la esquina. */
function eclipseNews() {
  const c = catOf('eclipse'), i = c.installed; if (!i) return;
  const news = (c.build === i.build && c.news) || [];
  sheet({ title: tr('ECLIPSE se ha actualizado'), cls: 'narrow', body: `<p class="up-v">${esc(trf('Ya tienes la versión {v}', { v: 'v' + i.version }))}</p>${news.map((n) => (n.body ? `<div class="up-n">${esc(n.body)}</div>` : '')).join('')}`,
    foot: `<button class="btn ghost" data-s="no">${tr('Ahora no')}</button><span class="grow"></span><button class="btn gold" data-s="play">${tr('JUGAR')}</button>` }, (a) => { closeSheet(); if (a === 'play') playGame('eclipse'); });
}

// ======================= TU AVENTURA =======================
const loadImg = (src) => new Promise((ok) => { if (!/^data:image\//.test(src || '')) return ok(null); const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; });
async function recapImage() {
  const W = 1200, H = 675, c = document.createElement('canvas'), g = c.getContext('2d'); c.width = W; c.height = H;
  await document.fonts.ready;
  const css = getComputedStyle(document.documentElement), v = (n) => css.getPropertyValue(n).trim(), gold = v('--gold'), light = v('--gold-lt'), serif = getComputedStyle(document.querySelector('.hero-title')).fontFamily, sans = getComputedStyle(document.body).fontFamily;
  g.fillStyle = '#0a090d'; g.fillRect(0, 0, W, H);
  // Eclipse: corona, disco y anillo
  const X = 965, Y = 300, R = 150, halo = g.createRadialGradient(X, Y, R * .9, X, Y, R * 3.6);
  halo.addColorStop(0, light); halo.addColorStop(.09, gold); halo.addColorStop(1, 'transparent');
  g.globalAlpha = .5; g.fillStyle = halo; g.fillRect(0, 0, W, H); g.globalAlpha = 1;
  const face = await loadImg(myAvatar);
  g.save(); g.beginPath(); g.arc(X, Y, R, 0, 7); g.clip(); g.fillStyle = '#060508'; g.fillRect(X - R, Y - R, R * 2, R * 2);
  if (face) { const k = Math.max(R * 2 / face.width, R * 2 / face.height); g.drawImage(face, X - face.width * k / 2, Y - face.height * k / 2, face.width * k, face.height * k); }
  else { g.fillStyle = light; g.font = `600 130px ${serif}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText((me || '?')[0].toUpperCase(), X, Y + 6); }
  g.restore(); g.strokeStyle = light; g.lineWidth = 5; g.beginPath(); g.arc(X, Y, R + 5, 0, 7); g.stroke();
  // Textos: si no caben, se encogen
  const text = (s, x, y, size, color, o = {}) => { g.textAlign = o.center ? 'center' : 'left'; g.textBaseline = 'alphabetic'; g.fillStyle = color; let z = size; do g.font = `${o.w || 600} ${z}px ${o.f || sans}`; while (g.measureText(s).width > (o.max || 620) && --z > 12); g.fillText(s, x, y); };
  const lv = levelOf({ total_seconds: myStats.total_seconds, achievements: progress.achievements }).n, top = Object.entries(plays).filter(([s, p]) => p.seconds && gameOf(s)).sort((a, b) => b[1].seconds - a[1].seconds)[0];
  text(tr('Mi aventura en STUDIO ECLIPSE').toUpperCase(), 70, 100, 19, gold);
  text(me || '', 70, 178, 70, '#f3ead6', { f: serif });
  const cells = [['TIEMPO JUGADO', fmtPlaytime(myStats.total_seconds)], ['PARTIDAS', String(myStats.times_played)], ['NIVEL', String(lv)], ['LOGROS', `${ACHS.filter((a) => progress.achievements.includes(a.code)).length} / ${ACHS.length}`], ['AMIGOS', String(friends.filter((f) => f.status === 'accepted').length)]];
  cells.forEach(([k, val], i) => { const x = 70 + (i % 2) * 320, y = 285 + Math.floor(i / 2) * 115; text(tr(k), x, y, 15, '#a99f8b', { max: 290 }); text(val, x, y + 50, 46, light, { f: serif, max: 290 }); });
  if (top) text(trf('El que más has jugado: {g}', { g: gameTitle(top[0]) }), 70, 622, 21, '#d8cdb6', { w: 500, max: 660 });
  text(trf('Hasta el {d}', { d: new Date().toLocaleDateString(dLocale(), { day: 'numeric', month: 'long', year: 'numeric' }) }), X, 622, 17, '#a99f8b', { w: 500, center: true, max: 380 });
  return c;
}
$('btnRecap').addEventListener('click', async () => {
  const b = $('btnRecap'); b.disabled = true;
  let c; try { c = await recapImage(); } catch (err) { b.disabled = false; return toast(errMsg(err), 'err'); }
  b.disabled = false;
  sheet({ title: tr('Tu aventura'), body: `<img class="recap" src="${c.toDataURL('image/png')}" alt="${esc(tr('Mi aventura en STUDIO ECLIPSE'))}">`, foot: `<button class="btn ghost" data-s="copy">${tr('Copiar imagen')}</button><span class="grow"></span><button class="btn gold" data-s="chat">${tr('Compartir en el chat')}</button>` }, async (a) => {
    if (a === 'chat') { closeSheet(); goChannel(); return setPic('chat', c.toDataURL('image/webp', .9)); } // se adjunta; enviarla lo decide la persona
    try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': new Promise((ok) => c.toBlob(ok, 'image/png')) })]); toast(tr('Imagen copiada'), 'ok'); } catch { toast(tr('No se ha podido copiar la imagen.'), 'err'); }
  });
});

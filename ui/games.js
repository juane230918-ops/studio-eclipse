'use strict';
// STUDIO ECLIPSE — biblioteca de juegos: portadas, ficha, cola de descargas y editor (owner).
// Usa las utilidades de app.js ($, tr, trf, esc, invoke, toast…). Se carga después de app.js.

let games = [];        // fichas, en orden
let cats = {};         // slug -> versión publicada + lo instalado
let plays = {};        // slug -> { seconds, launches, last_played }
let running = [];      // juegos abiertos ahora
let cur = 'eclipse';   // juego cuya ficha se muestra
let installing = null; // juego que se está descargando
let prog = null;       // último progreso recibido
let queue = [];        // juegos en espera
const paused = new Set(), queueForce = new Set();
const lines = {};      // slug -> { kind, text } de la línea de estado
let newsHistory = [];
let libFilter = 'all';
let favs = []; try { favs = JSON.parse(localStorage.getItem('favs')) || []; } catch { /* lista dañada */ }
let libSort = localStorage.getItem('libSort') || 'def';

const gameOf = (slug) => games.find((g) => g.slug === slug);
const gameTitle = (slug) => (gameOf(slug) || {}).title || String(slug || '').toUpperCase();
const catOf = (slug) => cats[slug] || {};
const hueOf = (slug) => [...slug].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 360, 7); // color propio de cada juego
const isVideo = (u) => /\.(mp4|webm)$/i.test(u || '');

Object.assign(EN, {
  'Todos': 'All', 'Instalados': 'Installed', 'Buscar juego…': 'Search games…',
  '▶ TRÁILER': '▶ TRAILER', 'Gestionar': 'Manage', 'Editar ficha': 'Edit page', 'Capturas': 'Screenshots',
  'Acerca del juego': 'About the game', 'JUEGO': 'GAME', 'Juegos instalados': 'Installed games', 'Mis juegos': 'My games',
  'Elige el juego y su <b>.exe</b> (o la carpeta exportada de Godot). STUDIO ECLIPSE lo comprime, lo <b>cifra</b> y genera el paquete y el catálogo listos para subir a GitHub.': 'Choose the game and its <b>.exe</b> (or the exported Godot folder). STUDIO ECLIPSE compresses it, <b>encrypts</b> it and creates the package and catalog ready to upload to GitHub.',
  'Elige dónde guardar los dos archivos': 'Choose where to save the two files',
  'En <i>Tag</i> escribe la etiqueta que te indique el launcher al generar el paquete.': 'In <i>Tag</i>, type the label the launcher shows you when it creates the package.',
  'Arrastra los <b>dos archivos</b> generados (el <code>.pak</code> y el <code>.json</code>), sin cambiarles el nombre.': 'Drag in the <b>two files</b> (the <code>.pak</code> and the <code>.json</code>) without renaming them.',
  'Instala y juega a todos nuestros juegos desde la Biblioteca.': 'Install and play all our games from the Library.',
  'Gracias por unirte y apoyar el proyecto. Aquí tienes tu casa para jugar a nuestros juegos y estar al día.': 'Thanks for joining and supporting the project. This is your home to play our games and stay up to date.',
  'PORTADA (vertical, 600×800)': 'COVER (portrait, 600×800)', 'FONDO (imagen 1920×1080 o vídeo corto)': 'BACKGROUND (1920×1080 image or short video)',
  'NOMBRE DEL JUEGO': 'GAME NAME', 'IDENTIFICADOR (no se puede cambiar después)': 'IDENTIFIER (cannot be changed later)',
  'GÉNERO': 'GENRE', 'ORDEN': 'ORDER', 'ESTADO': 'STATUS', 'Disponible': 'Available', 'Próximamente': 'Coming soon', 'Oculto (solo tú y los probadores)': 'Hidden (only you see it)',
  'FRASE CORTA': 'TAGLINE', 'TRÁILER (enlace de YouTube, opcional)': 'TRAILER (YouTube link, optional)', 'DESCRIPCIÓN': 'DESCRIPTION',
  'CAPTURAS (hasta 12)': 'SCREENSHOTS (up to 12)', 'Borrar juego': 'Delete game', 'GUARDAR': 'SAVE',
  'ACTUALIZAR': 'UPDATE', 'REANUDAR': 'RESUME', 'PAUSAR': 'PAUSE', 'EN COLA ✕': 'QUEUED ✕', 'JUGANDO': 'PLAYING', 'PRÓXIMAMENTE': 'COMING SOON', 'COMPROBANDO…': 'CHECKING…',
  'INSTALANDO…': 'INSTALLING…', 'VER FICHA': 'VIEW GAME',
  'Instalado y listo para jugar': 'Installed and ready to play', 'Instalado': 'Installed', 'Actualización': 'Update', 'Jugando': 'Playing', 'En cola': 'Queued', 'Oculto': 'Hidden', 'En pausa': 'Paused',
  '+ Añadir juego': '+ Add game', 'No hay juegos que coincidan.': 'No games match.',
  'Nueva versión de {g} disponible (v{v}).': 'New {g} version available (v{v}).',
  'Tiempo jugado': 'Time played', 'Última partida': 'Last played', 'Versión instalada': 'Installed version', 'Última versión': 'Latest version', 'Tamaño': 'Size', 'Descarga': 'Download', 'Publicada': 'Released',
  'Sin jugar': 'Not played', 'Hoy': 'Today', 'Ayer': 'Yesterday',
  '{g} está instalado y listo para jugar.': '{g} is installed and ready to play.', '{g} instalado y listo': '{g} installed and ready',
  'Descarga en pausa. Pulsa REANUDAR cuando quieras.': 'Download paused. Press RESUME whenever you like.',
  '{g} en ejecución. ¡Disfruta!': '{g} is running. Enjoy!', 'Iniciando {g}…': 'Starting {g}…',
  '¿Desinstalar {g}? Se borrarán los archivos del juego de este equipo.': 'Uninstall {g}? The game files will be deleted from this computer.',
  '{g} desinstalado.': '{g} uninstalled.', 'Revisando los archivos…': 'Checking files…', 'Revisando los archivos… {p} %': 'Checking files… {p}%',
  '{n} en cola': '{n} queued', '{g} se descargará después.': '{g} will download next.',
  'Todavía no hay ninguna versión publicada.': 'No version has been published yet.',
  'No hay juegos instalados.': 'No games installed.', 'Ver': 'View', 'Últimas noticias': 'Latest news', 'Ver todas': 'See all', 'Seguir jugando': 'Keep playing', 'Destacado': 'Featured',
  'Añadir juego': 'Add game', 'Editar {g}': 'Edit {g}', 'Elegir archivo…': 'Choose file…', 'Subiendo…': 'Uploading…', 'Quitar': 'Remove', 'Añadir captura': 'Add screenshot', 'Imagen (opcional)': 'Image (optional)',
  'Imagen o vídeo': 'Image or video', 'Ponle un nombre al juego.': 'Give the game a name.',
  'El identificador solo admite minúsculas, números y guiones (de 2 a 32).': 'The identifier only allows lowercase letters, numbers and hyphens (2 to 32).',
  'Ya existe un juego con ese identificador.': 'A game with that identifier already exists.',
  'El tráiler debe ser un enlace de YouTube.': 'The trailer must be a YouTube link.',
  'Espera a que termine de subir.': 'Wait for the upload to finish.', 'Juego guardado': 'Game saved', 'Juego borrado': 'Game deleted',
  'Hay cambios sin guardar. ¿Cerrar igualmente?': 'You have unsaved changes. Close anyway?',
  '¿Borrar {g} de la biblioteca? Si solo quieres que no se vea, ponlo en "Oculto".': 'Delete {g} from the library? If you only want it not to be seen, set it to "Hidden".',
});

// ======================= CARGA =======================
async function refreshGames(source) {
  let list;
  try { list = await invoke('games_list', { source }); } catch { /* se queda lo que hubiera */ }
  if (source === 'online' && canTest()) return; // la lista completa del owner manda
  if (list) games = list;
  await refreshCats();
}
async function refreshCats(offline = false) {
  const slugs = games.map((g) => g.slug);
  if (!slugs.length) return;
  try {
    const list = await invoke('get_catalogs', { games: slugs, offline });
    list.forEach((c) => { cats[c.game] = { ...c, checked: !offline }; });
    if (!offline) setOnline(!list.some((c) => c.error && c.error.code === 'NETWORK'));
  } catch (err) { if (!offline) setOnline(false); }
  renderAll(); renderNews(); fillGameSelects();
  if (viewOpen('library')) scene.game(featured());
  if (!offline) autoEclipse();
}
async function loadGames() {
  // Primero lo guardado (aparece al instante y permite jugar sin conexión); luego lo publicado.
  try { games = await invoke('games_list', { source: 'cache' }) || []; } catch { games = []; }
  await refreshCats(true);
  loadPlays();
  if (!canTest()) await refreshGames('online'); // owner y probadores recargan con los juegos ocultos
  loadNewsHistory();
}
async function loadPlays() {
  try { plays = await invoke('play_times') || {}; } catch { plays = {}; }
  try { running = await invoke('games_running') || []; } catch { running = []; }
  scene.update(); renderAll(); renderMyGames();
  syncPlays();
}
function resetGames() { games = []; cats = {}; plays = {}; newsHistory = []; queue = []; cur = 'eclipse'; }

// Noticias de las versiones anteriores: se cargan aparte para no retrasar la biblioteca.
async function loadNewsHistory() {
  try { newsHistory = await invoke('news_history') || []; } catch { return; }
  renderNews(); renderLibNews();
}
// Noticias de versión: primero las vigentes y después las antiguas, sin repetir.
function versionNews() {
  const seen = new Set(), out = [];
  const add = (n, game, version, current) => {
    const k = game + '\n' + n.title + '\n' + (n.body || '');
    if (!seen.has(k)) { seen.add(k); out.push({ ...n, game, gameTitle: gameTitle(game), version, current }); }
  };
  const visible = (slug) => { const g = gameOf(slug); return g && g.status !== 'hidden'; };
  games.filter((g) => visible(g.slug)).forEach((g) => (catOf(g.slug).news || []).forEach((n) => add(n, g.slug, catOf(g.slug).version, true)));
  newsHistory.filter((r) => visible(r.game)).forEach((r) => (r.news || []).forEach((n) => add(n, r.game, r.version, false)));
  return out;
}

// ======================= ESTADO DE CADA JUEGO =======================
function stateOf(slug) {
  const g = gameOf(slug) || {}, c = catOf(slug), inst = c.installed;
  if (running.includes(slug)) return 'running';
  if (installing === slug) return 'installing';
  if (queue.includes(slug)) return 'queued';
  if (paused.has(slug)) return 'paused';
  if (inst && c.update_available) return 'update';
  if (inst) return 'play';
  if (g.status === 'soon') return 'soon';
  if (c.version) return 'install';
  return c.checked ? 'none' : 'wait';
}
const ACTION = {
  running: ['JUGANDO', false], queued: ['EN COLA ✕', true], paused: ['REANUDAR', true], update: ['ACTUALIZAR', true], play: ['JUGAR', true],
  soon: ['PRÓXIMAMENTE', false], install: ['INSTALAR', true], none: ['NO DISPONIBLE', false], wait: ['COMPROBANDO…', false],
};
function actionOf(slug) {
  const s = stateOf(slug);
  if (s === 'installing') return prog && prog.phase !== 'download' ? ['INSTALANDO…', false] : ['PAUSAR', true];
  return ACTION[s];
}
function act(slug) {
  switch (stateOf(slug)) {
    case 'play': return playGame(slug);
    case 'install': case 'update': case 'paused': return enqueue(slug);
    case 'installing': return invoke('pause_download').catch(() => {});
    case 'queued': queue = queue.filter((s) => s !== slug); queueForce.delete(slug); return renderAll();
  }
}
function actionBtn(slug, cls) {
  const [label, on] = actionOf(slug);
  return `<button class="btn ${cls}" data-act="${esc(slug)}"${on ? '' : ' disabled'}>${tr(label)}</button>`;
}
function line(slug, kind, text) { lines[slug] = { kind, text }; if (cur === slug) setStatus($('libStatus'), kind, text); }

function fmtAgo(epoch) {
  if (!epoch) return tr('Sin jugar');
  const d = new Date(epoch * 1000), day = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const n = Math.round((day(new Date()) - day(d)) / 86400000);
  return n <= 0 ? tr('Hoy') : n === 1 ? tr('Ayer') : fmtDate(d);
}

// ======================= ARTE =======================
// Si falta la imagen (o no carga) se ve el arte propio de debajo.
function artOf(g, kind) {
  const url = g[kind] || '';
  const own = g.slug === 'eclipse'
    ? '<div class="hero-eclipse"></div>'
    : `<div class="art-letter" style="--h:${hueOf(g.slug)}"><span>${esc(g.title.charAt(0))}</span></div>`;
  const img = !url ? '' : isVideo(url)
    ? `<video class="art-img" src="${esc(url)}" autoplay muted loop playsinline></video>`
    : `<img class="art-img" src="${esc(url)}" alt="">`;
  return own + img;
}
document.addEventListener('error', (e) => { if (e.target.matches && e.target.matches('.art-img, .nc-img, .av-img, .shots img')) e.target.remove(); }, true);
// Cambia el HTML solo si es distinto: no reinicia vídeos ni imágenes en cada refresco.
function setHtml(el, html) { if (el._html !== html) { el._html = html; el.innerHTML = html; } }

// ======================= BIBLIOTECA =======================
function renderAll() { renderLibrary(); renderGame(); renderDock(); }

function featured() {
  const played = games.filter((g) => catOf(g.slug).installed && (plays[g.slug] || {}).last_played)
    .sort((a, b) => plays[b.slug].last_played - plays[a.slug].last_played)[0];
  return played || games.find((g) => g.status === 'live') || games[0];
}
const CHIP = { running: ['Jugando', 'ok'], queued: ['En cola', ''], paused: ['En pausa', ''], update: ['Actualización', 'gold'], play: ['Instalado', 'ok'], soon: ['Próximamente', ''] };

function renderLibrary() {
  $('libBadge').classList.toggle('hidden', !games.some((g) => stateOf(g.slug) === 'update'));
  const f = featured();
  $('feat').classList.toggle('hidden', !f);
  if (f) {
    if ($('feat').dataset.game !== f.slug) { $('feat').dataset.game = f.slug; $('feat').innerHTML = '<div class="hero-art"></div><div class="feat-in"></div>'; }
    setHtml($('feat').querySelector('.hero-art'), artOf(f, 'hero'));
    const p = plays[f.slug];
    setHtml($('feat').querySelector('.feat-in'), `<span class="tag">${p && p.last_played && catOf(f.slug).installed ? tr('Seguir jugando') : tr('Destacado')}</span>
      ${titleHtml(f)}<p class="hero-desc">${esc(tr(f.tagline))}</p>
      <div class="action-row">${actionBtn(f.slug, 'gold big')}<button class="btn ghost feat-more" data-open="${esc(f.slug)}">${tr('VER FICHA')}</button>${testTag(f.slug)}</div>`);
  }
  fitTitles();
  const q = $('libSearch').value.trim().toLowerCase();
  const list = games.filter((g) => (libFilter !== 'inst' || catOf(g.slug).installed) && (libFilter !== 'fav' || favs.includes(g.slug)) && (!q || (g.title + ' ' + g.genre).toLowerCase().includes(q)));
  const pl = (g) => plays[g.slug] || {}, by = { name: (a, b) => a.title.localeCompare(b.title), recent: (a, b) => (pl(b).last_played || 0) - (pl(a).last_played || 0), time: (a, b) => (pl(b).seconds || 0) - (pl(a).seconds || 0) }[libSort];
  if (by) list.sort(by);
  list.sort((a, b) => favs.includes(b.slug) - favs.includes(a.slug)); // los favoritos, siempre delante
  const cards = list.map((g) => {
    const s = stateOf(g.slug), t = testInfo(g.slug), chip = g.status === 'hidden' ? ['Oculto', ''] : s === 'play' && t && t.mine ? ['En pruebas', 'test'] : CHIP[s];
    const pct = s === 'installing' ? `<div class="pbar gc-bar"><div class="pfill" data-fill></div></div>` : '';
    return `<article class="gc" tabindex="0" role="button" data-open="${esc(g.slug)}" aria-label="${esc(g.title)}">
      <div class="gc-art">${artOf(g, 'cover')}${chip ? `<span class="chip ${chip[1]}">${tr(chip[0])}</span>` : ''}
        <button class="gc-fav${favs.includes(g.slug) ? ' on' : ''}" data-fav="${esc(g.slug)}" aria-pressed="${favs.includes(g.slug)}" title="${tr('Favorito')}" aria-label="${tr('Favorito')}">${ico('heart')}</button><div class="gc-quick">${actionBtn(g.slug, 'gold sm')}</div>${pct}</div>
      <div class="gc-t">${esc(g.title)}</div><div class="gc-s">${esc(tr(g.genre || ''))}</div></article>`;
  }).join('');
  const add = isOwner() && !q ? `<button class="gc gc-add" id="btnGameAdd"><div class="gc-art"><span>${tr('+ Añadir juego')}</span></div></button>` : '';
  setHtml($('gameGrid'), cards + add || `<div class="muted">${tr('No hay juegos que coincidan.')}</div>`);
  renderLibNews(); paintProgress(); renderSteps();
}
function renderLibNews() {
  const anns = (announcements || []).map((a) => ({ date: a.created_at ? fmtDate(a.created_at) : '', title: a.title, body: a.body, image: a.image, tag: 'STUDIO ECLIPSE' }));
  const items = [...anns.slice(0, 2), ...versionNews().map((n) => ({ ...n, tag: n.gameTitle }))].slice(0, 3);
  $('libNews').classList.toggle('hidden', !items.length);
  setHtml($('libNews'), `<div class="lib-bar"><h2>${tr('Últimas noticias')}</h2><button class="link" data-news>${tr('Ver todas')} →</button></div>
    <div class="ln-row">${items.map((n) => `<button class="ln" data-news>${n.image ? `<img class="nc-img" src="${esc(n.image)}" alt="">` : ''}
      <span class="ln-tag">${esc(n.tag)} · ${esc(n.date || '')}</span><b>${esc(n.title)}</b><span class="ln-b">${esc(n.body || '')}</span></button>`).join('')}</div>`);
}
$('libNews').addEventListener('click', (e) => { if (e.target.closest('[data-news]')) switchView('news'); });
$('libSearch').addEventListener('input', renderLibrary);
$('libFilter').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  libFilter = b.dataset.f;
  $('libFilter').querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
  renderLibrary();
});
$('libSort').value = libSort;
$('libSort').addEventListener('change', () => { libSort = $('libSort').value; localStorage.setItem('libSort', libSort); renderLibrary(); });
function onLibClick(e) {
  const fv = e.target.closest('[data-fav]');
  if (fv) { const s = fv.dataset.fav; favs = favs.includes(s) ? favs.filter((x) => x !== s) : [...favs, s]; localStorage.setItem('favs', JSON.stringify(favs)); return renderLibrary(); }
  const a = e.target.closest('[data-act]');
  if (a) return act(a.dataset.act);
  if (e.target.closest('#btnGameAdd')) return openEditor(null);
  const o = e.target.closest('[data-open]');
  if (o) openGame(o.dataset.open);
}
$('feat').addEventListener('click', onLibClick);
$('gameGrid').addEventListener('click', onLibClick);
$('gameGrid').addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('.gc[data-open]')) openGame(e.target.dataset.open); });

// ======================= FICHA =======================
function openGame(slug) { cur = slug; $('gpMenu').classList.add('hidden'); switchView('game'); }

function renderGame() {
  const g = gameOf(cur);
  if (!g) { if (games.length && !document.querySelector('[data-view="game"].view').classList.contains('hidden')) switchView('library'); return; }
  const c = catOf(cur), inst = c.installed, s = stateOf(cur);
  setHtml($('gpArt'), artOf(g, 'hero'));
  paintTitle($('gpTitle'), g);
  $('gpGenre').textContent = tr(g.genre || 'STUDIO ECLIPSE');
  $('gpTagline').textContent = tr(g.tagline || '');
  const [label, on] = actionOf(cur);
  $('btnAction').textContent = tr(label);
  $('btnAction').disabled = !on;
  $('btnTrailer').classList.toggle('hidden', !g.trailer);
  // Menú: solo lo que tiene sentido ahora
  const idle = !!inst && !['installing', 'running', 'queued'].includes(s);
  $('gpMenu').querySelectorAll('[data-m]').forEach((b) => b.classList.toggle('hidden', b.dataset.m === 'edit' ? !isOwner() : b.dataset.m === 'folder' ? !inst : !idle || (['fix', 'back'].includes(b.dataset.m) ? cur !== 'eclipse' : ['verify', 'repair'].includes(b.dataset.m) && cur === 'eclipse')));
  if (cur === 'eclipse') { $('btnEclBack').textContent = trf('Volver a la versión anterior (v{v})', { v: c.previous }); if (!c.previous) $('btnEclBack').classList.add('hidden'); }
  $('gpMore').classList.toggle('hidden', !inst && !isOwner());
  setHtml($('gpMenuVer'), menuVer(cur)); $('gpMenuVer').classList.toggle('hidden', !inst);

  $('updateNote').classList.toggle('hidden', s !== 'update');
  $('updateNoteText').textContent = trf('Nueva versión de {g} disponible (v{v}).', { g: g.title, v: c.version + (c.build && testInfo(cur) ? ' · build ' + c.build : '') });
  const l = lines[cur] || (c.error && s !== 'soon' ? (c.error.code === 'NO_BUILD' ? { kind: '', text: tr('Todavía no hay ninguna versión publicada.') }
    : { kind: inst ? '' : 'err', text: inst && c.error.code !== 'SERVER_DOWN' && c.error.code !== 'NEED_LOGIN' ? tr('Sin conexión. Puedes jugar a la versión instalada.') : errMsg(c.error) }) : { kind: '', text: '' });
  setStatus($('libStatus'), l.kind, l.text);
  $('libStatus').classList.toggle('hidden', !l.text);

  const p = plays[cur] || {};
  const cells = [[tr('Tiempo jugado'), p.seconds ? fmtPlaytime(p.seconds) : tr('Sin jugar')], [tr('Última partida'), fmtAgo(p.last_played)]];
  if (inst) cells.push([tr('Versión instalada'), 'v' + inst.version + (cur === 'eclipse' && canTest() && inst.build ? ' · build ' + inst.build : '')]);
  else if (c.version) cells.push([tr('Última versión'), 'v' + c.version]);
  if (c.size) cells.push([tr('Descarga'), fmtBytes(c.size)]);
  if (c.released) cells.push([tr('Publicada'), fmtDate(c.released)]);
  setHtml($('gpStats'), cells.map(([k, v]) => `<div><span>${esc(k)}</span><b>${esc(v)}</b></div>`).join(''));

  const shots = Array.isArray(g.shots) ? g.shots : [];
  $('gpShotsBox').classList.toggle('hidden', !shots.length);
  setHtml($('gpShots'), shots.map((u) => `<img src="${esc(u)}" alt="" tabindex="0">`).join(''));
  $('gpAboutBox').classList.toggle('hidden', !g.description);
  $('gpAbout').textContent = g.description || '';
  const news = c.news || [];
  $('changelog').classList.toggle('hidden', !news.length);
  $('changelogHead').textContent = trf('Novedades · v{v}', { v: c.version });
  setHtml($('changelogBody'), news.slice(0, 4).map((n) => `<div class="cl-item"><div class="cl-title">${esc(n.title)}</div>${n.body ? `<div class="cl-body">${esc(n.body)}</div>` : ''}</div>`).join(''));
  paintTest(); paintCoop();
  paintProgress();
}
$('btnAction').addEventListener('click', () => act(cur));
$('btnUpdateNow').addEventListener('click', () => { if (stateOf(cur) === 'update') enqueue(cur); });
$('btnTrailer').addEventListener('click', () => invoke('open_trailer', { url: gameOf(cur).trailer }).catch((err) => toast(errMsg(err), 'err')));
$('btnMore').addEventListener('click', () => $('gpMenu').classList.toggle('hidden'));
document.addEventListener('click', (e) => { if (!e.target.closest('#gpMore')) $('gpMenu').classList.add('hidden'); });
$('gpMenu').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-m]'); if (!b) return;
  $('gpMenu').classList.add('hidden');
  const slug = cur;
  if (b.dataset.m === 'edit') return openEditor(gameOf(slug));
  if (b.dataset.m === 'repair') return enqueue(slug, true);
  if (b.dataset.m === 'fix') return repairEclipse();
  if (b.dataset.m === 'back') return backEclipse(false);
  if (b.dataset.m === 'uninstall') return uninstall(slug);
  if (b.dataset.m === 'folder') return invoke('open_game_folder', { game: slug }).catch((err) => toast(errMsg(err), 'err'));
  $('libStatus').classList.remove('hidden');
  line(slug, 'busy', tr('Revisando los archivos…'));
  checking = slug;
  try { const v = await invoke('verify_game', { game: slug }); line(slug, v.ok ? 'ok' : 'err', v.message); }
  catch (err) { line(slug, 'err', errMsg(err)); }
  checking = null;
});
let checking = null; // juego que se está verificando
const showShot = (e) => { if (e.target.matches('img')) { $('lightbox').innerHTML = `<img src="${esc(e.target.getAttribute('src'))}" alt="">`; $('lightbox').classList.remove('hidden'); } };
$('gpShots').addEventListener('click', showShot);
$('gpShots').addEventListener('keydown', (e) => { if (e.key === 'Enter') showShot(e); });
$('lightbox').addEventListener('click', () => $('lightbox').classList.add('hidden'));
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { $('lightbox').classList.add('hidden'); $('gpMenu').classList.add('hidden'); } });

// ======================= DESCARGAS =======================
function enqueue(slug, force = false) {
  if (installing === slug || queue.includes(slug)) return;
  queue.push(slug);
  if (force) queueForce.add(slug);
  paused.delete(slug); delete lines[slug];
  if (installing) toast(trf('{g} se descargará después.', { g: gameTitle(slug) }));
  renderAll();
  runQueue();
}
async function runQueue() {
  if (installing || !queue.length) return;
  const slug = queue.shift(), force = queueForce.delete(slug), title = gameTitle(slug);
  installing = slug; prog = null;
  const before = catOf(slug).installed; let done = false;
  line(slug, 'busy', tr('Preparando la descarga…'));
  renderAll();
  try {
    await invoke('install_game', { game: slug, force }); done = true;
    line(slug, 'ok', trf('{g} está instalado y listo para jugar.', { g: title }));
    if (slug === 'eclipse') award('ach_install');
  } catch (err) {
    if (err && err.code === 'PAUSED') { paused.add(slug); line(slug, '', tr('Descarga en pausa. Pulsa REANUDAR cuando quieras.')); }
    else if (slug === 'eclipse' && err && err.code === 'IN_USE') { eclTried = 0; line(slug, 'err', errMsg(err)); }
    else { line(slug, 'err', errMsg(err)); toast(title + ': ' + errMsg(err), 'err'); }
  }
  installing = null; prog = null;
  await refreshCats();
  if (done) {
    const newer = slug === 'eclipse' && eclipseNewer(before), up = !newer && before && before.version !== catOf(slug).installed?.version;
    popup({ icon: `<span class="pop-cover">${artOf(gameOf(slug), 'cover')}</span>`, title: newer ? tr('ECLIPSE se ha actualizado') : up ? trf('{g} se ha actualizado', { g: title }) : title, text: newer || up ? trf('Versión {v}. Pulsa para ver las novedades', { v: catOf(slug).installed.version }) : tr('Instalado y listo para jugar'), sound: 'done', go: () => (newer ? eclipseNews() : openGame(slug)) });
  }
  loadStorage();
  runQueue();
}
function setProgress(p) {
  const before = prog && prog.phase;
  prog = p;
  if (!installing) return;
  if (p.message) line(installing, 'busy', p.message);
  else if (p.phase === 'download' && lines[installing]) { delete lines[installing]; renderGame(); }
  if (before !== p.phase) renderAll(); else paintProgress();
}
// Actualiza solo barras y números: se llama varias veces por segundo.
function paintProgress() {
  const mine = installing && installing === cur;
  $('progWrap').classList.toggle('hidden', !mine || !prog);
  if (!installing) return;
  const labels = { download: tr('Descargando'), verify: tr('Verificando integridad'), decrypt: tr('Descifrando'), install: tr('Instalando') };
  const p = prog || { phase: '', done: 0, total: 0, speed: 0 };
  const pct = p.total > 0 ? Math.min(100, (p.done / p.total) * 100) : 0;
  const label = labels[p.phase] || tr('Preparando la descarga…');
  const speed = p.phase === 'download' && p.speed > 0 ? fmtBytes(p.speed) + '/s' : '';
  if (mine) {
    $('progLabel').textContent = label;
    $('pfill').style.width = pct.toFixed(1) + '%';
    $('progPct').textContent = Math.round(pct) + '%';
    $('progSize').textContent = p.phase === 'download' ? `${fmtBytes(p.done)} / ${fmtBytes(p.total)}` : p.phase === 'install' ? trf('{a} / {b} archivos', { a: p.done, b: p.total }) : '';
    $('progSpeed').textContent = speed;
  }
  const fill = $('gameGrid').querySelector('[data-fill]');
  if (fill) fill.style.width = pct + '%';
  $('dockFill').style.width = pct + '%';
  $('dockPct').textContent = Math.round(pct) + '%';
  $('dockSub').textContent = [label, speed, queue.length ? trf('{n} en cola', { n: queue.length }) : ''].filter(Boolean).join(' · ');
}
function renderDock() {
  $('dock').classList.toggle('hidden', !installing);
  if (installing) $('dockName').textContent = gameTitle(installing);
  paintProgress();
}
$('dock').addEventListener('click', () => { if (installing) openGame(installing); });

// ======================= JUGAR / DESINSTALAR =======================
async function playGame(slug) {
  const g = gameTitle(slug);
  try {
    await invoke('play_game', { game: slug });
    if (!running.includes(slug)) running.push(slug);
    holdDownloads();
    toast(trf('{g} en ejecución. ¡Disfruta!', { g }), 'ok');
    delete lines[slug];
    pingPresence(); award('ach_firstplay');
    loadPlays();
  } catch (err) {
    line(slug, 'err', errMsg(err)); toast(errMsg(err), 'err');
    refreshCats(true);
  }
}
async function uninstall(slug) {
  const g = gameTitle(slug);
  if (!await ask(trf('¿Desinstalar {g}? Se borrarán los archivos del juego de este equipo.', { g }), { ok: tr('Desinstalar'), danger: true })) return;
  try { await invoke('uninstall_game', { game: slug }); line(slug, '', ''); toast(trf('{g} desinstalado.', { g }), 'ok'); }
  catch (err) { line(slug, 'err', errMsg(err)); toast(errMsg(err), 'err'); }
  await refreshCats(); loadStorage();
}
async function listenGames() {
  await T.event.listen('game-exit', ({ payload }) => { running = running.filter((s) => s !== payload); endSes(payload); setTimeout(() => { resumeDownloads(); autoOthers(); }, 800); loadPlays(); pingPresence(); loadStats(); loadPass(); social('set_activity', { p_text: '' }).catch(() => {}); setTimeout(() => flushAchs().then(showSessionAchs), 1500); });
  await T.event.listen('eclipse-failed', () => backEclipse(true));
  await T.event.listen('eclipse-crash', eclipseCrashed);
  await T.event.listen('game-link', ({ payload }) => onGameLink(payload));
  await T.event.listen('check', ({ payload: [d, t] }) => { if (checking) line(checking, 'busy', trf('Revisando los archivos… {p} %', { p: t ? Math.floor(d / t * 100) : 0 })); });
}

// ======================= AJUSTES Y PERFIL =======================
const rowHtml = (g, right) => `<div class="st-row"><div class="st-ico">${artOf(g, 'cover')}</div><b>${esc(g.title)}</b><span class="muted">${right}</span><button class="btn ghost sm" data-open="${esc(g.slug)}">${tr('Ver')}</button></div>`;
async function loadStorage() {
  loadSaves();
  const inst = games.filter((g) => catOf(g.slug).installed);
  let size = {};
  try { size = await invoke('disk_usage', { games: inst.map((g) => g.slug) }) || {}; } catch { /* sin tamaño */ }
  setHtml($('storageList'), inst.map((g) => rowHtml(g, `v${esc(catOf(g.slug).installed.version)} · ${fmtBytes(size[g.slug])}`)).join('') || `<span class="muted">${tr('No hay juegos instalados.')}</span>`);
}
function renderMyGames() {
  const list = games.filter((g) => (plays[g.slug] || {}).seconds).sort((a, b) => plays[b.slug].seconds - plays[a.slug].seconds);
  $('cardMyGames').classList.toggle('hidden', !list.length);
  setHtml($('myGames'), list.map((g) => rowHtml(g, `${fmtPlaytime(plays[g.slug].seconds)} · ${fmtAgo(plays[g.slug].last_played)}`)).join(''));
}
['storageList', 'myGames'].forEach((id) => $(id).addEventListener('click', onLibClick));

// Selectores de juego (publicar versión y feedback)
function fillGameSelects() {
  const fill = (id, list, extra = '') => {
    const el = $(id), keep = el.options.length ? el.value : null;
    setHtml(el, list.map((g) => `<option value="${esc(g.slug)}">${esc(g.title)}</option>`).join('') + extra);
    if ([...el.options].some((o) => o.value === keep)) el.value = keep;
  };
  const manual = games.filter((g) => g.slug !== 'eclipse' && !OWN_REPO.includes(g.slug));
  fill('pkGame', manual, `<option value="">—</option><option value="__new__">${tr('Añadir juego')}</option>`);
  if (!manual.length) $('pkGame').value = '';
  refreshPackBtn();
  const pub = games.filter((g) => g.status === 'live');
  fill('fbGame', pub, `<option value="">${tr('El launcher')}</option>`);
}
// Cada Release necesita una etiqueta única: la de ECLIPSE sigue como siempre.
const releaseTag = (slug, version) => (slug === 'eclipse' ? '' : slug + '-') + 'v' + version;

// ======================= SUBIR IMÁGENES (owner) =======================
async function pickMedia(folder, video) {
  const extensions = ['png', 'jpg', 'jpeg', 'webp', 'gif'].concat(video ? ['mp4', 'webm'] : []);
  const path = await pickPath({ multiple: false, directory: false, filters: [{ name: tr('Imagen o vídeo'), extensions }] });
  return path ? invoke('upload_media', { path, folder }) : null;
}
let uploads = 0;
// Recuadro para elegir una imagen: muestra la vista previa y permite quitarla.
function mediaBox(el, folder, video, label) {
  let url = '', first = '';
  const draw = (busyUp) => {
    el.innerHTML = busyUp ? `<span class="up">${tr('Subiendo…')}</span>`
      : url ? (isVideo(url) ? `<video src="${esc(url)}" autoplay muted loop></video>` : `<img src="${esc(url)}" alt="">`) + `<span class="ge-x" data-x title="${tr('Quitar')}">×</span>`
        : `<span>${tr(label)}</span>`;
  };
  el.addEventListener('click', async (e) => {
    if (e.target.closest('[data-x]')) { url = ''; return draw(); }
    if (el._busy) return;
    el._busy = true; uploads++;
    try { const p = pickMedia(folder(), video); draw(true); url = await p || url; } catch (err) { toast(errMsg(err), 'err'); }
    el._busy = false; uploads--; draw();
  });
  return { get: () => url, set: (u) => { url = first = u || ''; draw(); }, changed: () => url !== first };
}
const ncImage = mediaBox($('ncImage'), () => 'noticias', false, 'Imagen (opcional)');
ncImage.set('');

// ======================= EDITOR DE JUEGOS (owner) =======================
let editing = null, geShots = [], geBefore = '';
const slugify = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 32).replace(/-+$/, '');
const geFolder = () => { const s = editing ? editing.slug : slugify($('geSlug').value); return s.length >= 2 ? s : 'juegos'; };
const geCover = mediaBox($('geCover'), geFolder, false, 'Elegir archivo…');
const geHero = mediaBox($('geHero'), geFolder, true, 'Elegir archivo…');
const geLogo = mediaBox($('geLogo'), geFolder, false, 'Logo (opcional)');
const FIELDS = { geTitle: 'title', geGenre: 'genre', geStatus: 'status', geTagline: 'tagline', geTrailer: 'trailer', geDesc: 'description' };

function openEditor(g) {
  editing = g;
  $('geHead').textContent = g ? trf('Editar {g}', { g: g.title }) : tr('Añadir juego');
  for (const id in FIELDS) $(id).value = g ? g[FIELDS[id]] || '' : '';
  if (!g) $('geStatus').value = 'soon';
  $('geSlug').value = g ? g.slug : ''; $('geSlug').disabled = !!g; $('geSlug').dataset.auto = '1';
  $('geSort').value = g ? g.sort || 0 : Math.max(0, ...games.map((x) => x.sort || 0)) + 10;
  geCover.set(g && g.cover); geHero.set(g && g.hero);
  geShots = g && Array.isArray(g.shots) ? [...g.shots] : [];
  drawShots(); fillTitle(g); fillCoop(g);
  setStatus($('geStatusLine'), '', '');
  $('btnGeDelete').classList.toggle('hidden', !g || g.slug === 'eclipse');
  $('gameEditor').classList.remove('hidden');
  $('gameEditor').querySelector('.modal-body').scrollTop = 0;
  geBefore = JSON.stringify([readEditor(), readTitle(), readCoop()]);
  $('geTitle').focus();
}
function readEditor() {
  const o = { slug: $('geSlug').value.trim(), sort: Math.max(0, parseInt($('geSort').value, 10) || 0), cover: geCover.get(), hero: geHero.get(), shots: geShots };
  for (const id in FIELDS) o[FIELDS[id]] = $(id).value.trim();
  return o;
}
function drawShots(up) {
  $('geShots').innerHTML = geShots.map((u, i) => `<div class="ge-drop shot"><img src="${esc(u)}" alt=""><span class="ge-x" data-i="${i}" title="${tr('Quitar')}">×</span></div>`).join('')
    + (geShots.length < 12 ? `<button class="ge-drop shot" data-add>${up ? `<span class="up">${tr('Subiendo…')}</span>` : `<span>${tr('Añadir captura')}</span>`}</button>` : '');
}
$('geShots').addEventListener('click', async (e) => {
  const x = e.target.closest('[data-i]');
  if (x) { geShots.splice(Number(x.dataset.i), 1); return drawShots(); }
  if (!e.target.closest('[data-add]') || e.target.closest('.shot').querySelector('.up')) return;
  const target = geShots;
  uploads++; drawShots(true);
  try { const u = await pickMedia(geFolder(), false); if (u) target.push(u); } catch (err) { toast(errMsg(err), 'err'); }
  uploads--; drawShots();
});
$('geTitle').addEventListener('input', () => { if (!editing && $('geSlug').dataset.auto) $('geSlug').value = slugify($('geTitle').value); });
$('geSlug').addEventListener('input', () => { $('geSlug').dataset.auto = ''; });
$('btnGeClose').addEventListener('click', async () => {
  if (JSON.stringify([readEditor(), readTitle(), readCoop()]) !== geBefore && !await ask(tr('Hay cambios sin guardar. ¿Cerrar igualmente?'))) return;
  $('gameEditor').classList.add('hidden');
});
$('btnGeSave').addEventListener('click', async () => {
  const g = readEditor(), bad = (t) => setStatus($('geStatusLine'), 'err', tr(t));
  if (uploads) return bad('Espera a que termine de subir.');
  if (!g.title) return bad('Ponle un nombre al juego.');
  if (!/^[a-z0-9][a-z0-9-]{0,30}[a-z0-9]$/.test(g.slug)) return bad('El identificador solo admite minúsculas, números y guiones (de 2 a 32).');
  if (!editing && gameOf(g.slug)) return bad('Ya existe un juego con ese identificador.');
  if (g.trailer && !/^https:\/\/((www\.|m\.)?youtube\.com|youtu\.be)\//.test(g.trailer)) return bad('El tráiler debe ser un enlace de YouTube.');
  if (coopBad()) return bad('Faltan datos de Epic: son cinco.');
  $('btnGeSave').disabled = true;
  setStatus($('geStatusLine'), 'busy', tr('Guardando…'));
  try {
    await invoke('game_save', { game: g });
    await saveTitle(g, JSON.parse(geBefore)[1]); await saveCoop(g.slug);
    $('gameEditor').classList.add('hidden');
    toast(tr('Juego guardado'), 'ok');
    await refreshGames('admin');
  } catch (err) { setStatus($('geStatusLine'), 'err', errMsg(err)); }
  $('btnGeSave').disabled = false;
});
$('btnGeDelete').addEventListener('click', async () => {
  if (!editing || !await ask(trf('¿Borrar {g} de la biblioteca? Si solo quieres que no se vea, ponlo en "Oculto".', { g: editing.title }), { ok: tr('Borrar'), danger: true })) return;
  try {
    await invoke('game_delete', { game: editing.slug });
    $('gameEditor').classList.add('hidden');
    toast(tr('Juego borrado'), 'ok');
    await refreshGames('admin');
  } catch (err) { setStatus($('geStatusLine'), 'err', errMsg(err)); }
});

document.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('[data-fav]')) e.stopPropagation(); }, true);
scene.start();
applyLang();
boot();

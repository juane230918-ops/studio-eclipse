'use strict';
// STUDIO ECLIPSE — interfaz. La lógica real (cuentas, descarga, cifrado, instalación)
// está en Rust (src-tauri/src/main.rs); aquí solo se llama a esos comandos.

const $ = (id) => document.getElementById(id);
const T = window.__TAURI__;
const invoke = T ? T.core.invoke : null;

let me = null;          // usuario con sesión iniciada
let catalog = null;     // último catálogo cargado
let busy = false;
let authMode = 'login';
let appVersion = '';    // versión del launcher
let isAdminAccount = false; // la cuenta con sesión es la administradora (abre el panel sin contraseña)
let signingUnlocked = false; // true cuando se ha metido la contraseña (firma desbloqueada para publicar)
let perms = { owner: false, can_stats: false, can_news: false, can_moderate: false }; // permisos del usuario
let feedbackEnabled = false;
let fbKind = 'bug';     // tipo de feedback seleccionado
let fbShot = null;      // ruta de la captura adjunta (opcional)
let hasAvatar = false;  // si el usuario tiene foto de perfil
let presenceTimer = null;
const sessionId = (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : 'sid-' + Math.random().toString(36).slice(2) + Date.now();

// ---------- Utilidades ----------
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtBytes = (b) => {
  if (b == null) return '—';
  if (b >= 1073741824) return (b / 1073741824).toFixed(2) + ' GB';
  if (b >= 1048576) return (b / 1048576).toFixed(1) + ' MB';
  return (b / 1024).toFixed(0) + ' KB';
};
const errMsg = (e) => (e == null ? 'Error.' : typeof e === 'string' ? e : e.message || 'Error.');
function setStatus(el, kind, text) { el.className = 'status' + (el.classList.contains('inline') ? ' inline' : '') + (kind ? ' ' + kind : ''); el.querySelector('.text').textContent = text; }

// Notificación flotante (toast). kind: '' | 'ok' | 'err'
function toast(text, kind = '') {
  const box = $('toasts');
  if (!box) return;
  const t = document.createElement('div');
  t.className = 'toast' + (kind ? ' ' + kind : '');
  t.textContent = text;
  box.appendChild(t);
  requestAnimationFrame(() => t.classList.add('in'));
  setTimeout(() => { t.classList.remove('in'); setTimeout(() => t.remove(), 300); }, 3600);
}

// ======================= CUENTA =======================
document.querySelectorAll('.auth-tab').forEach((t) => t.addEventListener('click', () => {
  authMode = t.dataset.mode;
  document.querySelectorAll('.auth-tab').forEach((x) => x.classList.toggle('on', x === t));
  const isLogin = authMode === 'login';
  $('auUserField').classList.toggle('hidden', isLogin);
  $('auPass2Field').classList.toggle('hidden', isLogin);
  $('btnForgot').classList.toggle('hidden', !isLogin);
  $('auSubmit').textContent = isLogin ? 'ENTRAR' : 'CREAR CUENTA';
  setStatus($('auStatus'), '', isLogin
    ? 'Introduce tu email y contraseña.'
    : 'Crea tu cuenta: se guarda online y podrás entrar desde cualquier equipo.');
}));

$('authForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (busy) return;
  const email = $('auEmail').value.trim();
  const user = $('auUser').value.trim();
  const pass = $('auPass').value;
  const remember = $('auRemember').checked;
  const isLogin = authMode === 'login';
  if (!email || !pass) return setStatus($('auStatus'), 'err', 'Completa el email y la contraseña.');
  if (!isLogin && !user) return setStatus($('auStatus'), 'err', 'Elige un nombre de usuario.');
  if (!isLogin && pass !== $('auPass2').value) return setStatus($('auStatus'), 'err', 'Las contraseñas no coinciden.');
  busy = true;
  $('auSubmit').disabled = true;
  setStatus($('auStatus'), 'busy', isLogin ? 'Accediendo…' : 'Creando cuenta…');
  try {
    me = isLogin
      ? await invoke('login', { email, password: pass, remember })
      : await invoke('register', { email, username: user, password: pass, remember });
    enterShell();
  } catch (err) {
    // Si el registro requiere confirmar email, no es un fallo: informamos y pasamos a login.
    if (err && err.code === 'CONFIRM_EMAIL') {
      setStatus($('auStatus'), 'ok', errMsg(err));
      document.querySelector('.auth-tab[data-mode="login"]').click();
    } else {
      setStatus($('auStatus'), 'err', errMsg(err));
    }
  } finally {
    busy = false;
    $('auSubmit').disabled = false;
  }
});

$('btnLogout').addEventListener('click', async () => {
  if (!confirm('¿Seguro que quieres cerrar sesión?')) return;
  stopPresence();
  await invoke('logout');
  me = null; catalog = null; hasAvatar = false; isAdminAccount = false;
  $('shell').classList.add('hidden');
  $('auth').classList.remove('hidden');
  $('auPass').value = ''; $('auPass2').value = ''; $('auEmail').value = ''; $('auUser').value = '';
});

// ======================= SHELL =======================
function enterShell() {
  $('auth').classList.add('hidden');
  $('shell').classList.remove('hidden');
  $('pName').textContent = me;
  applyAvatar(null); // letra por defecto hasta cargar la foto
  switchView('library');
  loadCatalog();
  loadAvatar();
  startPresence();
  refreshAdminStatus().then(loadAnnouncements);
}
async function refreshAdminStatus() {
  try { isAdminAccount = await invoke('admin_status'); } catch { isAdminAccount = false; }
  try { perms = await invoke('my_permissions'); } catch { perms = { owner: isAdminAccount, can_stats: false, can_news: false, can_moderate: false }; }
  if (isAdminAccount) perms.owner = true;
}
function isOwner() { return isAdminAccount || perms.owner; }

// ---------- Foto de perfil ----------
function applyAvatar(dataUrl) {
  hasAvatar = !!dataUrl;
  const letter = (me || 'E').charAt(0).toUpperCase();
  [['avatar'], ['profAvatar']].forEach(([id]) => {
    const el = $(id);
    if (!el) return;
    if (dataUrl) { el.style.backgroundImage = `url("${dataUrl}")`; el.classList.add('has-img'); el.textContent = ''; }
    else { el.style.backgroundImage = ''; el.classList.remove('has-img'); el.textContent = letter; }
  });
  const rm = $('btnAvatarRemove');
  if (rm) rm.classList.toggle('hidden', !dataUrl);
}
async function loadAvatar() {
  try { applyAvatar(await invoke('get_avatar')); } catch { /* ignore */ }
}

// ---------- Presencia (jugadores conectados) ----------
function isPublicProfile() { return localStorage.getItem('publicProfile') !== '0'; } // público por defecto
async function pingPresence() {
  try { await invoke('heartbeat', { sid: sessionId, public: isPublicProfile() }); } catch { /* ignore */ }
  try {
    const n = await invoke('online_count');
    $('sbPlayersN').textContent = n;
    $('sbPlayers').classList.remove('hidden');
  } catch { $('sbPlayersN').textContent = '—'; }
  // Si la vista Comunidad está abierta, refresca la lista de nombres
  const cv = document.querySelector('.view[data-view="community"]');
  if (cv && !cv.classList.contains('hidden')) loadOnlineList();
}

function isStaff() { return isOwner() || perms.can_stats || perms.can_news || perms.can_moderate; }
async function loadOnlineList() {
  const box = $('onlineList');
  try {
    const staff = isStaff();
    // El staff ve nombres reales (incluso de quienes ocultan su perfil); los demás, anónimos.
    let items; // [{name, hidden}]
    if (staff) {
      const rows = await invoke('online_list_admin');
      items = (Array.isArray(rows) ? rows : []).map((r) => ({ name: r.name || 'Jugador', hidden: !!r.hidden }));
    } else {
      const names = await invoke('online_list');
      items = (names || []).map((n) => ({ name: n, hidden: false }));
    }
    $('comCount').textContent = items.length;
    if (!items.length) { box.innerHTML = '<span class="muted">No hay nadie conectado ahora mismo.</span>'; return; }
    const canClick = isOwner() || adminUnlocked || perms.can_stats;
    box.innerHTML = items.map((it) =>
      `<div class="online-row${canClick ? ' clickable' : ''}" data-name="${esc(it.name)}">
        <span class="online-dot"></span><span class="online-name">${esc(it.name)}</span>
        ${it.hidden ? '<span class="online-hidden">oculto</span>' : ''}
      </div>`).join('');
  } catch {
    box.innerHTML = '<span class="muted">No se pudo cargar la lista.</span>';
  }
}
function startPresence() {
  stopPresence();
  pingPresence();
  presenceTimer = setInterval(pingPresence, 30000);
}
function stopPresence() {
  if (presenceTimer) { clearInterval(presenceTimer); presenceTimer = null; }
}

document.querySelectorAll('.nav-item').forEach((n) => n.addEventListener('click', () => switchView(n.dataset.view)));
$('profileBtn').addEventListener('click', () => switchView('profile'));
function switchView(view) {
  document.querySelectorAll('.nav-item').forEach((n) => n.classList.toggle('on', n.dataset.view === view));
  document.querySelectorAll('.content .view').forEach((v) => v.classList.toggle('hidden', v.dataset.view !== view));
  if (view === 'news') { $('newsBadge').classList.add('hidden'); loadAnnouncements(); }
  if (view !== 'community') { stopComTimer(); closeDm(); }
  if (view === 'profile') loadProfile();
  if (view === 'settings') loadSettings();
  if (view === 'community') enterCommunity();
  if (view === 'admin') enterAdmin();
}
// Al abrir Administración: el owner y los desarrolladores con permiso entran sin contraseña.
function enterAdmin() {
  const owner = isOwner();
  const canStats = owner || perms.can_stats;
  // Quien no tenga ningún permiso ve la pantalla de contraseña (compatibilidad).
  if (!owner && !canStats && !perms.can_news && !perms.can_moderate) return;
  $('adminGate').classList.add('hidden');
  $('adminTools').classList.remove('hidden');
  // Mostrar u ocultar cada tarjeta según el permiso
  show('cardPublish', owner);
  show('cardHowto', owner);
  show('cardTeam', owner);
  show('cardUsers', canStats);
  show('cardPlayerStats', canStats);
  if (owner) { if (!$('newsRows').children.length) addNewsRow(); updateSignLock(); loadTeam(); }
  if (canStats) loadPlayerStats();
}
function show(id, on) { const el = $(id); if (el) el.classList.toggle('hidden', !on); }

// ---------- Equipo (roles) ----------
async function loadTeam() {
  const box = $('teamList');
  try {
    const rows = await invoke('team_list');
    if (!rows || !rows.length) { box.innerHTML = '<span class="muted">Aún no has dado permisos a nadie.</span>'; return; }
    box.innerHTML = rows.map((r) => {
      const tags = [r.can_stats && 'Estadísticas', r.can_news && 'Noticias', r.can_moderate && 'Moderar'].filter(Boolean).join(' · ') || 'sin permisos';
      return `<div class="team-row"><span class="team-name">${esc(r.username)}</span><span class="team-tags">${tags}</span>
        <button class="link danger" data-user="${esc(r.username)}">Quitar</button></div>`;
    }).join('');
  } catch (err) { box.innerHTML = `<span class="muted">${esc(errMsg(err))}</span>`; }
}
$('btnTeamAdd').addEventListener('click', async () => {
  const u = $('teamUser').value.trim();
  if (!u) return setStatus($('teamStatus'), 'err', 'Escribe un nombre de usuario.');
  setStatus($('teamStatus'), 'busy', 'Guardando…');
  try {
    const r = await invoke('set_role', { username: u, stats: $('teamStats').checked, news: $('teamNews').checked, moderate: $('teamMod').checked });
    if (typeof r === 'string' && r !== 'ok') { setStatus($('teamStatus'), 'err', r); return; }
    setStatus($('teamStatus'), 'ok', `Permisos dados a ${u}.`);
    $('teamUser').value = '';
    loadTeam();
  } catch (err) { setStatus($('teamStatus'), 'err', errMsg(err)); }
});
$('teamList').addEventListener('click', async (e) => {
  const btn = e.target.closest('button[data-user]');
  if (!btn) return;
  if (!confirm(`¿Quitar los permisos de ${btn.dataset.user}?`)) return;
  try { await invoke('remove_role', { username: btn.dataset.user }); loadTeam(); }
  catch (err) { setStatus($('teamStatus'), 'err', errMsg(err)); }
});
// Muestra el aviso/campo para desbloquear la firma (solo hace falta al PUBLICAR).
function updateSignLock() {
  const el = $('signLock');
  if (!el) return;
  el.classList.toggle('hidden', signingUnlocked);
}

// ---------- Discord ----------
async function openDiscord() { try { await invoke('open_discord'); } catch (e) { toast(errMsg(e), 'err'); } }
$('btnDiscord').addEventListener('click', openDiscord);
$('btnComRefresh').addEventListener('click', loadOnlineList);

// ---------- Recuperar contraseña (desde la pantalla de inicio) ----------
$('btnForgot').addEventListener('click', async () => {
  const email = $('auEmail').value.trim();
  if (!email) return setStatus($('auStatus'), 'err', 'Escribe tu email arriba y vuelve a pulsar.');
  setStatus($('auStatus'), 'busy', 'Enviando enlace…');
  try {
    await invoke('reset_password', { email });
    setStatus($('auStatus'), 'ok', 'Si el email existe, te hemos enviado un enlace para restablecer la contraseña.');
  } catch (err) { setStatus($('auStatus'), 'err', errMsg(err)); }
});

// ---------- Catálogo / biblioteca ----------
async function loadCatalog() {
  setLib('busy', 'Conectando con STUDIO ECLIPSE…');
  $('btnAction').disabled = true;
  try {
    catalog = await invoke('get_catalog');
    setLib('', '');
    setOnline(true);
  } catch (err) {
    // sin conexión: usa lo cacheado para poder JUGAR y ver noticias
    try { catalog = await invoke('get_catalog_offline'); } catch { catalog = null; }
    setLib(catalog && catalog.installed ? '' : 'err',
      catalog && catalog.installed ? 'Sin conexión. Puedes jugar a la versión instalada.' : 'Sin conexión con el servidor. ' + errMsg(err));
    setOnline(false);
  }
  renderCatalog();
  renderNews();
  renderChangelog();
}

function renderChangelog() {
  const box = $('changelog');
  const news = (catalog && catalog.news) || [];
  if (!news.length) { box.classList.add('hidden'); return; }
  $('changelogHead').textContent = 'Novedades' + (catalog && catalog.version ? ' · v' + catalog.version : '');
  $('changelogBody').innerHTML = news.slice(0, 4).map((n) =>
    `<div class="cl-item"><div class="cl-title">${esc(n.title)}</div>${n.body ? `<div class="cl-body">${esc(n.body)}</div>` : ''}</div>`).join('');
  box.classList.remove('hidden');
}

function setOnline(ok) {
  $('statusbar').classList.toggle('offline', !ok);
  $('sbState').textContent = ok ? 'En línea' : 'Sin conexión';
}

function renderCatalog() {
  const inst = catalog && catalog.installed;
  if (catalog && catalog.version) $('verLine').textContent =
    (inst ? `Instalado: v${inst.version}` : 'No instalado') +
    (catalog.size ? ` · Descarga: ${fmtBytes(catalog.size)}` : '') +
    (catalog.update_available ? ` · ¡Actualización a v${catalog.version}!` : '');
  else $('verLine').textContent = inst ? `Instalado: v${inst.version}` : 'Versión no disponible';

  const btn = $('btnAction');
  btn.disabled = false;
  $('btnUninstall').classList.toggle('hidden', !inst);
  if (inst && catalog && catalog.update_available) { btn.textContent = 'ACTUALIZAR'; btn.dataset.act = 'install'; }
  else if (inst) { btn.textContent = 'JUGAR'; btn.dataset.act = 'play'; }
  else if (catalog && catalog.version) { btn.textContent = 'INSTALAR'; btn.dataset.act = 'install'; }
  else { btn.textContent = 'NO DISPONIBLE'; btn.disabled = true; }

  // Aviso discreto de nueva versión del juego
  const hasUpdate = !!(inst && catalog && catalog.update_available);
  $('libBadge').classList.toggle('hidden', !hasUpdate);
  if (hasUpdate && !updateDismissed) {
    $('updateNoteText').textContent = 'Nueva versión de ECLIPSE disponible' + (catalog.version ? ` (v${catalog.version})` : '') + '.';
    $('updateNote').classList.remove('hidden');
  } else {
    $('updateNote').classList.add('hidden');
  }
}
let updateDismissed = false;
$('btnUpdateNow').addEventListener('click', () => { switchView('library'); $('btnAction').click(); });
$('btnUpdateDismiss').addEventListener('click', () => { updateDismissed = true; $('updateNote').classList.add('hidden'); });

let announcements = [];
async function loadAnnouncements() {
  try { announcements = await invoke('get_announcements') || []; } catch { announcements = []; }
  renderNews();
}
function renderNews() {
  const list = $('newsList');
  const canEditNews = isOwner() || perms.can_news;
  const anns = Array.isArray(announcements) ? announcements : [];
  const news = (catalog && catalog.news) || [];
  // Botón "+" solo si puede publicar
  $('btnNewsAdd').classList.toggle('hidden', !canEditNews);

  const annCards = anns.map((a) => `<article class="news-card">
    <div class="nc-top">
      <div class="nc-date">${a.created_at ? esc(fmtDate(a.created_at)) : ''}</div>
      ${canEditNews ? `<span class="nc-actions"><button class="nc-edit" data-edit="${a.id}" title="Editar">✎</button><button class="nc-del" data-ann="${a.id}" title="Borrar">×</button></span>` : ''}
    </div>
    <div class="nc-title">${esc(a.title)}</div>
    ${a.body ? `<div class="nc-body">${esc(a.body)}</div>` : ''}
  </article>`).join('');

  const verCards = news.map((n) => `<article class="news-card">
    ${n.date ? `<div class="nc-date">${esc(n.date)}</div>` : ''}
    <div class="nc-title">${esc(n.title)}</div>
    ${n.body ? `<div class="nc-body">${esc(n.body)}</div>` : ''}
    <div class="nc-cta"><span>¿Has probado esta versión? Cuéntanos qué tal</span><button class="btn ghost sm" data-fb="idea">Dar feedback</button></div>
  </article>`).join('');

  const all = annCards + verCards;
  list.innerHTML = all || '<div class="news-empty">No hay noticias por ahora.</div>';
  const total = anns.length + news.length;
  if (total) { $('newsBadge').textContent = total; $('newsBadge').classList.remove('hidden'); }
}
// Publicar / editar / borrar noticias
let editingAnnId = null;
function openComposer(ann) {
  editingAnnId = ann ? ann.id : null;
  $('ncTitle').value = ann ? ann.title : '';
  $('ncBody').value = ann && ann.body ? ann.body : '';
  $('btnNewsPublish').textContent = ann ? 'Guardar cambios' : 'Publicar';
  $('newsComposer').classList.remove('hidden');
  $('ncTitle').focus();
}
$('btnNewsAdd').addEventListener('click', () => { if ($('newsComposer').classList.contains('hidden')) openComposer(null); else $('newsComposer').classList.add('hidden'); });
$('btnNewsCancel').addEventListener('click', () => { $('newsComposer').classList.add('hidden'); editingAnnId = null; $('ncTitle').value = ''; $('ncBody').value = ''; });
$('btnNewsPublish').addEventListener('click', async () => {
  const title = $('ncTitle').value.trim(), body = $('ncBody').value.trim();
  if (!title) return setStatus($('ncStatus'), 'err', 'Ponle un título.');
  setStatus($('ncStatus'), 'busy', 'Guardando…');
  try {
    if (editingAnnId) await invoke('edit_announcement', { id: Number(editingAnnId), title, body });
    else await invoke('post_announcement', { title, body });
    editingAnnId = null;
    $('ncTitle').value = ''; $('ncBody').value = ''; $('newsComposer').classList.add('hidden');
    setStatus($('ncStatus'), '', '');
    toast('Noticia guardada', 'ok');
    loadAnnouncements();
  } catch (err) { setStatus($('ncStatus'), 'err', errMsg(err)); }
});
$('newsList').addEventListener('click', async (e) => {
  const del = e.target.closest('button[data-ann]');
  const edit = e.target.closest('button[data-edit]');
  if (edit) {
    const a = (announcements || []).find((x) => String(x.id) === edit.dataset.edit);
    if (a) openComposer(a);
    return;
  }
  if (del) {
    if (!confirm('¿Borrar esta noticia?')) return;
    try { await invoke('delete_announcement', { id: Number(del.dataset.ann) }); loadAnnouncements(); }
    catch (err) { toast(errMsg(err), 'err'); }
  }
});

const setLib = (k, t) => setStatus($('libStatus'), k, t);
function setProgress(phase, done, total, speed) {
  $('progWrap').classList.remove('hidden');
  const labels = { download: 'Descargando', verify: 'Verificando integridad', decrypt: 'Descifrando', install: 'Instalando' };
  $('progLabel').textContent = labels[phase] || 'Trabajando';
  const p = total > 0 ? Math.min(100, (done / total) * 100) : 0;
  $('pfill').style.width = p.toFixed(1) + '%';
  $('progPct').textContent = Math.round(p) + '%';
  if (phase === 'download') {
    $('progSize').textContent = `${fmtBytes(done)} / ${fmtBytes(total)}`;
    $('progSpeed').textContent = speed > 0 ? fmtBytes(speed) + '/s' : '';
  } else if (phase === 'install') {
    $('progSize').textContent = `${done} / ${total} archivos`;
    $('progSpeed').textContent = '';
  } else { $('progSpeed').textContent = ''; }
}

$('btnAction').addEventListener('click', () => {
  const act = $('btnAction').dataset.act;
  if (act === 'play') return playGame();
  if (act === 'install') return installGame();
});
$('btnPause').addEventListener('click', async () => { $('btnPause').disabled = true; try { await invoke('pause_download'); } finally { $('btnPause').disabled = false; } });

async function installGame() {
  if (busy) return;
  busy = true;
  $('btnAction').disabled = true;
  $('btnPause').classList.remove('hidden');
  $('btnUninstall').classList.add('hidden');
  setLib('busy', 'Preparando la descarga…');
  try {
    await invoke('install_game');
    catalog = await invoke('get_catalog').catch(() => catalog);
    setLib('ok', 'ECLIPSE está instalado y listo para jugar.');
    toast('ECLIPSE instalado y listo', 'ok');
  } catch (err) {
    if (err && err.code === 'PAUSED') setLib('', 'Descarga en pausa. Pulsa INSTALAR para reanudar.');
    else setLib('err', errMsg(err));
  } finally {
    busy = false;
    $('btnPause').classList.add('hidden');
    $('progWrap').classList.add('hidden');
    renderCatalog();
  }
}

async function playGame() {
  $('btnAction').disabled = true;
  setLib('busy', 'Iniciando ECLIPSE…');
  try { await invoke('play_game'); setLib('ok', 'ECLIPSE en ejecución. ¡Disfruta!'); }
  catch (err) {
    if (err && err.code === 'NOT_INSTALLED') { catalog.installed = null; renderCatalog(); }
    setLib('err', errMsg(err));
  } finally { $('btnAction').disabled = false; }
}

$('btnUninstall').addEventListener('click', async () => {
  if (!confirm('¿Desinstalar ECLIPSE? Se borrarán los archivos del juego de este equipo.')) return;
  try { await invoke('uninstall_game'); catalog.installed = null; setLib('', 'ECLIPSE desinstalado.'); renderCatalog(); }
  catch (err) { setLib('err', errMsg(err)); }
});

// ======================= ADMINISTRACIÓN =======================
$('btnAdmLogin').addEventListener('click', adminLogin);
$('admPw').addEventListener('keydown', (e) => { if (e.key === 'Enter') adminLogin(); });
async function adminLogin() {
  setStatus($('admGateStatus'), 'busy', 'Comprobando…');
  try {
    await invoke('admin_unlock', { password: $('admPw').value });
    $('admPw').value = '';
    $('adminGate').classList.add('hidden');
    $('adminTools').classList.remove('hidden');
    adminUnlocked = true;
    signingUnlocked = true; updateSignLock();
    if (!$('newsRows').children.length) addNewsRow();
    loadPlayerStats();
  } catch (err) { setStatus($('admGateStatus'), 'err', errMsg(err)); }
}
$('btnAdmLock').addEventListener('click', async () => {
  await invoke('admin_lock');
  signingUnlocked = false;
  if (isAdminAccount) {
    // La cuenta admin sigue viendo el panel; solo se vuelve a bloquear la firma.
    updateSignLock();
    toast('Firma bloqueada. El panel sigue disponible.', 'ok');
    return;
  }
  adminUnlocked = false;
  $('adminTools').classList.add('hidden');
  $('adminGate').classList.remove('hidden');
  setStatus($('admGateStatus'), '', '');
});
// Desbloquear la firma (meter la contraseña) solo cuando se va a publicar.
$('btnSignUnlock').addEventListener('click', async () => {
  setStatus($('signStatus'), 'busy', 'Comprobando…');
  try {
    await invoke('admin_unlock', { password: $('signPw').value });
    $('signPw').value = '';
    signingUnlocked = true; updateSignLock();
    setStatus($('signStatus'), 'ok', 'Firma desbloqueada. Ya puedes publicar.');
  } catch (err) { setStatus($('signStatus'), 'err', errMsg(err)); }
});
$('signPw').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('btnSignUnlock').click(); });

// ---------- Estadísticas de jugadores (admin) ----------
let adminUnlocked = false;
function fmtPlaytime(secs) {
  secs = secs || 0;
  return secs < 3600 ? (Math.round(secs / 60) + ' min') : ((secs / 3600).toFixed(1) + ' h');
}
function fmtDate(s) {
  if (!s) return 'Nunca';
  const d = new Date(s);
  return isNaN(d.getTime()) ? '—' : d.toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' });
}
async function loadPlayerStats() {
  const box = $('playerStats');
  box.innerHTML = '<span class="muted">Cargando…</span>';
  try {
    const rows = await invoke('admin_all_stats');
    if (!rows || !rows.length) { box.innerHTML = '<span class="muted">Todavía no hay partidas registradas.</span>'; return; }
    box.innerHTML = `<table class="pstats-table">
      <thead><tr><th>Jugador</th><th>Horas</th><th>Veces</th><th>Última vez</th></tr></thead>
      <tbody>${rows.map((r) => `<tr><td>${esc(r.name)}</td><td>${fmtPlaytime(r.total_seconds)}</td><td>${r.times_played || 0}</td><td>${fmtDate(r.last_played)}</td></tr>`).join('')}</tbody>
    </table>`;
  } catch (err) { box.innerHTML = `<span class="muted">${esc(errMsg(err))}</span>`; }
}
$('btnPlayerStats').addEventListener('click', loadPlayerStats);

// Clic en un conectado (solo admin) → ver sus estadísticas
$('onlineList').addEventListener('click', async (e) => {
  if (!isOwner() && !adminUnlocked && !perms.can_stats) return;
  const row = e.target.closest('.online-row');
  if (!row || !row.dataset.name || row.dataset.name === 'Jugador anónimo') return;
  const name = row.dataset.name;
  const det = $('onlineStat');
  det.classList.remove('hidden');
  det.innerHTML = 'Cargando…';
  try {
    const s = await invoke('admin_player_stats', { name });
    det.innerHTML = `<b>${esc(name)}</b> · ${fmtPlaytime(s.total_seconds)} jugadas · ${s.times_played || 0} veces · última vez ${fmtDate(s.last_played)}`;
  } catch (err) { det.innerHTML = esc(errMsg(err)); }
});

// ===================== COMUNIDAD: pestañas, amigos y chats =====================
let comTimer = null;    // refresco de la pestaña activa (chat/dm)
let comTab = 'online';
let dmWith = null;      // { id, name } del chat privado abierto
let friendsCache = [];

document.querySelectorAll('#comTabs .tab').forEach((t) => t.addEventListener('click', () => comSwitch(t.dataset.tab)));
function comSwitch(tab) {
  comTab = tab;
  closeDm();
  document.querySelectorAll('#comTabs .tab').forEach((t) => t.classList.toggle('on', t.dataset.tab === tab));
  document.querySelectorAll('.com-pane').forEach((p) => p.classList.toggle('hidden', p.dataset.pane !== tab));
  stopComTimer();
  if (tab === 'online') loadOnlineList();
  if (tab === 'friends') loadFriends();
  if (tab === 'chat') { loadChat(); comTimer = setInterval(loadChat, 4000); }
}
function stopComTimer() { if (comTimer) { clearInterval(comTimer); comTimer = null; } }
function enterCommunity() { comSwitch(comTab || 'online'); }

// ---------- Amigos ----------
async function loadFriends() {
  try { friendsCache = await invoke('my_friends') || []; } catch { friendsCache = []; }
  const online = await currentOnlineNames();
  const reqs = friendsCache.filter((f) => f.incoming && f.status === 'pending');
  const accepted = friendsCache.filter((f) => f.status === 'accepted');
  const outgoing = friendsCache.filter((f) => !f.incoming && f.status === 'pending');
  $('friendReqs').innerHTML = reqs.length ? reqs.map((f) =>
    `<div class="friend-row"><span class="friend-name">${esc(f.username)}</span>
      <button class="btn gold sm" data-acc="${f.friendship_id}">Aceptar</button>
      <button class="link danger" data-rej="${f.friendship_id}">Rechazar</button></div>`).join('')
    : '<span class="muted">No tienes solicitudes.</span>';
  const rows = accepted.map((f) => {
    const on = online.has(f.username);
    return `<div class="friend-row"><span class="online-dot${on ? '' : ' off'}"></span><span class="friend-name">${esc(f.username)}</span>
      <button class="btn ghost sm" data-dm="${esc(f.other_id)}" data-dmname="${esc(f.username)}">Chat</button>
      <button class="link danger" data-del="${esc(f.username)}">Quitar</button></div>`;
  });
  const out = outgoing.map((f) => `<div class="friend-row"><span class="friend-name">${esc(f.username)}</span><span class="muted sm">solicitud enviada</span></div>`);
  $('friendList').innerHTML = (rows.join('') + out.join('')) || '<span class="muted">Aún no tienes amigos. Añade a alguien por su nombre.</span>';
  refreshFriendBadge(reqs.length);
}
function refreshFriendBadge(n) {
  if (n === undefined) n = friendsCache.filter((f) => f.incoming && f.status === 'pending').length;
  $('friendBadge').classList.toggle('hidden', !n);
}
async function currentOnlineNames() { try { return new Set(await invoke('online_list')); } catch { return new Set(); } }
function friendIdOf(username) { const f = friendsCache.find((x) => x.username === username); return f ? f.friendship_id : 0; }
$('btnFriendAdd').addEventListener('click', async () => {
  const u = $('friendUser').value.trim();
  if (!u) return setStatus($('friendStatus'), 'err', 'Escribe un nombre de usuario.');
  setStatus($('friendStatus'), 'busy', 'Enviando…');
  try {
    const r = await invoke('friend_request', { username: u });
    if (typeof r === 'string' && r !== 'ok') { setStatus($('friendStatus'), 'err', r); return; }
    setStatus($('friendStatus'), 'ok', 'Solicitud enviada.');
    $('friendUser').value = '';
    loadFriends();
  } catch (err) { setStatus($('friendStatus'), 'err', errMsg(err)); }
});
$('friendReqs').addEventListener('click', async (e) => {
  const acc = e.target.closest('button[data-acc]'); const rej = e.target.closest('button[data-rej]');
  if (acc) { try { await invoke('friend_respond', { id: Number(acc.dataset.acc), accept: true }); loadFriends(); } catch (err) { toast(errMsg(err), 'err'); } }
  if (rej) { try { await invoke('friend_respond', { id: Number(rej.dataset.rej), accept: false }); loadFriends(); } catch (err) { toast(errMsg(err), 'err'); } }
});
$('friendList').addEventListener('click', async (e) => {
  const dm = e.target.closest('button[data-dm]'); const del = e.target.closest('button[data-del]');
  if (dm) openDm(dm.dataset.dm, dm.dataset.dmname);
  if (del) { if (!confirm(`¿Quitar a ${del.dataset.del} de tus amigos?`)) return; try { await invoke('friend_respond', { id: friendIdOf(del.dataset.del), accept: false }); loadFriends(); } catch (err) { toast(errMsg(err), 'err'); } }
});

// ---------- Chat global ----------
async function loadChat() {
  const box = $('chatBox');
  try { const rows = await invoke('community_history') || []; renderChatBox(box, rows.slice().reverse(), true); }
  catch (err) { box.innerHTML = `<span class="muted">${esc(errMsg(err))}</span>`; }
}
function renderChatBox(box, rows, global) {
  const atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 60;
  const canMod = isOwner() || perms.can_moderate;
  box.innerHTML = rows.map((m) => {
    if (m.deleted) return `<div class="msg deleted"><i>mensaje borrado</i></div>`;
    const who = global ? `<span class="msg-who">${esc(m.username || 'Jugador')}</span>` : '';
    const mod = (global && canMod) ? `<span class="msg-mod"><button data-delmsg="${m.id}" title="Borrar">×</button><button data-ban="${esc(m.username)}" title="Silenciar 10 min">🔇</button></span>` : '';
    return `<div class="msg${m.mine ? ' mine' : ''}">${who}<span class="msg-body">${esc(m.body)}</span>${mod}</div>`;
  }).join('') || '<span class="muted">Sé el primero en escribir.</span>';
  if (atBottom) box.scrollTop = box.scrollHeight;
}
$('btnChatSend').addEventListener('click', sendChat);
$('chatInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') sendChat(); });
async function sendChat() {
  const t = $('chatInput').value.trim(); if (!t) return;
  $('chatInput').value = '';
  try { await invoke('community_send', { body: t }); loadChat(); } catch (err) { toast(errMsg(err), 'err'); }
}
$('chatBox').addEventListener('click', async (e) => {
  const del = e.target.closest('button[data-delmsg]'); const ban = e.target.closest('button[data-ban]');
  if (del) { try { await invoke('community_delete', { id: Number(del.dataset.delmsg) }); loadChat(); } catch (err) { toast(errMsg(err), 'err'); } }
  if (ban) { if (!confirm(`¿Silenciar a ${ban.dataset.ban} 10 minutos?`)) return; try { await invoke('chat_ban', { username: ban.dataset.ban, minutes: 10 }); toast('Usuario silenciado 10 min', 'ok'); } catch (err) { toast(errMsg(err), 'err'); } }
});

// ---------- Chat privado (DM) ----------
function openDm(id, name) {
  dmWith = { id, name };
  $('dmName').textContent = name;
  $('comTabs').classList.add('hidden');
  document.querySelectorAll('.com-pane').forEach((p) => p.classList.add('hidden'));
  $('dmPanel').classList.remove('hidden');
  stopComTimer();
  loadDm();
  comTimer = setInterval(loadDm, 4000);
}
function closeDm() {
  if (!dmWith) return;
  dmWith = null;
  $('dmPanel').classList.add('hidden');
  $('comTabs').classList.remove('hidden');
  stopComTimer();
}
$('btnDmBack').addEventListener('click', () => { closeDm(); comSwitch('friends'); });
async function loadDm() {
  if (!dmWith) return;
  const box = $('dmBox');
  try { const rows = await invoke('dm_history', { with: dmWith.id }) || []; renderChatBox(box, rows.slice().reverse(), false); }
  catch (err) { box.innerHTML = `<span class="muted">${esc(errMsg(err))}</span>`; }
}
$('btnDmSend').addEventListener('click', sendDm);
$('dmInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') sendDm(); });
async function sendDm() {
  if (!dmWith) return;
  const t = $('dmInput').value.trim(); if (!t) return;
  $('dmInput').value = '';
  try { await invoke('dm_send', { to: dmWith.id, body: t }); loadDm(); } catch (err) { toast(errMsg(err), 'err'); }
}

async function pickPath(opts) {
  if (!T) return null;
  const r = await T.dialog.open(opts);
  return typeof r === 'string' ? r : null;
}
$('btnPickFile').addEventListener('click', async () => {
  const p = await pickPath({ multiple: false, directory: false, filters: [{ name: 'Ejecutable', extensions: ['exe'] }] });
  if (p) { $('pkSource').value = p; if (!$('pkExe').value) $('pkExe').value = p.split(/[\\/]/).pop(); refreshPackBtn(); }
});
$('btnPickDir').addEventListener('click', async () => { const p = await pickPath({ directory: true }); if (p) { $('pkSource').value = p; refreshPackBtn(); } });
$('btnPickOut').addEventListener('click', async () => { const p = await pickPath({ directory: true }); if (p) { $('pkOut').value = p; refreshPackBtn(); } });
['pkVersion', 'pkSource', 'pkOut'].forEach((id) => $(id).addEventListener('input', refreshPackBtn));
function refreshPackBtn() { $('btnPackage').disabled = !($('pkSource').value && $('pkOut').value && $('pkVersion').value.trim()); }

$('btnAddNews').addEventListener('click', () => addNewsRow());
function addNewsRow(title = '', body = '') {
  const tpl = $('newsRowTpl').content.cloneNode(true);
  tpl.querySelector('.nr-title').value = title;
  tpl.querySelector('.nr-body').value = body;
  tpl.querySelector('.nr-del').addEventListener('click', (e) => e.target.closest('.news-row').remove());
  $('newsRows').appendChild(tpl);
}
function collectNews() {
  const today = new Date().toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' });
  return [...$('newsRows').querySelectorAll('.news-row')]
    .map((r) => ({ date: today, title: r.querySelector('.nr-title').value.trim(), body: r.querySelector('.nr-body').value.trim() }))
    .filter((n) => n.title);
}

$('btnPackage').addEventListener('click', async () => {
  if (busy) return;
  busy = true;
  $('btnPackage').disabled = true;
  $('packResult').classList.add('hidden');
  $('packWrap').classList.remove('hidden');
  setStatus($('packStatus'), 'busy', 'Generando el paquete cifrado…');
  try {
    const r = await invoke('admin_package', {
      source: $('pkSource').value,
      outDir: $('pkOut').value,
      version: $('pkVersion').value.trim(),
      exeName: $('pkExe').value.trim(),
      news: collectNews(),
    });
    setStatus($('packStatus'), 'ok', 'Paquete generado correctamente.');
    $('packResult').classList.remove('hidden');
    $('packResult').innerHTML = `Se han creado estos <b>2 archivos</b> en:<br><code>${esc(r.out_dir)}</code>
      <br><br>• <code>${esc(r.pak)}</code> &nbsp;(${fmtBytes(r.size)}) — el juego cifrado
      <br>• <code>catalog.json</code> — versión, noticias y firma SHA-256
      <br><br><b>Sube los dos a una Release de GitHub</b> con la etiqueta <code>v${esc($('pkVersion').value.trim())}</code>.`;
  } catch (err) {
    setStatus($('packStatus'), 'err', errMsg(err));
  } finally {
    busy = false;
    $('btnPackage').disabled = false;
    setTimeout(() => $('packWrap').classList.add('hidden'), 800);
  }
});

// ======================= FEEDBACK =======================
// Abre el apartado de feedback, opcionalmente con un tipo preseleccionado.
function openFeedback(kind) {
  if (kind) setFbKind(kind);
  switchView('feedback');
  $('fbMessage').focus();
}
function setFbKind(kind) {
  fbKind = kind === 'idea' ? 'idea' : 'bug';
  document.querySelectorAll('.fb-kind').forEach((b) => b.classList.toggle('on', b.dataset.kind === fbKind));
  $('fbLabel').textContent = fbKind === 'bug' ? 'DESCRIBE EL FALLO' : 'DESCRIBE TU SUGERENCIA';
  $('fbMessage').placeholder = fbKind === 'bug'
    ? 'Cuéntanos con el mayor detalle posible: qué pasó, qué esperabas, y cómo reproducirlo…'
    : 'Cuéntanos tu idea: qué te gustaría ver o mejorar en el juego o en el launcher…';
}
document.querySelectorAll('.fb-kind').forEach((b) => b.addEventListener('click', () => setFbKind(b.dataset.kind)));

$('btnFbShot').addEventListener('click', async () => {
  const p = await pickPath({ multiple: false, directory: false, filters: [{ name: 'Imagen', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp'] }] });
  if (p) { fbShot = p; $('fbShot').value = p.split(/[\\/]/).pop(); $('btnFbShotClear').classList.remove('hidden'); }
});
$('btnFbShotClear').addEventListener('click', () => { fbShot = null; $('fbShot').value = ''; $('btnFbShotClear').classList.add('hidden'); });

$('btnFbSend').addEventListener('click', async () => {
  if (busy) return;
  if (!feedbackEnabled) return setStatus($('fbStatus'), 'err', 'El envío de feedback no está disponible en esta versión del launcher.');
  const message = $('fbMessage').value.trim();
  if (!message) return setStatus($('fbStatus'), 'err', 'Escribe tu mensaje antes de enviar.');
  busy = true;
  $('btnFbSend').disabled = true;
  setStatus($('fbStatus'), 'busy', 'Enviando…');
  try {
    await invoke('send_feedback', { kind: fbKind, message, screenshot: fbShot });
    setStatus($('fbStatus'), 'ok', '¡Gracias! Tu mensaje se ha enviado al estudio.');
    toast('Mensaje enviado. ¡Gracias!', 'ok');
    $('fbMessage').value = '';
    fbShot = null; $('fbShot').value = ''; $('btnFbShotClear').classList.add('hidden');
  } catch (err) {
    setStatus($('fbStatus'), 'err', errMsg(err));
  } finally {
    busy = false;
    $('btnFbSend').disabled = false;
  }
});

// Enlace "Dar feedback" dentro de cada noticia
$('newsList').addEventListener('click', (e) => {
  const b = e.target.closest('[data-fb]');
  if (b) openFeedback(b.dataset.fb);
});

// ======================= PERFIL =======================
async function loadProfile() {
  try {
    const p = await invoke('get_profile');
    const name = p.username || me || '—';
    $('profName').textContent = name;
    if (!hasAvatar) $('profAvatar').textContent = name.charAt(0).toUpperCase();
    $('profMail').textContent = p.email || '(sesión no recordada en este equipo)';
    if (p.created_at) {
      const d = new Date(p.created_at);
      $('profSince').textContent = isNaN(d.getTime()) ? '' : 'Miembro desde ' + d.toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' });
    } else $('profSince').textContent = '';
  } catch { /* sin sesión */ }
  loadStats();
}

$('btnChangeUser').addEventListener('click', async () => {
  const n = $('unNew').value.trim();
  if (!n) return setStatus($('unStatus'), 'err', 'Escribe el nuevo nombre.');
  $('btnChangeUser').disabled = true;
  setStatus($('unStatus'), 'busy', 'Guardando…');
  try {
    const nn = await invoke('change_username', { newUsername: n });
    me = nn;
    $('unNew').value = '';
    $('profName').textContent = nn;
    $('pName').textContent = nn;
    if (!hasAvatar) applyAvatar(null);
    setStatus($('unStatus'), 'ok', 'Nombre actualizado.');
    toast('Nombre cambiado a ' + nn, 'ok');
  } catch (err) { setStatus($('unStatus'), 'err', errMsg(err)); }
  finally { $('btnChangeUser').disabled = false; }
});

async function loadStats() {
  try {
    const s = await invoke('get_stats');
    const secs = s.total_seconds || 0;
    $('stHours').textContent = secs < 3600 ? (Math.round(secs / 60) + ' min') : ((secs / 3600).toFixed(1) + ' h');
    $('stTimes').textContent = s.times_played || 0;
    if (s.last_played) {
      const d = new Date(s.last_played);
      $('stLast').textContent = isNaN(d.getTime()) ? '—' : d.toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' });
    } else $('stLast').textContent = 'Nunca';
  } catch {
    $('stHours').textContent = '—'; $('stTimes').textContent = '—'; $('stLast').textContent = '—';
  }
}

$('btnAvatar').addEventListener('click', async () => {
  const p = await pickPath({ multiple: false, directory: false, filters: [{ name: 'Imagen', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp'] }] });
  if (!p) return;
  try { applyAvatar(await invoke('set_avatar', { path: p })); toast('Foto de perfil actualizada', 'ok'); }
  catch (err) { toast(errMsg(err), 'err'); }
});
$('btnAvatarRemove').addEventListener('click', async () => {
  try { await invoke('remove_avatar'); applyAvatar(null); toast('Foto quitada', 'ok'); }
  catch (err) { toast(errMsg(err), 'err'); }
});

$('btnChangePw').addEventListener('click', async () => {
  const p1 = $('cpNew').value, p2 = $('cpNew2').value;
  if (p1.length < 6) return setStatus($('cpStatus'), 'err', 'La nueva contraseña debe tener al menos 6 caracteres.');
  if (p1 !== p2) return setStatus($('cpStatus'), 'err', 'Las contraseñas no coinciden.');
  $('btnChangePw').disabled = true;
  setStatus($('cpStatus'), 'busy', 'Guardando…');
  try {
    await invoke('change_password', { newPassword: p1 });
    setStatus($('cpStatus'), 'ok', 'Contraseña actualizada.');
    $('cpNew').value = ''; $('cpNew2').value = '';
    toast('Contraseña actualizada', 'ok');
  } catch (err) { setStatus($('cpStatus'), 'err', errMsg(err)); }
  finally { $('btnChangePw').disabled = false; }
});

// ======================= AJUSTES =======================
async function loadSettings() {
  try { $('setAutostart').checked = await invoke('autostart_get'); } catch { /* ignore */ }
  $('setPublic').checked = isPublicProfile();
  await refreshGameInfo();
}
$('setPublic').addEventListener('change', () => {
  const on = $('setPublic').checked;
  localStorage.setItem('publicProfile', on ? '1' : '0');
  toast(on ? 'Aparecerás en Conectados' : 'No aparecerás por nombre en Conectados', 'ok');
  pingPresence();
});
async function refreshGameInfo() {
  try {
    const v = await invoke('verify_game');
    $('gameInfo').innerHTML = v.installed
      ? `<b>${v.ok ? 'ECLIPSE instalado' : 'Instalado (con avisos)'}</b><br><span class="muted">Tamaño en disco: ${fmtBytes(v.size)}</span>`
      : '<span class="muted">El juego no está instalado.</span>';
    $('btnRepair').classList.toggle('hidden', v.ok || !v.installed);
  } catch { $('gameInfo').innerHTML = '<span class="muted">—</span>'; }
}
$('setAutostart').addEventListener('change', async () => {
  const on = $('setAutostart').checked;
  try { await invoke('autostart_set', { on }); toast(on ? 'Se abrirá con Windows' : 'Inicio automático desactivado', 'ok'); }
  catch (err) { $('setAutostart').checked = !on; toast(errMsg(err), 'err'); }
});
$('btnOpenFolder').addEventListener('click', async () => {
  try { await invoke('open_game_folder'); } catch (err) { toast(errMsg(err), 'err'); }
});
$('btnVerify').addEventListener('click', async () => {
  setStatus($('setStatus'), 'busy', 'Verificando…');
  try {
    const v = await invoke('verify_game');
    setStatus($('setStatus'), v.ok ? 'ok' : 'err', v.message);
    $('btnRepair').classList.toggle('hidden', v.ok || !v.installed);
    await refreshGameInfo();
  } catch (err) { setStatus($('setStatus'), 'err', errMsg(err)); }
});
$('btnRepair').addEventListener('click', () => { switchView('library'); installGame(); });

// ======================= ADMIN: recuento de usuarios =======================
$('btnUserCount').addEventListener('click', async () => {
  setStatus($('countStatus'), 'busy', 'Consultando…');
  try {
    const n = await invoke('admin_user_count');
    $('userCount').textContent = n;
    setStatus($('countStatus'), '', '');
  } catch (err) {
    if (err && err.code === 'COUNT_UNAVAILABLE') setStatus($('countStatus'), 'err', 'Aún no está activado el contador (hace falta pegar 1 línea en Supabase).');
    else setStatus($('countStatus'), 'err', errMsg(err));
  }
});

// ======================= ARRANQUE =======================
async function boot() {
  if (!T) return;
  const win = T.window.getCurrentWindow();
  $('btnMin').addEventListener('click', () => win.minimize());
  $('btnMax').addEventListener('click', () => win.toggleMaximize());
  $('btnClose').addEventListener('click', () => win.close());
  document.addEventListener('contextmenu', (e) => { if (!e.target.matches('input, textarea')) e.preventDefault(); });

  await T.event.listen('progress', ({ payload: p }) => {
    if (p.phase === 'pack') {
      $('packWrap').classList.remove('hidden');
      $('packLabel').textContent = p.message || 'Trabajando…';
      const pct = p.total > 0 ? (p.done / p.total) * 100 : 0;
      $('packFill').style.width = pct + '%'; $('packPct').textContent = Math.round(pct) + '%';
    } else {
      setProgress(p.phase, p.done, p.total, p.speed);
      if (p.message) setLib('busy', p.message);
    }
  });

  try {
    const info = await invoke('boot');
    if (info.app_version) {
      appVersion = info.app_version;
      $('sbVersion').textContent = 'v' + info.app_version;
      $('fbVer').textContent = 'Versión detectada: v' + info.app_version;
    }
    feedbackEnabled = !!info.feedback_enabled;
    if (!feedbackEnabled) setStatus($('fbStatus'), '', 'El envío de feedback se activará en la próxima versión.');
    if (info.user) { me = info.user; enterShell(); }
  } catch { /* primera ejecución: se queda en la pantalla de cuenta */ }

  // Auto-actualización del launcher: si hay versión nueva, se instala y reinicia solo.
  invoke('check_update').catch(() => {});
}
boot();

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
let feedbackEnabled = false;
let fbKind = 'bug';     // tipo de feedback seleccionado
let fbShot = null;      // ruta de la captura adjunta (opcional)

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

// ======================= CUENTA =======================
document.querySelectorAll('.auth-tab').forEach((t) => t.addEventListener('click', () => {
  authMode = t.dataset.mode;
  document.querySelectorAll('.auth-tab').forEach((x) => x.classList.toggle('on', x === t));
  const isLogin = authMode === 'login';
  $('auUserField').classList.toggle('hidden', isLogin);
  $('auPass2Field').classList.toggle('hidden', isLogin);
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
  await invoke('logout');
  me = null; catalog = null;
  $('shell').classList.add('hidden');
  $('auth').classList.remove('hidden');
  $('auPass').value = ''; $('auPass2').value = ''; $('auEmail').value = ''; $('auUser').value = '';
});

// ======================= SHELL =======================
function enterShell() {
  $('auth').classList.add('hidden');
  $('shell').classList.remove('hidden');
  $('pName').textContent = me;
  $('avatar').textContent = me.charAt(0).toUpperCase();
  switchView('library');
  loadCatalog();
}

document.querySelectorAll('.nav-item').forEach((n) => n.addEventListener('click', () => switchView(n.dataset.view)));
function switchView(view) {
  document.querySelectorAll('.nav-item').forEach((n) => n.classList.toggle('on', n.dataset.view === view));
  document.querySelectorAll('.content .view').forEach((v) => v.classList.toggle('hidden', v.dataset.view !== view));
  if (view === 'news') $('newsBadge').classList.add('hidden');
}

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
}

function renderNews() {
  const list = $('newsList');
  const news = (catalog && catalog.news) || [];
  if (!news.length) { list.innerHTML = '<div class="news-empty">No hay noticias por ahora.</div>'; return; }
  list.innerHTML = news.map((n) => `<article class="news-card">
    ${n.date ? `<div class="nc-date">${esc(n.date)}</div>` : ''}
    <div class="nc-title">${esc(n.title)}</div>
    ${n.body ? `<div class="nc-body">${esc(n.body)}</div>` : ''}
    <div class="nc-cta"><span>¿Has probado esta versión? Cuéntanos qué tal</span><button class="btn ghost sm" data-fb="idea">Dar feedback</button></div>
  </article>`).join('');
  if (news.length) { $('newsBadge').textContent = news.length; $('newsBadge').classList.remove('hidden'); }
}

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
    if (!$('newsRows').children.length) addNewsRow();
  } catch (err) { setStatus($('admGateStatus'), 'err', errMsg(err)); }
}
$('btnAdmLock').addEventListener('click', async () => {
  await invoke('admin_lock');
  $('adminTools').classList.add('hidden');
  $('adminGate').classList.remove('hidden');
  setStatus($('admGateStatus'), '', '');
});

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
}
boot();

'use strict';
// STUDIO ECLIPSE — interfaz. La lógica real (cuentas, descarga, cifrado, instalación)
// está en Rust (src-tauri/src/main.rs); aquí solo se llama a esos comandos.

const $ = (id) => document.getElementById(id);
const T = window.__TAURI__;
const invoke = T ? T.core.invoke : null;

let me = null;          // usuario con sesión iniciada
let busy = false;
let authMode = 'login';
let appVersion = '';    // versión del launcher
let onlineState = true; // estado de conexión mostrado en la barra inferior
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
const NO_SQL = 'Falta activar esta parte en la base de datos (el SQL de la última versión).';
const errMsg = (e) => {
  const m = e == null ? 'Error.' : typeof e === 'string' ? e : e.message || 'Error.';
  return /could not find the function/i.test(m) ? tr(NO_SQL) : m;
};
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

let myAvatar = ''; // mi foto en este equipo
// ---------- Iconos (trazo, 24×24) ----------
const ICONS = {
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 3.500v3M12 17.500v3M3.500 12h3M17.500 12h3M6 6l2.100 2.100M15.900 15.900 18 18M18 6l-2.100 2.100M8.100 15.900 6 18"/>',
  up: '<path d="M4.500 11H8v9H4.500zM8 11l4-7.500c1.700 0 2.400 1.300 2 3L13.300 9.500H19a1.500 1.500 0 0 1 1.500 1.900l-1.800 7A2 2 0 0 1 16.800 20H8"/>', down: '<path d="M4.500 4H8v9H4.500zM8 13l4 7.500c1.700 0 2.400-1.300 2-3l-.7-3H19a1.500 1.500 0 0 0 1.500-1.900l-1.800-7A2 2 0 0 0 16.800 4H8"/>',
  cal: '<path d="M4.500 6h15v14h-15zM4.500 10.500h15M8.500 3.500V8M15.500 3.500V8M9 14.500h2M13.500 14.500h2"/>', bell: '<path d="M6 16.500V11a6 6 0 0 1 12 0v5.500l1.500 2h-15zM10 21h4"/>',
  hash: '<path d="M9.500 4 7.500 20M16.500 4l-2 16M4.500 9h16M3.500 15h16"/>', horn: '<path d="M4 10v4h3l8 4.500v-13L7 10zM18 9.500a3.500 3.500 0 0 1 0 5M8 14.500V19h2.500"/>', reply: '<path d="M10 6 4.500 11.500 10 17M5 11.500h8a6 6 0 0 1 6 6V19"/>', pin: '<path d="M9 4h6l-1 6 3.500 3.500h-11L10 10zM12 13.500V20"/>',
  smile: '<circle cx="12" cy="12" r="8"/><path d="M8.500 14c1.700 2.500 5.300 2.500 7 0M9.300 9.800h.01M14.700 9.800h.01"/>', trash: '<path d="M5 7h14M10 7V4.500h4V7M7 7l.8 12.500h8.400L17 7M10.500 10.500v6M13.500 10.500v6"/>', gift: '<path d="M4.500 9h15v4h-15zM6 13v7h12v-7M12 9v11M12 9S10.500 4.500 8 4.500a2 2 0 0 0-1 4c1 .5 5 .5 5 .5zM12 9s1.500-4.500 4-4.500a2 2 0 0 1 1 4c-1 .5-5 .5-5 .5z"/>',
  download: '<path d="M12 4v11M7.5 11 12 15.5 16.5 11M5 20h14"/>', pad: '<path d="M7 8h10a5 5 0 0 1 4.8 6.3c-.6 2.3-3.2 2.9-4.6 1L15.500 13h-7l-1.700 2.300c-1.400 1.900-4 1.300-4.600-1A5 5 0 0 1 7 8z"/><path d="M8 10v2.500M6.700 11.200h2.600M16 10.500h.01M17.500 12h.01"/>',
  clock: '<circle cx="12" cy="12" r="8"/><path d="M12 7.500V12l3 2"/>', trophy: '<path d="M8 4h8v5a4 4 0 0 1-8 0zM8 5.500H4.500c0 3 1.300 4.500 3.700 4.700M16 5.500h3.500c0 3-1.300 4.500-3.700 4.700M12 13v4M8.500 20h7M10 17h4"/>',
  crown: '<path d="M4 8l4 4 4-7 4 7 4-4-1.500 10h-13z"/>', flame: '<path d="M12 3c.5 3.500 5 5.500 5 10.500a5 5 0 0 1-10 0c0-2 1-3 1.800-4 .5 1.500 1.200 2 2 2C10.300 8.500 10.500 5.500 12 3z"/>',
  star: '<path d="M12 4l2.400 5.100 5.600.700-4.100 3.800 1.100 5.500-5-2.800-5 2.800 1.100-5.500L4 9.800l5.600-.7z"/>', users: '<circle cx="9" cy="8.500" r="3"/><path d="M3.500 19c0-3.200 2.400-5 5.500-5s5.500 1.800 5.500 5M15.500 5.800a3 3 0 0 1 0 5.500M17 14.300c2.200.5 3.500 2.200 3.500 4.700"/>',
  heart: '<path d="M12 19.500S4.500 15 4.500 9.700A3.900 3.900 0 0 1 12 8a3.900 3.900 0 0 1 7.500 1.700c0 5.300-7.500 9.800-7.500 9.800z"/>', chat: '<path d="M4 5h16v11H11l-4.500 3.500V16H4z"/>', flag: '<path d="M6 21V4M6 5h11l-2.500 3.500L17 12H6"/>',
  eye: '<path d="M3 12s3.500-6 9-6 9 6 9 6-3.500 6-9 6-9-6-9-6z"/><circle cx="12" cy="12" r="2.500"/>', image: '<rect x="4" y="5" width="16" height="14" rx="1.500"/><circle cx="9" cy="10" r="1.500"/><path d="M4.500 17l5-4 3.500 2.500L16 12l4 4"/>',
  pen: '<path d="M5 19l1-4L16 5l3 3L9 18z"/>', gem: '<path d="M7 5h10l4 5-9 10L3 10zM3 10h18M9.500 10 12 20l2.500-10L12 5z"/>', medal: '<path d="M8 3l4 7 4-7"/><circle cx="12" cy="15" r="5"/><path d="M12 12.800v4.400"/>',
  lock: '<rect x="6" y="11" width="12" height="9" rx="1.500"/><path d="M8.500 11V8a3.500 3.500 0 0 1 7 0v3"/>', check: '<path d="M5 12.500l4.500 4.500L19 7.500"/>', news: '<path d="M4 5h12v14H6a2 2 0 0 1-2-2zM16 9h4v8a2 2 0 0 1-4 0M7 9h6M7 12.500h6"/>', plus: '<path d="M12 5v14M5 12h14"/>',
};
const ico = (n) => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n] || ICONS.star}</svg>`;

// ---------- Ventanas propias (en lugar de las del sistema) ----------
let sheetBack = null;
/** Ventana con título, contenido y botones. `on(accion, boton)` recibe los [data-s] pulsados. */
function sheet({ title, body, foot = '', cls = '' }, on) {
  const el = $('sheet');
  if (el.classList.contains('hidden')) sheetBack = document.activeElement;
  el.innerHTML = `<div class="modal-box ${cls}" role="dialog" aria-modal="true" aria-label="${esc(title)}"><div class="modal-head"><h3>${esc(title)}</h3><button class="un-close" data-x aria-label="${tr('Cerrar')}">×</button></div><div class="modal-body">${body}</div>${foot ? `<div class="modal-foot">${foot}</div>` : ''}</div>`;
  el.classList.remove('hidden');
  el.onclick = (e) => {
    if (e.target === el || e.target.closest('[data-x]')) return closeSheet();
    const b = e.target.closest('[data-s]'); if (b && !b.disabled && on) on(b.dataset.s, b);
  };
  const first = el.querySelector('.modal-body input, .modal-body textarea') || el.querySelector('.modal-foot .btn:not(:disabled)');
  if (first) first.focus();
}
function closeSheet() { $('sheet').classList.add('hidden'); if (sheetBack && sheetBack.isConnected) sheetBack.focus(); }
/** Pregunta de sí o no. Devuelve una promesa. */
function ask(text, { ok, danger = false } = {}) {
  const el = $('ask'), was = document.activeElement;
  if (el._done) el._done(false);
  $('askText').textContent = text; $('askOk').textContent = ok || tr('Aceptar'); $('askOk').className = 'btn ' + (danger ? 'red' : 'gold');
  el.classList.remove('hidden'); $('askOk').focus();
  return new Promise((r) => { el._done = (v) => { el._done = null; el.classList.add('hidden'); if (was && was.isConnected) was.focus(); r(v); }; });
}
$('askOk').addEventListener('click', () => $('ask')._done(true));
$('askNo').addEventListener('click', () => $('ask')._done(false));
$('ask').addEventListener('click', (e) => { if (e.target === $('ask')) $('ask')._done(false); });
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || !$('lightbox').classList.contains('hidden')) return; // primero se cierra la foto
  if ($('ask')._done) $('ask')._done(false); else if (!$('sheet').classList.contains('hidden')) closeSheet();
});

// ======================= IDIOMA (i18n) =======================
// El idioma de autor es español. Aquí solo traducimos a inglés cuando hace falta.
let lang = (localStorage.getItem('lang') === 'en') ? 'en' : 'es';
const EN = {
  // v1.3.0
  'Foto de perfil': 'Profile photo', 'Ver como lo ven los demás': 'View as others see it', '{u} te invita a jugar': '{u} invites you to play',
  'Descarga <code>studio_link.gd</code> y cópialo en la carpeta de tu proyecto de Godot 4.': 'Download <code>studio_link.gd</code> and copy it into your Godot 4 project folder.',
  'En Godot: <b>Proyecto → Configuración del proyecto → Globales → Autoload</b>. Añádelo con el nombre <code>Studio</code>.': 'In Godot: <b>Project → Project Settings → Globals → Autoload</b>. Add it with the name <code>Studio</code>.',
  'Usa estas líneas donde quieras dar un logro o contar qué hace el jugador:': 'Use these lines wherever you want to grant an achievement or show what the player is doing:',
  'Falta activar esta parte en la base de datos (el SQL de la última versión).': 'This part is not enabled in the database yet (run the latest SQL).',
  'Aceptar': 'OK', 'Volver': 'Back', 'Ir a la biblioteca': 'Go to the library',
  'Perfil': 'Profile', 'Inventario': 'Inventory', 'Cuenta': 'Account', 'Privacidad': 'Privacy', 'Apariencia y sonido': 'Appearance and sound', 'Acerca de': 'About', 'Tu perfil': 'Your profile', 'Tu cuenta': 'Your account', 'Salir': 'Quit',
  'Acceso de administrador': 'Administrator access', 'Entrar con la contraseña de administrador.': 'Sign in with the administrator password.', 'Abrir': 'Open', 'Versión del launcher': 'Launcher version', 'Se actualiza solo al abrirlo.': 'It updates itself on launch.', 'Correo': 'Email', 'Solo lo ves tú.': 'Only you can see it.', 'Mis datos de juego': 'My play stats', 'Ver mi perfil': 'View my profile',
  // v1.0.9: salir, monedas de prueba
  'Salir del launcher': 'Quit launcher',
  '¿Salir de STUDIO ECLIPSE?': 'Quit STUDIO ECLIPSE?',
  '{g} está abierto. Si sales ahora, el tiempo de esta partida no se guardará en tus estadísticas. ¿Salir igualmente?': '{g} is running. If you quit now, the time of this session will not be saved to your stats. Quit anyway?',
  'Hay una operación en curso. ¿Salir igualmente?': 'Something is still in progress. Quit anyway?',
  'Monedas de prueba': 'Test coins',
  'Date monedas para probar la tienda. Deja el usuario vacío para dártelas a ti. Con un número negativo se quitan.': 'Give yourself coins to test the shop. Leave the user empty to give them to yourself. A negative number takes them away.',
  'Cantidad': 'Amount', 'Usuario (opcional)': 'User (optional)', 'Dar monedas': 'Give coins',
  'Escribe una cantidad entre -100000 y 100000.': 'Enter an amount between -100000 and 100000.',
  'No existe ese usuario.': 'That user does not exist.',
  'Hecho. Saldo actual: {n} monedas.': 'Done. Current balance: {n} coins.',
  // Barra de título / navegación
  'Minimizar': 'Minimize', 'Maximizar': 'Maximize', 'Cerrar': 'Close',
  'Biblioteca': 'Library', 'Noticias': 'News', 'Comunidad': 'Community',
  'Feedback': 'Feedback', 'Ajustes': 'Settings', 'Administración': 'Admin',
  'Únete a Discord': 'Join Discord', 'Ver perfil': 'View profile',
  // Cuenta
  'INICIAR SESIÓN': 'SIGN IN', 'CREAR CUENTA': 'CREATE ACCOUNT',
  'EMAIL': 'EMAIL', 'NOMBRE DE USUARIO': 'USERNAME', 'CONTRASEÑA': 'PASSWORD',
  'REPETIR CONTRASEÑA': 'REPEAT PASSWORD', 'Recordar sesión en este equipo': 'Remember me on this computer',
  'ENTRAR': 'ENTER', '¿Olvidaste tu contraseña?': 'Forgot your password?',
  'Tu cuenta se guarda online: podrás entrar desde cualquier equipo. Necesitas conexión para iniciar sesión.': 'Your account is stored online: you can sign in from any computer. You need a connection to sign in.',
  'STUDIO ECLIPSE · Plataforma de distribución': 'STUDIO ECLIPSE · Distribution platform',
  'Introduce tu email y contraseña.': 'Enter your email and password.',
  'Crea tu cuenta: se guarda online y podrás entrar desde cualquier equipo.': 'Create your account: it is stored online and you can sign in from any computer.',
  'Completa el email y la contraseña.': 'Fill in the email and password.',
  'Elige un nombre de usuario.': 'Choose a username.',
  'Las contraseñas no coinciden.': "The passwords don't match.",
  'Accediendo…': 'Signing in…', 'Creando cuenta…': 'Creating account…',
  'Escribe tu email arriba y vuelve a pulsar.': 'Type your email above and press again.',
  'Enviando enlace…': 'Sending link…',
  'Si el email existe, te hemos enviado un enlace para restablecer la contraseña.': "If the email exists, we've sent you a link to reset your password.",
  '¿Seguro que quieres cerrar sesión?': 'Are you sure you want to log out?',
  // Biblioteca
  'Adéntrate en un mundo de fantasía oscura. Tu aventura comienza aquí.': 'Step into a world of dark fantasy. Your adventure begins here.',
  'Comprobando versión…': 'Checking version…', 'Descargando': 'Downloading', 'PAUSAR': 'PAUSE',
  'Desinstalar': 'Uninstall', 'Hay una nueva versión de ECLIPSE disponible.': 'A new version of ECLIPSE is available.',
  'Actualizar ahora': 'Update now', 'Ocultar': 'Hide', 'Novedades': "What's new",
  'Conectando con STUDIO ECLIPSE…': 'Connecting to STUDIO ECLIPSE…',
  'Sin conexión. Puedes jugar a la versión instalada.': 'Offline. You can play the installed version.',
  'Sin conexión con el servidor. ': 'No connection to the server. ', 'Sin conexión': 'Offline', 'En línea': 'Online',
  'Instalado: v{v}': 'Installed: v{v}', 'No instalado': 'Not installed',
  ' · Descarga: {s}': ' · Download: {s}', ' · ¡Actualización a v{v}!': ' · Update to v{v}!',
  'Versión no disponible': 'Version not available',
  'ACTUALIZAR': 'UPDATE', 'JUGAR': 'PLAY', 'INSTALAR': 'INSTALL', 'NO DISPONIBLE': 'NOT AVAILABLE',
  'Nueva versión de ECLIPSE disponible (v{v}).': 'New ECLIPSE version available (v{v}).',
  'Nueva versión de ECLIPSE disponible.': 'New ECLIPSE version available.',
  'Novedades · v{v}': "What's new · v{v}",
  'Verificando integridad': 'Verifying integrity', 'Descifrando': 'Decrypting', 'Instalando': 'Installing', 'Trabajando': 'Working',
  '{a} / {b} archivos': '{a} / {b} files',
  'Preparando la descarga…': 'Preparing the download…',
  'ECLIPSE está instalado y listo para jugar.': 'ECLIPSE is installed and ready to play.',
  'ECLIPSE instalado y listo': 'ECLIPSE installed and ready',
  'Descarga en pausa. Pulsa INSTALAR para reanudar.': 'Download paused. Press INSTALL to resume.',
  'Iniciando ECLIPSE…': 'Starting ECLIPSE…', 'ECLIPSE en ejecución. ¡Disfruta!': 'ECLIPSE is running. Enjoy!',
  '¿Desinstalar ECLIPSE? Se borrarán los archivos del juego de este equipo.': 'Uninstall ECLIPSE? The game files will be deleted from this computer.',
  'ECLIPSE desinstalado.': 'ECLIPSE uninstalled.',
  // Noticias
  'Noticias y novedades': 'News & updates', '+ Nueva noticia': '+ New post',
  'Título de la noticia': 'Post title', 'Escribe la noticia…': 'Write the post…',
  'Cancelar': 'Cancel', 'Publicar': 'Publish', 'Guardar cambios': 'Save changes',
  'Ponle un título.': 'Give it a title.', 'Guardando…': 'Saving…', 'Noticia guardada': 'Post saved',
  '¿Borrar esta noticia?': 'Delete this post?', 'No hay noticias por ahora.': 'No news for now.',
  '¿Has probado esta versión? Cuéntanos qué tal': 'Tried this version? Let us know how it went',
  'Dar feedback': 'Give feedback',
  // Comunidad
  'Conectados': 'Online', 'Amigos': 'Friends', 'Chat global': 'Global chat',
  'Conectados ahora': 'Online now', 'Cargando…': 'Loading…',
  'No hay nadie conectado ahora mismo.': 'Nobody is online right now.', 'No se pudo cargar la lista.': "Couldn't load the list.",
  'oculto': 'hidden', 'Jugador anónimo': 'Anonymous player', 'Jugador': 'Player',
  'Añadir amigo': 'Add friend', 'Nombre de usuario': 'Username', 'Enviar solicitud': 'Send request',
  'Solicitudes recibidas': 'Requests received', 'Tus amigos': 'Your friends',
  'No tienes solicitudes.': 'You have no requests.', 'Aceptar': 'Accept', 'Rechazar': 'Decline',
  'Chat': 'Chat', 'Quitar': 'Remove', 'solicitud enviada': 'request sent',
  'Aún no tienes amigos. Añade a alguien por su nombre.': 'You have no friends yet. Add someone by their name.',
  'Escribe un nombre de usuario.': 'Type a username.', 'Enviando…': 'Sending…', 'Solicitud enviada.': 'Request sent.',
  '¿Quitar a {u} de tus amigos?': 'Remove {u} from your friends?',
  'Escribe un mensaje…': 'Write a message…', 'Enviar': 'Send', '‹ Volver': '‹ Back', 'Mensaje privado…': 'Private message…',
  'mensaje borrado': 'message deleted', 'Borrar': 'Delete', 'Silenciar 10 min': 'Mute 10 min',
  'Sé el primero en escribir.': 'Be the first to write.',
  '¿Silenciar a {u} 10 minutos?': 'Mute {u} for 10 minutes?', 'Usuario silenciado 10 min': 'User muted for 10 min',
  // Feedback
  '¿Encontraste un fallo o tienes una idea? Cuéntanoslo: tu mensaje llega directamente al estudio.': 'Found a bug or have an idea? Tell us: your message goes straight to the studio.',
  'Reportar un fallo': 'Report a bug', 'Sugerir una mejora': 'Suggest an improvement',
  'DESCRIBE EL FALLO': 'DESCRIBE THE BUG', 'DESCRIBE TU SUGERENCIA': 'DESCRIBE YOUR SUGGESTION',
  'Cuéntanos con el mayor detalle posible: qué pasó, qué esperabas, y cómo reproducirlo…': 'Tell us in as much detail as possible: what happened, what you expected, and how to reproduce it…',
  'Cuéntanos tu idea: qué te gustaría ver o mejorar en el juego o en el launcher…': "Tell us your idea: what you'd like to see or improve in the game or the launcher…",
  'CAPTURA (OPCIONAL)': 'SCREENSHOT (OPTIONAL)', 'Ninguna imagen seleccionada': 'No image selected',
  'Adjuntar…': 'Attach…', 'Versión detectada: —': 'Detected version: —', 'ENVIAR': 'SEND',
  'Versión detectada: v{v}': 'Detected version: v{v}',
  'El envío de feedback no está disponible en esta versión del launcher.': "Sending feedback isn't available in this version of the launcher.",
  'El envío de feedback se activará en la próxima versión.': 'Feedback sending will be enabled in the next version.',
  'Escribe tu mensaje antes de enviar.': 'Write your message before sending.',
  '¡Gracias! Tu mensaje se ha enviado al estudio.': 'Thanks! Your message has been sent to the studio.',
  'Mensaje enviado. ¡Gracias!': 'Message sent. Thank you!', 'Imagen': 'Image',
  // Administración
  'Introduce la contraseña de administrador para gestionar versiones del juego.': 'Enter the administrator password to manage game versions.',
  'Contraseña de administrador': 'Administrator password', 'ACCEDER': 'ACCESS',
  'Publicar una versión': 'Publish a version',
  'Selecciona tu <b>ECLIPSE.exe</b> (o la carpeta exportada de Godot). STUDIO ECLIPSE lo comprime, lo <b>cifra</b> y genera el paquete y el catálogo listos para subir a GitHub.': 'Select your <b>ECLIPSE.exe</b> (or the folder exported from Godot). STUDIO ECLIPSE compresses it, <b>encrypts</b> it and generates the package and catalog ready to upload to GitHub.',
  'ARCHIVO O CARPETA DEL JUEGO': 'GAME FILE OR FOLDER', 'Ningún archivo seleccionado': 'No file selected',
  'Archivo…': 'File…', 'Carpeta…': 'Folder…', 'VERSIÓN': 'VERSION',
  'NOMBRE DEL .EXE (dentro del paquete)': '.EXE NAME (inside the package)',
  'CARPETA DONDE GUARDAR LOS ARCHIVOS': 'FOLDER TO SAVE THE FILES',
  'Elige dónde guardar el .pak y catalog.json': 'Choose where to save the .pak and catalog.json',
  'Elegir…': 'Choose…', 'NOTICIAS DE ESTA VERSIÓN': 'NEWS FOR THIS VERSION', '+ Añadir noticia': '+ Add note',
  '🔒 Para <b>publicar y firmar</b> una versión necesitas tu contraseña de administrador (es la llave que firma el paquete).': '🔒 To <b>publish and sign</b> a version you need your administrator password (it is the key that signs the package).',
  'Desbloquear firma': 'Unlock signing', 'GENERAR PAQUETE': 'GENERATE PACKAGE', 'Trabajando…': 'Working…',
  'Firma bloqueada. El panel sigue disponible.': 'Signing locked. The panel is still available.',
  'Firma desbloqueada. Ya puedes publicar.': 'Signing unlocked. You can now publish.',
  'Comprobando…': 'Checking…', 'Generando el paquete cifrado…': 'Generating the encrypted package…',
  'Paquete generado correctamente.': 'Package generated successfully.',
  'Se han creado estos <b>2 archivos</b> en:': 'These <b>2 files</b> were created in:',
  'el juego cifrado': 'the encrypted game', 'versión, noticias y firma SHA-256': 'version, news and SHA-256 signature',
  '<b>Sube los dos a una Release de GitHub</b> con la etiqueta': '<b>Upload both to a GitHub Release</b> with the tag',
  'Equipo (roles y permisos)': 'Team (roles & permissions)',
  'Da permisos de administrador a otros usuarios por su nombre. <b>Tú (owner)</b> tienes todos; publicar versiones es solo tuyo.': 'Grant admin permissions to other users by their name. <b>You (owner)</b> have them all; publishing versions is yours alone.',
  'Estadísticas': 'Stats', 'Moderar': 'Moderate', 'Dar permisos': 'Grant permissions',
  'Aún no has dado permisos a nadie.': "You haven't granted permissions to anyone yet.",
  'sin permisos': 'no permissions', 'Permisos dados a {u}.': 'Permissions granted to {u}.',
  '¿Quitar los permisos de {u}?': "Remove {u}'s permissions?",
  'Usuarios registrados': 'Registered users', 'Recuento real de cuentas creadas en la plataforma.': 'Actual count of accounts created on the platform.',
  'Estadísticas de jugadores': 'Player stats',
  'Horas y partidas de cada jugador, ordenado por horas. También puedes pulsar un nombre en Comunidad.': 'Hours and sessions for each player, sorted by hours. You can also click a name in Community.',
  'Ranking de tiempo de juego': 'Playtime ranking', 'Pulsa Actualizar.': 'Press Refresh.', 'Actualizar': 'Refresh',
  'Todavía no hay partidas registradas.': 'No sessions recorded yet.',
  'Horas': 'Hours', 'Veces': 'Times', 'Última vez': 'Last time',
  '{t} jugadas · {n} veces · última vez {d}': '{t} played · {n} times · last time {d}',
  '¿Cómo publico lo generado?': 'How do I publish what I generated?',
  'Entra en tu repositorio de GitHub → <b>Releases</b> → <b>Draft a new release</b>.': 'Go to your GitHub repository → <b>Releases</b> → <b>Draft a new release</b>.',
  'En <i>Tag</i> escribe la versión (por ejemplo <code>v1.0.0</code>).': 'In <i>Tag</i> type the version (for example <code>v1.0.0</code>).',
  'Arrastra los <b>dos archivos</b> generados: <code>eclipse-x.pak</code> y <code>catalog.json</code>.': 'Drag the <b>two files</b> generated: <code>eclipse-x.pak</code> and <code>catalog.json</code>.',
  'Pulsa <b>Publish release</b>. Los jugadores verán la nueva versión al abrir el launcher.': 'Press <b>Publish release</b>. Players will see the new version when they open the launcher.',
  'Bloquear modo administrador': 'Lock admin mode',
  'Consultando…': 'Querying…',
  'Aún no está activado el contador (hace falta pegar 1 línea en Supabase).': "The counter isn't active yet (you need to paste 1 line in Supabase).",
  // Perfil
  'Mi perfil': 'My profile', 'Cambiar foto': 'Change photo', 'Quitar foto': 'Remove photo', 'Cerrar sesión': 'Log out',
  'Horas jugadas': 'Hours played', 'Veces jugado': 'Times played',
  'Cambiar nombre de usuario': 'Change username', 'Nuevo nombre de usuario': 'New username', 'Guardar nombre': 'Save name',
  'Escribe el nuevo nombre.': 'Type the new name.', 'Nombre actualizado.': 'Name updated.', 'Nombre cambiado a {n}': 'Name changed to {n}',
  '(sesión no recordada en este equipo)': '(session not remembered on this computer)', 'Miembro desde {d}': 'Member since {d}',
  'Nunca': 'Never', 'Foto de perfil actualizada': 'Profile photo updated', 'Foto quitada': 'Photo removed',
  'Cambiar contraseña': 'Change password', 'NUEVA CONTRASEÑA': 'NEW PASSWORD', 'Mínimo 6 caracteres': 'At least 6 characters',
  'REPETIR NUEVA CONTRASEÑA': 'REPEAT NEW PASSWORD', 'GUARDAR CONTRASEÑA': 'SAVE PASSWORD',
  'La nueva contraseña debe tener al menos 6 caracteres.': 'The new password must be at least 6 characters.',
  'Contraseña actualizada.': 'Password updated.', 'Contraseña actualizada': 'Password updated',
  // Ajustes
  'Idioma': 'Language', 'Idioma del launcher': 'Launcher language', 'Elige el idioma de la interfaz.': 'Choose the interface language.',
  'General': 'General', 'Iniciar con Windows': 'Start with Windows',
  'Abre STUDIO ECLIPSE automáticamente al encender el PC.': 'Opens STUDIO ECLIPSE automatically when the PC starts.',
  'Perfil público': 'Public profile',
  'Muestra tu nombre en "Conectados" de la Comunidad. Si lo apagas, sigues contando pero sin aparecer por nombre.': 'Shows your name in Community "Online". If you turn it off, you still count but without appearing by name.',
  'Aparecerás en Conectados': "You'll appear in Online", 'No aparecerás por nombre en Conectados': "You won't appear by name in Online",
  'Juego instalado': 'Installed game', 'Abrir carpeta': 'Open folder', 'Verificar archivos': 'Verify files', 'Reparar': 'Repair',
  'ECLIPSE instalado': 'ECLIPSE installed', 'Instalado (con avisos)': 'Installed (with warnings)',
  'Tamaño en disco: {s}': 'Size on disk: {s}', 'El juego no está instalado.': "The game isn't installed.",
  'Se abrirá con Windows': 'It will open with Windows', 'Inicio automático desactivado': 'Autostart disabled',
  'Verificando…': 'Verifying…',
  // Barra inferior / otros
  'Jugadores conectados ahora': 'Players online now', 'Texto…': 'Text…',
  'Editar': 'Edit', 'Ejecutable': 'Executable',
  // --- v1.0.8: campana, bienvenida, tienda, logros, cosméticos, bandeja ---
  'Avisos': 'Notifications',
  '¡Bienvenido a STUDIO ECLIPSE!': 'Welcome to STUDIO ECLIPSE!',
  'Gracias por unirte y apoyar el proyecto. Aquí tienes tu casa para jugar a ECLIPSE y estar al día.': 'Thanks for joining and supporting the project. This is your home to play ECLIPSE and stay up to date.',
  'Instala y juega a ECLIPSE desde la Biblioteca.': 'Install and play ECLIPSE from the Library.',
  'Haz amigos y charla en la Comunidad.': 'Make friends and chat in the Community.',
  'Gana logros y monedas, y gástalas en la Tienda.': 'Earn achievements and coins, and spend them in the Shop.',
  '¡Empezar!': "Let's go!",
  'Tienda': 'Shop',
  'Gana monedas desbloqueando logros y gástalas en cosméticos. El color de nombre se ve en el chat y en Conectados.': 'Earn coins by unlocking achievements and spend them on cosmetics. Your name color shows in chat and Online.',
  'Color de nombre': 'Name color', 'Marcos de avatar': 'Avatar frames',
  'Logros': 'Achievements', 'monedas': 'coins',
  'Minimizar a la bandeja': 'Minimize to tray',
  'Al cerrar la ventana, STUDIO ECLIPSE sigue abierto en la bandeja del sistema (junto al reloj). Para salir del todo, usa el menú de la bandeja.': 'When you close the window, STUDIO ECLIPSE stays open in the system tray (next to the clock). To quit completely, use the tray menu.',
  'Jugando ahora': 'Playing now',
  '🏆 ¡Logro: {a}! +{c} monedas': '🏆 Achievement: {a}! +{c} coins',
  '{a}/{b} logros': '{a}/{b} achievements',
  'Equipar': 'Equip', 'Comprar': 'Buy', '¡Comprado!': 'Purchased!',
  'No tienes monedas suficientes.': "You don't have enough coins.",
  'Ya lo tienes.': 'You already have it.', 'No se pudo comprar.': "Couldn't buy it.",
  '{n} solicitud(es) de amistad': '{n} friend request(s)',
  '{n} mensaje(s) de {u}': '{n} message(s) from {u}',
  '{n} noticia(s) nueva(s)': '{n} new post(s)',
  'No tienes avisos.': 'You have no notifications.',
  'Se minimizará a la bandeja al cerrar': 'It will minimize to the tray on close',
  'Se cerrará del todo al cerrar la ventana': 'It will fully close when you close the window',
  // logros (título / descripción)
  'Bienvenido': 'Welcome', 'Instala ECLIPSE': 'Install ECLIPSE',
  'Primer paso': 'First step', 'Juega por primera vez': 'Play for the first time',
  'Explorador': 'Explorer', 'Juega 1 hora en total': 'Play 1 hour in total',
  'Veterano': 'Veteran', 'Juega 5 horas en total': 'Play 5 hours in total',
  'Constante': 'Steady', 'Juega 10 partidas': 'Play 10 sessions',
  'Social': 'Social', 'Añade tu primer amigo': 'Add your first friend',
  'Saludo': 'Hello', 'Escribe en el chat global': 'Write in the global chat',
  'Cara visible': 'Visible face', 'Activa tu perfil público': 'Enable your public profile',
  'Tu rostro': 'Your face', 'Pon una foto de perfil': 'Set a profile photo',
  'Identidad': 'Identity', 'Cambia tu nombre de usuario': 'Change your username',
  // cosméticos
  'Dorado': 'Gold', 'Carmesí': 'Crimson', 'Azul': 'Azure', 'Esmeralda': 'Emerald', 'Violeta': 'Violet', 'Arcoíris': 'Rainbow',
  'Aro dorado': 'Gold ring', 'Resplandor': 'Glow', 'Llamas': 'Flames', 'Aurora': 'Aurora',
};
function tr(s) { return (lang === 'en' && EN[s] != null) ? EN[s] : s; }
function trf(s, vars) { let o = tr(s); for (const k in vars) o = o.split('{' + k + '}').join(vars[k]); return o; }
function dLocale() { return lang === 'en' ? 'en-GB' : 'es-ES'; }

function applyLang() {
  document.documentElement.lang = lang;
  document.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = tr(el.getAttribute('data-i18n')); });
  document.querySelectorAll('[data-i18n-html]').forEach((el) => { el.innerHTML = tr(el.getAttribute('data-i18n-html')); });
  document.querySelectorAll('[data-i18n-ph]').forEach((el) => { el.setAttribute('placeholder', tr(el.getAttribute('data-i18n-ph'))); });
  document.querySelectorAll('[data-i18n-title]').forEach((el) => { el.setAttribute('title', tr(el.getAttribute('data-i18n-title'))); });
  document.querySelectorAll('[data-i18n-aria]').forEach((el) => { el.setAttribute('aria-label', tr(el.getAttribute('data-i18n-aria'))); });
  document.querySelectorAll('.lang-opt').forEach((b) => b.classList.toggle('on', b.dataset.lang === lang));
}
function setLang(l) {
  lang = (l === 'en') ? 'en' : 'es';
  localStorage.setItem('lang', lang);
  applyLang();
  relocalizeDynamic();
}
// Refresca los textos que el JS controla dinámicamente (no cubiertos por data-i18n).
function relocalizeDynamic() {
  applyAuthMode();
  renderAll(); renderNews();
  if (typeof fbKind === 'string') setFbKind(fbKind);
  setOnline(onlineState);
  if (appVersion) { $('sbVersion').textContent = 'v' + appVersion; }
  const active = document.querySelector('.content .view:not(.hidden)');
  const v = active && active.dataset.view;
  if (v === 'feedback') { fillGameSelects(); loadFbInfo(); if (ideas) renderIdeas(); }
  if (v === 'profile') loadProfile();
  if (v === 'settings') loadStorage();
  if (v === 'community') {
    comSwitch(comTab);
  }
  if (v === 'admin') enterAdmin(secs.admin);
  if (v === 'achievements') loadAchievements();
  if (v === 'game') renderHub();
  renderEvents(); renderBoost(); applyTheme();
  renderEconomy(); renderMeCard(); renderBell(); renderFriends(); renderChatTabs(); if (viewOpen('player')) renderPlayer(); scene.update();
}
document.querySelectorAll('.lang-switch .lang-opt').forEach((b) => b.addEventListener('click', () => setLang(b.dataset.lang)));

// ======================= CUENTA =======================
function applyAuthMode() {
  const isLogin = authMode === 'login';
  $('auUserField').classList.toggle('hidden', isLogin);
  $('auPass2Field').classList.toggle('hidden', isLogin);
  $('btnForgot').classList.toggle('hidden', !isLogin);
  $('auSubmit').textContent = isLogin ? tr('ENTRAR') : tr('CREAR CUENTA');
}
document.querySelectorAll('.auth-tab').forEach((t) => t.addEventListener('click', () => {
  authMode = t.dataset.mode;
  document.querySelectorAll('.auth-tab').forEach((x) => x.classList.toggle('on', x === t));
  applyAuthMode();
  setStatus($('auStatus'), '', authMode === 'login'
    ? tr('Introduce tu email y contraseña.')
    : tr('Crea tu cuenta: se guarda online y podrás entrar desde cualquier equipo.'));
}));

$('authForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (busy) return;
  const email = $('auEmail').value.trim();
  const user = $('auUser').value.trim();
  const pass = $('auPass').value;
  const remember = $('auRemember').checked;
  const isLogin = authMode === 'login';
  if (!email || !pass) return setStatus($('auStatus'), 'err', tr('Completa el email y la contraseña.'));
  if (!isLogin && !user) return setStatus($('auStatus'), 'err', tr('Elige un nombre de usuario.'));
  if (!isLogin && pass !== $('auPass2').value) return setStatus($('auStatus'), 'err', tr('Las contraseñas no coinciden.'));
  busy = true;
  $('auSubmit').disabled = true;
  setStatus($('auStatus'), 'busy', isLogin ? tr('Accediendo…') : tr('Creando cuenta…'));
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
  if (!await ask(tr('¿Seguro que quieres cerrar sesión?'), { ok: tr('Cerrar sesión'), danger: true })) return;
  stopPresence();
  await invoke('logout');
  me = null; resetGames(); hasAvatar = false; isAdminAccount = false;
  progress = { coins: 0, achievements: [], cosmetics: [] }; pass = null; gameAchs = []; hist = []; here = null;
  stopSocial(); closeBell();
  $('bellBtn').classList.add('hidden'); $('qkBtn').classList.add('hidden');
  $('shell').classList.add('hidden');
  $('auth').classList.remove('hidden');
  $('auPass').value = ''; $('auPass2').value = ''; $('auEmail').value = ''; $('auUser').value = '';
});

// ======================= SHELL =======================
function enterShell() {
  $('auth').classList.add('hidden');
  $('shell').classList.remove('hidden');
  paintMyName();
  applyAvatar(null); // letra por defecto hasta cargar la foto
  hist = []; here = null;
  switchView('library');
  loadGames();
  loadAvatar();
  startPresence();
  startSocial();
  refreshAdminStatus().then(() => { tellTester(); watchBuilds(); if (isOwner()) refreshGames('admin'); }).then(loadAnnouncements).then(loadNotifications);
  $('bellBtn').classList.remove('hidden'); $('qkBtn').classList.remove('hidden');
  loadProgress(); loadPass(); loadStats(); flushAchs(); startHub(); startRoles();
  syncTray();
  maybeWelcome();
}
async function refreshAdminStatus() {
  try { isAdminAccount = await invoke('admin_status'); } catch { isAdminAccount = false; }
  try { perms = await invoke('my_permissions'); } catch { perms = { owner: isAdminAccount, can_stats: false, can_news: false, can_moderate: false }; }
  if (isAdminAccount) perms.owner = true;
  if (viewAs) { realPerms = perms; perms = {}; }
  $('navAdmin').classList.toggle('hidden', !isStaff());
  renderPowers();
}
let viewAs = false; // el owner está viendo el launcher como un jugador
function isOwner() { return !viewAs && (isAdminAccount || !!perms.owner); }

// ---------- Foto de perfil ----------
function applyAvatar(dataUrl) {
  hasAvatar = !!dataUrl; myAvatar = dataUrl || '';
  const letter = (me || 'E').charAt(0).toUpperCase();
  const el = $('avatar');
  el.style.backgroundImage = dataUrl ? `url("${dataUrl}")` : ''; el.classList.toggle('has-img', !!dataUrl); el.textContent = dataUrl ? '' : letter;
  const rm = $('btnAvatarRemove');
  if (rm) rm.classList.toggle('hidden', !dataUrl);
  renderMeCard();
}
async function loadAvatar() {
  try { applyAvatar(await invoke('get_avatar')); } catch { /* ignore */ }
}

// ---------- Presencia (jugadores conectados) ----------
function isPublicProfile() { return localStorage.getItem('publicProfile') !== '0'; } // público por defecto
let sentPub = null; // si la última presencia fue con nombre
async function pingPresence() {
  sentPub = showsOnline();
  try { await invoke('heartbeat', { sid: sessionId, public: sentPub }); } catch { /* ignore */ }
  try {
    const n = await invoke('online_count');
    $('sbPlayersN').textContent = n;
    $('sbPlayers').classList.remove('hidden');
  } catch { $('sbPlayersN').textContent = '—'; }
  // Si la vista Comunidad está abierta, refresca la lista de nombres
  const cv = document.querySelector('.view[data-view="community"]');
  if (cv && !cv.classList.contains('hidden')) loadOnlineList();
  // Refresca la campana de avisos (solicitudes y DMs sin leer)
  if (me) loadNotifications();
}

function isStaff() { return isOwner() || perms.can_stats || perms.can_news || perms.can_moderate; }
function startPresence() {
  stopPresence();
  pingPresence();
  presenceTimer = setInterval(pingPresence, 30000);
}
function stopPresence() {
  if (presenceTimer) { clearInterval(presenceTimer); presenceTimer = null; }
}

document.querySelectorAll('.nav-item').forEach((n) => n.addEventListener('click', () => switchView(n.dataset.view)));
$('homeBtn').addEventListener('click', () => switchView('library'));

// ---------- Navegación con historial ----------
let hist = [];        // pantallas anteriores, para "Volver"
let here = null;      // pantalla actual: { view, sec, cur, who }
let navWho = '';      // jugador que se va a abrir
let goingBack = false;
const secs = {};      // última sección abierta de cada pantalla
const NAV_OF = { game: 'library', player: '', profile: '' };
/** Marca la sección visible de una pantalla con menú interno. */
function showSec(view, sec) {
  const v = document.querySelector(`.view[data-view="${view}"]`), tabs = [...v.querySelectorAll('[data-sec]')];
  if (!tabs.length) return '';
  if (!tabs.some((t) => t.dataset.sec === sec)) sec = tabs[0].dataset.sec;
  tabs.forEach((t) => t.classList.toggle('on', t.dataset.sec === sec));
  v.querySelectorAll('[data-secpane]').forEach((p) => p.classList.toggle('hidden', p.dataset.secpane !== sec));
  secs[view] = sec; if (here && here.view === view) here.sec = sec;
  return sec;
}
document.querySelectorAll('.view [data-sec]').forEach((b) => b.addEventListener('click', () => switchView(b.closest('.view').dataset.view, b.dataset.sec)));
function switchView(view, sec) {
  const from = here, entering = !here || here.view !== view;
  here = { view, sec: '', cur: view === 'game' ? cur : '', who: view === 'player' ? navWho : '' };
  document.querySelectorAll('.nav-item').forEach((n) => n.classList.toggle('on', n.dataset.view === (NAV_OF[view] ?? view)));
  if (entering) document.querySelectorAll('.content .view').forEach((v) => v.classList.toggle('hidden', v.dataset.view !== view));
  if (view === 'admin') enterAdmin(sec || (entering ? '' : secs.admin)); else showSec(view, sec);
  if (view === 'news') { $('newsBadge').classList.add('hidden'); loadAnnouncements().then(markNewsSeen); }
  if (view !== 'community') stopComTimer();
  if (view !== 'player') scene.game(view === 'game' ? gameOf(cur) : view === 'library' ? featured() : null);
  if (view === 'profile' && entering) { loadProfile(); fillMyProfile(); loadProgress(); }
  if (view === 'settings' && entering) loadSettings();
  if (view === 'community') enterCommunity();
  if (view === 'shop' && entering) loadShop();
  if (view === 'achievements') { loadStats(); loadPass(); loadAchievements(); }
  if (view === 'library' || view === 'game') renderAll();
  if (view === 'feedback') { fillGameSelects(); loadFbInfo(); if (!$('ideasBox').classList.contains('hidden')) loadIdeas(); }
  if (view === 'events') loadEvents();
  if (view === 'game' && !same_(from, cur)) loadHub();
  closeRoom();
  document.querySelector('.content').scrollTop = 0;
  const same = from && ['view', 'sec', 'cur', 'who'].every((k) => from[k] === here[k]);
  if (from && !same && !goingBack) { hist.push(from); if (hist.length > 40) hist.shift(); }
  $('btnBack').classList.toggle('off', !hist.length);
}
const same_ = (from, slug) => !!from && from.view === 'game' && from.cur === slug && hubFor === slug;
function goBack() {
  const h = hist.pop(); if (!h) return;
  goingBack = true;
  if (h.view === 'player') openPlayer(h.who); else if (h.view === 'game') openGame(h.cur); else switchView(h.view, h.sec);
  goingBack = false;
}
$('btnBack').addEventListener('click', goBack);
document.addEventListener('keydown', (e) => { if (e.altKey && e.key === 'ArrowLeft') { e.preventDefault(); goBack(); } });
document.addEventListener('mouseup', (e) => { if (e.button === 3) { e.preventDefault(); goBack(); } }); // botón lateral del ratón

// Muestra el aviso/campo para desbloquear la firma (solo hace falta al PUBLICAR).
function updateSignLock() {
  const el = $('signLock');
  if (!el) return;
  el.classList.toggle('hidden', signingUnlocked);
}

// ---------- Discord ----------
async function openDiscord() { try { await invoke('open_discord'); } catch (e) { toast(errMsg(e), 'err'); } }
$('btnDiscord').addEventListener('click', openDiscord);
$('btnComRefresh').addEventListener('click', () => loadOnlineList());

// ---------- Recuperar contraseña (desde la pantalla de inicio) ----------
$('btnForgot').addEventListener('click', async () => {
  const email = $('auEmail').value.trim();
  if (!email) return setStatus($('auStatus'), 'err', tr('Escribe tu email arriba y vuelve a pulsar.'));
  setStatus($('auStatus'), 'busy', tr('Enviando enlace…'));
  try {
    await invoke('reset_password', { email });
    setStatus($('auStatus'), 'ok', tr('Si el email existe, te hemos enviado un enlace para restablecer la contraseña.'));
  } catch (err) { setStatus($('auStatus'), 'err', errMsg(err)); }
});

function setOnline(ok) {
  onlineState = ok;
  $('statusbar').classList.toggle('offline', !ok);
  $('sbState').textContent = ok ? tr('En línea') : tr('Sin conexión');
}

let announcements = [];
async function loadAnnouncements() {
  try { announcements = await invoke('get_announcements') || []; } catch { announcements = []; }
  renderNews(); loadNewsSocial();
}
function renderNews() {
  const list = $('newsList');
  const canEditNews = isOwner() || perms.can_news;
  const anns = Array.isArray(announcements) ? announcements : [];
  const news = versionNews();
  // Botón "+" solo si puede publicar
  $('btnNewsAdd').classList.toggle('hidden', !canEditNews);

  const annCards = anns.map((a, i) => `<article class="news-card${a.image ? ' with-img' : ''}${a.image && i === 0 ? ' lead' : ''}">
    ${a.image ? `<img class="nc-img" src="${esc(a.image)}" alt="" loading="lazy">` : ''}
    <div class="nc-top">
      <div class="nc-date">${a.created_at ? esc(fmtDate(a.created_at)) : ''}</div>
      ${canEditNews ? `<span class="nc-actions"><button class="nc-edit" data-edit="${a.id}" title="${tr('Editar') || 'Editar'}">✎</button><button class="nc-del" data-ann="${a.id}" title="${tr('Borrar')}">×</button></span>` : ''}
    </div>
    <div class="nc-title">${esc(a.title)}</div>
    ${a.body ? `<div class="nc-body">${esc(a.body)}</div>` : ''}${newsBar(a)}
  </article>`).join('');

  const verCards = news.map((n) => `<article class="news-card">
    <div class="nc-date">${esc(n.date || '')}<span class="nc-ver">${esc(n.gameTitle)}${n.version ? ' · v' + esc(n.version) : ''}</span></div>
    <div class="nc-title">${esc(n.title)}</div>
    ${n.body ? `<div class="nc-body">${esc(n.body)}</div>` : ''}
    ${n.current ? `<div class="nc-cta"><span>${tr('¿Has probado esta versión? Cuéntanos qué tal')}</span><button class="btn ghost sm" data-fb="idea" data-game="${esc(n.game)}">${tr('Dar feedback')}</button></div>` : ''}
  </article>`).join('');

  const all = annCards + verCards;
  list.innerHTML = all || `<div class="news-empty">${tr('No hay noticias por ahora.')}</div>`;
  const total = anns.length + news.filter((n) => n.current).length; // las antiguas no cuentan como aviso
  if (total) { $('newsBadge').textContent = total; $('newsBadge').classList.remove('hidden'); }
}
// Publicar / editar / borrar noticias
let editingAnnId = null;
function openComposer(ann) {
  editingAnnId = ann ? ann.id : null;
  $('ncTitle').value = ann ? ann.title : '';
  $('ncBody').value = ann && ann.body ? ann.body : '';
  ncImage.set(ann && ann.image ? ann.image : '');
  $('btnNewsPublish').textContent = ann ? tr('Guardar cambios') : tr('Publicar');
  $('newsComposer').classList.remove('hidden');
  $('ncTitle').focus();
}
$('btnNewsAdd').addEventListener('click', () => { if ($('newsComposer').classList.contains('hidden')) openComposer(null); else $('newsComposer').classList.add('hidden'); });
$('btnNewsCancel').addEventListener('click', () => { $('newsComposer').classList.add('hidden'); editingAnnId = null; $('ncTitle').value = ''; $('ncBody').value = ''; });
$('btnNewsPublish').addEventListener('click', async () => {
  const title = $('ncTitle').value.trim(), body = $('ncBody').value.trim();
  if (!title) return setStatus($('ncStatus'), 'err', tr('Ponle un título.'));
  setStatus($('ncStatus'), 'busy', tr('Guardando…'));
  try {
    if (editingAnnId) await invoke('edit_announcement', { id: Number(editingAnnId), title, body, image: ncImage.changed() ? ncImage.get() : null });
    else await invoke('post_announcement', { title, body, image: ncImage.get() });
    editingAnnId = null;
    $('ncTitle').value = ''; $('ncBody').value = ''; $('newsComposer').classList.add('hidden');
    setStatus($('ncStatus'), '', '');
    toast(tr('Noticia guardada'), 'ok');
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
    if (!await ask(tr('¿Borrar esta noticia?'), { danger: true })) return;
    try { await invoke('delete_announcement', { id: Number(del.dataset.ann) }); loadAnnouncements(); }
    catch (err) { toast(errMsg(err), 'err'); }
  }
});

// ======================= ADMINISTRACIÓN =======================
$('btnAdmLogin').addEventListener('click', adminLogin);
$('admPw').addEventListener('keydown', (e) => { if (e.key === 'Enter') adminLogin(); });
async function adminLogin() {
  setStatus($('admGateStatus'), 'busy', tr('Comprobando…'));
  try {
    await invoke('admin_unlock', { password: $('admPw').value });
    $('admPw').value = '';
    adminUnlocked = true;
    signingUnlocked = true;
    setStatus($('admGateStatus'), '', '');
    enterAdmin();
  } catch (err) { setStatus($('admGateStatus'), 'err', errMsg(err)); }
}
$('btnAdmLock').addEventListener('click', async () => {
  await invoke('admin_lock');
  signingUnlocked = false;
  if (isAdminAccount) {
    // La cuenta admin sigue viendo el panel; solo se vuelve a bloquear la firma.
    updateSignLock();
    toast(tr('Firma bloqueada. El panel sigue disponible.'), 'ok');
    return;
  }
  adminUnlocked = false;
  enterAdmin();
  setStatus($('admGateStatus'), '', '');
});
// Desbloquear la firma (meter la contraseña) solo cuando se va a publicar.
$('btnSignUnlock').addEventListener('click', async () => {
  setStatus($('signStatus'), 'busy', tr('Comprobando…'));
  try {
    await invoke('admin_unlock', { password: $('signPw').value });
    $('signPw').value = '';
    signingUnlocked = true; updateSignLock();
    setStatus($('signStatus'), 'ok', tr('Firma desbloqueada. Ya puedes publicar.'));
  } catch (err) { setStatus($('signStatus'), 'err', errMsg(err)); }
});
$('signPw').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('btnSignUnlock').click(); });

function fmtPlaytime(secs) {
  secs = secs || 0;
  return secs < 3600 ? (Math.round(secs / 60) + ' min') : ((secs / 3600).toFixed(1) + ' h');
}
function fmtDate(s) {
  if (!s) return tr('Nunca');
  const d = new Date(s);
  return isNaN(d.getTime()) ? '—' : d.toLocaleDateString(dLocale(), { day: 'numeric', month: 'short', year: 'numeric' });
}
// ===================== COMUNIDAD: pestañas, amigos y chats =====================
let comTimer = null;    // refresco de la pestaña activa (chat/dm)
let comTab = 'chat';
document.querySelectorAll('#comTabs .tab').forEach((t) => t.addEventListener('click', () => comSwitch(t.dataset.tab)));
function comSwitch(tab) {
  comTab = tab;
  document.querySelectorAll('#comTabs .tab').forEach((t) => t.classList.toggle('on', t.dataset.tab === tab));
  document.querySelectorAll('.com-pane').forEach((p) => p.classList.toggle('hidden', p.dataset.pane !== tab));
  stopComTimer();
  if (tab === 'online') loadOnlineList();
  if (tab === 'activity') loadActivity();
  if (tab === 'rank') loadRank();
  if (tab === 'gallery') loadGallery();
  if (tab === 'chat') { enterChat(); comTimer = setInterval(chatTick, 4000); }
}
function stopComTimer() { if (comTimer) { clearInterval(comTimer); comTimer = null; } }
function enterCommunity() { comSwitch(comTab); }

async function pickPath(opts) {
  if (!T) return null;
  const r = await T.dialog.open(opts);
  return typeof r === 'string' ? r : null;
}
$('btnPickFile').addEventListener('click', async () => {
  const p = await pickPath({ multiple: false, directory: false, filters: [{ name: tr('Ejecutable') || 'Ejecutable', extensions: ['exe'] }] });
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
  tpl.querySelector('.nr-title').placeholder = tr('Título de la noticia');
  tpl.querySelector('.nr-body').value = body;
  tpl.querySelector('.nr-body').placeholder = tr('Texto…');
  tpl.querySelector('.nr-del').addEventListener('click', (e) => e.target.closest('.news-row').remove());
  $('newsRows').appendChild(tpl);
}
function collectNews() {
  const today = new Date().toLocaleDateString(dLocale(), { day: 'numeric', month: 'long', year: 'numeric' });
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
  setStatus($('packStatus'), 'busy', tr('Generando el paquete cifrado…'));
  try {
    const game = $('pkGame').value;
    const r = await invoke('admin_package', {
      game,
      source: $('pkSource').value,
      outDir: $('pkOut').value,
      version: $('pkVersion').value.trim(),
      exeName: $('pkExe').value.trim(),
      news: collectNews(),
    });
    setStatus($('packStatus'), 'ok', tr('Paquete generado correctamente.'));
    $('packResult').classList.remove('hidden');
    $('packResult').innerHTML = `${tr('Se han creado estos <b>2 archivos</b> en:')}<br><code>${esc(r.out_dir)}</code>
      <br><br>• <code>${esc(r.pak)}</code> &nbsp;(${fmtBytes(r.size)}) — ${tr('el juego cifrado')}
      <br>• <code>${esc(r.catalog)}</code> — ${tr('versión, noticias y firma SHA-256')}
      <br><br>${tr('<b>Sube los dos a una Release de GitHub</b> con la etiqueta')} <code>${esc(releaseTag(game, r.version))}</code>.`;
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
  $('fbLabel').textContent = fbKind === 'bug' ? tr('DESCRIBE EL FALLO') : tr('DESCRIBE TU SUGERENCIA');
  $('fbMessage').placeholder = fbKind === 'bug'
    ? tr('Cuéntanos con el mayor detalle posible: qué pasó, qué esperabas, y cómo reproducirlo…')
    : tr('Cuéntanos tu idea: qué te gustaría ver o mejorar en el juego o en el launcher…');
}
document.querySelectorAll('.fb-kind').forEach((b) => b.addEventListener('click', () => setFbKind(b.dataset.kind)));

$('btnFbShot').addEventListener('click', async () => {
  const p = await pickPath({ multiple: false, directory: false, filters: [{ name: tr('Imagen') || 'Imagen', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp'] }] });
  if (p) { fbShot = p; $('fbShot').value = p.split(/[\\/]/).pop(); $('btnFbShotClear').classList.remove('hidden'); }
});
$('btnFbShotClear').addEventListener('click', () => { fbShot = null; $('fbShot').value = ''; $('btnFbShotClear').classList.add('hidden'); });

$('btnFbSend').addEventListener('click', async () => {
  if (busy) return;
  if (!feedbackEnabled) return setStatus($('fbStatus'), 'err', tr('El envío de feedback no está disponible en esta versión del launcher.'));
  const message = $('fbMessage').value.trim();
  if (!message) return setStatus($('fbStatus'), 'err', tr('Escribe tu mensaje antes de enviar.'));
  busy = true;
  $('btnFbSend').disabled = true;
  setStatus($('fbStatus'), 'busy', tr('Enviando…'));
  try {
    await invoke('send_feedback', { kind: fbKind, message, screenshot: fbShot, ...fbData() });
    setStatus($('fbStatus'), 'ok', tr('¡Gracias! Tu mensaje se ha enviado al estudio.'));
    toast(tr('Mensaje enviado. ¡Gracias!'), 'ok');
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
  if (b) { fbTab('msg'); openFeedback(b.dataset.fb); $('fbGame').value = b.dataset.game; loadFbInfo(); }
});

// ======================= PERFIL =======================
async function loadProfile() {
  renderMyGames();
  try {
    const p = await invoke('get_profile');
    const name = p.username || me || '—';
    $('profMail').textContent = p.email || tr('(sesión no recordada en este equipo)');
    if (p.created_at) {
      const d = new Date(p.created_at);
      $('profSince').textContent = isNaN(d.getTime()) ? '' : trf('Miembro desde {d}', { d: d.toLocaleDateString(dLocale(), { day: 'numeric', month: 'long', year: 'numeric' }) });
    } else $('profSince').textContent = '';
  } catch { /* sin sesión */ }
  loadStats();
}

$('btnChangeUser').addEventListener('click', async () => {
  const n = $('unNew').value.trim();
  if (!n) return setStatus($('unStatus'), 'err', tr('Escribe el nuevo nombre.'));
  $('btnChangeUser').disabled = true;
  setStatus($('unStatus'), 'busy', tr('Guardando…'));
  try {
    const nn = await invoke('change_username', { newUsername: n });
    me = nn;
    $('unNew').value = '';
    if (mine) mine.username = nn;
    renderMeCard();
    $('pName').textContent = nn;
    if (!hasAvatar) applyAvatar(null);
    setStatus($('unStatus'), 'ok', tr('Nombre actualizado.'));
    toast(trf('Nombre cambiado a {n}', { n: nn }), 'ok');
    award('ach_name');
  } catch (err) { setStatus($('unStatus'), 'err', errMsg(err)); }
  finally { $('btnChangeUser').disabled = false; }
});

async function loadStats() {
  try {
    const s = await invoke('get_stats');
    myStats = { total_seconds: s.total_seconds || 0, times_played: s.times_played || 0 };
    $('stHours').textContent = fmtPlaytime(myStats.total_seconds);
    $('stTimes').textContent = myStats.times_played;
    $('stLast').textContent = fmtDate(s.last_played);
    renderAchievements(); checkAchs();
  } catch { ['stHours', 'stTimes', 'stLast'].forEach((id) => { $(id).textContent = '—'; }); }
}

$('btnAvatar').addEventListener('click', async () => {
  const p = await pickPath({ multiple: false, directory: false, filters: [{ name: tr('Imagen') || 'Imagen', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp'] }] });
  if (!p) return;
  try { const img = await invoke('set_avatar', { path: p }); applyAvatar(img); applyCosmetics(); await publishAvatar(img); toast(tr('Foto de perfil actualizada'), 'ok'); award('ach_avatar'); }
  catch (err) { toast(errMsg(err), 'err'); }
});
$('btnAvatarRemove').addEventListener('click', async () => {
  try { await invoke('remove_avatar'); applyAvatar(null); social('save_profile', { p: { avatar: '' } }).then(() => { if (mine) mine.avatar = ''; }).catch(() => {}); toast(tr('Foto quitada'), 'ok'); }
  catch (err) { toast(errMsg(err), 'err'); }
});

$('btnChangePw').addEventListener('click', async () => {
  const p1 = $('cpNew').value, p2 = $('cpNew2').value;
  if (p1.length < 6) return setStatus($('cpStatus'), 'err', tr('La nueva contraseña debe tener al menos 6 caracteres.'));
  if (p1 !== p2) return setStatus($('cpStatus'), 'err', tr('Las contraseñas no coinciden.'));
  $('btnChangePw').disabled = true;
  setStatus($('cpStatus'), 'busy', tr('Guardando…'));
  try {
    await invoke('change_password', { newPassword: p1 });
    setStatus($('cpStatus'), 'ok', tr('Contraseña actualizada.'));
    $('cpNew').value = ''; $('cpNew2').value = '';
    toast(tr('Contraseña actualizada'), 'ok');
  } catch (err) { setStatus($('cpStatus'), 'err', errMsg(err)); }
  finally { $('btnChangePw').disabled = false; }
});

// ======================= AJUSTES =======================
async function loadSettings() {
  try { $('setAutostart').checked = await invoke('autostart_get'); } catch { /* ignore */ }
  $('setPublic').checked = isPublicProfile(); loadBlocks();
  $('setFx').checked = localStorage.getItem('fx') !== '0';
  $('setSound').checked = soundOn();
  fillLook();
  $('setTray').checked = localStorage.getItem('trayOnClose') !== '0';
  $('abVersion').textContent = appVersion ? 'v' + appVersion : '—';
  $('abAdmin').classList.toggle('hidden', isStaff());
  loadStorage();
}
$('setPublic').addEventListener('change', () => {
  const on = $('setPublic').checked;
  localStorage.setItem('publicProfile', on ? '1' : '0');
  social('save_profile', { p: { is_public: on } }).catch(() => {});
  toast(on ? tr('Aparecerás en Conectados') : tr('No aparecerás por nombre en Conectados'), 'ok');
  if (on) award('ach_public');
  pingPresence();
});
$('setAutostart').addEventListener('change', async () => {
  const on = $('setAutostart').checked;
  try { await invoke('autostart_set', { on }); toast(on ? tr('Se abrirá con Windows') : tr('Inicio automático desactivado'), 'ok'); }
  catch (err) { $('setAutostart').checked = !on; toast(errMsg(err), 'err'); }
});
// ======================= ARRANQUE =======================
async function boot() {
  if (!T) return;
  const win = T.window.getCurrentWindow();
  $('btnMin').addEventListener('click', () => win.minimize());
  $('btnMax').addEventListener('click', () => win.toggleMaximize());
  $('btnClose').addEventListener('click', () => win.close());
  $('btnQuit').addEventListener('click', async () => {
    let open = [];
    try { open = await invoke('games_running'); } catch { /* sin dato: pregunta normal */ }
    const msg = open.length ? trf('{g} está abierto. Si sales ahora, el tiempo de esta partida no se guardará en tus estadísticas. ¿Salir igualmente?', { g: gameTitle(open[0]) })
      : (busy || installing) ? tr('Hay una operación en curso. ¿Salir igualmente?') : tr('¿Salir de STUDIO ECLIPSE?');
    if (await ask(msg, { ok: tr('Salir') })) invoke('quit_app');
  });
  document.addEventListener('contextmenu', (e) => { if (!e.target.matches('input, textarea')) e.preventDefault(); });

  await T.event.listen('progress', ({ payload: p }) => {
    if (p.phase === 'pack') {
      $('packWrap').classList.remove('hidden');
      $('packLabel').textContent = p.message || tr('Trabajando…');
      const pct = p.total > 0 ? (p.done / p.total) * 100 : 0;
      $('packFill').style.width = pct + '%'; $('packPct').textContent = Math.round(pct) + '%';
    } else {
      setProgress(p);
    }
  });

  await listenGames();

  try {
    const info = await invoke('boot');
    if (info.app_version) {
      appVersion = info.app_version;
      $('sbVersion').textContent = 'v' + info.app_version;
    }
    feedbackEnabled = !!info.feedback_enabled;
    if (!feedbackEnabled) setStatus($('fbStatus'), '', tr('El envío de feedback se activará en la próxima versión.'));
    if (info.user) { me = info.user; enterShell(); }
  } catch { /* primera ejecución: se queda en la pantalla de cuenta */ }

  // Auto-actualización del launcher: si hay versión nueva, se instala y reinicia solo.
  invoke('check_update').catch(() => {});
}
// ======================= CAMPANA DE AVISOS =======================
let notif = { friendReqs: 0, dms: [], dmTotal: 0, news: 0 };
// Amigos y mensajes se actualizan en social.js; aquí solo las noticias.
async function loadNotifications() {
  notif.news = newNewsCount();
  renderBell();
}
function newNewsCount() {
  const ids = (announcements || []).map((a) => Number(a.id)).filter((n) => !isNaN(n));
  if (!ids.length) return 0;
  const seen = Number(localStorage.getItem('seenAnnId') || 0);
  return ids.filter((id) => id > seen).length;
}
function markNewsSeen() {
  const ids = (announcements || []).map((a) => Number(a.id)).filter((n) => !isNaN(n));
  if (ids.length) localStorage.setItem('seenAnnId', String(Math.max.apply(null, ids)));
  notif.news = 0; renderBell();
}
function renderBell() {
  const total = (notif.friendReqs || 0) + (notif.dmTotal || 0) + (notif.news || 0) + (notif.wall || 0) + (notif.mentions || []).length;
  const b = $('bellBadge');
  if (b) { if (total > 0) { b.textContent = total > 9 ? '9+' : total; b.classList.remove('hidden'); } else b.classList.add('hidden'); }
  const list = $('bellList'); if (!list) return;
  const rows = [];
  if (notif.friendReqs > 0) rows.push(`<button class="bell-item" data-go="friends">${ico('users')}${trf('{n} solicitud(es) de amistad', { n: notif.friendReqs })}</button>`);
  (notif.dms || []).forEach((s) => rows.push(`<button class="bell-item" data-dm="${esc(s.group ? 'g' + s.id : s.id)}" data-dmname="${esc(s.username)}">${ico(s.invite ? 'pad' : 'chat')}${s.invite ? trf('{u} te invita a jugar', { u: esc(s.username) }) : trf('{n} mensaje(s) de {u}', { n: s.n, u: esc(s.username) })}</button>`));
  (notif.mentions || []).forEach((m) => rows.push(`<button class="bell-item" data-chan="${esc(m.channel)}">${ico('chat')}${trf('{u} te ha mencionado en #{c}', { u: esc(m.by), c: esc(tr(m.name)) })}</button>`));
  if (notif.wall > 0) rows.push(`<button class="bell-item" data-go="wall">${ico('pen')}${trf('{n} comentario(s) nuevo(s) en tu perfil', { n: notif.wall })}</button>`);
  if (notif.news > 0) rows.push(`<button class="bell-item" data-go="news">${ico('news')}${trf('{n} noticia(s) nueva(s)', { n: notif.news })}</button>`);
  list.innerHTML = rows.join('') || `<div class="bell-empty">${tr('No tienes avisos.')}</div>`;
}
function closeBell() { const p = $('bellPanel'); if (p) p.classList.add('hidden'); }
$('bellBtn').addEventListener('click', (e) => {
  e.stopPropagation();
  const p = $('bellPanel');
  if (p.classList.contains('hidden')) { loadNotifications(); p.classList.remove('hidden'); } else p.classList.add('hidden');
});
document.addEventListener('click', (e) => {
  const p = $('bellPanel');
  if (p && !p.classList.contains('hidden') && !p.contains(e.target) && !e.target.closest('#bellBtn')) p.classList.add('hidden');
});
$('bellList').addEventListener('click', (e) => {
  const go = e.target.closest('[data-go]'), dm = e.target.closest('[data-dm]'), ch = e.target.closest('[data-chan]');
  if (!go && !dm && !ch) return;
  closeBell();
  if (ch) return goChannel(ch.dataset.chan);
  if (go && go.dataset.go === 'wall') return openPlayer(me);
  if (go) { if (go.dataset.go === 'news') switchView('news'); else openFriends(true); return; }
  if (dm) openDm(dm.dataset.dm, dm.dataset.dmname);
});

// ======================= BIENVENIDA (primera vez) =======================
function maybeWelcome() {
  if (localStorage.getItem('welcomed') === '1') return;
  const o = $('welcomeOverlay'); if (o) o.classList.remove('hidden');
}
$('btnWelcomeClose').addEventListener('click', () => {
  localStorage.setItem('welcomed', '1');
  $('welcomeOverlay').classList.add('hidden');
});

// ======================= BANDEJA DEL SISTEMA =======================
function syncTray() {
  const on = localStorage.getItem('trayOnClose') !== '0'; // activado por defecto
  if ($('setTray')) $('setTray').checked = on;
  if (invoke) invoke('tray_set', { on }).catch(() => {});
}
$('setTray').addEventListener('change', () => {
  const on = $('setTray').checked;
  localStorage.setItem('trayOnClose', on ? '1' : '0');
  if (invoke) invoke('tray_set', { on }).catch(() => {});
  toast(on ? tr('Se minimizará a la bandeja al cerrar') : tr('Se cerrará del todo al cerrar la ventana'), 'ok');
});

// El arranque está al final de games.js, cuando ya se ha cargado todo.
$('btnAbAdmin').addEventListener('click', () => switchView('admin'));
$('btnSeeMe').addEventListener('click', () => openPlayer(me));

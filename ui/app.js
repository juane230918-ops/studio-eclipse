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

// ======================= IDIOMA (i18n) =======================
// El idioma de autor es español. Aquí solo traducimos a inglés cuando hace falta.
let lang = (localStorage.getItem('lang') === 'en') ? 'en' : 'es';
const EN = {
  // v1.0.9: salir, monedas de prueba
  'Salir del launcher': 'Quit launcher',
  '¿Salir de STUDIO ECLIPSE?': 'Quit STUDIO ECLIPSE?',
  'ECLIPSE está abierto. Si sales ahora, el tiempo de esta partida no se guardará en tus estadísticas. ¿Salir igualmente?': 'ECLIPSE is running. If you quit now, the time of this session will not be saved to your stats. Quit anyway?',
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
  if (catalog) { renderCatalog(); renderNews(); renderChangelog(); }
  if (typeof fbKind === 'string') setFbKind(fbKind);
  setOnline(onlineState);
  if (appVersion) { $('sbVersion').textContent = 'v' + appVersion; $('fbVer').textContent = trf('Versión detectada: v{v}', { v: appVersion }); }
  const active = document.querySelector('.content .view:not(.hidden)');
  const v = active && active.dataset.view;
  if (v === 'profile') loadProfile();
  if (v === 'settings') refreshGameInfo();
  if (v === 'community') {
    if (dmWith) loadDm();
    else if (comTab === 'friends') loadFriends();
    else if (comTab === 'chat') loadChat();
    else loadOnlineList();
  }
  if (v === 'admin' && !$('adminTools').classList.contains('hidden')) {
    if (isOwner()) loadTeam();
    if (isOwner() || perms.can_stats) loadPlayerStats();
  }
  renderCoins(); renderAchievements(); renderShop(); renderBell();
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
  if (!confirm(tr('¿Seguro que quieres cerrar sesión?'))) return;
  stopPresence();
  await invoke('logout');
  me = null; catalog = null; hasAvatar = false; isAdminAccount = false;
  progress = { coins: 0, name_color: null, avatar_frame: null, achievements: [], cosmetics: [] };
  closeBell();
  $('bellBtn').classList.add('hidden');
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
  refreshAdminStatus().then(loadAnnouncements).then(loadNotifications);
  $('bellBtn').classList.remove('hidden');
  loadProgress();
  syncTray();
  maybeWelcome();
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
  // Refresca la campana de avisos (solicitudes y DMs sin leer)
  if (me) loadNotifications();
}

function isStaff() { return isOwner() || perms.can_stats || perms.can_news || perms.can_moderate; }
async function loadOnlineList() {
  const box = $('onlineList');
  try {
    const staff = isStaff();
    // El staff ve nombres reales (incluso de quienes ocultan su perfil); los demás, anónimos.
    let items; // [{name, hidden, playing, color}]
    const rows = staff ? await invoke('online_list_admin') : await invoke('online_list');
    items = (Array.isArray(rows) ? rows : []).map((r) =>
      (typeof r === 'string')
        ? { name: r, hidden: false, playing: false, color: null }
        : { name: r.name || tr('Jugador'), hidden: !!r.hidden, playing: !!r.playing, color: r.color || null });
    $('comCount').textContent = items.length;
    if (!items.length) { box.innerHTML = `<span class="muted">${tr('No hay nadie conectado ahora mismo.')}</span>`; return; }
    const canClick = isOwner() || adminUnlocked || perms.can_stats;
    box.innerHTML = items.map((it) => {
      const disp = it.name === 'Jugador anónimo' ? tr('Jugador anónimo') : it.name;
      return `<div class="online-row${canClick ? ' clickable' : ''}" data-name="${esc(it.name)}">
        <span class="online-dot"></span>${colorSpan('online-name', disp, it.color)}
        ${it.playing ? `<span class="playing-badge" title="${tr('Jugando ahora')}">🎮</span>` : ''}
        ${it.hidden ? `<span class="online-hidden">${tr('oculto')}</span>` : ''}
      </div>`;
    }).join('');
  } catch {
    box.innerHTML = `<span class="muted">${tr('No se pudo cargar la lista.')}</span>`;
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
  if (view === 'news') { $('newsBadge').classList.add('hidden'); loadAnnouncements().then(markNewsSeen); }
  if (view !== 'community') { stopComTimer(); closeDm(); }
  if (view === 'profile') { loadProfile(); loadProgress(); }
  if (view === 'settings') loadSettings();
  if (view === 'community') enterCommunity();
  if (view === 'admin') enterAdmin();
  if (view === 'shop') loadProgress();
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
  show('cardCoins', owner);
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
    if (!rows || !rows.length) { box.innerHTML = `<span class="muted">${tr('Aún no has dado permisos a nadie.')}</span>`; return; }
    box.innerHTML = rows.map((r) => {
      const tags = [r.can_stats && tr('Estadísticas'), r.can_news && tr('Noticias'), r.can_moderate && tr('Moderar')].filter(Boolean).join(' · ') || tr('sin permisos');
      return `<div class="team-row"><span class="team-name">${esc(r.username)}</span><span class="team-tags">${tags}</span>
        <button class="link danger" data-user="${esc(r.username)}">${tr('Quitar')}</button></div>`;
    }).join('');
  } catch (err) { box.innerHTML = `<span class="muted">${esc(errMsg(err))}</span>`; }
}
$('btnTeamAdd').addEventListener('click', async () => {
  const u = $('teamUser').value.trim();
  if (!u) return setStatus($('teamStatus'), 'err', tr('Escribe un nombre de usuario.'));
  setStatus($('teamStatus'), 'busy', tr('Guardando…'));
  try {
    const r = await invoke('set_role', { username: u, stats: $('teamStats').checked, news: $('teamNews').checked, moderate: $('teamMod').checked });
    if (typeof r === 'string' && r !== 'ok') { setStatus($('teamStatus'), 'err', r); return; }
    setStatus($('teamStatus'), 'ok', trf('Permisos dados a {u}.', { u }));
    $('teamUser').value = '';
    loadTeam();
  } catch (err) { setStatus($('teamStatus'), 'err', errMsg(err)); }
});
$('teamList').addEventListener('click', async (e) => {
  const btn = e.target.closest('button[data-user]');
  if (!btn) return;
  if (!confirm(trf('¿Quitar los permisos de {u}?', { u: btn.dataset.user }))) return;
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
  if (!email) return setStatus($('auStatus'), 'err', tr('Escribe tu email arriba y vuelve a pulsar.'));
  setStatus($('auStatus'), 'busy', tr('Enviando enlace…'));
  try {
    await invoke('reset_password', { email });
    setStatus($('auStatus'), 'ok', tr('Si el email existe, te hemos enviado un enlace para restablecer la contraseña.'));
  } catch (err) { setStatus($('auStatus'), 'err', errMsg(err)); }
});

// ---------- Catálogo / biblioteca ----------
async function loadCatalog() {
  setLib('busy', tr('Conectando con STUDIO ECLIPSE…'));
  $('btnAction').disabled = true;
  try {
    catalog = await invoke('get_catalog');
    setLib('', '');
    setOnline(true);
  } catch (err) {
    // sin conexión: usa lo cacheado para poder JUGAR y ver noticias
    try { catalog = await invoke('get_catalog_offline'); } catch { catalog = null; }
    setLib(catalog && catalog.installed ? '' : 'err',
      catalog && catalog.installed ? tr('Sin conexión. Puedes jugar a la versión instalada.') : tr('Sin conexión con el servidor. ') + errMsg(err));
    setOnline(false);
  }
  renderCatalog();
  renderNews();
  renderChangelog();
  loadNewsHistory();
}
// Noticias de las versiones anteriores: se cargan aparte para no retrasar la biblioteca.
let newsHistory = [];
async function loadNewsHistory() {
  try { newsHistory = await invoke('news_history') || []; } catch { return; }
  renderNews();
}
// Noticias de versión: primero la actual y después las antiguas, sin repetir.
function versionNews() {
  const seen = new Set(), out = [];
  const add = (n, version, current) => {
    const k = n.title + '\n' + (n.body || '');
    if (!seen.has(k)) { seen.add(k); out.push({ ...n, version, current }); }
  };
  if (catalog) (catalog.news || []).forEach((n) => add(n, catalog.version, true));
  newsHistory.forEach((r) => (r.news || []).forEach((n) => add(n, r.version, false)));
  return out;
}

function renderChangelog() {
  const box = $('changelog');
  const news = (catalog && catalog.news) || [];
  if (!news.length) { box.classList.add('hidden'); return; }
  $('changelogHead').textContent = (catalog && catalog.version) ? trf('Novedades · v{v}', { v: catalog.version }) : tr('Novedades');
  $('changelogBody').innerHTML = news.slice(0, 4).map((n) =>
    `<div class="cl-item"><div class="cl-title">${esc(n.title)}</div>${n.body ? `<div class="cl-body">${esc(n.body)}</div>` : ''}</div>`).join('');
  box.classList.remove('hidden');
}

function setOnline(ok) {
  onlineState = ok;
  $('statusbar').classList.toggle('offline', !ok);
  $('sbState').textContent = ok ? tr('En línea') : tr('Sin conexión');
}

function renderCatalog() {
  const inst = catalog && catalog.installed;
  if (catalog && catalog.version) $('verLine').textContent =
    (inst ? trf('Instalado: v{v}', { v: inst.version }) : tr('No instalado')) +
    (catalog.size ? trf(' · Descarga: {s}', { s: fmtBytes(catalog.size) }) : '') +
    (catalog.update_available ? trf(' · ¡Actualización a v{v}!', { v: catalog.version }) : '');
  else $('verLine').textContent = inst ? trf('Instalado: v{v}', { v: inst.version }) : tr('Versión no disponible');

  const btn = $('btnAction');
  btn.disabled = false;
  $('btnUninstall').classList.toggle('hidden', !inst);
  if (inst && catalog && catalog.update_available) { btn.textContent = tr('ACTUALIZAR'); btn.dataset.act = 'install'; }
  else if (inst) { btn.textContent = tr('JUGAR'); btn.dataset.act = 'play'; }
  else if (catalog && catalog.version) { btn.textContent = tr('INSTALAR'); btn.dataset.act = 'install'; }
  else { btn.textContent = tr('NO DISPONIBLE'); btn.disabled = true; }

  // Aviso discreto de nueva versión del juego
  const hasUpdate = !!(inst && catalog && catalog.update_available);
  $('libBadge').classList.toggle('hidden', !hasUpdate);
  if (hasUpdate && !updateDismissed) {
    $('updateNoteText').textContent = catalog.version
      ? trf('Nueva versión de ECLIPSE disponible (v{v}).', { v: catalog.version })
      : tr('Nueva versión de ECLIPSE disponible.');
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
  const news = versionNews();
  // Botón "+" solo si puede publicar
  $('btnNewsAdd').classList.toggle('hidden', !canEditNews);

  const annCards = anns.map((a) => `<article class="news-card">
    <div class="nc-top">
      <div class="nc-date">${a.created_at ? esc(fmtDate(a.created_at)) : ''}</div>
      ${canEditNews ? `<span class="nc-actions"><button class="nc-edit" data-edit="${a.id}" title="${tr('Editar') || 'Editar'}">✎</button><button class="nc-del" data-ann="${a.id}" title="${tr('Borrar')}">×</button></span>` : ''}
    </div>
    <div class="nc-title">${esc(a.title)}</div>
    ${a.body ? `<div class="nc-body">${esc(a.body)}</div>` : ''}
  </article>`).join('');

  const verCards = news.map((n) => `<article class="news-card">
    <div class="nc-date">${esc(n.date || '')}${n.version ? `<span class="nc-ver">v${esc(n.version)}</span>` : ''}</div>
    <div class="nc-title">${esc(n.title)}</div>
    ${n.body ? `<div class="nc-body">${esc(n.body)}</div>` : ''}
    ${n.current ? `<div class="nc-cta"><span>${tr('¿Has probado esta versión? Cuéntanos qué tal')}</span><button class="btn ghost sm" data-fb="idea">${tr('Dar feedback')}</button></div>` : ''}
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
    if (editingAnnId) await invoke('edit_announcement', { id: Number(editingAnnId), title, body });
    else await invoke('post_announcement', { title, body });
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
    if (!confirm(tr('¿Borrar esta noticia?'))) return;
    try { await invoke('delete_announcement', { id: Number(del.dataset.ann) }); loadAnnouncements(); }
    catch (err) { toast(errMsg(err), 'err'); }
  }
});

const setLib = (k, t) => setStatus($('libStatus'), k, t);
function setProgress(phase, done, total, speed) {
  $('progWrap').classList.remove('hidden');
  const labels = { download: tr('Descargando'), verify: tr('Verificando integridad'), decrypt: tr('Descifrando'), install: tr('Instalando') };
  $('progLabel').textContent = labels[phase] || tr('Trabajando');
  const p = total > 0 ? Math.min(100, (done / total) * 100) : 0;
  $('pfill').style.width = p.toFixed(1) + '%';
  $('progPct').textContent = Math.round(p) + '%';
  if (phase === 'download') {
    $('progSize').textContent = `${fmtBytes(done)} / ${fmtBytes(total)}`;
    $('progSpeed').textContent = speed > 0 ? fmtBytes(speed) + '/s' : '';
  } else if (phase === 'install') {
    $('progSize').textContent = trf('{a} / {b} archivos', { a: done, b: total });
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
  setLib('busy', tr('Preparando la descarga…'));
  try {
    await invoke('install_game');
    catalog = await invoke('get_catalog').catch(() => catalog);
    setLib('ok', tr('ECLIPSE está instalado y listo para jugar.'));
    toast(tr('ECLIPSE instalado y listo'), 'ok');
    award('ach_install');
  } catch (err) {
    if (err && err.code === 'PAUSED') setLib('', tr('Descarga en pausa. Pulsa INSTALAR para reanudar.'));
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
  setLib('busy', tr('Iniciando ECLIPSE…'));
  try { await invoke('play_game'); setLib('ok', tr('ECLIPSE en ejecución. ¡Disfruta!')); pingPresence(); award('ach_firstplay'); }
  catch (err) {
    if (err && err.code === 'NOT_INSTALLED') { catalog.installed = null; renderCatalog(); }
    setLib('err', errMsg(err));
  } finally { $('btnAction').disabled = false; }
}

$('btnUninstall').addEventListener('click', async () => {
  if (!confirm(tr('¿Desinstalar ECLIPSE? Se borrarán los archivos del juego de este equipo.'))) return;
  try { await invoke('uninstall_game'); catalog.installed = null; setLib('', tr('ECLIPSE desinstalado.')); renderCatalog(); }
  catch (err) { setLib('err', errMsg(err)); }
});

// ======================= ADMINISTRACIÓN =======================
$('btnAdmLogin').addEventListener('click', adminLogin);
$('admPw').addEventListener('keydown', (e) => { if (e.key === 'Enter') adminLogin(); });
async function adminLogin() {
  setStatus($('admGateStatus'), 'busy', tr('Comprobando…'));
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
    toast(tr('Firma bloqueada. El panel sigue disponible.'), 'ok');
    return;
  }
  adminUnlocked = false;
  $('adminTools').classList.add('hidden');
  $('adminGate').classList.remove('hidden');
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

// ---------- Estadísticas de jugadores (admin) ----------
let adminUnlocked = false;
function fmtPlaytime(secs) {
  secs = secs || 0;
  return secs < 3600 ? (Math.round(secs / 60) + ' min') : ((secs / 3600).toFixed(1) + ' h');
}
function fmtDate(s) {
  if (!s) return tr('Nunca');
  const d = new Date(s);
  return isNaN(d.getTime()) ? '—' : d.toLocaleDateString(dLocale(), { day: 'numeric', month: 'short', year: 'numeric' });
}
async function loadPlayerStats() {
  const box = $('playerStats');
  box.innerHTML = `<span class="muted">${tr('Cargando…')}</span>`;
  try {
    const rows = await invoke('admin_all_stats');
    if (!rows || !rows.length) { box.innerHTML = `<span class="muted">${tr('Todavía no hay partidas registradas.')}</span>`; return; }
    box.innerHTML = `<table class="pstats-table">
      <thead><tr><th>${tr('Jugador')}</th><th>${tr('Horas')}</th><th>${tr('Veces')}</th><th>${tr('Última vez')}</th></tr></thead>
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
  det.innerHTML = tr('Cargando…');
  try {
    const s = await invoke('admin_player_stats', { name });
    det.innerHTML = `<b>${esc(name)}</b> · ${trf('{t} jugadas · {n} veces · última vez {d}', { t: fmtPlaytime(s.total_seconds), n: (s.times_played || 0), d: fmtDate(s.last_played) })}`;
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
      <button class="btn gold sm" data-acc="${f.friendship_id}">${tr('Aceptar')}</button>
      <button class="link danger" data-rej="${f.friendship_id}">${tr('Rechazar')}</button></div>`).join('')
    : `<span class="muted">${tr('No tienes solicitudes.')}</span>`;
  const rows = accepted.map((f) => {
    const on = online.has(f.username) || f.playing;
    return `<div class="friend-row"><span class="online-dot${on ? '' : ' off'}"></span><span class="friend-name">${esc(f.username)}</span>
      ${f.playing ? `<span class="playing-badge" title="${tr('Jugando ahora')}">🎮</span>` : ''}
      <button class="btn ghost sm" data-dm="${esc(f.other_id)}" data-dmname="${esc(f.username)}">${tr('Chat')}</button>
      <button class="link danger" data-del="${esc(f.username)}">${tr('Quitar')}</button></div>`;
  });
  const out = outgoing.map((f) => `<div class="friend-row"><span class="friend-name">${esc(f.username)}</span><span class="muted sm">${tr('solicitud enviada')}</span></div>`);
  $('friendList').innerHTML = (rows.join('') + out.join('')) || `<span class="muted">${tr('Aún no tienes amigos. Añade a alguien por su nombre.')}</span>`;
  refreshFriendBadge(reqs.length);
}
function refreshFriendBadge(n) {
  if (n === undefined) n = friendsCache.filter((f) => f.incoming && f.status === 'pending').length;
  $('friendBadge').classList.toggle('hidden', !n);
}
async function currentOnlineNames() {
  try {
    const arr = await invoke('online_list');
    return new Set((arr || []).map((o) => (typeof o === 'string' ? o : o.name)));
  } catch { return new Set(); }
}
function friendIdOf(username) { const f = friendsCache.find((x) => x.username === username); return f ? f.friendship_id : 0; }
$('btnFriendAdd').addEventListener('click', async () => {
  const u = $('friendUser').value.trim();
  if (!u) return setStatus($('friendStatus'), 'err', tr('Escribe un nombre de usuario.'));
  setStatus($('friendStatus'), 'busy', tr('Enviando…'));
  try {
    const r = await invoke('friend_request', { username: u });
    if (typeof r === 'string' && r !== 'ok') { setStatus($('friendStatus'), 'err', r); return; }
    setStatus($('friendStatus'), 'ok', tr('Solicitud enviada.'));
    $('friendUser').value = '';
    award('ach_friend');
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
  if (del) { if (!confirm(trf('¿Quitar a {u} de tus amigos?', { u: del.dataset.del }))) return; try { await invoke('friend_respond', { id: friendIdOf(del.dataset.del), accept: false }); loadFriends(); } catch (err) { toast(errMsg(err), 'err'); } }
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
    if (m.deleted) return `<div class="msg deleted"><i>${tr('mensaje borrado')}</i></div>`;
    const who = global ? colorSpan('msg-who', m.username || tr('Jugador'), m.color) : '';
    const mod = (global && canMod) ? `<span class="msg-mod"><button data-delmsg="${m.id}" title="${tr('Borrar')}">×</button><button data-ban="${esc(m.username)}" title="${tr('Silenciar 10 min')}">🔇</button></span>` : '';
    return `<div class="msg${m.mine ? ' mine' : ''}">${who}<span class="msg-body">${esc(m.body)}</span>${mod}</div>`;
  }).join('') || `<span class="muted">${tr('Sé el primero en escribir.')}</span>`;
  if (atBottom) box.scrollTop = box.scrollHeight;
}
$('btnChatSend').addEventListener('click', sendChat);
$('chatInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') sendChat(); });
async function sendChat() {
  const t = $('chatInput').value.trim(); if (!t) return;
  $('chatInput').value = '';
  try { await invoke('community_send', { body: t }); loadChat(); award('ach_chat'); } catch (err) { toast(errMsg(err), 'err'); }
}
$('chatBox').addEventListener('click', async (e) => {
  const del = e.target.closest('button[data-delmsg]'); const ban = e.target.closest('button[data-ban]');
  if (del) { try { await invoke('community_delete', { id: Number(del.dataset.delmsg) }); loadChat(); } catch (err) { toast(errMsg(err), 'err'); } }
  if (ban) { if (!confirm(trf('¿Silenciar a {u} 10 minutos?', { u: ban.dataset.ban }))) return; try { await invoke('chat_ban', { username: ban.dataset.ban, minutes: 10 }); toast(tr('Usuario silenciado 10 min'), 'ok'); } catch (err) { toast(errMsg(err), 'err'); } }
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
  // Marca como leídos los mensajes de este amigo y refresca la campana.
  invoke('dm_mark_read', { with: id }).then(loadNotifications).catch(() => {});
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
    const r = await invoke('admin_package', {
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
      <br>• <code>catalog.json</code> — ${tr('versión, noticias y firma SHA-256')}
      <br><br>${tr('<b>Sube los dos a una Release de GitHub</b> con la etiqueta')} <code>v${esc($('pkVersion').value.trim())}</code>.`;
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
    await invoke('send_feedback', { kind: fbKind, message, screenshot: fbShot });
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
  if (b) openFeedback(b.dataset.fb);
});

// ======================= PERFIL =======================
async function loadProfile() {
  try {
    const p = await invoke('get_profile');
    const name = p.username || me || '—';
    $('profName').textContent = name;
    if (!hasAvatar) $('profAvatar').textContent = name.charAt(0).toUpperCase();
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
    $('profName').textContent = nn;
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
    const secs = s.total_seconds || 0;
    $('stHours').textContent = secs < 3600 ? (Math.round(secs / 60) + ' min') : ((secs / 3600).toFixed(1) + ' h');
    $('stTimes').textContent = s.times_played || 0;
    if (s.last_played) {
      const d = new Date(s.last_played);
      $('stLast').textContent = isNaN(d.getTime()) ? '—' : d.toLocaleDateString(dLocale(), { day: 'numeric', month: 'short', year: 'numeric' });
    } else $('stLast').textContent = tr('Nunca');
    // Logros por tiempo de juego / partidas (el servidor ignora los ya desbloqueados).
    if (secs >= 3600) award('ach_play1h');
    if (secs >= 18000) award('ach_play5h');
    if ((s.times_played || 0) >= 10) award('ach_times10');
  } catch {
    $('stHours').textContent = '—'; $('stTimes').textContent = '—'; $('stLast').textContent = '—';
  }
}

$('btnAvatar').addEventListener('click', async () => {
  const p = await pickPath({ multiple: false, directory: false, filters: [{ name: tr('Imagen') || 'Imagen', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp'] }] });
  if (!p) return;
  try { applyAvatar(await invoke('set_avatar', { path: p })); applyCosmetics(); toast(tr('Foto de perfil actualizada'), 'ok'); award('ach_avatar'); }
  catch (err) { toast(errMsg(err), 'err'); }
});
$('btnAvatarRemove').addEventListener('click', async () => {
  try { await invoke('remove_avatar'); applyAvatar(null); toast(tr('Foto quitada'), 'ok'); }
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
  $('setPublic').checked = isPublicProfile();
  $('setTray').checked = localStorage.getItem('trayOnClose') !== '0';
  await refreshGameInfo();
}
$('setPublic').addEventListener('change', () => {
  const on = $('setPublic').checked;
  localStorage.setItem('publicProfile', on ? '1' : '0');
  toast(on ? tr('Aparecerás en Conectados') : tr('No aparecerás por nombre en Conectados'), 'ok');
  if (on) award('ach_public');
  pingPresence();
});
async function refreshGameInfo() {
  try {
    const v = await invoke('verify_game');
    $('gameInfo').innerHTML = v.installed
      ? `<b>${v.ok ? tr('ECLIPSE instalado') : tr('Instalado (con avisos)')}</b><br><span class="muted">${trf('Tamaño en disco: {s}', { s: fmtBytes(v.size) })}</span>`
      : `<span class="muted">${tr('El juego no está instalado.')}</span>`;
    $('btnRepair').classList.toggle('hidden', v.ok || !v.installed);
  } catch { $('gameInfo').innerHTML = '<span class="muted">—</span>'; }
}
$('setAutostart').addEventListener('change', async () => {
  const on = $('setAutostart').checked;
  try { await invoke('autostart_set', { on }); toast(on ? tr('Se abrirá con Windows') : tr('Inicio automático desactivado'), 'ok'); }
  catch (err) { $('setAutostart').checked = !on; toast(errMsg(err), 'err'); }
});
$('btnOpenFolder').addEventListener('click', async () => {
  try { await invoke('open_game_folder'); } catch (err) { toast(errMsg(err), 'err'); }
});
$('btnVerify').addEventListener('click', async () => {
  setStatus($('setStatus'), 'busy', tr('Verificando…'));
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
  setStatus($('countStatus'), 'busy', tr('Consultando…'));
  try {
    const n = await invoke('admin_user_count');
    $('userCount').textContent = n;
    setStatus($('countStatus'), '', '');
  } catch (err) {
    if (err && err.code === 'COUNT_UNAVAILABLE') setStatus($('countStatus'), 'err', tr('Aún no está activado el contador (hace falta pegar 1 línea en Supabase).'));
    else setStatus($('countStatus'), 'err', errMsg(err));
  }
});

// Monedas de prueba (solo owner; el servidor lo vuelve a comprobar)
$('btnGrantCoins').addEventListener('click', async () => {
  const amount = Number($('gcAmount').value);
  if (!Number.isInteger(amount) || !amount || Math.abs(amount) > 100000) return setStatus($('gcStatus'), 'err', tr('Escribe una cantidad entre -100000 y 100000.'));
  $('btnGrantCoins').disabled = true;
  setStatus($('gcStatus'), 'busy', tr('Enviando…'));
  try {
    const r = await invoke('admin_grant_coins', { username: $('gcUser').value.trim(), amount });
    if (r && r.ok) { setStatus($('gcStatus'), 'ok', trf('Hecho. Saldo actual: {n} monedas.', { n: r.coins })); loadProgress(); }
    else setStatus($('gcStatus'), 'err', tr('No existe ese usuario.'));
  } catch (err) { setStatus($('gcStatus'), 'err', errMsg(err)); }
  $('btnGrantCoins').disabled = false;
});

// ======================= ARRANQUE =======================
async function boot() {
  if (!T) return;
  const win = T.window.getCurrentWindow();
  $('btnMin').addEventListener('click', () => win.minimize());
  $('btnMax').addEventListener('click', () => win.toggleMaximize());
  $('btnClose').addEventListener('click', () => win.close());
  $('btnQuit').addEventListener('click', async () => {
    let playing = false;
    try { playing = await invoke('game_running'); } catch { /* sin dato: pregunta normal */ }
    const msg = playing ? tr('ECLIPSE está abierto. Si sales ahora, el tiempo de esta partida no se guardará en tus estadísticas. ¿Salir igualmente?')
      : busy ? tr('Hay una operación en curso. ¿Salir igualmente?') : tr('¿Salir de STUDIO ECLIPSE?');
    if (confirm(msg)) invoke('quit_app');
  });
  document.addEventListener('contextmenu', (e) => { if (!e.target.matches('input, textarea')) e.preventDefault(); });

  await T.event.listen('progress', ({ payload: p }) => {
    if (p.phase === 'pack') {
      $('packWrap').classList.remove('hidden');
      $('packLabel').textContent = p.message || tr('Trabajando…');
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
      $('fbVer').textContent = trf('Versión detectada: v{v}', { v: info.app_version });
    }
    feedbackEnabled = !!info.feedback_enabled;
    if (!feedbackEnabled) setStatus($('fbStatus'), '', tr('El envío de feedback se activará en la próxima versión.'));
    if (info.user) { me = info.user; enterShell(); }
  } catch { /* primera ejecución: se queda en la pantalla de cuenta */ }

  // Auto-actualización del launcher: si hay versión nueva, se instala y reinicia solo.
  invoke('check_update').catch(() => {});
}
// ======================= PROGRESO: LOGROS, MONEDAS, TIENDA =======================
let progress = { coins: 0, name_color: null, avatar_frame: null, achievements: [], cosmetics: [] };

// Catálogo de logros (los textos se traducen; las monedas las decide el servidor).
const ACHS = [
  { code: 'ach_install',   icon: '📥', coins: 50 },
  { code: 'ach_firstplay', icon: '🎮', coins: 50 },
  { code: 'ach_play1h',    icon: '⏱️', coins: 100 },
  { code: 'ach_play5h',    icon: '🏆', coins: 250 },
  { code: 'ach_times10',   icon: '🔥', coins: 150 },
  { code: 'ach_friend',    icon: '🤝', coins: 50 },
  { code: 'ach_chat',      icon: '💬', coins: 30 },
  { code: 'ach_public',    icon: '👤', coins: 20 },
  { code: 'ach_avatar',    icon: '🖼️', coins: 40 },
  { code: 'ach_name',      icon: '✏️', coins: 30 },
];
const ACH_TEXT = {
  ach_install:   { t: 'Bienvenido', d: 'Instala ECLIPSE' },
  ach_firstplay: { t: 'Primer paso', d: 'Juega por primera vez' },
  ach_play1h:    { t: 'Explorador', d: 'Juega 1 hora en total' },
  ach_play5h:    { t: 'Veterano', d: 'Juega 5 horas en total' },
  ach_times10:   { t: 'Constante', d: 'Juega 10 partidas' },
  ach_friend:    { t: 'Social', d: 'Añade tu primer amigo' },
  ach_chat:      { t: 'Saludo', d: 'Escribe en el chat global' },
  ach_public:    { t: 'Cara visible', d: 'Activa tu perfil público' },
  ach_avatar:    { t: 'Tu rostro', d: 'Pon una foto de perfil' },
  ach_name:      { t: 'Identidad', d: 'Cambia tu nombre de usuario' },
};
// Catálogo de cosméticos (precio y valor coinciden con cosmetic_defs en Supabase).
const COSMETICS = {
  nc_gold:    { kind: 'name_color', price: 200, value: '#e8c879' },
  nc_crimson: { kind: 'name_color', price: 200, value: '#e24b4b' },
  nc_azure:   { kind: 'name_color', price: 200, value: '#4ba3e2' },
  nc_emerald: { kind: 'name_color', price: 250, value: '#49c57e' },
  nc_violet:  { kind: 'name_color', price: 250, value: '#a06cf0' },
  nc_rainbow: { kind: 'name_color', price: 800, value: 'rainbow' },
  af_gold:    { kind: 'avatar_frame', price: 300, value: 'gold' },
  af_glow:    { kind: 'avatar_frame', price: 400, value: 'glow' },
  af_flames:  { kind: 'avatar_frame', price: 700, value: 'flames' },
  af_aurora:  { kind: 'avatar_frame', price: 900, value: 'aurora' },
};
const COSMETIC_TEXT = {
  nc_gold: 'Dorado', nc_crimson: 'Carmesí', nc_azure: 'Azul', nc_emerald: 'Esmeralda', nc_violet: 'Violeta', nc_rainbow: 'Arcoíris',
  af_gold: 'Aro dorado', af_glow: 'Resplandor', af_flames: 'Llamas', af_aurora: 'Aurora',
};

// Span con color de nombre: hex -> estilo; token (rainbow…) -> clase nc-<token>.
function colorSpan(cls, text, color) {
  let extra = '', style = '';
  if (color) {
    if (String(color).charAt(0) === '#') style = ` style="color:${esc(color)}"`;
    else extra = ' nc-' + String(color).replace(/[^a-z0-9]/gi, '');
  }
  return `<span class="${cls}${extra}"${style}>${esc(text)}</span>`;
}

async function loadProgress() {
  if (!invoke) return;
  try {
    const p = await invoke('my_progress');
    progress = {
      coins: p.coins || 0,
      name_color: p.name_color || null,
      avatar_frame: p.avatar_frame || null,
      achievements: Array.isArray(p.achievements) ? p.achievements : [],
      cosmetics: Array.isArray(p.cosmetics) ? p.cosmetics : [],
    };
  } catch { /* sin "recordar sesión" no hay JWT: progreso en blanco */ }
  applyCosmetics(); renderCoins(); renderAchievements(); renderShop();
}

// Desbloquea un logro (idempotente en el servidor). Avisa con un toast y suma monedas.
async function award(code) {
  if (!invoke) return;
  if (progress.achievements && progress.achievements.includes(code)) return;
  try {
    const r = await invoke('award_achievement', { code });
    if (r && r.granted) {
      if (!progress.achievements) progress.achievements = [];
      progress.achievements.push(code);
      if (typeof r.coins === 'number') progress.coins = r.coins;
      const t = ACH_TEXT[code] ? tr(ACH_TEXT[code].t) : code;
      toast(trf('🏆 ¡Logro: {a}! +{c} monedas', { a: t, c: r.awarded || 0 }), 'ok');
      renderCoins(); renderAchievements(); renderShop();
    }
  } catch { /* sin JWT: se ignora */ }
}

function renderCoins() {
  const c = progress.coins || 0;
  if ($('profCoins')) $('profCoins').textContent = c;
  if ($('shopCoins')) $('shopCoins').textContent = c;
}

function renderAchievements() {
  const box = $('achList'); if (!box) return;
  const have = new Set(progress.achievements || []);
  const got = ACHS.filter((a) => have.has(a.code)).length;
  box.innerHTML = ACHS.map((a) => {
    const unlocked = have.has(a.code);
    const txt = ACH_TEXT[a.code] || { t: a.code, d: '' };
    return `<div class="ach${unlocked ? ' on' : ''}">
      <div class="ach-ico">${a.icon}</div>
      <div class="ach-info"><div class="ach-t">${esc(tr(txt.t))}</div><div class="ach-d">${esc(tr(txt.d))}</div></div>
      <div class="ach-reward">${unlocked ? '✓' : '+' + a.coins}</div>
    </div>`;
  }).join('') + `<div class="ach-count">${trf('{a}/{b} logros', { a: got, b: ACHS.length })}</div>`;
}

function renderShop() {
  const colors = $('shopColors'); const frames = $('shopFrames');
  if (!colors || !frames) return;
  const owned = new Set(progress.cosmetics || []);
  const item = (code) => {
    const c = COSMETICS[code]; const name = tr(COSMETIC_TEXT[code] || code);
    const isOwned = owned.has(code);
    const equipped = (c.kind === 'name_color' ? progress.name_color : progress.avatar_frame) === code;
    const preview = c.kind === 'name_color'
      ? colorSpan('shop-name', 'ECLIPSE', c.value)
      : `<span class="avatar sm frame-${c.value}">E</span>`;
    let btn;
    if (equipped) btn = `<button class="btn ghost sm" data-unequip="${c.kind}">${tr('Quitar')}</button>`;
    else if (isOwned) btn = `<button class="btn gold sm" data-equip="${code}" data-kind="${c.kind}">${tr('Equipar')}</button>`;
    else btn = `<button class="btn gold sm" data-buy="${code}">${tr('Comprar')} · ${c.price} ◉</button>`;
    return `<div class="shop-item${equipped ? ' equipped' : ''}">
      <div class="shop-preview">${preview}</div>
      <div class="shop-name-lbl">${esc(name)}</div>
      ${btn}
    </div>`;
  };
  colors.innerHTML = Object.keys(COSMETICS).filter((k) => COSMETICS[k].kind === 'name_color').map(item).join('');
  frames.innerHTML = Object.keys(COSMETICS).filter((k) => COSMETICS[k].kind === 'avatar_frame').map(item).join('');
}

async function onShopClick(e) {
  const buy = e.target.closest('[data-buy]'), eq = e.target.closest('[data-equip]'), un = e.target.closest('[data-unequip]');
  if (!buy && !eq && !un) return;
  setStatus($('shopStatus'), '', '');
  try {
    if (buy) {
      const r = await invoke('buy_cosmetic', { code: buy.dataset.buy });
      if (r && r.ok) {
        progress.coins = r.coins;
        if (!progress.cosmetics) progress.cosmetics = [];
        progress.cosmetics.push(buy.dataset.buy);
        toast(tr('¡Comprado!'), 'ok'); renderCoins(); renderShop();
      } else {
        const reason = r && r.reason;
        setStatus($('shopStatus'), 'err', reason === 'coins' ? tr('No tienes monedas suficientes.') : reason === 'owned' ? tr('Ya lo tienes.') : tr('No se pudo comprar.'));
      }
      return;
    }
    if (eq) {
      const r = await invoke('equip_cosmetic', { kind: eq.dataset.kind, code: eq.dataset.equip });
      if (r && r.ok) { if (eq.dataset.kind === 'name_color') progress.name_color = eq.dataset.equip; else progress.avatar_frame = eq.dataset.equip; applyCosmetics(); renderShop(); }
      return;
    }
    if (un) {
      const r = await invoke('equip_cosmetic', { kind: un.dataset.unequip, code: '' });
      if (r && r.ok) { if (un.dataset.unequip === 'name_color') progress.name_color = null; else progress.avatar_frame = null; applyCosmetics(); renderShop(); }
      return;
    }
  } catch (err) { setStatus($('shopStatus'), 'err', errMsg(err)); }
}
['shopColors', 'shopFrames'].forEach((id) => { const el = $(id); if (el) el.addEventListener('click', onShopClick); });

// Aplica los cosméticos equipados a TU propia interfaz (nombre y avatar).
const NC_CLASSES = ['nc-rainbow'];
const FRAME_CLASSES = ['frame-gold', 'frame-glow', 'frame-flames', 'frame-aurora'];
function applyCosmetics() {
  const ncVal = progress.name_color ? (COSMETICS[progress.name_color] || {}).value : null;
  ['pName', 'profName'].forEach((id) => {
    const el = $(id); if (!el) return;
    el.style.color = ''; NC_CLASSES.forEach((c) => el.classList.remove(c));
    if (ncVal) { if (String(ncVal).charAt(0) === '#') el.style.color = ncVal; else el.classList.add('nc-' + ncVal); }
  });
  const frVal = progress.avatar_frame ? (COSMETICS[progress.avatar_frame] || {}).value : null;
  ['avatar', 'profAvatar'].forEach((id) => {
    const el = $(id); if (!el) return;
    FRAME_CLASSES.forEach((c) => el.classList.remove(c));
    if (frVal) el.classList.add('frame-' + frVal);
  });
}

// ======================= CAMPANA DE AVISOS =======================
let notif = { friendReqs: 0, dms: [], dmTotal: 0, news: 0 };
async function loadNotifications() {
  if (!invoke || !me) return;
  try { const fr = await invoke('my_friends') || []; friendsCache = fr; notif.friendReqs = fr.filter((f) => f.incoming && f.status === 'pending').length; } catch { notif.friendReqs = 0; }
  try { const u = await invoke('unread_dms'); notif.dmTotal = (u && u.total) || 0; notif.dms = (u && u.senders) || []; } catch { notif.dmTotal = 0; notif.dms = []; }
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
  const total = (notif.friendReqs || 0) + (notif.dmTotal || 0) + (notif.news || 0);
  const b = $('bellBadge');
  if (b) { if (total > 0) { b.textContent = total > 9 ? '9+' : total; b.classList.remove('hidden'); } else b.classList.add('hidden'); }
  const list = $('bellList'); if (!list) return;
  const rows = [];
  if (notif.friendReqs > 0) rows.push(`<button class="bell-item" data-go="friends"><span class="bi-ico">🤝</span>${trf('{n} solicitud(es) de amistad', { n: notif.friendReqs })}</button>`);
  (notif.dms || []).forEach((s) => rows.push(`<button class="bell-item" data-dm="${esc(s.id)}" data-dmname="${esc(s.username)}"><span class="bi-ico">✉️</span>${trf('{n} mensaje(s) de {u}', { n: s.n, u: s.username })}</button>`));
  if (notif.news > 0) rows.push(`<button class="bell-item" data-go="news"><span class="bi-ico">📰</span>${trf('{n} noticia(s) nueva(s)', { n: notif.news })}</button>`);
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
  const go = e.target.closest('[data-go]'), dm = e.target.closest('[data-dm]');
  if (!go && !dm) return;
  closeBell();
  if (go) { if (go.dataset.go === 'news') switchView('news'); else { switchView('community'); comSwitch('friends'); } return; }
  if (dm) { switchView('community'); comSwitch('friends'); openDm(dm.dataset.dm, dm.dataset.dmname); }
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

applyLang();
boot();

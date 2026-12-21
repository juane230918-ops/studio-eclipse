// STUDIO ECLIPSE — plataforma de distribución del juego ECLIPSE.
// Cuentas online (Supabase), catálogo y noticias desde GitHub Releases,
// paquetes cifrados (AES-256-GCM) con verificación de integridad, y panel de administración.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use aes_gcm::aead::{Aead, KeyInit};
use aes_gcm::{Aes256Gcm, Nonce};
use ed25519_dalek::{Signature, Signer, SigningKey, Verifier, VerifyingKey};
use futures_util::StreamExt;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::fs;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, State};
use tokio::io::AsyncWriteExt;

// ---------- Configuración incrustada en el binario ----------
/// Repositorio de GitHub donde se publican las versiones (Releases).
const REPO: &str = match option_env!("ECLIPSE_GITHUB_REPO") {
    Some(v) => v,
    None => "juane230918-ops/studio-eclipse",
};
const APP_VERSION: &str = env!("CARGO_PKG_VERSION");
const MAX_RETRIES: u32 = 4;

// Credenciales de administrador (contraseña nunca incrustada: solo su verificador PBKDF2).
// En las compilaciones oficiales llegan como SECRETOS (ECLIPSE_ADMIN_SALT / ECLIPSE_ADMIN_HASH)
// y no aparecen en el código público. Los valores por defecto son solo de desarrollo
// (contraseña de admin "dev") y no sirven en las compilaciones reales.
const ADMIN_SALT_HEX: &str = match option_env!("ECLIPSE_ADMIN_SALT") {
    Some(v) => v,
    None => "00112233445566778899aabbccddeeff",
};
const ADMIN_HASH_HEX: &str = match option_env!("ECLIPSE_ADMIN_HASH") {
    Some(v) => v,
    None => "7e364fadf168e67e0bb35846db46e121f21a0bb05b8af533a5c8a984e6ea2b0a",
};
// Clave pública de firma (Ed25519). Deriva de la contraseña de admin; la privada nunca se guarda.
const SIGN_PUBKEY_HEX: &str = "d122e64af0a8788a29dbe36a48ab63cacd204a9a7b4bb7c0589176f194861fcb";
const SIGN_SALT: &[u8] = b"STUDIO-ECLIPSE-sign-v1";
const PAK_MAGIC: &[u8; 8] = b"ECLPAK01";

// Clave AES-256 de cifrado del juego. En las compilaciones oficiales llega como SECRETO
// (ECLIPSE_PAK_KEY) y queda solo dentro del binario, nunca en el código público.
// El valor por defecto es solo para compilar en local durante el desarrollo.
const PAK_KEY_HEX: &str = match option_env!("ECLIPSE_PAK_KEY") {
    Some(v) => v,
    None => "0000000000000000000000000000000000000000000000000000000000000000",
};

// Webhook de Discord donde llega el feedback de los jugadores. Llega como SECRETO
// (ECLIPSE_FEEDBACK_WEBHOOK) en las compilaciones oficiales; vacío = función desactivada.
const FEEDBACK_WEBHOOK: &str = match option_env!("ECLIPSE_FEEDBACK_WEBHOOK") {
    Some(v) => v,
    None => "",
};

// Cuentas online (Supabase). La URL y la clave "publishable" son PÚBLICAS por diseño
// (están pensadas para ir dentro del cliente), así que no son secretos sensibles.
const SUPABASE_URL: &str = match option_env!("SUPABASE_URL") {
    Some(v) => v,
    None => "https://qbwajniopuuhzhnavgbj.supabase.co",
};
const SUPABASE_KEY: &str = match option_env!("SUPABASE_KEY") {
    Some(v) => v,
    None => "sb_publishable_KTnCxvnIY9-RJw9kPvS79w_bAjzHno1",
};
// Invitación al Discord de la comunidad.
const DISCORD_INVITE: &str = "https://discord.gg/X2XpgpJTDM";

// Email de la cuenta administradora. Llega como SECRETO (ECLIPSE_ADMIN_EMAIL) en las
// compilaciones oficiales, así que el email del dueño no queda en el código público.
// Si esa cuenta inicia sesión, el panel de administración se abre solo (sin contraseña);
// la contraseña de admin sigue siendo necesaria SOLO para publicar/firmar versiones.
const ADMIN_EMAIL: &str = match option_env!("ECLIPSE_ADMIN_EMAIL") {
    Some(v) => v,
    None => "",
};
fn is_admin_email(email: &str) -> bool {
    let a = ADMIN_EMAIL.trim().to_lowercase();
    !a.is_empty() && a == email.trim().to_lowercase()
}

fn aes_key() -> [u8; 32] {
    hex::decode(PAK_KEY_HEX.trim())
        .ok()
        .and_then(|v| <[u8; 32]>::try_from(v).ok())
        .expect("ECLIPSE_PAK_KEY debe ser una clave hex de 64 caracteres")
}

/// Clave de firma (Ed25519) derivada de la contraseña de administrador.
fn signing_key(password: &str) -> SigningKey {
    let mut seed = [0u8; 32];
    pbkdf2::pbkdf2_hmac::<Sha256>(password.as_bytes(), SIGN_SALT, 200_000, &mut seed);
    SigningKey::from_bytes(&seed)
}
/// Texto canónico que se firma: ata la versión, el paquete, su tamaño y su hash.
fn catalog_signed_message(version: &str, pak: &str, size: u64, sha256: &str) -> Vec<u8> {
    format!("ECLIPSE-CATALOG-v1|{version}|{pak}|{size}|{}", sha256.to_lowercase()).into_bytes()
}

// ---------- Errores ----------
#[derive(Debug, Serialize, Clone)]
struct AppError {
    code: String,
    message: String,
    phase: Option<String>,
}
impl AppError {
    fn new(code: &str, message: impl Into<String>) -> Self {
        Self { code: code.into(), message: message.into(), phase: None }
    }
    fn at(mut self, p: &str) -> Self {
        self.phase = Some(p.into());
        self
    }
}
type Res<T> = Result<T, AppError>;

fn io_err(e: std::io::Error) -> AppError {
    let msg = if e.kind() == std::io::ErrorKind::PermissionDenied {
        "Sin permisos para escribir en la carpeta.".into()
    } else if e.raw_os_error() == Some(112) || e.to_string().to_lowercase().contains("space") {
        "No hay espacio suficiente en el disco.".into()
    } else {
        format!("Error de disco: {e}")
    };
    AppError::new("IO_ERROR", msg)
}
fn net_err(e: reqwest::Error) -> AppError {
    let msg = if e.is_timeout() {
        "El servidor no responde. Comprueba tu conexión."
    } else if e.is_connect() {
        "No se puede conectar. Comprueba tu conexión a Internet."
    } else {
        "Error de red."
    };
    AppError::new("NETWORK", msg)
}

// ---------- Estado ----------
struct AppState {
    pause: AtomicBool,
    running: AtomicBool,
    admin: Mutex<Option<[u8; 32]>>, // semilla de firma mientras el modo admin está activo
    user: Mutex<Option<String>>,
    admin_account: Mutex<bool>, // true si la cuenta con sesión es la cuenta administradora
    token: Mutex<Option<(String, u64)>>, // token de acceso cacheado (valor, caduca_en_epoch)
    in_game: Arc<AtomicBool>, // true mientras ECLIPSE está en ejecución ("jugando ahora")
    tray_on: AtomicBool, // true = al cerrar la ventana, se minimiza a la bandeja en vez de salir
}

// ---------- Cuentas online (Supabase) ----------
// La sesión recordada se guarda localmente para entrar sin reescribir la contraseña
// y para poder JUGAR sin conexión una vez dentro.
#[derive(Serialize, Deserialize, Default)]
struct Session {
    email: Option<String>,
    username: Option<String>,
    refresh_token: Option<String>,
    #[serde(default)]
    created_at: Option<String>,
}

fn now() -> u64 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_secs()
}
fn verify_admin(password: &str) -> bool {
    let salt = hex::decode(ADMIN_SALT_HEX.trim()).unwrap();
    let mut out = [0u8; 32];
    pbkdf2::pbkdf2_hmac::<Sha256>(password.as_bytes(), &salt, 200_000, &mut out);
    // comparación en tiempo constante
    let want = hex::decode(ADMIN_HASH_HEX.trim()).unwrap();
    out.iter().zip(want.iter()).fold(0u8, |a, (x, y)| a | (x ^ y)) == 0
}

// ---------- Rutas ----------
fn base_dir(app: &AppHandle) -> Res<PathBuf> {
    let dir = app
        .path()
        .local_data_dir()
        .map_err(|_| AppError::new("IO_ERROR", "No se encontró la carpeta de datos."))?
        .join("StudioEclipse");
    fs::create_dir_all(&dir).map_err(io_err)?;
    Ok(dir)
}
fn game_dir(base: &Path) -> PathBuf {
    base.join("games").join("eclipse")
}
fn read_json<T: for<'de> Deserialize<'de>>(p: &Path) -> Option<T> {
    fs::read(p).ok().and_then(|b| serde_json::from_slice(&b).ok())
}
fn write_json<T: Serialize>(p: &Path, v: &T) -> Res<()> {
    if let Some(parent) = p.parent() {
        fs::create_dir_all(parent).map_err(io_err)?;
    }
    let tmp = p.with_extension("tmp");
    fs::write(&tmp, serde_json::to_vec_pretty(v).unwrap()).map_err(io_err)?;
    fs::rename(&tmp, p).map_err(io_err)
}

#[derive(Serialize, Deserialize, Clone)]
struct Installed {
    version: String,
    exe: String,
    sha256: String,
    installed_at: u64,
}
fn installed_ok(base: &Path) -> Option<Installed> {
    let inst: Installed = read_json(&base.join("eclipse.install.json"))?;
    game_dir(base).join(&inst.exe).is_file().then_some(inst)
}

// ---------- GitHub Releases / catálogo ----------
#[derive(Deserialize)]
#[allow(dead_code)]
struct GhRelease {
    #[serde(default)]
    tag_name: String,
    #[serde(default)]
    assets: Vec<GhAsset>,
}
#[derive(Deserialize)]
#[allow(dead_code)]
struct GhAsset {
    name: String,
    size: u64,
    #[serde(default)]
    updated_at: String,
    browser_download_url: String,
}
#[derive(Serialize, Deserialize, Clone)]
struct NewsItem {
    #[serde(default)]
    date: String,
    title: String,
    #[serde(default)]
    body: String,
}
/// catalog.json que el administrador publica junto al paquete cifrado.
#[derive(Serialize, Deserialize, Clone)]
struct Catalog {
    version: String,
    pak: String,
    exe: String,
    size: u64,
    sha256: String,
    #[serde(default)]
    sig: String,
    #[serde(default)]
    news: Vec<NewsItem>,
}

fn client() -> Res<reqwest::Client> {
    reqwest::Client::builder()
        .https_only(!cfg!(debug_assertions))
        .user_agent(format!("StudioEclipse/{APP_VERSION}"))
        .connect_timeout(Duration::from_secs(15))
        .read_timeout(Duration::from_secs(60))
        .build()
        .map_err(net_err)
}

async fn latest_release() -> Res<GhRelease> {
    let resp = client()?
        .get(format!("https://api.github.com/repos/{REPO}/releases/latest"))
        .header("Accept", "application/vnd.github+json")
        .timeout(Duration::from_secs(30))
        .send()
        .await
        .map_err(net_err)?;
    match resp.status().as_u16() {
        404 => Err(AppError::new("NO_BUILD", "Todavía no hay ninguna versión publicada.")),
        403 | 429 => Err(AppError::new("NETWORK", "Servidor ocupado. Inténtalo en unos minutos.")),
        s if !(200..300).contains(&s) => Err(AppError::new("DOWNLOAD_FAILED", format!("Error del servidor ({s})."))),
        _ => resp.json().await.map_err(|_| AppError::new("BAD_RESPONSE", "Respuesta no válida de GitHub.")),
    }
}

struct RemoteCatalog {
    catalog: Catalog,
    pak_url: String,
}
async fn fetch_catalog() -> Res<RemoteCatalog> {
    let rel = latest_release().await?;
    let cat_asset = rel
        .assets
        .iter()
        .find(|a| a.name.eq_ignore_ascii_case("catalog.json"))
        .ok_or_else(|| AppError::new("NO_CATALOG", "La versión publicada no incluye catalog.json."))?;
    let catalog: Catalog = client()?
        .get(&cat_asset.browser_download_url)
        .timeout(Duration::from_secs(30))
        .send()
        .await
        .map_err(net_err)?
        .json()
        .await
        .map_err(|_| AppError::new("BAD_RESPONSE", "El catálogo publicado no es válido."))?;
    let pak_url = rel
        .assets
        .iter()
        .find(|a| a.name == catalog.pak)
        .map(|a| a.browser_download_url.clone())
        .ok_or_else(|| AppError::new("NO_PAK", "No se encontró el paquete del juego en la versión publicada."))?;
    if catalog.sha256.len() != 64 || catalog.size == 0 {
        return Err(AppError::new("BAD_RESPONSE", "El catálogo publicado no es válido."));
    }
    // Verificación de la firma digital: solo se aceptan versiones firmadas por STUDIO ECLIPSE.
    verify_catalog_signature(&catalog)?;
    Ok(RemoteCatalog { catalog, pak_url })
}

fn verify_catalog_signature(c: &Catalog) -> Res<()> {
    let bad = || AppError::new("BAD_SIGNATURE", "Esta versión no está firmada por STUDIO ECLIPSE. Por seguridad, no se instalará.");
    let pk = VerifyingKey::from_bytes(&<[u8; 32]>::try_from(hex::decode(SIGN_PUBKEY_HEX).unwrap()).unwrap()).map_err(|_| bad())?;
    let sig_bytes = hex::decode(c.sig.trim()).map_err(|_| bad())?;
    let sig = Signature::from_slice(&sig_bytes).map_err(|_| bad())?;
    pk.verify(&catalog_signed_message(&c.version, &c.pak, c.size, &c.sha256), &sig).map_err(|_| bad())?;
    Ok(())
}

// ---------- Comandos: sesión / cuentas ----------
#[derive(Serialize)]
struct BootInfo {
    app_version: &'static str,
    user: Option<String>,
    installed: Option<Installed>,
    feedback_enabled: bool,
    is_admin: bool,
}

#[tauri::command]
fn boot(app: AppHandle, state: State<'_, AppState>) -> Res<BootInfo> {
    let base = base_dir(&app)?;
    let session: Session = read_json(&base.join("session.json")).unwrap_or_default();
    // Sesión recordada: se restaura tal cual para poder entrar y jugar sin conexión.
    let user = session.username.clone();
    *state.user.lock().unwrap() = user.clone();
    let is_admin = session.email.as_deref().map(is_admin_email).unwrap_or(false);
    *state.admin_account.lock().unwrap() = is_admin;
    Ok(BootInfo { app_version: APP_VERSION, user, installed: installed_ok(&base), feedback_enabled: !FEEDBACK_WEBHOOK.trim().is_empty(), is_admin })
}

// ---------- Llamadas de autenticación a Supabase ----------
fn auth_error(status: u16, raw: &str) -> AppError {
    let low = raw.to_lowercase();
    let msg = if low.contains("already registered") || low.contains("already been registered") || low.contains("user already exists") {
        "Ya existe una cuenta con ese email.".to_string()
    } else if low.contains("invalid login") || low.contains("invalid credentials") || low.contains("invalid grant") {
        "Email o contraseña incorrectos.".to_string()
    } else if low.contains("email not confirmed") {
        "Tienes que confirmar tu email antes de entrar.".to_string()
    } else if low.contains("password") && (low.contains("should be") || low.contains("at least") || low.contains("6")) {
        "La contraseña debe tener al menos 6 caracteres.".to_string()
    } else if low.contains("email") && low.contains("invalid") {
        "El email no es válido.".to_string()
    } else if status == 429 || low.contains("rate limit") {
        "Demasiados intentos. Espera un momento e inténtalo de nuevo.".to_string()
    } else {
        format!("No se pudo completar: {raw}")
    };
    AppError::new("AUTH_FAILED", msg)
}

async fn supabase_auth(path: &str, body: serde_json::Value) -> Res<serde_json::Value> {
    let url = format!("{}/auth/v1/{}", SUPABASE_URL.trim_end_matches('/'), path);
    let resp = client()?
        .post(&url)
        .header("apikey", SUPABASE_KEY)
        .header(reqwest::header::AUTHORIZATION, format!("Bearer {SUPABASE_KEY}"))
        .json(&body)
        .timeout(Duration::from_secs(30))
        .send()
        .await
        .map_err(net_err)?;
    let status = resp.status();
    let val: serde_json::Value = resp.json().await.unwrap_or(serde_json::Value::Null);
    if status.is_success() {
        Ok(val)
    } else {
        let raw = val
            .get("error_description")
            .or_else(|| val.get("msg"))
            .or_else(|| val.get("message"))
            .or_else(|| val.get("error"))
            .and_then(|v| v.as_str())
            .unwrap_or("No se pudo completar la operación.");
        Err(auth_error(status.as_u16(), raw))
    }
}

fn extract_username(val: &serde_json::Value) -> Option<String> {
    val.get("user")
        .and_then(|u| u.get("user_metadata"))
        .or_else(|| val.get("user_metadata"))
        .and_then(|m| m.get("username"))
        .and_then(|v| v.as_str())
        .map(String::from)
}
fn extract_created(val: &serde_json::Value) -> Option<String> {
    val.get("user")
        .and_then(|u| u.get("created_at"))
        .or_else(|| val.get("created_at"))
        .and_then(|v| v.as_str())
        .map(String::from)
}

#[tauri::command]
async fn register(app: AppHandle, state: State<'_, AppState>, email: String, username: String, password: String, remember: bool) -> Res<String> {
    let email = email.trim().to_lowercase();
    let uname = username.trim().to_string();
    if !email.contains('@') || email.len() < 5 {
        return Err(AppError::new("BAD_EMAIL", "Escribe un email válido."));
    }
    if uname.chars().count() < 3 || uname.chars().count() > 20 || !uname.chars().all(|c| c.is_alphanumeric() || c == '_' || c == '-') {
        return Err(AppError::new("BAD_USERNAME", "El usuario debe tener entre 3 y 20 caracteres (letras, números, _ o -)."));
    }
    if password.chars().count() < 6 {
        return Err(AppError::new("BAD_PASSWORD", "La contraseña debe tener al menos 6 caracteres."));
    }
    let body = serde_json::json!({ "email": email, "password": password, "data": { "username": uname } });
    let val = supabase_auth("signup", body).await?;
    let refresh = val.get("refresh_token").and_then(|v| v.as_str()).map(String::from);
    let uname_final = extract_username(&val).unwrap_or(uname);
    // Si "Confirm email" está activado en Supabase, el registro no devuelve sesión.
    if refresh.is_none() {
        return Err(AppError::new("CONFIRM_EMAIL", "Cuenta creada. Revisa tu correo para confirmarla y luego inicia sesión."));
    }
    let base = base_dir(&app)?;
    finish_login(&base, &state, &email, &uname_final, refresh.as_deref(), extract_created(&val).as_deref(), remember)?;
    Ok(uname_final)
}

#[tauri::command]
async fn login(app: AppHandle, state: State<'_, AppState>, email: String, password: String, remember: bool) -> Res<String> {
    let email = email.trim().to_lowercase();
    if !email.contains('@') {
        return Err(AppError::new("BAD_EMAIL", "Introduce tu email."));
    }
    let body = serde_json::json!({ "email": email, "password": password });
    let val = supabase_auth("token?grant_type=password", body).await?;
    let refresh = val.get("refresh_token").and_then(|v| v.as_str()).map(String::from);
    let uname = extract_username(&val).unwrap_or_else(|| email.split('@').next().unwrap_or("jugador").to_string());
    let base = base_dir(&app)?;
    finish_login(&base, &state, &email, &uname, refresh.as_deref(), extract_created(&val).as_deref(), remember)?;
    Ok(uname)
}

fn finish_login(base: &Path, state: &State<'_, AppState>, email: &str, username: &str, refresh: Option<&str>, created_at: Option<&str>, remember: bool) -> Res<()> {
    *state.user.lock().unwrap() = Some(username.to_string());
    *state.admin_account.lock().unwrap() = is_admin_email(email);
    *state.token.lock().unwrap() = None;
    let session = if remember {
        Session {
            email: Some(email.to_string()),
            username: Some(username.to_string()),
            refresh_token: refresh.map(String::from),
            created_at: created_at.map(String::from),
        }
    } else {
        Session::default()
    };
    write_json(&base.join("session.json"), &session)
}

#[tauri::command]
fn logout(app: AppHandle, state: State<'_, AppState>) -> Res<()> {
    *state.user.lock().unwrap() = None;
    *state.admin.lock().unwrap() = None;
    *state.admin_account.lock().unwrap() = false;
    *state.token.lock().unwrap() = None;
    let _ = fs::remove_file(base_dir(&app)?.join("session.json"));
    Ok(())
}

fn require_user(state: &AppState) -> Res<()> {
    if state.user.lock().unwrap().is_none() {
        return Err(AppError::new("NO_SESSION", "Inicia sesión para continuar."));
    }
    Ok(())
}

// ¿La sesión actual puede ver/gestionar el panel de administración?
// (La cuenta admin, o alguien que haya desbloqueado la firma con la contraseña.)
fn admin_authorized(state: &AppState) -> bool {
    *state.admin_account.lock().unwrap() || state.admin.lock().unwrap().is_some()
}

// Indica al frontend si la cuenta con sesión es la administradora (abre el panel sin contraseña).
#[tauri::command]
fn admin_status(state: State<'_, AppState>) -> bool {
    *state.admin_account.lock().unwrap()
}

// ---------- Comandos: catálogo ----------
#[derive(Serialize)]
struct CatalogView {
    version: String,
    size: u64,
    news: Vec<NewsItem>,
    installed: Option<Installed>,
    update_available: bool,
}

#[tauri::command]
async fn get_catalog(app: AppHandle, state: State<'_, AppState>) -> Res<CatalogView> {
    require_user(&state)?;
    let base = base_dir(&app)?;
    let installed = installed_ok(&base);
    let rc = fetch_catalog().await?;
    // guarda una copia del catálogo para mostrar noticias sin conexión
    let _ = write_json(&base.join("catalog.cache.json"), &rc.catalog);
    let update_available = installed.as_ref().map_or(false, |i| !i.sha256.eq_ignore_ascii_case(&rc.catalog.sha256));
    Ok(CatalogView {
        version: rc.catalog.version,
        size: rc.catalog.size,
        news: rc.catalog.news,
        installed,
        update_available,
    })
}

// ---------- Historial de noticias de versiones ----------
/// Noticias de una Release ya publicada. `key` cambia si se vuelve a subir su catalog.json.
#[derive(Serialize, Deserialize, Clone)]
struct ReleaseNews {
    key: String,
    version: String,
    news: Vec<NewsItem>,
}
#[derive(Deserialize)]
struct GhReleaseItem {
    #[serde(default)]
    published_at: Option<String>,
    #[serde(default)]
    assets: Vec<GhAsset>,
}

/// Reúne las noticias de TODAS las versiones publicadas (de la más nueva a la más antigua),
/// para que no se pierdan al subir otra versión. Sin conexión devuelve lo guardado.
#[tauri::command]
async fn news_history(app: AppHandle, state: State<'_, AppState>) -> Res<Vec<ReleaseNews>> {
    require_user(&state)?;
    let path = base_dir(&app)?.join("news.cache.json");
    let cached: Vec<ReleaseNews> = read_json(&path).unwrap_or_default();
    let Ok((fresh, complete)) = fetch_news_history(&cached).await else { return Ok(cached) };
    // Si alguna descarga ha fallado no se pisa lo guardado: se reintenta la próxima vez.
    if complete || fresh.len() >= cached.len() {
        let _ = write_json(&path, &fresh);
        Ok(fresh)
    } else {
        Ok(cached)
    }
}

async fn fetch_news_history(cached: &[ReleaseNews]) -> Res<(Vec<ReleaseNews>, bool)> {
    let http = client()?;
    let mut rels: Vec<GhReleaseItem> = http
        .get(format!("https://api.github.com/repos/{REPO}/releases?per_page=100"))
        .header("Accept", "application/vnd.github+json")
        .timeout(Duration::from_secs(30))
        .send()
        .await
        .and_then(|r| r.error_for_status())
        .map_err(net_err)?
        .json()
        .await
        .map_err(|_| AppError::new("BAD_RESPONSE", "Respuesta no válida de GitHub."))?;
    rels.sort_by(|a, b| b.published_at.cmp(&a.published_at));

    let jobs = rels.iter().filter_map(|r| r.assets.iter().find(|a| a.name.eq_ignore_ascii_case("catalog.json"))).map(|a| {
        let key = format!("{}#{}", a.browser_download_url, a.updated_at);
        let hit = cached.iter().find(|c| c.key == key).cloned();
        let req = http.get(&a.browser_download_url).timeout(Duration::from_secs(20));
        async move {
            if hit.is_some() {
                return hit;
            }
            let c: Catalog = req.send().await.ok()?.error_for_status().ok()?.json().await.ok()?;
            Some(ReleaseNews { key, version: c.version, news: c.news })
        }
    });
    let got = futures_util::future::join_all(jobs).await;
    let complete = got.iter().all(|g| g.is_some());
    Ok((got.into_iter().flatten().collect(), complete))
}

/// Catálogo offline (solo lo cacheado): para mostrar noticias y poder JUGAR sin conexión.
#[tauri::command]
fn get_catalog_offline(app: AppHandle, state: State<'_, AppState>) -> Res<CatalogView> {
    require_user(&state)?;
    let base = base_dir(&app)?;
    let installed = installed_ok(&base);
    let cat: Option<Catalog> = read_json(&base.join("catalog.cache.json"));
    Ok(CatalogView {
        version: cat.as_ref().map(|c| c.version.clone()).or_else(|| installed.as_ref().map(|i| i.version.clone())).unwrap_or_default(),
        size: cat.as_ref().map(|c| c.size).unwrap_or(0),
        news: cat.map(|c| c.news).unwrap_or_default(),
        installed,
        update_available: false,
    })
}

// ---------- Progreso ----------
#[derive(Serialize, Clone)]
struct Progress {
    phase: &'static str,
    done: u64,
    total: u64,
    speed: f64,
    message: Option<String>,
}

// ---------- Comandos: instalación ----------
#[tauri::command]
fn pause_download(state: State<'_, AppState>) {
    state.pause.store(true, Ordering::SeqCst);
}

#[tauri::command]
async fn install_game(app: AppHandle, state: State<'_, AppState>) -> Res<Installed> {
    require_user(&state)?;
    if state.running.swap(true, Ordering::SeqCst) {
        return Err(AppError::new("BUSY", "Ya hay una operación en curso."));
    }
    state.pause.store(false, Ordering::SeqCst);
    let r = run_install(&app, &state).await;
    state.running.store(false, Ordering::SeqCst);
    r
}

async fn run_install(app: &AppHandle, state: &AppState) -> Res<Installed> {
    let base = base_dir(app)?;
    let rc = fetch_catalog().await?;
    let cat = rc.catalog;

    if let Some(inst) = installed_ok(&base) {
        if inst.sha256.eq_ignore_ascii_case(&cat.sha256) {
            return Ok(inst);
        }
    }

    let dl_dir = base.join("downloads");
    fs::create_dir_all(&dl_dir).map_err(io_err)?;
    let part = dl_dir.join(format!("{}.part", &cat.sha256[..16.min(cat.sha256.len())]));
    // limpia descargas de versiones anteriores
    if let Ok(rd) = fs::read_dir(&dl_dir) {
        for e in rd.flatten() {
            let p = e.path();
            if p.extension().is_some_and(|x| x == "part") && p != part {
                let _ = fs::remove_file(p);
            }
        }
    }

    // ---- Descarga con reanudación ----
    let mut attempt = 0;
    loop {
        match download_to(app, state, &rc.pak_url, cat.size, &part).await {
            Ok(()) => break,
            Err(e) if e.code == "PAUSED" => return Err(e),
            Err(e) if e.code == "NETWORK" && attempt < MAX_RETRIES => {
                attempt += 1;
                let _ = app.emit("progress", Progress {
                    phase: "download", done: part_len(&part), total: cat.size, speed: 0.0,
                    message: Some(format!("Reconectando ({attempt}/{MAX_RETRIES})…")),
                });
                tokio::time::sleep(Duration::from_secs(2 * attempt as u64)).await;
                if state.pause.load(Ordering::SeqCst) {
                    return Err(AppError::new("PAUSED", "Descarga en pausa."));
                }
            }
            Err(e) => return Err(e),
        }
    }

    // ---- Verificación de integridad ----
    let _ = app.emit("progress", Progress { phase: "verify", done: 0, total: cat.size, speed: 0.0, message: None });
    let (app2, part2, total) = (app.clone(), part.clone(), cat.size);
    let digest = tauri::async_runtime::spawn_blocking(move || hash_file(&app2, &part2, total))
        .await
        .map_err(|_| AppError::new("IO_ERROR", "Error al verificar."))??;
    if !digest.eq_ignore_ascii_case(&cat.sha256) {
        let _ = fs::remove_file(&part);
        return Err(AppError::new("HASH_MISMATCH", "El paquete descargado está dañado. Pulsa REINTENTAR.").at("install"));
    }

    // ---- Descifrado + extracción + instalación ----
    let (app2, base2, part2) = (app.clone(), base.clone(), part.clone());
    let (version, exe, sha) = (cat.version.clone(), cat.exe.clone(), cat.sha256.to_lowercase());
    let installed = tauri::async_runtime::spawn_blocking(move || install_pak(&app2, &base2, &part2, &version, &exe, &sha))
        .await
        .map_err(|_| AppError::new("IO_ERROR", "Error al instalar."))?
        .map_err(|e| e.at("install"))?;
    let _ = fs::remove_file(&part);
    Ok(installed)
}

fn part_len(p: &Path) -> u64 {
    fs::metadata(p).map(|m| m.len()).unwrap_or(0)
}

async fn download_to(app: &AppHandle, state: &AppState, url: &str, size: u64, part: &Path) -> Res<()> {
    let mut have = part_len(part);
    if have > size {
        fs::remove_file(part).map_err(io_err)?;
        have = 0;
    }
    if have == size {
        return Ok(());
    }
    let mut req = client()?.get(url);
    if have > 0 {
        req = req.header(reqwest::header::RANGE, format!("bytes={have}-"));
    }
    let resp = req.send().await.map_err(net_err)?;
    let mut file = match resp.status().as_u16() {
        206 => tokio::fs::OpenOptions::new().append(true).open(part).await.map_err(io_err)?,
        200 => {
            have = 0;
            tokio::fs::File::create(part).await.map_err(io_err)?
        }
        403 | 404 => return Err(AppError::new("NETWORK", "El enlace de descarga no está disponible.")),
        416 => {
            let _ = fs::remove_file(part);
            return Err(AppError::new("NETWORK", "Rango de descarga no válido."));
        }
        s => return Err(AppError::new("DOWNLOAD_FAILED", format!("El servidor respondió con un error ({s})."))),
    };

    let mut stream = resp.bytes_stream();
    let mut done = have;
    let (mut last_emit, mut win_start, mut win_bytes, mut speed) = (Instant::now(), Instant::now(), 0u64, 0.0f64);
    let _ = app.emit("progress", Progress { phase: "download", done, total: size, speed: 0.0, message: None });
    while let Some(chunk) = stream.next().await {
        if state.pause.load(Ordering::SeqCst) {
            file.flush().await.map_err(io_err)?;
            return Err(AppError::new("PAUSED", "Descarga en pausa."));
        }
        let chunk = chunk.map_err(net_err)?;
        file.write_all(&chunk).await.map_err(io_err)?;
        done += chunk.len() as u64;
        win_bytes += chunk.len() as u64;
        let el = win_start.elapsed().as_secs_f64();
        if el >= 1.0 {
            let inst = win_bytes as f64 / el;
            speed = if speed == 0.0 { inst } else { speed * 0.6 + inst * 0.4 };
            win_start = Instant::now();
            win_bytes = 0;
        }
        if last_emit.elapsed() >= Duration::from_millis(150) {
            last_emit = Instant::now();
            let _ = app.emit("progress", Progress { phase: "download", done, total: size, speed, message: None });
        }
    }
    file.flush().await.map_err(io_err)?;
    drop(file);
    if done != size {
        return Err(AppError::new("NETWORK", "La descarga se interrumpió."));
    }
    Ok(())
}

fn hash_file(app: &AppHandle, path: &Path, total: u64) -> Res<String> {
    let mut f = fs::File::open(path).map_err(io_err)?;
    let mut h = Sha256::new();
    let mut buf = vec![0u8; 1 << 20];
    let (mut done, mut last) = (0u64, Instant::now());
    loop {
        let n = f.read(&mut buf).map_err(io_err)?;
        if n == 0 {
            break;
        }
        h.update(&buf[..n]);
        done += n as u64;
        if last.elapsed() >= Duration::from_millis(150) {
            last = Instant::now();
            let _ = app.emit("progress", Progress { phase: "verify", done, total, speed: 0.0, message: None });
        }
    }
    Ok(hex::encode(h.finalize()))
}

/// Descifra el .pak (AES-256-GCM), lo descomprime (ZIP) e instala, intercambiando carpetas al final.
fn install_pak(app: &AppHandle, base: &Path, pak: &Path, version: &str, exe: &str, sha: &str) -> Res<Installed> {
    let _ = app.emit("progress", Progress { phase: "decrypt", done: 0, total: 1, speed: 0.0, message: None });
    let data = fs::read(pak).map_err(io_err)?;
    let zip_bytes = decrypt_pak(&data)?;

    let target = game_dir(base);
    let staging = base.join("games").join("eclipse.new");
    let old = base.join("games").join("eclipse.old");
    let _ = fs::remove_dir_all(&staging);
    fs::create_dir_all(&staging).map_err(io_err)?;

    let mut zip = zip::ZipArchive::new(std::io::Cursor::new(zip_bytes))
        .map_err(|_| AppError::new("BAD_ARCHIVE", "El paquete del juego está dañado."))?;
    let total = zip.len() as u64;
    for i in 0..zip.len() {
        let mut entry = zip.by_index(i).map_err(|_| AppError::new("BAD_ARCHIVE", "El paquete está dañado."))?;
        let Some(rel) = entry.enclosed_name() else { continue };
        let out = staging.join(rel);
        if entry.is_dir() {
            fs::create_dir_all(&out).map_err(io_err)?;
        } else {
            if let Some(p) = out.parent() {
                fs::create_dir_all(p).map_err(io_err)?;
            }
            let mut w = fs::File::create(&out).map_err(io_err)?;
            std::io::copy(&mut entry, &mut w).map_err(io_err)?;
        }
        let _ = app.emit("progress", Progress { phase: "install", done: i as u64 + 1, total, speed: 0.0, message: None });
    }
    flatten_single_root(&staging)?;

    let exe_name = if staging.join(exe).is_file() {
        exe.to_string()
    } else {
        find_exe(&staging).ok_or_else(|| AppError::new("NO_EXE", "No se encontró el ejecutable del juego en el paquete."))?
    };

    let _ = fs::remove_dir_all(&old);
    if target.exists() {
        fs::rename(&target, &old).map_err(|_| AppError::new("IN_USE", "Cierra ECLIPSE si está abierto e inténtalo de nuevo."))?;
    }
    if let Some(p) = target.parent() {
        fs::create_dir_all(p).map_err(io_err)?;
    }
    fs::rename(&staging, &target).map_err(io_err)?;
    let _ = fs::remove_dir_all(&old);

    let inst = Installed { version: version.into(), exe: exe_name, sha256: sha.into(), installed_at: now() };
    write_json(&base.join("eclipse.install.json"), &inst)?;
    Ok(inst)
}

fn decrypt_pak(data: &[u8]) -> Res<Vec<u8>> {
    if data.len() < 20 || &data[..8] != PAK_MAGIC {
        return Err(AppError::new("BAD_PAK", "El paquete no tiene el formato de STUDIO ECLIPSE."));
    }
    let nonce = Nonce::from_slice(&data[8..20]);
    let cipher = Aes256Gcm::new_from_slice(&aes_key()).unwrap();
    cipher
        .decrypt(nonce, &data[20..])
        .map_err(|_| AppError::new("DECRYPT_FAILED", "No se pudo descifrar el paquete (clave o archivo no válidos)."))
}

fn flatten_single_root(dir: &Path) -> Res<()> {
    let entries: Vec<_> = fs::read_dir(dir).map_err(io_err)?.flatten().collect();
    if entries.len() == 1 && entries[0].path().is_dir() {
        let inner = entries[0].path();
        for e in fs::read_dir(&inner).map_err(io_err)?.flatten() {
            fs::rename(e.path(), dir.join(e.file_name())).map_err(io_err)?;
        }
        fs::remove_dir(&inner).map_err(io_err)?;
    }
    Ok(())
}
fn find_exe(dir: &Path) -> Option<String> {
    fs::read_dir(dir).ok()?.flatten().find_map(|e| {
        let n = e.file_name().to_string_lossy().to_string();
        (n.to_lowercase().ends_with(".exe") && !n.to_lowercase().contains("console") && !n.to_lowercase().contains("unins")).then_some(n)
    })
}

#[tauri::command]
fn play_game(app: AppHandle, state: State<'_, AppState>) -> Res<()> {
    require_user(&state)?;
    let base = base_dir(&app)?;
    let inst = installed_ok(&base).ok_or_else(|| AppError::new("NOT_INSTALLED", "ECLIPSE no está instalado."))?;
    let dir = game_dir(&base);
    let child = std::process::Command::new(dir.join(&inst.exe))
        .current_dir(&dir)
        .spawn()
        .map_err(|e| AppError::new("LAUNCH_FAILED", format!("No se pudo iniciar ECLIPSE: {e}")))?;

    // "Jugando ahora": marca presencia en juego mientras el proceso esté vivo.
    state.in_game.store(true, Ordering::SeqCst);
    let in_game = state.in_game.clone();

    // Estadísticas: cuenta la partida al lanzar y suma el tiempo jugado al cerrar el juego.
    if let Some(name) = state.user.lock().unwrap().clone() {
        let n_inc = name.clone();
        tauri::async_runtime::spawn(async move {
            let _ = supabase_rpc("inc_play", serde_json::json!({ "p_name": n_inc })).await;
        });
        tauri::async_runtime::spawn(async move {
            let secs = tauri::async_runtime::spawn_blocking(move || {
                let start = Instant::now();
                let mut c = child;
                let _ = c.wait();
                start.elapsed().as_secs() as i64
            })
            .await
            .unwrap_or(0);
            in_game.store(false, Ordering::SeqCst); // el juego se cerró
            if secs > 0 {
                let _ = supabase_rpc("add_playtime", serde_json::json!({ "p_name": name, "secs": secs })).await;
            }
        });
    } else {
        // Sin sesión no debería ocurrir (require_user), pero por si acaso: espera y apaga el flag.
        let in_game = state.in_game.clone();
        tauri::async_runtime::spawn(async move {
            let _ = tauri::async_runtime::spawn_blocking(move || {
                let mut c = child;
                let _ = c.wait();
            })
            .await;
            in_game.store(false, Ordering::SeqCst);
        });
    }
    Ok(())
}

#[tauri::command]
fn uninstall_game(app: AppHandle, state: State<'_, AppState>) -> Res<()> {
    require_user(&state)?;
    let base = base_dir(&app)?;
    let _ = fs::remove_dir_all(game_dir(&base));
    let _ = fs::remove_file(base.join("eclipse.install.json"));
    Ok(())
}

// ---------- Comandos: administración ----------
#[tauri::command]
async fn admin_unlock(state: State<'_, AppState>, password: String) -> Res<()> {
    // Deriva la verificación y la semilla de firma en un hilo aparte (PBKDF2 es costoso).
    let seed = tauri::async_runtime::spawn_blocking(move || {
        if !verify_admin(&password) {
            return None;
        }
        Some(signing_key(&password).to_bytes())
    })
    .await
    .map_err(|_| AppError::new("IO_ERROR", "Error interno."))?;
    match seed {
        None => {
            tokio::time::sleep(Duration::from_secs(1)).await;
            Err(AppError::new("BAD_PASSWORD", "Contraseña de administrador incorrecta."))
        }
        Some(s) => {
            *state.admin.lock().unwrap() = Some(s);
            Ok(())
        }
    }
}

#[tauri::command]
fn admin_lock(state: State<'_, AppState>) {
    *state.admin.lock().unwrap() = None;
}

#[derive(Serialize)]
struct PackResult {
    out_dir: String,
    pak: String,
    size: u64,
    sha256: String,
}

/// Empaqueta: toma el .exe (o la carpeta exportada) del juego, lo comprime, lo cifra y
/// genera el .pak y catalog.json listos para subir a una Release de GitHub.
#[tauri::command]
fn admin_package(
    app: AppHandle,
    state: State<'_, AppState>,
    source: String,
    out_dir: String,
    version: String,
    exe_name: String,
    news: Vec<NewsItem>,
) -> Res<PackResult> {
    let seed = state.admin.lock().unwrap().ok_or_else(|| AppError::new("UNAUTHORIZED", "Modo administrador bloqueado."))?;
    // Normaliza la versión: coma -> punto y solo caracteres que GitHub respeta en nombres de archivo.
    let version: String = version.trim().replace(',', ".").chars().filter(|c| c.is_ascii_alphanumeric() || *c == '.' || *c == '-' || *c == '_').collect();
    if version.is_empty() {
        return Err(AppError::new("BAD_INPUT", "Indica la versión (por ejemplo 1.0.0)."));
    }
    let src = PathBuf::from(&source);
    if !src.exists() {
        return Err(AppError::new("BAD_INPUT", "No se encontró el archivo o la carpeta del juego."));
    }
    let out = PathBuf::from(&out_dir);
    fs::create_dir_all(&out).map_err(io_err)?;

    // 1) Comprimir en ZIP (en memoria)
    let _ = app.emit("progress", Progress { phase: "pack", done: 0, total: 3, speed: 0.0, message: Some("Comprimiendo…".into()) });
    let mut buf = Vec::new();
    {
        let opts: zip::write::FileOptions<()> = zip::write::FileOptions::default().compression_method(zip::CompressionMethod::Deflated);
        let mut zw = zip::ZipWriter::new(std::io::Cursor::new(&mut buf));
        if src.is_file() {
            let name = src.file_name().unwrap().to_string_lossy().to_string();
            zw.start_file(name, opts).map_err(|_| AppError::new("PACK_FAILED", "Error al comprimir."))?;
            zw.write_all(&fs::read(&src).map_err(io_err)?).map_err(io_err)?;
        } else {
            add_dir_to_zip(&mut zw, &src, &src, opts)?;
        }
        zw.finish().map_err(|_| AppError::new("PACK_FAILED", "Error al comprimir."))?;
    }

    // 2) Cifrar (AES-256-GCM)
    let _ = app.emit("progress", Progress { phase: "pack", done: 1, total: 3, speed: 0.0, message: Some("Cifrando…".into()) });
    let mut nonce = [0u8; 12];
    getrandom::getrandom(&mut nonce).map_err(|_| AppError::new("PACK_FAILED", "Error al cifrar."))?;
    let cipher = Aes256Gcm::new_from_slice(&aes_key()).unwrap();
    let ct = cipher
        .encrypt(Nonce::from_slice(&nonce), buf.as_slice())
        .map_err(|_| AppError::new("PACK_FAILED", "Error al cifrar."))?;
    let mut pak = Vec::with_capacity(20 + ct.len());
    pak.extend_from_slice(PAK_MAGIC);
    pak.extend_from_slice(&nonce);
    pak.extend_from_slice(&ct);

    // 3) Escribir .pak + catalog.json
    let _ = app.emit("progress", Progress { phase: "pack", done: 2, total: 3, speed: 0.0, message: Some("Guardando…".into()) });
    let pak_name = format!("eclipse-{version}.pak");
    fs::write(out.join(&pak_name), &pak).map_err(io_err)?;
    let sha = hex::encode(Sha256::digest(&pak));
    let exe = if exe_name.trim().is_empty() {
        if src.is_file() { src.file_name().unwrap().to_string_lossy().to_string() } else { String::new() }
    } else {
        exe_name.trim().to_string()
    };
    // Firma digital del catálogo con la clave derivada de la contraseña de admin.
    let sig = hex::encode(SigningKey::from_bytes(&seed).sign(&catalog_signed_message(&version, &pak_name, pak.len() as u64, &sha)).to_bytes());
    let catalog = Catalog { version: version.clone(), pak: pak_name.clone(), exe, size: pak.len() as u64, sha256: sha.clone(), sig, news };
    fs::write(out.join("catalog.json"), serde_json::to_vec_pretty(&catalog).unwrap()).map_err(io_err)?;
    let _ = app.emit("progress", Progress { phase: "pack", done: 3, total: 3, speed: 0.0, message: Some("Listo".into()) });
    let _ = app;
    Ok(PackResult { out_dir: out.to_string_lossy().into(), pak: pak_name, size: pak.len() as u64, sha256: sha })
}

// ---------- Perfil y cuenta (Supabase) ----------
#[derive(Serialize)]
struct Profile {
    username: String,
    email: String,
    created_at: String,
}

#[tauri::command]
fn get_profile(app: AppHandle, state: State<'_, AppState>) -> Res<Profile> {
    require_user(&state)?;
    let base = base_dir(&app)?;
    let s: Session = read_json(&base.join("session.json")).unwrap_or_default();
    Ok(Profile {
        username: state.user.lock().unwrap().clone().unwrap_or_default(),
        email: s.email.unwrap_or_default(),
        created_at: s.created_at.unwrap_or_default(),
    })
}

async fn refresh_access(refresh: &str) -> Res<String> {
    let val = supabase_auth("token?grant_type=refresh_token", serde_json::json!({ "refresh_token": refresh })).await?;
    val.get("access_token").and_then(|v| v.as_str()).map(String::from)
        .ok_or_else(|| AppError::new("AUTH_FAILED", "Vuelve a iniciar sesión para continuar."))
}

// Token de acceso (JWT) del usuario actual, con caché (~45 min) para no pedirlo en cada llamada.
// Necesario para las funciones "seguras" (equipo, amigos, chat): la base de datos identifica
// al usuario por su login real (auth.uid()), no por un dato que mande el cliente.
async fn user_access(app: &AppHandle, state: &State<'_, AppState>) -> Res<String> {
    require_user(state)?;
    {
        let g = state.token.lock().unwrap();
        if let Some((t, exp)) = g.as_ref() {
            if now() < *exp { return Ok(t.clone()); }
        }
    }
    let base = base_dir(app)?;
    let s: Session = read_json(&base.join("session.json")).unwrap_or_default();
    let refresh = s.refresh_token.ok_or_else(|| AppError::new("NEED_LOGIN",
        "Para amigos y chat, cierra sesión y vuelve a entrar marcando \"Recordar sesión\"."))?;
    let access = refresh_access(&refresh).await?;
    *state.token.lock().unwrap() = Some((access.clone(), now() + 2700));
    Ok(access)
}

// Llama a una función RPC de Supabase con el login real del usuario (JWT).
async fn supabase_rpc_user(access: &str, name: &str, body: serde_json::Value) -> Res<serde_json::Value> {
    let url = format!("{}/rest/v1/rpc/{}", SUPABASE_URL.trim_end_matches('/'), name);
    let resp = client()?
        .post(&url)
        .header("apikey", SUPABASE_KEY)
        .header(reqwest::header::AUTHORIZATION, format!("Bearer {access}"))
        .header("Content-Type", "application/json")
        .json(&body)
        .timeout(Duration::from_secs(20))
        .send()
        .await
        .map_err(net_err)?;
    let status = resp.status();
    let val: serde_json::Value = resp.json().await.unwrap_or(serde_json::Value::Null);
    if status.is_success() {
        Ok(val)
    } else {
        let msg = val.get("message").or_else(|| val.get("msg")).or_else(|| val.get("hint")).or_else(|| val.get("details"))
            .and_then(|x| x.as_str()).unwrap_or("No se pudo completar la acción.");
        Err(AppError::new("SOCIAL_ERR", msg))
    }
}

// Permisos del usuario actual (owner / stats / news / moderate), desde la base de datos.
async fn fetch_permissions(app: &AppHandle, state: &State<'_, AppState>) -> Res<serde_json::Value> {
    let access = user_access(app, state).await?;
    supabase_rpc_user(&access, "my_permissions", serde_json::json!({})).await
}
fn perm_bool(v: &serde_json::Value, key: &str) -> bool {
    v.get(key).and_then(|b| b.as_bool()).unwrap_or(false)
}

// Autoriza ver estadísticas/usuarios: owner/firma desbloqueada, o un desarrollador con permiso.
async fn ensure_stats(app: &AppHandle, state: &State<'_, AppState>) -> Res<()> {
    if admin_authorized(state) {
        return Ok(());
    }
    let perms = fetch_permissions(app, state).await?;
    if perm_bool(&perms, "owner") || perm_bool(&perms, "can_stats") {
        Ok(())
    } else {
        Err(AppError::new("UNAUTHORIZED", "No tienes permiso para ver esto."))
    }
}

// ---------- Comandos: roles / equipo ----------
#[tauri::command]
async fn my_permissions(app: AppHandle, state: State<'_, AppState>) -> Res<serde_json::Value> {
    // El owner (por email) tiene todo aunque la BD aún no lo sepa.
    let owner_email = *state.admin_account.lock().unwrap();
    let mut perms = fetch_permissions(&app, &state).await.unwrap_or(serde_json::json!({}));
    if owner_email {
        perms = serde_json::json!({ "owner": true, "can_stats": true, "can_news": true, "can_moderate": true });
    }
    Ok(perms)
}

#[tauri::command]
async fn team_list(app: AppHandle, state: State<'_, AppState>) -> Res<serde_json::Value> {
    let access = user_access(&app, &state).await?;
    supabase_rpc_user(&access, "team_list", serde_json::json!({})).await
}

#[tauri::command]
async fn set_role(app: AppHandle, state: State<'_, AppState>, username: String, stats: bool, news: bool, moderate: bool) -> Res<serde_json::Value> {
    let access = user_access(&app, &state).await?;
    supabase_rpc_user(&access, "set_role", serde_json::json!({
        "p_username": username.trim(), "p_stats": stats, "p_news": news, "p_moderate": moderate
    })).await
}

#[tauri::command]
async fn remove_role(app: AppHandle, state: State<'_, AppState>, username: String) -> Res<()> {
    let access = user_access(&app, &state).await?;
    supabase_rpc_user(&access, "remove_role", serde_json::json!({ "p_username": username.trim() })).await?;
    Ok(())
}

// ---------- Comandos: noticias (anuncios sueltos) ----------
// Las ven todos (clave pública); publicarlas/borrarlas requiere permiso (owner o can_news).
#[tauri::command]
async fn get_announcements() -> Res<serde_json::Value> {
    supabase_rpc("announcements_list", serde_json::json!({})).await
}
#[tauri::command]
async fn post_announcement(app: AppHandle, state: State<'_, AppState>, title: String, body: String) -> Res<()> {
    let access = user_access(&app, &state).await?;
    supabase_rpc_user(&access, "post_announcement", serde_json::json!({ "p_title": title, "p_body": body })).await?;
    Ok(())
}
#[tauri::command]
async fn delete_announcement(app: AppHandle, state: State<'_, AppState>, id: i64) -> Res<()> {
    let access = user_access(&app, &state).await?;
    supabase_rpc_user(&access, "delete_announcement", serde_json::json!({ "p_id": id })).await?;
    Ok(())
}
#[tauri::command]
async fn edit_announcement(app: AppHandle, state: State<'_, AppState>, id: i64, title: String, body: String) -> Res<()> {
    let access = user_access(&app, &state).await?;
    supabase_rpc_user(&access, "edit_announcement", serde_json::json!({ "p_id": id, "p_title": title, "p_body": body })).await?;
    Ok(())
}

// ---------- Comandos: social (amigos, chat privado, chat global) ----------
#[tauri::command]
async fn friend_request(app: AppHandle, state: State<'_, AppState>, username: String) -> Res<serde_json::Value> {
    let access = user_access(&app, &state).await?;
    supabase_rpc_user(&access, "friend_request", serde_json::json!({ "p_username": username.trim() })).await
}
#[tauri::command]
async fn friend_respond(app: AppHandle, state: State<'_, AppState>, id: i64, accept: bool) -> Res<()> {
    let access = user_access(&app, &state).await?;
    supabase_rpc_user(&access, "friend_respond", serde_json::json!({ "p_id": id, "p_accept": accept })).await?;
    Ok(())
}
#[tauri::command]
async fn my_friends(app: AppHandle, state: State<'_, AppState>) -> Res<serde_json::Value> {
    let access = user_access(&app, &state).await?;
    supabase_rpc_user(&access, "my_friends", serde_json::json!({})).await
}
#[tauri::command]
async fn dm_send(app: AppHandle, state: State<'_, AppState>, to: String, body: String) -> Res<()> {
    let access = user_access(&app, &state).await?;
    supabase_rpc_user(&access, "dm_send", serde_json::json!({ "p_to": to, "p_body": body })).await?;
    Ok(())
}
#[tauri::command]
async fn dm_history(app: AppHandle, state: State<'_, AppState>, with: String) -> Res<serde_json::Value> {
    let access = user_access(&app, &state).await?;
    supabase_rpc_user(&access, "dm_history", serde_json::json!({ "p_with": with })).await
}
#[tauri::command]
async fn community_send(app: AppHandle, state: State<'_, AppState>, body: String) -> Res<()> {
    let access = user_access(&app, &state).await?;
    supabase_rpc_user(&access, "community_send", serde_json::json!({ "p_body": body })).await?;
    Ok(())
}
#[tauri::command]
async fn community_history(app: AppHandle, state: State<'_, AppState>) -> Res<serde_json::Value> {
    let access = user_access(&app, &state).await?;
    supabase_rpc_user(&access, "community_history", serde_json::json!({})).await
}
#[tauri::command]
async fn community_delete(app: AppHandle, state: State<'_, AppState>, id: i64) -> Res<()> {
    let access = user_access(&app, &state).await?;
    supabase_rpc_user(&access, "community_delete", serde_json::json!({ "p_id": id })).await?;
    Ok(())
}
#[tauri::command]
async fn chat_ban(app: AppHandle, state: State<'_, AppState>, username: String, minutes: i64) -> Res<()> {
    let access = user_access(&app, &state).await?;
    supabase_rpc_user(&access, "chat_ban", serde_json::json!({ "p_username": username.trim(), "p_minutes": minutes })).await?;
    Ok(())
}

// ---------- Comandos: progreso (logros, monedas, cosméticos) ----------
// Progreso del jugador: monedas, logros desbloqueados, cosméticos y lo equipado.
#[tauri::command]
async fn my_progress(app: AppHandle, state: State<'_, AppState>) -> Res<serde_json::Value> {
    let access = user_access(&app, &state).await?;
    supabase_rpc_user(&access, "my_progress", serde_json::json!({})).await
}
// Desbloquea un logro (el servidor decide las monedas; ignora si ya lo tenía).
#[tauri::command]
async fn award_achievement(app: AppHandle, state: State<'_, AppState>, code: String) -> Res<serde_json::Value> {
    let access = user_access(&app, &state).await?;
    supabase_rpc_user(&access, "award_achievement", serde_json::json!({ "p_code": code })).await
}
// Compra un cosmético con monedas.
#[tauri::command]
async fn buy_cosmetic(app: AppHandle, state: State<'_, AppState>, code: String) -> Res<serde_json::Value> {
    let access = user_access(&app, &state).await?;
    supabase_rpc_user(&access, "buy_cosmetic", serde_json::json!({ "p_code": code })).await
}
// Equipa (o quita, con code vacío) un cosmético del tipo indicado.
#[tauri::command]
async fn equip_cosmetic(app: AppHandle, state: State<'_, AppState>, kind: String, code: String) -> Res<serde_json::Value> {
    let access = user_access(&app, &state).await?;
    supabase_rpc_user(&access, "equip_cosmetic", serde_json::json!({ "p_kind": kind, "p_code": code })).await
}
// Marca como leídos los DMs recibidos de un usuario.
#[tauri::command]
async fn dm_mark_read(app: AppHandle, state: State<'_, AppState>, with: String) -> Res<()> {
    let access = user_access(&app, &state).await?;
    supabase_rpc_user(&access, "dm_mark_read", serde_json::json!({ "p_with": with })).await?;
    Ok(())
}
// Resumen de DMs sin leer (total y por remitente), para la campana de avisos.
#[tauri::command]
async fn unread_dms(app: AppHandle, state: State<'_, AppState>) -> Res<serde_json::Value> {
    let access = user_access(&app, &state).await?;
    supabase_rpc_user(&access, "unread_dms", serde_json::json!({})).await
}

// Monedas de prueba (solo owner): se añaden a ti mismo o a un usuario por nombre.
#[tauri::command]
async fn admin_grant_coins(app: AppHandle, state: State<'_, AppState>, username: String, amount: i64) -> Res<serde_json::Value> {
    let access = user_access(&app, &state).await?;
    supabase_rpc_user(&access, "grant_coins", serde_json::json!({ "p_username": username.trim(), "p_amount": amount })).await
}

// ---------- Bandeja del sistema ----------
// El frontend sincroniza la preferencia "cerrar a la bandeja" (guardada en localStorage).
#[tauri::command]
fn tray_set(state: State<'_, AppState>, on: bool) {
    state.tray_on.store(on, Ordering::SeqCst);
}
#[tauri::command]
fn tray_get(state: State<'_, AppState>) -> bool {
    state.tray_on.load(Ordering::SeqCst)
}
// Sale del todo (desde el botón "Salir" del launcher).
#[tauri::command]
fn quit_app(app: AppHandle) {
    app.exit(0);
}
// ¿Está el juego abierto? (para avisar antes de salir).
#[tauri::command]
fn game_running(state: State<'_, AppState>) -> bool {
    state.in_game.load(Ordering::SeqCst)
}

#[tauri::command]
async fn change_password(app: AppHandle, state: State<'_, AppState>, new_password: String) -> Res<()> {
    require_user(&state)?;
    if new_password.chars().count() < 6 {
        return Err(AppError::new("BAD_PASSWORD", "La nueva contraseña debe tener al menos 6 caracteres."));
    }
    let base = base_dir(&app)?;
    let s: Session = read_json(&base.join("session.json")).unwrap_or_default();
    let refresh = s.refresh_token.ok_or_else(|| AppError::new("NO_SESSION", "Para cambiar la contraseña, vuelve a iniciar sesión marcando \"Recordar sesión\"."))?;
    let access = refresh_access(&refresh).await?;
    let url = format!("{}/auth/v1/user", SUPABASE_URL.trim_end_matches('/'));
    let resp = client()?
        .put(&url)
        .header("apikey", SUPABASE_KEY)
        .header(reqwest::header::AUTHORIZATION, format!("Bearer {access}"))
        .json(&serde_json::json!({ "password": new_password }))
        .timeout(Duration::from_secs(30))
        .send()
        .await
        .map_err(net_err)?;
    if resp.status().is_success() {
        Ok(())
    } else {
        let v: serde_json::Value = resp.json().await.unwrap_or(serde_json::Value::Null);
        let raw = v.get("msg").or_else(|| v.get("message")).or_else(|| v.get("error_description")).and_then(|x| x.as_str()).unwrap_or("No se pudo cambiar la contraseña.");
        Err(auth_error(400, raw))
    }
}

#[tauri::command]
async fn change_username(app: AppHandle, state: State<'_, AppState>, new_username: String) -> Res<String> {
    require_user(&state)?;
    let uname = new_username.trim().to_string();
    if uname.chars().count() < 3 || uname.chars().count() > 20 || !uname.chars().all(|c| c.is_alphanumeric() || c == '_' || c == '-') {
        return Err(AppError::new("BAD_USERNAME", "El nombre debe tener entre 3 y 20 caracteres (letras, números, _ o -)."));
    }
    let access = user_access(&app, &state).await?;
    // 1) Actualiza el nombre en la base de datos (controla que no esté cogido).
    let r = supabase_rpc_user(&access, "set_username", serde_json::json!({ "p_new": uname })).await?;
    if let Some(msg) = r.as_str() {
        if msg != "ok" {
            return Err(AppError::new("USERNAME_TAKEN", msg));
        }
    }
    // 2) Actualiza los metadatos de la cuenta (para que al volver a entrar salga el nuevo nombre).
    let url = format!("{}/auth/v1/user", SUPABASE_URL.trim_end_matches('/'));
    let _ = client()?
        .put(&url)
        .header("apikey", SUPABASE_KEY)
        .header(reqwest::header::AUTHORIZATION, format!("Bearer {access}"))
        .json(&serde_json::json!({ "data": { "username": uname } }))
        .timeout(Duration::from_secs(30))
        .send()
        .await;
    // 3) Actualiza el estado local y la sesión recordada.
    *state.user.lock().unwrap() = Some(uname.clone());
    let base = base_dir(&app)?;
    let mut s: Session = read_json(&base.join("session.json")).unwrap_or_default();
    if s.username.is_some() {
        s.username = Some(uname.clone());
        let _ = write_json(&base.join("session.json"), &s);
    }
    Ok(uname)
}

#[tauri::command]
async fn reset_password(email: String) -> Res<()> {
    let email = email.trim().to_lowercase();
    if !email.contains('@') {
        return Err(AppError::new("BAD_EMAIL", "Escribe tu email para enviarte el enlace."));
    }
    supabase_auth("recover", serde_json::json!({ "email": email })).await?;
    Ok(())
}

// Recuento real de usuarios (requiere una función SQL pública `user_count` en Supabase).
#[tauri::command]
async fn admin_user_count(app: AppHandle, state: State<'_, AppState>) -> Res<u64> {
    ensure_stats(&app, &state).await?;
    let url = format!("{}/rest/v1/rpc/user_count", SUPABASE_URL.trim_end_matches('/'));
    let resp = client()?
        .post(&url)
        .header("apikey", SUPABASE_KEY)
        .header(reqwest::header::AUTHORIZATION, format!("Bearer {SUPABASE_KEY}"))
        .header("Content-Type", "application/json")
        .json(&serde_json::json!({}))
        .timeout(Duration::from_secs(20))
        .send()
        .await
        .map_err(net_err)?;
    if resp.status().is_success() {
        let v: serde_json::Value = resp.json().await.map_err(net_err)?;
        Ok(v.as_u64().or_else(|| v.get(0).and_then(|x| x.as_u64())).unwrap_or(0))
    } else {
        Err(AppError::new("COUNT_UNAVAILABLE", "El contador aún no está configurado en Supabase."))
    }
}

// ---------- Foto de perfil (local) ----------
const AVATAR_EXTS: [&str; 6] = ["png", "jpg", "jpeg", "webp", "gif", "bmp"];
fn avatar_mime(ext: &str) -> &'static str {
    match ext {
        "jpg" | "jpeg" => "image/jpeg",
        "webp" => "image/webp",
        "gif" => "image/gif",
        "bmp" => "image/bmp",
        _ => "image/png",
    }
}
fn avatar_data_url(ext: &str, bytes: &[u8]) -> String {
    use base64::Engine;
    format!("data:{};base64,{}", avatar_mime(ext), base64::engine::general_purpose::STANDARD.encode(bytes))
}

#[tauri::command]
fn set_avatar(app: AppHandle, state: State<'_, AppState>, path: String) -> Res<String> {
    require_user(&state)?;
    let src = PathBuf::from(&path);
    let ext = src.extension().and_then(|e| e.to_str()).unwrap_or("").to_lowercase();
    if !AVATAR_EXTS.contains(&ext.as_str()) {
        return Err(AppError::new("BAD_INPUT", "Elige una imagen (PNG, JPG, WEBP, GIF…)."));
    }
    let bytes = fs::read(&src).map_err(io_err)?;
    if bytes.len() > 4 * 1024 * 1024 {
        return Err(AppError::new("BAD_INPUT", "La imagen es demasiado grande (máximo 4 MB)."));
    }
    let base = base_dir(&app)?;
    for e in AVATAR_EXTS {
        let _ = fs::remove_file(base.join(format!("avatar.{e}")));
    }
    fs::write(base.join(format!("avatar.{ext}")), &bytes).map_err(io_err)?;
    Ok(avatar_data_url(&ext, &bytes))
}

#[tauri::command]
fn get_avatar(app: AppHandle) -> Res<Option<String>> {
    let base = base_dir(&app)?;
    for e in AVATAR_EXTS {
        let p = base.join(format!("avatar.{e}"));
        if p.is_file() {
            if let Ok(b) = fs::read(&p) {
                return Ok(Some(avatar_data_url(e, &b)));
            }
        }
    }
    Ok(None)
}

#[tauri::command]
fn remove_avatar(app: AppHandle, state: State<'_, AppState>) -> Res<()> {
    require_user(&state)?;
    let base = base_dir(&app)?;
    for e in AVATAR_EXTS {
        let _ = fs::remove_file(base.join(format!("avatar.{e}")));
    }
    Ok(())
}

// ---------- Jugadores conectados (presencia vía Supabase) ----------
async fn supabase_rpc(name: &str, body: serde_json::Value) -> Res<serde_json::Value> {
    let url = format!("{}/rest/v1/rpc/{}", SUPABASE_URL.trim_end_matches('/'), name);
    let resp = client()?
        .post(&url)
        .header("apikey", SUPABASE_KEY)
        .header(reqwest::header::AUTHORIZATION, format!("Bearer {SUPABASE_KEY}"))
        .header("Content-Type", "application/json")
        .json(&body)
        .timeout(Duration::from_secs(15))
        .send()
        .await
        .map_err(net_err)?;
    if resp.status().is_success() {
        resp.json().await.map_err(net_err)
    } else {
        Err(AppError::new("RPC_FAILED", "No disponible."))
    }
}

#[tauri::command]
async fn heartbeat(state: State<'_, AppState>, sid: String, public: bool) -> Res<()> {
    let user = match state.user.lock().unwrap().clone() {
        Some(n) => n,
        None => return Ok(()),
    };
    // Siempre se guarda el nombre real + si el perfil es público. Los jugadores ven
    // "Jugador anónimo" para los no públicos; el staff ve el nombre real igualmente.
    // "playing" indica si el jugador está dentro del juego ahora mismo.
    let playing = state.in_game.load(Ordering::SeqCst);
    let _ = supabase_rpc("heartbeat", serde_json::json!({ "sid": sid, "name": user, "is_public": public, "playing": playing })).await;
    Ok(())
}

#[tauri::command]
async fn online_count() -> Res<u64> {
    let v = supabase_rpc("online_count", serde_json::json!({})).await?;
    Ok(v.as_u64().or_else(|| v.get(0).and_then(|x| x.as_u64())).unwrap_or(0))
}

// Lista de conectados ahora mismo: [{ name, playing, color }].
#[tauri::command]
async fn online_list() -> Res<serde_json::Value> {
    supabase_rpc("online_list", serde_json::json!({})).await
}

// Conectados con nombre real (solo staff): incluye a quienes ocultan su perfil.
#[tauri::command]
async fn online_list_admin(app: AppHandle, state: State<'_, AppState>) -> Res<serde_json::Value> {
    let access = user_access(&app, &state).await?;
    supabase_rpc_user(&access, "online_list_admin", serde_json::json!({})).await
}

// Estadísticas de juego del usuario actual.
#[tauri::command]
async fn get_stats(state: State<'_, AppState>) -> Res<serde_json::Value> {
    let name = state.user.lock().unwrap().clone().ok_or_else(|| AppError::new("NO_SESSION", "Inicia sesión."))?;
    supabase_rpc("get_stats", serde_json::json!({ "p_name": name })).await
}

// Estadísticas de TODOS los jugadores (solo admin): ranking por horas.
#[tauri::command]
async fn admin_all_stats(app: AppHandle, state: State<'_, AppState>) -> Res<serde_json::Value> {
    ensure_stats(&app, &state).await?;
    supabase_rpc("all_stats", serde_json::json!({})).await
}

// Estadísticas de un jugador concreto por nombre (solo admin).
#[tauri::command]
async fn admin_player_stats(app: AppHandle, state: State<'_, AppState>, name: String) -> Res<serde_json::Value> {
    ensure_stats(&app, &state).await?;
    supabase_rpc("get_stats", serde_json::json!({ "p_name": name })).await
}

// Abre el Discord de la comunidad en el navegador.
#[tauri::command]
fn open_discord() -> Res<()> {
    std::process::Command::new("explorer")
        .arg(DISCORD_INVITE)
        .spawn()
        .map_err(|e| AppError::new("OPEN_FAILED", format!("No se pudo abrir Discord: {e}")))?;
    Ok(())
}

// ---------- Auto-actualización del launcher ----------
// Comprueba si hay una versión más nueva publicada; si la hay, la descarga,
// la instala y reinicia el launcher. Si no, devuelve None.
#[tauri::command]
async fn check_update(app: AppHandle) -> Res<Option<String>> {
    use tauri_plugin_updater::UpdaterExt;
    let updater = app.updater().map_err(|e| AppError::new("UPDATE", format!("No se pudo comprobar actualizaciones: {e}")))?;
    match updater.check().await {
        Ok(Some(update)) => {
            update
                .download_and_install(|_, _| {}, || {})
                .await
                .map_err(|e| AppError::new("UPDATE", format!("No se pudo instalar la actualización: {e}")))?;
            app.restart();
        }
        Ok(None) => Ok(None),
        Err(e) => Err(AppError::new("UPDATE", format!("No se pudo comprobar actualizaciones: {e}"))),
    }
}

// ---------- Utilidades del juego ----------
fn dir_size(p: &Path) -> u64 {
    let mut total = 0u64;
    if let Ok(rd) = fs::read_dir(p) {
        for e in rd.flatten() {
            let path = e.path();
            if path.is_dir() {
                total += dir_size(&path);
            } else if let Ok(m) = e.metadata() {
                total += m.len();
            }
        }
    }
    total
}

#[tauri::command]
fn open_game_folder(app: AppHandle) -> Res<()> {
    let base = base_dir(&app)?;
    let dir = game_dir(&base);
    let target = if dir.is_dir() { dir } else { base };
    std::process::Command::new("explorer")
        .arg(target)
        .spawn()
        .map_err(|e| AppError::new("OPEN_FAILED", format!("No se pudo abrir la carpeta: {e}")))?;
    Ok(())
}

#[derive(Serialize)]
struct VerifyResult {
    ok: bool,
    message: String,
    size: u64,
    installed: bool,
}

#[tauri::command]
fn verify_game(app: AppHandle, state: State<'_, AppState>) -> Res<VerifyResult> {
    require_user(&state)?;
    let base = base_dir(&app)?;
    match installed_ok(&base) {
        Some(inst) => {
            let dir = game_dir(&base);
            let size = dir_size(&dir);
            if dir.join(&inst.exe).is_file() && size > 0 {
                Ok(VerifyResult { ok: true, message: format!("Todo correcto. ECLIPSE v{} está intacto.", inst.version), size, installed: true })
            } else {
                Ok(VerifyResult { ok: false, message: "Faltan archivos del juego. Pulsa Reparar para reinstalarlo.".into(), size, installed: true })
            }
        }
        None => Ok(VerifyResult { ok: false, message: "El juego no está instalado.".into(), size: 0, installed: false }),
    }
}

#[tauri::command]
fn autostart_get(app: AppHandle) -> bool {
    use tauri_plugin_autostart::ManagerExt;
    app.autolaunch().is_enabled().unwrap_or(false)
}

#[tauri::command]
fn autostart_set(app: AppHandle, on: bool) -> Res<()> {
    use tauri_plugin_autostart::ManagerExt;
    let al = app.autolaunch();
    let r = if on { al.enable() } else { al.disable() };
    r.map_err(|e| AppError::new("AUTOSTART", format!("No se pudo cambiar el inicio automático: {e}")))
}

// ---------- Feedback de los jugadores (Discord) ----------
async fn check_webhook(resp: reqwest::Response) -> Res<()> {
    if resp.status().is_success() {
        Ok(())
    } else {
        Err(AppError::new("FEEDBACK_FAILED", "No se pudo enviar. Revisa tu conexión e inténtalo de nuevo."))
    }
}

/// Envía el feedback (fallo o sugerencia) a un webhook de Discord, con captura opcional.
#[tauri::command]
async fn send_feedback(kind: String, message: String, screenshot: Option<String>) -> Res<()> {
    let webhook = FEEDBACK_WEBHOOK.trim();
    if webhook.is_empty() {
        return Err(AppError::new("NO_FEEDBACK", "El envío de feedback no está disponible en esta versión."));
    }
    let msg = message.trim();
    if msg.is_empty() {
        return Err(AppError::new("BAD_INPUT", "Escribe tu mensaje antes de enviar."));
    }
    let msg: String = msg.chars().take(1800).collect();
    let kind_label = if kind == "bug" { "🐞 Reporte de fallo" } else { "💡 Sugerencia de mejora" };
    let content = format!("{kind_label}\n**Versión:** v{APP_VERSION} · **SO:** {}\n\n{msg}", std::env::consts::OS);
    let client = client()?;

    let shot = screenshot.as_deref().map(str::trim).filter(|p| !p.is_empty());
    if let Some(path) = shot {
        let bytes = fs::read(path).map_err(io_err)?;
        if bytes.len() > 8 * 1024 * 1024 {
            return Err(AppError::new("BAD_INPUT", "La captura es demasiado grande (máximo 8 MB)."));
        }
        let fname = Path::new(path)
            .file_name()
            .map(|s| s.to_string_lossy().to_string())
            .unwrap_or_else(|| "captura.png".into());
        let payload = serde_json::json!({ "content": content }).to_string();
        let form = reqwest::multipart::Form::new()
            .text("payload_json", payload)
            .part("files[0]", reqwest::multipart::Part::bytes(bytes).file_name(fname));
        let resp = client.post(webhook).multipart(form).timeout(Duration::from_secs(45)).send().await.map_err(net_err)?;
        check_webhook(resp).await
    } else {
        let resp = client
            .post(webhook)
            .json(&serde_json::json!({ "content": content }))
            .timeout(Duration::from_secs(30))
            .send()
            .await
            .map_err(net_err)?;
        check_webhook(resp).await
    }
}

fn add_dir_to_zip<W: Write + std::io::Seek>(zw: &mut zip::ZipWriter<W>, root: &Path, dir: &Path, opts: zip::write::FileOptions<()>) -> Res<()> {
    for e in fs::read_dir(dir).map_err(io_err)?.flatten() {
        let p = e.path();
        let rel = p.strip_prefix(root).unwrap().to_string_lossy().replace('\\', "/");
        if p.is_dir() {
            add_dir_to_zip(zw, root, &p, opts)?;
        } else {
            zw.start_file(rel, opts).map_err(|_| AppError::new("PACK_FAILED", "Error al comprimir."))?;
            zw.write_all(&fs::read(&p).map_err(io_err)?).map_err(io_err)?;
        }
    }
    Ok(())
}

// Crea el icono de la bandeja del sistema con menú (Abrir / Salir) y clic para mostrar.
fn build_tray(app: &AppHandle) -> tauri::Result<()> {
    let open = MenuItem::with_id(app, "tray_open", "Abrir STUDIO ECLIPSE", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "tray_quit", "Salir", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&open, &quit])?;
    let mut builder = TrayIconBuilder::with_id("eclipse-tray")
        .tooltip("STUDIO ECLIPSE")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "tray_open" => show_main(app),
            "tray_quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = event {
                show_main(tray.app_handle());
            }
        });
    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }
    builder.build(app)?;
    Ok(())
}
// Muestra y enfoca la ventana principal (desde la bandeja).
fn show_main(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.show();
        let _ = w.unminimize();
        let _ = w.set_focus();
    }
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.unminimize();
                let _ = w.set_focus();
            }
        }))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_autostart::init(tauri_plugin_autostart::MacosLauncher::LaunchAgent, Some(vec![])))
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(AppState {
            pause: AtomicBool::new(false),
            running: AtomicBool::new(false),
            admin: Mutex::new(None),
            user: Mutex::new(None),
            admin_account: Mutex::new(false),
            token: Mutex::new(None),
            in_game: Arc::new(AtomicBool::new(false)),
            tray_on: AtomicBool::new(true),
        })
        .setup(|app| {
            build_tray(app.handle())?;
            Ok(())
        })
        .on_window_event(|window, event| {
            // Al cerrar la ventana: si la bandeja está activada, se oculta en vez de salir.
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                let state = window.state::<AppState>();
                if state.tray_on.load(Ordering::SeqCst) {
                    api.prevent_close();
                    let _ = window.hide();
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            boot,
            register,
            login,
            logout,
            admin_status,
            get_catalog,
            get_catalog_offline,
            news_history,
            install_game,
            pause_download,
            play_game,
            uninstall_game,
            admin_unlock,
            admin_lock,
            admin_package,
            send_feedback,
            get_profile,
            change_password,
            reset_password,
            admin_user_count,
            open_game_folder,
            verify_game,
            autostart_get,
            autostart_set,
            set_avatar,
            get_avatar,
            remove_avatar,
            heartbeat,
            online_count,
            online_list,
            get_stats,
            admin_all_stats,
            admin_player_stats,
            my_permissions,
            team_list,
            set_role,
            remove_role,
            get_announcements,
            post_announcement,
            delete_announcement,
            edit_announcement,
            change_username,
            online_list_admin,
            friend_request,
            friend_respond,
            my_friends,
            dm_send,
            dm_history,
            community_send,
            community_history,
            community_delete,
            chat_ban,
            my_progress,
            award_achievement,
            buy_cosmetic,
            equip_cosmetic,
            dm_mark_read,
            unread_dms,
            tray_set,
            tray_get,
            quit_app,
            game_running,
            admin_grant_coins,
            open_discord,
            check_update
        ])
        .run(tauri::generate_context!())
        .expect("error al iniciar STUDIO ECLIPSE");
}

// Biblioteca de juegos: ficha, catálogo, instalación, verificación, ejecución y tiempo jugado.
// Cada juego se identifica por su "slug" (p. ej. "eclipse"). ECLIPSE conserva los nombres de
// archivo de siempre (catalog.json, eclipse.install.json…) para no romper instalaciones previas.
use super::*;
use std::collections::HashMap;
use std::net::Ipv4Addr;

pub const MAIN_GAME: &str = "eclipse";
const MEDIA_BUCKET: &str = "media";

/// El slug acaba formando rutas y nombres de archivo: solo minúsculas, números y guiones.
pub fn check_slug(s: &str) -> Res<()> {
    let ok = (2..=32).contains(&s.len())
        && s.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
        && !s.starts_with('-')
        && !s.ends_with('-');
    ok.then_some(()).ok_or_else(|| AppError::new("BAD_INPUT", "Identificador de juego no válido."))
}

// ---------- Rutas ----------
pub fn game_dir(base: &Path, slug: &str) -> PathBuf {
    base.join("games").join(slug)
}
pub fn install_file(base: &Path, slug: &str) -> PathBuf {
    base.join(format!("{slug}.install.json"))
}
fn manifest_file(base: &Path, slug: &str) -> PathBuf {
    base.join(format!("{slug}.files.json"))
}
pub fn cache_file(base: &Path, slug: &str) -> PathBuf {
    if slug == MAIN_GAME { base.join("catalog.cache.json") } else { base.join(format!("{slug}.catalog.cache.json")) }
}
/// Nombre del catálogo dentro de una Release. El de los demás juegos es distinto a propósito:
/// así un launcher antiguo nunca puede confundir otro juego con ECLIPSE.
pub fn catalog_name(slug: &str) -> String {
    if slug == MAIN_GAME { "catalog.json".into() } else { format!("catalog-{slug}.json") }
}
fn slug_of_catalog(asset: &str) -> Option<String> {
    let n = asset.to_lowercase();
    if n == "catalog.json" {
        return Some(MAIN_GAME.into());
    }
    let s = n.strip_prefix("catalog-")?.strip_suffix(".json")?;
    check_slug(s).ok().map(|_| s.to_string())
}
/// Descarga a medias. ECLIPSE mantiene el nombre antiguo para poder reanudar lo ya empezado.
pub fn part_name(slug: &str, sha: &str) -> String {
    let short = &sha[..16.min(sha.len())];
    if slug == MAIN_GAME { format!("{short}.part") } else { format!("{slug}@{short}.part") }
}
pub fn is_stale_part(name: &str, slug: &str, keep: &str) -> bool {
    name.ends_with(".part")
        && name != keep
        && if slug == MAIN_GAME { !name.contains('@') } else { name.starts_with(&format!("{slug}@")) }
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Installed {
    pub version: String,
    pub exe: String,
    pub sha256: String,
    pub installed_at: u64,
    /// Número de build (solo ECLIPSE; 0 en lo instalado por un launcher anterior).
    #[serde(default)]
    pub build: u32,
}
pub fn installed_ok(base: &Path, slug: &str) -> Option<Installed> {
    let own = if slug == MAIN_GAME { read_json(&game_dir(base, slug).join(eclipse::MARK)) } else { None };
    let inst: Installed = own.or_else(|| read_json(&install_file(base, slug)))?;
    game_dir(base, slug).join(&inst.exe).is_file().then_some(inst)
}

// ---------- GitHub Releases ----------
#[derive(Deserialize)]
struct GhRelease {
    #[serde(default)]
    prerelease: bool,
    #[serde(default)]
    published_at: Option<String>,
    #[serde(default)]
    assets: Vec<GhAsset>,
}
#[derive(Deserialize)]
struct GhAsset {
    name: String,
    #[serde(default)]
    updated_at: String,
    browser_download_url: String,
}
pub struct Releases {
    at: Instant,
    /// De la más nueva a la más antigua.
    list: Vec<GhRelease>,
}

#[derive(Serialize, Deserialize, Clone)]
pub struct NewsItem {
    #[serde(default)]
    pub date: String,
    pub title: String,
    #[serde(default)]
    pub body: String,
}
/// catalog.json que el administrador publica junto al paquete cifrado.
#[derive(Serialize, Deserialize, Clone)]
pub struct Catalog {
    /// Vacío en los catálogos antiguos, que siempre son de ECLIPSE.
    #[serde(default)]
    pub game: String,
    pub version: String,
    pub pak: String,
    pub exe: String,
    pub size: u64,
    pub sha256: String,
    #[serde(default)]
    pub sig: String,
    #[serde(default)]
    pub news: Vec<NewsItem>,
}

/// Texto canónico que se firma: ata el juego, la versión, el paquete, su tamaño y su hash.
/// ECLIPSE sigue con el formato v1 para que lo entiendan los launchers antiguos.
pub fn signed_message(c: &Catalog) -> Vec<u8> {
    let sha = c.sha256.to_lowercase();
    if c.game.is_empty() || c.game == MAIN_GAME {
        format!("ECLIPSE-CATALOG-v1|{}|{}|{}|{sha}", c.version, c.pak, c.size)
    } else {
        format!("ECLIPSE-CATALOG-v2|{}|{}|{}|{}|{}|{sha}", c.game, c.version, c.exe, c.pak, c.size)
    }
    .into_bytes()
}
fn verify_catalog(c: &Catalog, slug: &str, keys: &[&str]) -> Res<()> {
    let bad = || AppError::new("BAD_SIGNATURE", "Esta versión no está firmada por STUDIO ECLIPSE. Por seguridad, no se instalará.");
    let game = if c.game.is_empty() { MAIN_GAME } else { &c.game };
    if game != slug {
        return Err(bad());
    }
    if signed_by(keys, &signed_message(c), &c.sig) { Ok(()) } else { Err(bad()) }
}

async fn gh_json<T: for<'de> Deserialize<'de>>(path: &str) -> Res<T> {
    let resp = client()?
        .get(format!("https://api.github.com/repos/{REPO}/{path}"))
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
/// Lista de Releases, con un minuto de caché: GitHub limita las consultas sin cuenta.
async fn releases(state: &AppState) -> Res<Arc<Releases>> {
    if let Some(r) = state.releases.lock().unwrap().as_ref() {
        if r.at.elapsed() < Duration::from_secs(60) {
            return Ok(r.clone());
        }
    }
    let mut list = gh_json::<Vec<GhRelease>>("releases?per_page=100").await?;
    list.sort_by(|a, b| b.published_at.cmp(&a.published_at));
    let r = Arc::new(Releases { at: Instant::now(), list });
    *state.releases.lock().unwrap() = Some(r.clone());
    Ok(r)
}
impl GhRelease {
    fn catalog(&self, slug: &str) -> Option<&GhAsset> {
        let want = catalog_name(slug);
        self.assets.iter().find(|a| a.name.eq_ignore_ascii_case(&want))
    }
}
impl Releases {
    /// Versión vigente de un juego: la más reciente que incluya su catálogo.
    fn current(&self, slug: &str) -> Option<&GhRelease> {
        self.list.iter().filter(|r| !r.prerelease).find(|r| r.catalog(slug).is_some())
    }
}

struct RemoteCatalog {
    catalog: Catalog,
    /// Vacía en los juegos con repositorio privado: su enlace caduca y se pide al descargar.
    pak_url: String,
    released: Option<String>,
    channel: String,
}

// ---------- Juegos con repositorio privado ----------
/// Se descargan con un enlace temporal que da el servidor (función "juegos"), igual que ECLIPSE con la suya.
const PRIVATE_GAMES: &[&str] = &["bajalavoz"];
fn is_private(slug: &str) -> bool {
    PRIVATE_GAMES.contains(&slug)
}
#[derive(Deserialize)]
struct PrivateNews {
    version: String,
    #[serde(default)]
    news: Vec<NewsItem>,
}
#[derive(Deserialize)]
struct PrivateGame {
    catalogo: Option<Catalog>,
    #[serde(default)]
    canal: String,
    #[serde(default)]
    publicada: Option<String>,
    #[serde(default)]
    historial: Vec<PrivateNews>,
}
async fn ask_games(access: &str, what: &str, body: serde_json::Value) -> Res<serde_json::Value> {
    let req = eclipse::with_login(client()?.post(eclipse::api(&format!("functions/v1/juegos/{what}"))), access).json(&body);
    eclipse::answer(req.send().await.map_err(net_err)?).await
}
async fn private_game(access: &str, slug: &str) -> Res<PrivateGame> {
    let v = ask_games(access, "version", serde_json::json!({ "juego": slug })).await?;
    serde_json::from_value(v).map_err(|_| AppError::new("BAD_RESPONSE", "La ficha de la versión no es válida."))
}
fn private_catalog(g: PrivateGame, slug: &str, keys: &[&str]) -> Res<RemoteCatalog> {
    let catalog = g.catalogo.ok_or_else(|| AppError::new("NO_BUILD", "Todavía no hay ninguna versión publicada."))?;
    if catalog.sha256.len() != 64 || !catalog.sha256.is_ascii() || catalog.size == 0 {
        return Err(AppError::new("BAD_RESPONSE", "El catálogo publicado no es válido."));
    }
    verify_catalog(&catalog, slug, keys)?;
    Ok(RemoteCatalog { catalog, pak_url: String::new(), released: g.publicada, channel: g.canal })
}
async fn private_link(access: &str, slug: &str, version: &str) -> Res<String> {
    let v = ask_games(access, "descarga", serde_json::json!({ "juego": slug, "version": version })).await?;
    v.get("url").and_then(|u| u.as_str()).map(String::from).ok_or_else(|| AppError::new("BAD_RESPONSE", "El servidor no dio un enlace válido."))
}
/// Versiones de un juego con repositorio propio y quién las recibe. El servidor solo se las da al dueño.
#[tauri::command]
pub async fn private_versions(app: AppHandle, state: State<'_, AppState>, game: String) -> Res<serde_json::Value> {
    if !is_private(&game) {
        return Ok(serde_json::Value::Null);
    }
    let access = user_access(&app, &state).await?;
    Ok(ask_games(&access, "versiones", serde_json::json!({ "juego": game })).await?["versiones"].take())
}
/// La versión vigente de un juego, venga de donde venga.
async fn remote(app: &AppHandle, slug: &str) -> Res<RemoteCatalog> {
    let state = app.state::<AppState>();
    if !is_private(slug) {
        return fetch_catalog(&state, slug).await;
    }
    match async { private_game(&user_access(app, &state).await?, slug).await }.await {
        Ok(g) => private_catalog(g, slug, SIGN_KEYS),
        Err(e) => Err(eclipse::explain(e).await),
    }
}
async fn fetch_catalog(state: &AppState, slug: &str) -> Res<RemoteCatalog> {
    let rels = releases(state).await?;
    let rel = rels.current(slug).ok_or_else(|| AppError::new("NO_BUILD", "Todavía no hay ninguna versión publicada."))?;
    let catalog: Catalog = client()?
        .get(&rel.catalog(slug).unwrap().browser_download_url)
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
    if catalog.sha256.len() != 64 || !catalog.sha256.is_ascii() || catalog.size == 0 {
        return Err(AppError::new("BAD_RESPONSE", "El catálogo publicado no es válido."));
    }
    // Solo se aceptan versiones firmadas por STUDIO ECLIPSE.
    verify_catalog(&catalog, slug, SIGN_KEYS)?;
    Ok(RemoteCatalog { catalog, pak_url, released: rel.published_at.clone(), channel: String::new() })
}

// ---------- Fichas de los juegos (Supabase) ----------
fn builtin_game() -> serde_json::Value {
    serde_json::json!({
        "slug": MAIN_GAME, "title": "ECLIPSE", "status": "live", "genre": "Fantasía oscura",
        "tagline": "Adéntrate en un mundo de fantasía oscura. Tu aventura comienza aquí.",
        "description": "", "cover": "", "hero": "", "trailer": "", "shots": [], "sort": 0
    })
}
fn slug_in(g: &serde_json::Value) -> &str {
    g.get("slug").and_then(|s| s.as_str()).unwrap_or("")
}
/// Junta la lista del servidor con lo que no debe desaparecer: ECLIPSE siempre está, y un juego
/// retirado sigue visible para quien lo tenga instalado (si no, no podría jugarlo ni borrarlo).
fn merge_games(fresh: Vec<serde_json::Value>, cached: &[serde_json::Value], installed: impl Fn(&str) -> bool) -> Vec<serde_json::Value> {
    let mut out: Vec<_> = fresh.into_iter().filter(|g| check_slug(slug_in(g)).is_ok()).collect();
    for c in cached {
        let s = slug_in(c);
        if check_slug(s).is_ok() && s != MAIN_GAME && installed(s) && !out.iter().any(|g| slug_in(g) == s) {
            out.push(c.clone());
        }
    }
    if !out.iter().any(|g| slug_in(g) == MAIN_GAME) {
        out.insert(0, builtin_game());
    }
    out
}

/// `source`: "cache" (instantáneo), "online", o "admin" (incluye los juegos ocultos: owner y probadores).
#[tauri::command]
pub async fn games_list(app: AppHandle, state: State<'_, AppState>, source: String) -> Res<Vec<serde_json::Value>> {
    require_user(&state)?;
    let base = base_dir(&app)?;
    let path = base.join("games.cache.json");
    let cached: Vec<serde_json::Value> = read_json(&path).unwrap_or_default();
    let has = |s: &str| installed_ok(&base, s).is_some();
    if source == "cache" {
        return Ok(merge_games(cached, &[], has));
    }
    let mut got = Err(AppError::new("PUBLIC", ""));
    if source == "admin" {
        if let Ok(a) = user_access(&app, &state).await {
            got = supabase_rpc_user(&a, "games_list_admin", serde_json::json!({})).await;
        }
    }
    if got.is_err() {
        got = supabase_rpc("games_list", serde_json::json!({})).await;
    }
    match got {
        Ok(serde_json::Value::Array(v)) => {
            let out = merge_games(v, &cached, has);
            let _ = write_json(&path, &out);
            Ok(out)
        }
        // Sin conexión, o la tabla aún no existe: lo último que se supo.
        _ => Ok(merge_games(cached, &[], has)),
    }
}

#[tauri::command]
pub async fn game_save(app: AppHandle, state: State<'_, AppState>, game: serde_json::Value) -> Res<()> {
    check_slug(slug_in(&game))?;
    let access = user_access(&app, &state).await?;
    supabase_rpc_user(&access, "game_save", serde_json::json!({ "p": game })).await.map(|_| ())
}
#[tauri::command]
pub async fn game_delete(app: AppHandle, state: State<'_, AppState>, game: String) -> Res<()> {
    check_slug(&game)?;
    let access = user_access(&app, &state).await?;
    supabase_rpc_user(&access, "game_delete", serde_json::json!({ "p_slug": game })).await.map(|_| ())
}

/// Sube una imagen o vídeo al almacenamiento público y devuelve su dirección.
/// El permiso lo comprueba el servidor (owner, o quien pueda publicar noticias).
#[tauri::command]
pub async fn upload_media(app: AppHandle, state: State<'_, AppState>, path: String, folder: String) -> Res<String> {
    check_slug(&folder)?;
    let src = PathBuf::from(&path);
    let ext = src.extension().and_then(|e| e.to_str()).unwrap_or("").to_lowercase();
    let (mime, max_mb) = match ext.as_str() {
        "png" => ("image/png", 5),
        "jpg" | "jpeg" => ("image/jpeg", 5),
        "webp" => ("image/webp", 5),
        "gif" => ("image/gif", 5),
        "mp4" => ("video/mp4", 20),
        "webm" => ("video/webm", 20),
        _ => return Err(AppError::new("BAD_INPUT", "Formato no admitido. Usa PNG, JPG, WEBP, GIF, MP4 o WEBM.")),
    };
    if fs::metadata(&src).map_err(io_err)?.len() > max_mb * 1024 * 1024 {
        return Err(AppError::new("BAD_INPUT", format!("El archivo es demasiado grande (máximo {max_mb} MB).")));
    }
    let bytes = tokio::fs::read(&src).await.map_err(io_err)?;
    let access = user_access(&app, &state).await?;
    let mut rnd = [0u8; 4];
    getrandom::getrandom(&mut rnd).map_err(|_| AppError::new("IO_ERROR", "Error interno."))?;
    // Nombre siempre nuevo: así puede guardarse en caché para siempre sin mostrar una versión vieja.
    let key = format!("{MEDIA_BUCKET}/{folder}/{}-{}.{ext}", now(), hex::encode(rnd));
    storage_put(&access, &key, mime, bytes).await
}

/// Guarda un archivo en el almacenamiento público y devuelve su dirección.
pub async fn storage_put(access: &str, key: &str, mime: &str, bytes: Vec<u8>) -> Res<String> {
    let root = format!("{}/storage/v1/object", SUPABASE_URL.trim_end_matches('/'));
    let resp = client()?
        .post(format!("{root}/{key}"))
        .header("apikey", SUPABASE_KEY)
        .header(reqwest::header::AUTHORIZATION, format!("Bearer {access}"))
        .header(reqwest::header::CONTENT_TYPE, mime)
        .header(reqwest::header::CACHE_CONTROL, "max-age=31536000")
        .body(bytes)
        .timeout(Duration::from_secs(180))
        .send()
        .await
        .map_err(net_err)?;
    if resp.status().is_success() {
        return Ok(format!("{root}/public/{key}"));
    }
    let v: serde_json::Value = resp.json().await.unwrap_or_default();
    let why = v.get("message").and_then(|m| m.as_str()).unwrap_or("error desconocido");
    Err(AppError::new("UPLOAD_FAILED", format!("No se pudo subir el archivo: {why}")))
}

/// Borra un archivo del almacenamiento (el permiso lo comprueba el servidor).
pub async fn storage_delete(access: &str, key: &str) -> Res<()> {
    let resp = client()?
        .delete(format!("{}/storage/v1/object/{key}", SUPABASE_URL.trim_end_matches('/')))
        .header("apikey", SUPABASE_KEY)
        .header(reqwest::header::AUTHORIZATION, format!("Bearer {access}"))
        .timeout(Duration::from_secs(30))
        .send()
        .await
        .map_err(net_err)?;
    if resp.status().is_success() { Ok(()) } else { Err(AppError::new("DELETE_FAILED", "No se pudo borrar el archivo.")) }
}

/// Tope de velocidad de descarga en KB/s (0 = sin límite). Se aplica también a la descarga en curso.
#[tauri::command]
pub fn set_download_limit(state: State<'_, AppState>, kb: u64) {
    state.limit_kb.store(kb, Ordering::SeqCst);
}

fn youtube_id(url: &str) -> Option<String> {
    let u = reqwest::Url::parse(url.trim()).ok()?;
    let id = match u.host_str()? {
        "youtu.be" => u.path().trim_start_matches('/').to_string(),
        "youtube.com" | "www.youtube.com" | "m.youtube.com" => match u.path().strip_prefix("/shorts/") {
            Some(s) => s.to_string(),
            None => u.query_pairs().find(|(k, _)| k == "v")?.1.to_string(),
        },
        _ => return None,
    };
    (id.len() == 11 && id.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')).then_some(id)
}
/// Abre el tráiler en el navegador. Solo YouTube, reconstruyendo la dirección a partir de su id.
#[tauri::command]
pub fn open_trailer(url: String) -> Res<()> {
    let id = youtube_id(&url).ok_or_else(|| AppError::new("BAD_INPUT", "El tráiler debe ser un enlace de YouTube."))?;
    std::process::Command::new("explorer")
        .arg(format!("https://youtu.be/{id}"))
        .spawn()
        .map_err(|e| AppError::new("OPEN_FAILED", format!("No se pudo abrir el tráiler: {e}")))?;
    Ok(())
}

// ---------- Catálogos ----------
#[derive(Serialize)]
pub struct CatalogView {
    pub game: String,
    pub version: String,
    pub size: u64,
    pub news: Vec<NewsItem>,
    pub released: Option<String>,
    pub installed: Option<Installed>,
    pub update_available: bool,
    pub error: Option<AppError>,
    pub build: u32,
    /// Canal de esa versión: «pruebas» o «estable» (solo ECLIPSE; vacío si no se sabe).
    pub channel: String,
    /// Versión guardada a la que se puede volver (solo ECLIPSE).
    pub previous: Option<String>,
}
fn cached_view(base: &Path, slug: &str, error: Option<AppError>) -> CatalogView {
    let installed = installed_ok(base, slug);
    let cat: Option<Catalog> = read_json(&cache_file(base, slug));
    CatalogView {
        game: slug.into(),
        version: cat.as_ref().map(|c| c.version.clone()).or_else(|| installed.as_ref().map(|i| i.version.clone())).unwrap_or_default(),
        size: cat.as_ref().map_or(0, |c| c.size),
        news: cat.map(|c| c.news).unwrap_or_default(),
        released: None,
        installed,
        update_available: false,
        error,
        build: 0,
        channel: String::new(),
        previous: None,
    }
}
async fn online_view(app: &AppHandle, base: &Path, slug: &str) -> CatalogView {
    match remote(app, slug).await {
        Ok(rc) => {
            let _ = write_json(&cache_file(base, slug), &rc.catalog);
            let installed = installed_ok(base, slug);
            CatalogView {
                game: slug.into(),
                update_available: installed.as_ref().is_some_and(|i| !i.sha256.eq_ignore_ascii_case(&rc.catalog.sha256)),
                installed,
                version: rc.catalog.version,
                size: rc.catalog.size,
                news: rc.catalog.news,
                released: rc.released,
                error: None,
                build: 0,
                channel: rc.channel,
                previous: None,
            }
        }
        Err(e) => cached_view(base, slug, Some(e)),
    }
}
/// Estado de cada juego. Con `offline` solo se usa lo guardado: responde al instante.
#[tauri::command]
pub async fn get_catalogs(app: AppHandle, state: State<'_, AppState>, games: Vec<String>, offline: bool) -> Res<Vec<CatalogView>> {
    require_user(&state)?;
    games.iter().try_for_each(|g| check_slug(g))?;
    let base = base_dir(&app)?;
    if offline {
        return Ok(games.iter().map(|g| if g == MAIN_GAME { eclipse::cached_view(&base, None) } else { cached_view(&base, g, None) }).collect());
    }
    let _ = releases(&state).await; // una sola consulta para todos
    let (app, base) = (&app, base.as_path());
    Ok(futures_util::future::join_all(games.iter().map(|g| async move {
        if g == MAIN_GAME { eclipse::online_view(app, base).await } else { online_view(app, base, g).await }
    })).await)
}

// ---------- Historial de noticias de versiones ----------
/// Noticias de una Release ya publicada. `key` cambia si se vuelve a subir su catálogo.
#[derive(Serialize, Deserialize, Clone)]
pub struct ReleaseNews {
    key: String,
    #[serde(default)]
    game: String,
    version: String,
    news: Vec<NewsItem>,
}
/// Reúne las noticias de TODAS las versiones publicadas (de la más nueva a la más antigua),
/// para que no se pierdan al subir otra versión. Sin conexión devuelve lo guardado.
#[tauri::command]
pub async fn news_history(app: AppHandle, state: State<'_, AppState>) -> Res<Vec<ReleaseNews>> {
    require_user(&state)?;
    let mine: Vec<ReleaseNews> = eclipse::history(&app).await.into_iter().map(|(b, version, news)| ReleaseNews { key: format!("build-{b}"), game: MAIN_GAME.into(), version, news }).collect();
    let old = old_news(&app, &state).await?;
    let mut own = vec![];
    if let Ok(access) = user_access(&app, &state).await {
        for slug in PRIVATE_GAMES {
            let Ok(g) = private_game(&access, slug).await else { continue };
            own.extend(g.historial.into_iter().map(|h| ReleaseNews { key: format!("{slug}-{}", h.version), game: slug.to_string(), version: h.version, news: h.news }));
        }
    }
    Ok(mine.into_iter().chain(own).chain(old).collect())
}
async fn old_news(app: &AppHandle, state: &AppState) -> Res<Vec<ReleaseNews>> {
    let path = base_dir(app)?.join("news.cache.json");
    let mut cached: Vec<ReleaseNews> = read_json(&path).unwrap_or_default();
    for c in cached.iter_mut().filter(|c| c.game.is_empty()) {
        c.game = MAIN_GAME.into(); // guardado por la 1.0.9, cuando solo existía ECLIPSE
    }
    let Ok(rels) = releases(state).await else { return Ok(cached) };
    let http = client()?;
    let found = rels.list.iter().flat_map(|r| r.assets.iter().filter_map(|a| slug_of_catalog(&a.name).map(|s| (s, a))));
    let jobs = found.map(|(game, a)| {
        let key = format!("{}#{}", a.browser_download_url, a.updated_at);
        let hit = cached.iter().find(|c| c.key == key).cloned();
        let req = http.get(&a.browser_download_url).timeout(Duration::from_secs(20));
        async move {
            if hit.is_some() {
                return hit;
            }
            let c: Catalog = req.send().await.ok()?.error_for_status().ok()?.json().await.ok()?;
            Some(ReleaseNews { key, game, version: c.version, news: c.news })
        }
    });
    let got = futures_util::future::join_all(jobs).await;
    let complete = got.iter().all(|g| g.is_some());
    let fresh: Vec<_> = got.into_iter().flatten().collect();
    // Si alguna descarga ha fallado no se pisa lo guardado: se reintenta la próxima vez.
    if complete || fresh.len() >= cached.len() {
        let _ = write_json(&path, &fresh);
        Ok(fresh)
    } else {
        Ok(cached)
    }
}

// ---------- Instalación ----------
#[derive(Serialize, Clone)]
pub struct Progress {
    pub phase: &'static str,
    pub done: u64,
    pub total: u64,
    pub speed: f64,
    pub message: Option<String>,
}
fn emit(app: &AppHandle, phase: &'static str, done: u64, total: u64, speed: f64) {
    let _ = app.emit("progress", Progress { phase, done, total, speed, message: None });
}

#[tauri::command]
pub fn pause_download(state: State<'_, AppState>) {
    state.pause.store(true, Ordering::SeqCst);
}

/// Instala o actualiza. Con `force` reinstala aunque ya esté esa versión (Reparar).
#[tauri::command]
pub async fn install_game(app: AppHandle, state: State<'_, AppState>, game: String, force: bool) -> Res<Installed> {
    require_user(&state)?;
    check_slug(&game)?;
    if state.running.swap(true, Ordering::SeqCst) {
        return Err(AppError::new("BUSY", "Ya hay una operación en curso."));
    }
    state.pause.store(false, Ordering::SeqCst);
    let r = if game == MAIN_GAME {
        match not_playing(&state, &game).and_then(|_| base_dir(&app)) { Ok(base) => eclipse::install(&app, &base, force).await, Err(e) => Err(e) }
    } else {
        run_install(&app, &state, &game, force).await
    };
    state.running.store(false, Ordering::SeqCst);
    r
}

async fn run_install(app: &AppHandle, state: &AppState, slug: &str, force: bool) -> Res<Installed> {
    not_playing(state, slug)?;
    let base = base_dir(app)?;
    let rc = remote(app, slug).await?;
    let cat = rc.catalog;
    if !force {
        if let Some(inst) = installed_ok(&base, slug) {
            if inst.sha256.eq_ignore_ascii_case(&cat.sha256) {
                return Ok(inst);
            }
        }
    }

    let dl_dir = base.join("downloads");
    fs::create_dir_all(&dl_dir).map_err(io_err)?;
    let keep = part_name(slug, &cat.sha256);
    let part = dl_dir.join(&keep);
    // Limpia descargas de versiones anteriores de ESTE juego (las de otros pueden estar en pausa).
    if let Ok(rd) = fs::read_dir(&dl_dir) {
        for e in rd.flatten() {
            if is_stale_part(&e.file_name().to_string_lossy(), slug, &keep) {
                let _ = fs::remove_file(e.path());
            }
        }
    }

    // ---- Descarga con reanudación ----
    let mut attempt = 0;
    loop {
        let before = part_len(&part);
        let got = async {
            if before == cat.size {
                return Ok(());
            }
            // El enlace privado caduca en minutos: en cada intento se pide uno nuevo y se sigue donde iba.
            let url = if is_private(slug) { private_link(&user_access(app, &app.state::<AppState>()).await?, slug, &cat.version).await? } else { rc.pak_url.clone() };
            download_to(&|d, t, s| emit(app, "download", d, t, s), state, &url, cat.size, &part).await
        }
        .await;
        if is_private(slug) && part_len(&part) > before {
            attempt = 0;
        }
        match got {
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

    // ---- Integridad, descifrado e instalación ----
    let (app2, slug2) = (app.clone(), slug.to_string());
    tauri::async_runtime::spawn_blocking(move || {
        emit(&app2, "verify", 0, cat.size, 0.0);
        let mut last = Instant::now();
        let digest = hash_file(&part, |done| {
            if last.elapsed() >= Duration::from_millis(150) {
                last = Instant::now();
                emit(&app2, "verify", done, cat.size, 0.0);
            }
        })?;
        if !digest.eq_ignore_ascii_case(&cat.sha256) {
            let _ = fs::remove_file(&part);
            return Err(AppError::new("HASH_MISMATCH", "El paquete descargado está dañado. Pulsa REINTENTAR."));
        }
        emit(&app2, "decrypt", 0, 1, 0.0);
        let zip = open_pak(fs::read(&part).map_err(io_err)?, &cat.pak)?;
        let inst = install_zip(&base, &slug2, zip, &cat, |a, b| emit(&app2, "install", a, b, 0.0))?;
        let _ = fs::remove_file(&part);
        Ok(inst)
    })
    .await
    .map_err(|_| AppError::new("IO_ERROR", "Error al instalar."))?
    .map_err(|e| e.at("install"))
}

pub fn part_len(p: &Path) -> u64 {
    fs::metadata(p).map(|m| m.len()).unwrap_or(0)
}

pub async fn download_to(on: &(dyn Fn(u64, u64, f64) + Sync), state: &AppState, url: &str, size: u64, part: &Path) -> Res<()> {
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
    on(done, size, 0.0);
    while let Some(chunk) = stream.next().await {
        if state.pause.load(Ordering::SeqCst) {
            file.flush().await.map_err(io_err)?;
            return Err(AppError::new("PAUSED", "Descarga en pausa."));
        }
        let chunk = chunk.map_err(net_err)?;
        file.write_all(&chunk).await.map_err(io_err)?;
        done += chunk.len() as u64;
        win_bytes += chunk.len() as u64;
        // Con límite: se espera hasta que lo recibido en esta ventana quepa en el tope, sin dejar de atender la pausa.
        loop {
            let limit = state.limit_kb.load(Ordering::SeqCst) * 1024;
            if limit == 0 || state.pause.load(Ordering::SeqCst) || win_bytes as f64 <= limit as f64 * win_start.elapsed().as_secs_f64() { break; }
            tokio::time::sleep(Duration::from_millis(40)).await;
        }
        let el = win_start.elapsed().as_secs_f64();
        if el >= 1.0 {
            let inst = win_bytes as f64 / el;
            speed = if speed == 0.0 { inst } else { speed * 0.6 + inst * 0.4 };
            win_start = Instant::now();
            win_bytes = 0;
        }
        if last_emit.elapsed() >= Duration::from_millis(150) {
            last_emit = Instant::now();
            on(done, size, speed);
        }
    }
    file.flush().await.map_err(io_err)?;
    drop(file);
    if done != size {
        return Err(AppError::new("NETWORK", "La descarga se interrumpió."));
    }
    Ok(())
}

pub fn hash_file(path: &Path, mut step: impl FnMut(u64)) -> Res<String> {
    let mut f = fs::File::open(path).map_err(io_err)?;
    let mut h = Sha256::new();
    let mut buf = vec![0u8; 1 << 20];
    let mut done = 0u64;
    loop {
        let n = f.read(&mut buf).map_err(io_err)?;
        if n == 0 {
            return Ok(hex::encode(h.finalize()));
        }
        h.update(&buf[..n]);
        done += n as u64;
        step(done);
    }
}

/// Lista de archivos instalados con su huella: permite detectar archivos dañados después.
#[derive(Serialize, Deserialize)]
pub(super) struct Manifest {
    pub sha256: String,
    pub files: Vec<FileRec>,
}
#[derive(Serialize, Deserialize)]
pub(super) struct FileRec {
    pub path: String,
    pub size: u64,
    pub sha256: String,
}

/// Extrae todo en `dir` y anota la huella de cada archivo. `step` recibe bytes extraídos y totales.
pub(super) fn unzip<R: Read + std::io::Seek>(from: R, dir: &Path, step: impl Fn(u64, u64)) -> Res<Vec<FileRec>> {
    let bad = |_| AppError::new("BAD_ARCHIVE", "El paquete del juego está dañado.");
    let mut zip = zip::ZipArchive::new(from).map_err(bad)?;
    let mut total = 0;
    for i in 0..zip.len() {
        total += zip.by_index(i).map_err(bad)?.size();
    }
    let (mut files, mut done, mut buf) = (Vec::new(), 0u64, vec![0u8; 1 << 20]);
    for i in 0..zip.len() {
        let mut entry = zip.by_index(i).map_err(bad)?;
        let Some(rel) = entry.enclosed_name() else { continue };
        let out = dir.join(&rel);
        if entry.is_dir() {
            fs::create_dir_all(&out).map_err(io_err)?;
            continue;
        }
        if let Some(p) = out.parent() {
            fs::create_dir_all(p).map_err(io_err)?;
        }
        let mut w = fs::File::create(&out).map_err(io_err)?;
        let (mut h, mut size) = (Sha256::new(), 0u64);
        loop {
            let n = entry.read(&mut buf).map_err(io_err)?;
            if n == 0 {
                break;
            }
            w.write_all(&buf[..n]).map_err(io_err)?;
            h.update(&buf[..n]);
            size += n as u64;
            step(done + size, total);
        }
        done += size;
        files.push(FileRec { path: rel.to_string_lossy().replace('\\', "/"), size, sha256: hex::encode(h.finalize()) });
    }
    Ok(files)
}

/// Extrae en una carpeta aparte y solo al final la cambia por la actual.
fn install_zip(base: &Path, slug: &str, zip_bytes: Vec<u8>, cat: &Catalog, step: impl Fn(u64, u64)) -> Res<Installed> {
    let target = game_dir(base, slug);
    let staging = base.join("games").join(format!("{slug}.new"));
    let old = base.join("games").join(format!("{slug}.old"));
    let _ = fs::remove_dir_all(&staging);
    fs::create_dir_all(&staging).map_err(io_err)?;

    let mut files = unzip(std::io::Cursor::new(zip_bytes), &staging, step)?;
    if let Some(root) = flatten_single_root(&staging)? {
        for f in &mut files {
            if let Some(p) = f.path.strip_prefix(&format!("{root}/")) {
                f.path = p.to_string();
            }
        }
    }

    let exe = if !cat.exe.is_empty() && !cat.exe.contains("..") && staging.join(&cat.exe).is_file() {
        cat.exe.clone()
    } else {
        find_exe(&staging).ok_or_else(|| AppError::new("NO_EXE", "No se encontró el ejecutable del juego en el paquete."))?
    };

    let _ = fs::remove_dir_all(&old);
    if target.exists() {
        fs::rename(&target, &old).map_err(|_| AppError::new("IN_USE", "Cierra el juego si está abierto e inténtalo de nuevo."))?;
    }
    if let Err(e) = fs::rename(&staging, &target) {
        let _ = fs::rename(&old, &target); // deja la versión anterior como estaba
        return Err(io_err(e));
    }
    let _ = fs::remove_dir_all(&old);

    let sha = cat.sha256.to_lowercase();
    let _ = write_json(&manifest_file(base, slug), &Manifest { sha256: sha.clone(), files });
    let inst = Installed { version: cat.version.clone(), exe, sha256: sha, installed_at: now(), build: 0 };
    write_json(&install_file(base, slug), &inst)?;
    Ok(inst)
}

/// Los paquetes .pak van cifrados; los .zip de los repositorios privados, no: ya los protegen el permiso y la firma.
fn open_pak(data: Vec<u8>, name: &str) -> Res<Vec<u8>> {
    if name.to_lowercase().ends_with(".zip") { Ok(data) } else { decrypt_pak(&data) }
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

/// Si todo venía dentro de una única carpeta, sube su contenido un nivel y devuelve su nombre.
fn flatten_single_root(dir: &Path) -> Res<Option<String>> {
    let entries: Vec<_> = fs::read_dir(dir).map_err(io_err)?.flatten().collect();
    if entries.len() != 1 || !entries[0].path().is_dir() {
        return Ok(None);
    }
    let name = entries[0].file_name().to_string_lossy().to_string();
    // Se aparta con otro nombre por si dentro hay algo que se llame igual que la carpeta.
    let inner = dir.join(".raiz-tmp");
    fs::rename(entries[0].path(), &inner).map_err(io_err)?;
    for e in fs::read_dir(&inner).map_err(io_err)?.flatten() {
        fs::rename(e.path(), dir.join(e.file_name())).map_err(io_err)?;
    }
    fs::remove_dir(&inner).map_err(io_err)?;
    Ok(Some(name))
}
fn find_exe(dir: &Path) -> Option<String> {
    fs::read_dir(dir).ok()?.flatten().find_map(|e| {
        let n = e.file_name().to_string_lossy().to_string();
        let l = n.to_lowercase();
        (l.ends_with(".exe") && !l.contains("console") && !l.contains("unins")).then_some(n)
    })
}

// ---------- Jugar y tiempo jugado ----------
pub fn not_playing(state: &AppState, slug: &str) -> Res<()> {
    if state.playing.lock().unwrap().iter().any(|g| g == slug) {
        return Err(AppError::new("IN_USE", "El juego está abierto. Ciérralo e inténtalo de nuevo."));
    }
    Ok(())
}

#[derive(Serialize, Deserialize, Default, Clone)]
pub struct PlayRec {
    seconds: u64,
    launches: u64,
    last_played: u64,
}
#[derive(Serialize, Deserialize, Default, Clone)]
struct UserPlay {
    /// true cuando ya se han importado las horas de ECLIPSE anteriores a tener varios juegos.
    #[serde(default)]
    seeded: bool,
    /// Tiempo y partidas que el servidor aún no ha apuntado (por jugar sin conexión, por ejemplo).
    #[serde(default)]
    due_secs: u64,
    #[serde(default)]
    due_plays: u64,
    games: HashMap<String, PlayRec>,
}
static PLAY_LOCK: Mutex<()> = Mutex::new(());
fn edit_play<T>(base: &Path, user: &str, f: impl FnOnce(&mut UserPlay) -> T) -> T {
    let _g = PLAY_LOCK.lock().unwrap();
    let path = base.join("playtime.json");
    let mut all: HashMap<String, UserPlay> = read_json(&path).unwrap_or_default();
    let out = f(all.entry(user.to_string()).or_default());
    let _ = write_json(&path, &all);
    out
}
pub fn rename_play(base: &Path, old: &str, new: &str) {
    let _g = PLAY_LOCK.lock().unwrap();
    let path = base.join("playtime.json");
    let mut all: HashMap<String, UserPlay> = read_json(&path).unwrap_or_default();
    if let Some(v) = all.remove(old) {
        all.insert(new.to_string(), v);
        let _ = write_json(&path, &all);
    }
}

/// Apunta en la cuenta lo jugado que esté pendiente. Si no hay conexión, se queda para la próxima vez.
async fn send_play(app: &AppHandle) {
    static SENDING: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());
    let _one = SENDING.lock().await; // de uno en uno, para no apuntar dos veces lo mismo
    let state = app.state::<AppState>();
    let Some(user) = state.user.lock().unwrap().clone() else { return };
    let Ok(base) = base_dir(app) else { return };
    let (secs, plays) = edit_play(&base, &user, |u| (u.due_secs, u.due_plays));
    if secs + plays == 0 {
        return;
    }
    let Ok(access) = user_access(app, &state).await else { return };
    // Si entretanto ha entrado otra cuenta, no se le apunta a ella.
    if state.user.lock().unwrap().as_ref() != Some(&user) {
        return;
    }
    if supabase_rpc_user(&access, "sumar_partida", serde_json::json!({ "p_secs": secs, "p_veces": plays })).await.is_ok() {
        edit_play(&base, &user, |u| {
            u.due_secs = u.due_secs.saturating_sub(secs);
            u.due_plays = u.due_plays.saturating_sub(plays);
        });
    }
}

/// Horas por juego en este equipo.
#[tauri::command]
pub async fn play_times(app: AppHandle, state: State<'_, AppState>) -> Res<HashMap<String, PlayRec>> {
    let user = state.user.lock().unwrap().clone().ok_or_else(|| AppError::new("NO_SESSION", "Inicia sesión."))?;
    let base = base_dir(&app)?;
    send_play(&app).await;
    if !edit_play(&base, &user, |u| u.seeded) {
        // Hasta ahora solo existía ECLIPSE: el total de la cuenta es suyo.
        if let Ok(s) = get_stats(app.clone(), state).await {
            let n = |k: &str| s.get(k).and_then(|v| v.as_u64()).unwrap_or(0);
            edit_play(&base, &user, |u| {
                let e = u.games.entry(MAIN_GAME.into()).or_default();
                e.seconds = e.seconds.max(n("total_seconds"));
                e.launches = e.launches.max(n("times_played"));
                u.seeded = true;
            });
        }
    }
    Ok(edit_play(&base, &user, |u| u.games.clone()))
}

// ---------- Vínculo con el juego ----------
// El juego (con studio_link.gd) escribe una línea JSON por aviso en un archivo que le indica el launcher.
#[derive(Serialize, Clone, PartialEq, Debug)]
#[serde(tag = "kind", content = "value", rename_all = "lowercase")]
enum LinkEvent {
    Achievement(String),
    Activity(String),
}
/// Lee los avisos completos a partir de `from`; una línea a medio escribir se deja para la próxima vez.
fn read_link(data: &[u8], from: &mut usize) -> Vec<LinkEvent> {
    let Some(new) = data.get(*from..) else { return vec![] };
    let Some(end) = new.iter().rposition(|b| *b == b'\n') else { return vec![] };
    *from += end + 1;
    new[..end]
        .split(|b| *b == b'\n')
        .filter(|l| l.len() <= 600)
        .filter_map(|l| serde_json::from_slice::<serde_json::Value>(l).ok())
        .filter_map(|v| {
            let text = |k: &str| v.get(k).and_then(|x| x.as_str()).map(|x| x.chars().take(60).collect::<String>());
            match v.get("t")?.as_str()? {
                "achievement" => text("id").map(LinkEvent::Achievement),
                "activity" => text("text").map(LinkEvent::Activity),
                _ => None,
            }
        })
        .collect()
}
/// Guarda en la carpeta elegida el script que se añade al proyecto de Godot.
#[tauri::command]
pub fn save_link_script(dir: String) -> Res<String> {
    let path = PathBuf::from(dir).join("studio_link.gd");
    fs::write(&path, include_str!("../../godot/studio_link.gd")).map_err(io_err)?;
    Ok(path.display().to_string())
}

#[tauri::command]
pub fn play_game(app: AppHandle, state: State<'_, AppState>, game: String) -> Res<()> {
    launch(app, &state, game, &[])
}

/// Las mismas letras que `sesion_crear`: sin 0, O, 1, I ni L. Los juegos ignoran un código con otras.
const COOP_LETTERS: &[u8] = b"ABCDEFGHJKMNPQRSTUVWXYZ23456789";
/// Lo que solo recibe el juego al entrar en una partida.
const COOP_VARS: &[&str] = &["STUDIO_COOP", "STUDIO_COOP_CODE", "STUDIO_COOP_MAX", "STUDIO_COOP_IP", "EPIC_PRODUCT_ID", "EPIC_SANDBOX_ID", "EPIC_DEPLOYMENT_ID", "EPIC_CLIENT_ID", "EPIC_CLIENT_SECRET"];
/// Datos de una partida en cooperativo que recibe el juego. El código es el de `sesion_crear`.
fn coop_env(action: &str, code: &str, max: u32, data: &serde_json::Value) -> Res<Vec<(&'static str, String)>> {
    let bad = || AppError::new("BAD_INPUT", "Esa partida no es válida.");
    if !["crear", "unirse"].contains(&action) || code.len() != 6 || !code.bytes().all(|b| COOP_LETTERS.contains(&b)) {
        return Err(bad());
    }
    let mut out = vec![("STUDIO_COOP", action.to_string()), ("STUDIO_COOP_CODE", code.to_string()), ("STUDIO_COOP_MAX", max.clamp(2, 16).to_string())];
    // Un juego puede tener su propia conexión y no usar Epic: entonces no hay datos.
    for (env, key) in [("EPIC_PRODUCT_ID", "product_id"), ("EPIC_SANDBOX_ID", "sandbox_id"), ("EPIC_DEPLOYMENT_ID", "deployment_id"), ("EPIC_CLIENT_ID", "client_id"), ("EPIC_CLIENT_SECRET", "client_secret")] {
        if let Some(v) = data.get(key).and_then(|v| v.as_str()).filter(|v| !v.contains('\0')) {
            out.push((env, v.to_string()));
        }
    }
    Ok(out)
}
/// Dirección de este PC en la red por la que se llegaría a `to`. No envía nada: solo pregunta al sistema qué ruta usaría.
fn local_ip(to: &str) -> Option<Ipv4Addr> {
    let s = std::net::UdpSocket::bind("0.0.0.0:0").ok()?;
    s.connect((to, 9)).ok()?;
    match s.local_addr().ok()?.ip() {
        std::net::IpAddr::V4(ip) => Some(ip),
        _ => None,
    }
}
/// Radmin VPN da a cada PC una dirección 26.x.x.x.
fn is_radmin(ip: &Ipv4Addr) -> bool {
    ip.octets()[0] == 26
}
/// Direcciones por las que se puede entrar en este PC: primero la de Radmin VPN y luego la de casa.
fn my_ips() -> Vec<Ipv4Addr> {
    let mut out: Vec<_> = local_ip("26.0.0.1").filter(is_radmin).into_iter().collect();
    out.extend(local_ip("192.0.2.1").filter(|ip| ip.is_private()));
    out
}
/// La dirección del anfitrión a la que este PC puede llegar.
fn reachable(host: &str, mine: &[Ipv4Addr]) -> Res<Ipv4Addr> {
    let host: Vec<Ipv4Addr> = host.split(',').filter_map(|s| s.parse().ok()).filter(|ip| is_radmin(ip) || ip.is_private()).collect();
    let near = |h: &&Ipv4Addr| !is_radmin(h) && mine.iter().any(|m| m.octets()[..3] == h.octets()[..3]);
    if let Some(ip) = host.iter().find(near) {
        return Ok(*ip); // en la misma casa va mejor sin pasar por la VPN
    }
    match (host.iter().find(|h| is_radmin(h)), mine.iter().any(is_radmin)) {
        (Some(ip), true) => Ok(*ip),
        (Some(_), false) => Err(AppError::new("NO_VPN", "Abre Radmin VPN y entra en la misma red que tu amigo para unirte.")),
        (None, _) if host.is_empty() => Err(AppError::new("NO_ADDR", "La partida todavía se está abriendo. Prueba en unos segundos.")),
        _ => Err(AppError::new("NO_VPN", "Tu amigo no tiene Radmin VPN abierto. Pídele que lo abra y cree la partida otra vez.")),
    }
}
/// Abre el juego directamente dentro de una partida. Dice por dónde se conecta: "epic", "radmin" o "casa".
#[tauri::command]
pub async fn play_coop(app: AppHandle, state: State<'_, AppState>, game: String, action: String, code: String, max: u32) -> Res<&'static str> {
    check_slug(&game)?;
    let access = user_access(&app, &state).await?;
    let data = supabase_rpc_user(&access, "coop_datos_de", serde_json::json!({ "p_game": game })).await?;
    let top = if game == MAIN_GAME { 4 } else { 16 }; // ECLIPSE admite cuatro jugadores
    let mut env = coop_env(&action, &code, max.min(top), &data)?;
    let mut via = "epic";
    if data.is_null() {
        // Sin datos de Epic, el juego se conecta directamente a la dirección del anfitrión.
        let mine = my_ips();
        let ip = if action == "crear" {
            let first = *mine.first().ok_or_else(|| AppError::new("NO_NET", "No hay conexión de red en este PC."))?;
            let all = mine.iter().map(|ip| ip.to_string()).collect::<Vec<_>>().join(",");
            supabase_rpc_user(&access, "sesion_direccion", serde_json::json!({ "p_codigo": code, "p_dir": all })).await?;
            first
        } else {
            let host = supabase_rpc_user(&access, "sesion_direccion", serde_json::json!({ "p_codigo": code })).await?;
            reachable(host.as_str().unwrap_or(""), &mine)?
        };
        via = if is_radmin(&ip) { "radmin" } else { "casa" };
        env.push(("STUDIO_COOP_IP", ip.to_string()));
    }
    launch(app, &state, game, &env)?;
    Ok(via)
}

fn launch(app: AppHandle, state: &State<'_, AppState>, game: String, extra: &[(&'static str, String)]) -> Res<()> {
    require_user(state)?;
    check_slug(&game)?;
    not_playing(state, &game)?;
    let base = base_dir(&app)?;
    let inst = installed_ok(&base, &game).ok_or_else(|| AppError::new("NOT_INSTALLED", "El juego no está instalado."))?;
    if game == MAIN_GAME && eclipse::is_open(&base) {
        return Err(AppError::new("IN_USE", "ECLIPSE ya está abierto."));
    }
    let dir = game_dir(&base, &game);
    let user = state.user.lock().unwrap().clone().unwrap_or_default();
    let link = base.join(format!("{game}.link.jsonl"));
    let _ = fs::write(&link, b"");
    let mut cmd = std::process::Command::new(dir.join(&inst.exe));
    // El juego hereda las variables de Windows: con JUGAR normal no puede colarse ninguna de una partida.
    COOP_VARS.iter().for_each(|v| {
        cmd.env_remove(v);
    });
    let mut child = cmd
        .current_dir(&dir)
        .env("STUDIO_LINK", &link)
        .env("STUDIO_PLAYER", &user)
        .envs(extra.iter().map(|(k, v)| (k, v)))
        .spawn()
        .map_err(|e| AppError::new("LAUNCH_FAILED", format!("No se pudo iniciar el juego: {e}")))?;

    // "Jugando ahora": el juego figura en la lista mientras su proceso esté vivo.
    state.playing.lock().unwrap().push(game.clone());
    let playing = state.playing.clone();
    edit_play(&base, &user, |u| {
        let e = u.games.entry(game.clone()).or_default();
        e.launches += 1;
        e.last_played = now();
        u.due_plays += 1;
    });
    let (l_app, l_game, l_playing) = (app.clone(), game.clone(), playing.clone());
    tauri::async_runtime::spawn(async move {
        let mut pos = 0;
        loop {
            let open = l_playing.lock().unwrap().contains(&l_game);
            for event in read_link(&fs::read(&link).unwrap_or_default(), &mut pos) {
                let _ = l_app.emit("game-link", serde_json::json!({ "game": l_game, "event": event }));
            }
            if !open {
                break; // última lectura ya hecha con el juego cerrado
            }
            tokio::time::sleep(Duration::from_secs(1)).await;
        }
        let _ = fs::remove_file(&link);
    });
    // Estadísticas: cuenta la partida al lanzar y suma el tiempo jugado al cerrar el juego.
    let (copies, main) = (base.clone(), game == MAIN_GAME);
    tauri::async_runtime::spawn(async move {
        let first = app.clone();
        tauri::async_runtime::spawn(async move { send_play(&first).await });
        let (secs, fine) = tauri::async_runtime::spawn_blocking(move || {
            let start = Instant::now();
            let fine = child.wait().is_ok_and(|s| s.success());
            let secs = start.elapsed().as_secs();
            if main { partidas::auto(&copies, "partida"); }
            (secs, fine)
        })
        .await
        .unwrap_or((0, true));
        playing.lock().unwrap().retain(|g| *g != game);
        edit_play(&base, &user, |u| {
            let e = u.games.entry(game.clone()).or_default();
            e.seconds += secs;
            e.last_played = now();
            u.due_secs += secs;
        });
        let _ = app.emit("game-exit", &game);
        if game == MAIN_GAME {
            // Si la versión nueva ni siquiera arranca, se ofrece la anterior; si ya funcionaba, contar qué ha pasado.
            if eclipse::closed(&base, inst.build, fine, secs) {
                let _ = app.emit("eclipse-failed", ());
            } else if !fine {
                let _ = app.emit("eclipse-crash", ());
            }
            if inst.build > 0 {
                informe::ended(&app, inst.build, fine).await;
            }
        }
        send_play(&app).await;
    });
    Ok(())
}
/// Juegos abiertos ahora mismo.
#[tauri::command]
pub fn games_running(state: State<'_, AppState>) -> Vec<String> {
    state.playing.lock().unwrap().clone()
}

#[tauri::command(async)]
pub fn uninstall_game(app: AppHandle, state: State<'_, AppState>, game: String) -> Res<()> {
    require_user(&state)?;
    check_slug(&game)?;
    not_playing(&state, &game)?;
    if state.running.load(Ordering::SeqCst) {
        return Err(AppError::new("BUSY", "Espera a que termine la descarga en curso."));
    }
    let base = base_dir(&app)?;
    if game == MAIN_GAME && eclipse::is_open(&base) {
        return Err(AppError::new("IN_USE", "ECLIPSE está abierto. Ciérralo e inténtalo de nuevo."));
    }
    let dir = game_dir(&base, &game);
    if dir.exists() {
        fs::remove_dir_all(&dir).map_err(io_err)?;
    }
    if game == MAIN_GAME {
        eclipse::uninstall(&base);
    }
    let _ = fs::remove_file(install_file(&base, &game));
    let _ = fs::remove_file(manifest_file(&base, &game));
    Ok(())
}

// ---------- Utilidades ----------
fn dir_size(p: &Path) -> u64 {
    let Ok(rd) = fs::read_dir(p) else { return 0 };
    rd.flatten()
        .map(|e| match e.metadata() {
            Ok(m) if m.is_dir() => dir_size(&e.path()),
            Ok(m) => m.len(),
            Err(_) => 0,
        })
        .sum()
}
/// Espacio que ocupa cada juego instalado.
#[tauri::command(async)]
pub fn disk_usage(app: AppHandle, games: Vec<String>) -> Res<HashMap<String, u64>> {
    games.iter().try_for_each(|g| check_slug(g))?;
    let base = base_dir(&app)?;
    Ok(games.into_iter().filter(|g| installed_ok(&base, g).is_some()).map(|g| { let n = dir_size(&game_dir(&base, &g)) + if g == MAIN_GAME { dir_size(&eclipse::prev_dir(&base)) } else { 0 }; (g, n) }).collect())
}

#[tauri::command]
pub fn open_game_folder(app: AppHandle, game: String) -> Res<()> {
    check_slug(&game)?;
    let base = base_dir(&app)?;
    let dir = game_dir(&base, &game);
    std::process::Command::new("explorer")
        .arg(if dir.is_dir() { dir } else { base })
        .spawn()
        .map_err(|e| AppError::new("OPEN_FAILED", format!("No se pudo abrir la carpeta: {e}")))?;
    Ok(())
}

#[derive(Serialize)]
pub struct VerifyResult {
    pub ok: bool,
    pub message: String,
}
/// Compara cada archivo con la huella guardada al instalar. Devuelve los que faltan o han cambiado.
pub(super) fn damaged_files(dir: &Path, m: &Manifest, mut step: impl FnMut(u64, u64)) -> Vec<String> {
    let total: u64 = m.files.iter().map(|f| f.size).sum();
    let mut before = 0;
    let mut bad = Vec::new();
    for f in &m.files {
        let p = dir.join(&f.path);
        let same = part_len(&p) == f.size && hash_file(&p, |d| step(before + d, total)).is_ok_and(|h| h == f.sha256);
        if !same {
            bad.push(f.path.clone());
        }
        before += f.size;
    }
    bad
}
#[tauri::command(async)]
pub fn verify_game(app: AppHandle, state: State<'_, AppState>, game: String) -> Res<VerifyResult> {
    require_user(&state)?;
    check_slug(&game)?;
    let base = base_dir(&app)?;
    let inst = installed_ok(&base, &game).ok_or_else(|| AppError::new("NOT_INSTALLED", "Falta el ejecutable del juego. Pulsa Reparar."))?;
    if game == MAIN_GAME && inst.build > 0 {
        let mut last = Instant::now();
        return Ok(eclipse::verify(&base, &inst, |d, total| if last.elapsed() >= Duration::from_millis(150) { last = Instant::now(); let _ = app.emit("check", (d, total)); }));
    }
    let manifest: Option<Manifest> = read_json(&manifest_file(&base, &game));
    let Some(m) = manifest.filter(|m| m.sha256 == inst.sha256) else {
        return Ok(VerifyResult { ok: true, message: "El juego está en su sitio. Se instaló con un launcher antiguo: pulsa Reparar una vez para poder revisar archivo por archivo.".into() });
    };
    let mut last = Instant::now();
    let bad = damaged_files(&game_dir(&base, &game), &m, |d, t| {
        if last.elapsed() >= Duration::from_millis(150) {
            last = Instant::now();
            let _ = app.emit("check", (d, t));
        }
    });
    Ok(if bad.is_empty() {
        VerifyResult { ok: true, message: format!("Todo correcto: {} archivos revisados.", m.files.len()) }
    } else {
        VerifyResult { ok: false, message: format!("{} archivo(s) dañados o ausentes. Pulsa Reparar.", bad.len()) }
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tmp(name: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("se-test-{}-{name}", std::process::id()));
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(&d).unwrap();
        d
    }
    fn zip_of(files: &[(&str, &str)]) -> Vec<u8> {
        let mut buf = Vec::new();
        let mut z = zip::ZipWriter::new(std::io::Cursor::new(&mut buf));
        for (n, c) in files {
            z.start_file(*n, zip::write::FileOptions::<()>::default()).unwrap();
            z.write_all(c.as_bytes()).unwrap();
        }
        z.finish().unwrap();
        buf
    }
    fn cat(game: &str, exe: &str) -> Catalog {
        Catalog { game: game.into(), version: "1.0".into(), pak: "x.pak".into(), exe: exe.into(), size: 5, sha256: "ab".repeat(32), sig: String::new(), news: vec![] }
    }

    #[test]
    fn slugs() {
        for ok in ["eclipse", "mi-juego-2"] { assert!(check_slug(ok).is_ok()); }
        for bad in ["", "a", "..", "a/b", "A", "-x", "x-", "a.b", "a@b"] { assert!(check_slug(bad).is_err(), "{bad}"); }
        assert_eq!(slug_of_catalog("catalog.json").as_deref(), Some("eclipse"));
        assert_eq!(slug_of_catalog("catalog-mi-juego.json").as_deref(), Some("mi-juego"));
        assert_eq!(slug_of_catalog("latest.json"), None);
    }

    #[test]
    fn install_verify_and_isolation() {
        let b = tmp("inst");
        let a = install_zip(&b, "eclipse", zip_of(&[("E.exe", "uno"), ("d/x.txt", "dos")]), &cat("", "E.exe"), |_, _| {}).unwrap();
        assert_eq!(a.exe, "E.exe");
        assert!(b.join("games/eclipse/E.exe").is_file() && b.join("eclipse.install.json").is_file());
        // Otro juego, con todo dentro de una carpeta que se llama igual que algo de su interior
        install_zip(&b, "otro", zip_of(&[("otro/Otro.exe", "1"), ("otro/otro/datos.bin", "2")]), &cat("otro", ""), |_, _| {}).unwrap();
        assert!(b.join("games/otro/Otro.exe").is_file() && b.join("games/otro/otro/datos.bin").is_file());
        assert!(installed_ok(&b, "eclipse").is_some());
        let m: Manifest = read_json(&manifest_file(&b, "otro")).unwrap();
        assert!(damaged_files(&game_dir(&b, "otro"), &m, |_, _| {}).is_empty());
        fs::write(b.join("games/otro/otro/datos.bin"), "3").unwrap();
        assert_eq!(damaged_files(&game_dir(&b, "otro"), &m, |_, _| {}), ["otro/datos.bin"]);
        fs::remove_dir_all(b).unwrap();
    }

    #[test]
    fn signatures() {
        // Un catálogo REAL ya publicado de ECLIPSE debe seguir siendo válido.
        let real: Catalog = serde_json::from_str(r#"{"version":"0.111","pak":"eclipse-0.111.pak","exe":"ECLIPSE_0111.exe","size":309991613,"sha256":"20af78de35d5807dff1827cefed56a0ba9d9a8f344b6371f8cdf401b2dfd6639","sig":"4315392916d15bc03ebb5730d8da36d41eb902bfed1c223e6517c9c8aabde908a5793889d755ddd60f0c04cb9c58b633482b275d950c18ae187e7d68afe4900f"}"#).unwrap();
        assert!(verify_catalog(&real, "eclipse", SIGN_KEYS).is_err()); // firmado con la clave retirada
        let k = SigningKey::from_bytes(&[7u8; 32]);
        let pk = hex::encode(k.verifying_key().to_bytes());
        let mut c = cat("otro", "O.exe");
        c.sig = hex::encode(k.sign(&signed_message(&c)).to_bytes());
        assert!(verify_catalog(&c, "otro", &[&pk]).is_ok());
        c.exe = "malo.exe".into();
        assert!(verify_catalog(&c, "otro", &[&pk]).is_err());
        c.exe = "O.exe".into();
        c.game = "eclipse".into();
        assert!(verify_catalog(&c, "eclipse", &[&pk]).is_err());
    }

    #[test]
    fn current_release() {
        let mk = |date: &str, pre: bool, assets: &[&str]| GhRelease {
            prerelease: pre, published_at: Some(date.into()),
            assets: assets.iter().map(|a| GhAsset { name: a.to_string(), updated_at: String::new(), browser_download_url: String::new() }).collect(),
        };
        let list = || vec![
            mk("2026-05", true, &["catalog.json", "catalog-otro.json"]),
            mk("2026-04", false, &["catalog-otro.json"]),
            mk("2026-03", false, &["catalog.json"]),
            mk("2026-02", false, &["catalog.json"]),
        ];
        let r = Releases { at: Instant::now(), list: list() };
        assert_eq!(r.current("otro").unwrap().published_at.as_deref(), Some("2026-04")); // la más nueva que no sea de prueba
        assert!(r.current("nada").is_none());
    }

    #[test]
    fn parts_games_play_and_youtube() {
        let keep = part_name("otro", &"ab".repeat(32));
        assert!(!is_stale_part(&keep, "otro", &keep));
        assert!(is_stale_part("otro@viejo.part", "otro", &keep));
        assert!(!is_stale_part("otro@viejo.part", "eclipse", "x.part"));
        assert!(is_stale_part("viejo.part", "eclipse", "x.part"));
        let g = |s: &str| serde_json::json!({ "slug": s });
        let out = merge_games(vec![g("nuevo"), g("../malo")], &[g("retirado"), g("borrado")], |s| s == "retirado");
        assert_eq!(out.iter().map(slug_in).collect::<Vec<_>>(), ["eclipse", "nuevo", "retirado"]);
        let b = tmp("play");
        edit_play(&b, "ana", |u| u.games.entry("otro".into()).or_default().seconds += 60);
        rename_play(&b, "ana", "eva");
        assert_eq!(edit_play(&b, "eva", |u| u.games["otro"].seconds), 60);
        fs::remove_dir_all(b).unwrap();
        for u in ["https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=1", "https://youtu.be/dQw4w9WgXcQ?si=x", "https://www.youtube.com/shorts/dQw4w9WgXcQ"] {
            assert_eq!(youtube_id(u).as_deref(), Some("dQw4w9WgXcQ"));
        }
        assert_eq!(youtube_id("https://malo.com/watch?v=dQw4w9WgXcQ"), None);
    }

    #[test]
    fn link_events() {
        let mut pos = 0;
        let mut d = b"{\"t\":\"achievement\",\"id\":\"hidra\"}\nbasura\n{\"t\":\"activity\",\"te".to_vec();
        assert_eq!(read_link(&d, &mut pos), vec![LinkEvent::Achievement("hidra".into())]);
        assert!(read_link(&d, &mut pos).is_empty());
        d.extend_from_slice("xt\":\"En El Bastión\"}\n".as_bytes());
        assert_eq!(read_link(&d, &mut pos), vec![LinkEvent::Activity("En El Bastión".into())]);
        assert!(read_link(b"", &mut pos).is_empty());
    }

    /// Ficha firmada de verdad por publicar/baja-la-voz/firmar.mjs, si la prueba la recibe.
    #[test]
    fn juego_privado() {
        let b = tmp("privado");
        let none = PrivateGame { catalogo: None, canal: String::new(), publicada: None, historial: vec![] };
        assert_eq!(private_catalog(none, "bajalavoz", SIGN_KEYS).err().unwrap().code, "NO_BUILD");
        let with = |c: Catalog| PrivateGame { catalogo: Some(c), canal: "estable".into(), publicada: None, historial: vec![] };
        assert_eq!(private_catalog(with(cat("bajalavoz", "BajaLaVoz.exe")), "bajalavoz", SIGN_KEYS).err().unwrap().code, "BAD_SIGNATURE");
        // Carpeta entera: el .exe, los .dll y las licencias
        let mut c = cat("bajalavoz", "BajaLaVoz.exe");
        c.pak = "BajaLaVoz_v3.5.zip".into();
        let z = zip_of(&[("BajaLaVoz.exe", "uno"), ("LICENCIA-A.txt", "a"), ("LICENCIA-B.txt", "b")]);
        let i = install_zip(&b, "bajalavoz", open_pak(z, &c.pak).unwrap(), &c, |_, _| {}).unwrap();
        assert_eq!(i.exe, "BajaLaVoz.exe");
        c.version = "3.6".into();
        let z = zip_of(&[("BajaLaVoz.exe", "dos"), ("libeosg.dll", "x"), ("x64/xaudio.dll", "y"), ("LICENCIA-A.txt", "a"), ("LICENCIA-B.txt", "b")]);
        install_zip(&b, "bajalavoz", open_pak(z, &c.pak).unwrap(), &c, |_, _| {}).unwrap();
        let d = game_dir(&b, "bajalavoz");
        assert!(["libeosg.dll", "x64/xaudio.dll", "LICENCIA-A.txt", "LICENCIA-B.txt"].iter().all(|f| d.join(f).is_file()));
        assert_eq!(fs::read(d.join("BajaLaVoz.exe")).unwrap(), b"dos");
        assert_eq!(installed_ok(&b, "bajalavoz").unwrap().version, "3.6");
        // Un .pak sin cifrar no cuela
        assert!(open_pak(zip_of(&[("a", "b")]), "x.pak").is_err());
        if let Ok(dir) = std::env::var("PRUEBA_FIRMA") {
            let dir = PathBuf::from(dir);
            let c: Catalog = read_json(&dir.join("catalog-bajalavoz.json")).unwrap();
            let rc = private_catalog(with(c.clone()), "bajalavoz", SIGN_KEYS).unwrap();
            assert_eq!(hash_file(&dir.join(&c.pak), |_| {}).unwrap(), rc.catalog.sha256);
            assert!(private_catalog(with(Catalog { version: "9.9".into(), ..c.clone() }), "bajalavoz", SIGN_KEYS).is_err());
            assert!(private_catalog(with(c), "otro", SIGN_KEYS).is_err());
            fs::write(dir.join("ok"), "1").unwrap();
        }
        fs::remove_dir_all(b).unwrap();
    }
    #[test]
    fn coop_codes() {
        let none = serde_json::Value::Null;
        for c in ["K7QX20", "K7QX2O", "K7QX21", "K7QX2I", "K7QX2L", "k7qx2m", "K7QX2", "K7QX2MM"] {
            assert!(coop_env("crear", c, 4, &none).is_err(), "{c}");
        }
        let all = serde_json::json!({ "product_id": "a", "sandbox_id": "b", "deployment_id": "c", "client_id": "d", "client_secret": "e" });
        let e = coop_env("crear", "K7QX2M", 4, &all).unwrap();
        assert!(e.len() == 8 && e.iter().all(|(k, _)| COOP_VARS.contains(k))); // nada se queda sin limpiar al jugar normal
    }
    #[test]
    fn coop_address() {
        let ip = |l: &[&str]| l.iter().map(|s| s.parse().unwrap()).collect::<Vec<Ipv4Addr>>();
        let ok = |h: &str, m: &[&str]| reachable(h, &ip(m)).map(|i| i.to_string()).map_err(|e| e.code);
        assert_eq!(ok("26.1.2.3,192.168.1.5", &["26.9.9.9", "192.168.0.7"]).unwrap(), "26.1.2.3");
        assert_eq!(ok("26.1.2.3,192.168.1.5", &["192.168.1.7"]).unwrap(), "192.168.1.5");
        assert!(ok("26.1.2.3", &["192.168.1.7"]).is_err());
        assert!(ok("192.168.1.5", &["26.9.9.9", "192.168.0.7"]).is_err());
        for bad in ["", "8.8.8.8", "a.b", "26.1.2.3 -x"] {
            assert!(ok(bad, &["26.9.9.9"]).is_err());
        }
    }
    #[test]
    fn coop_env_only_valid() {
        let d = serde_json::json!({"product_id": "abc", "client_secret": "x\u{0}y", "otra": "z"});
        let e = coop_env("unirse", "K7QX2M", 4, &d).unwrap();
        assert_eq!(e, vec![("STUDIO_COOP", "unirse".into()), ("STUDIO_COOP_CODE", "K7QX2M".into()), ("STUDIO_COOP_MAX", "4".into()), ("EPIC_PRODUCT_ID", "abc".to_string())]);
        assert_eq!(coop_env("crear", "AAAAAA", 0, &serde_json::Value::Null).unwrap()[2].1, "2");
        for (a, c) in [("borrar", "K7QX2M"), ("crear", "K7QX2"), ("crear", "k7qx2m"), ("crear", "K7Q 2M")] {
            assert!(coop_env(a, c, 4, &d).is_err());
        }
    }
}

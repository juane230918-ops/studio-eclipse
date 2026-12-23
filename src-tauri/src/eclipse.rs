// Actualizaciones de ECLIPSE. Las versiones están en Supabase (tabla `versiones`) y el .exe, en un
// repositorio privado de GitHub al que solo se llega con un enlace temporal que da el servidor.
// Todo ocurre dentro de la carpeta del launcher: las partidas (%APPDATA%\Godot\…) no se tocan nunca.
use super::games::{damaged_files, download_to, game_dir, hash_file, unzip, installed_ok, install_file, part_len, Catalog, CatalogView, Installed, Manifest, NewsItem, MAIN_GAME, VerifyResult};
use super::*;

const EXE: &str = "ECLIPSE.exe";
/// Datos de la versión, dentro de su propia carpeta: al cambiar de carpeta cambian a la vez.
pub const MARK: &str = ".studio.json";
/// Huella de cada archivo de una versión que llega como carpeta. Va con ella, como la ficha.
const FILES: &str = ".studio.files.json";

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Version {
    pub build: u32,
    pub version: String,
    pub archivo: String,
    pub tamano: u64,
    pub sha256: String,
    #[serde(default)]
    pub notas: String,
    pub canal: String,
    pub firma: String,
    #[serde(default)]
    pub creada: String,
}
impl Version {
    /// ¿Es una carpeta comprimida (.exe y .dll) o un solo .exe?
    fn folder(&self) -> bool {
        self.archivo.ends_with(".zip")
    }
    /// Las carpetas se firman como v2: un launcher que no sabe abrirlas las rechaza en vez de instalarlas mal.
    fn message(&self) -> Vec<u8> {
        let v = if self.folder() { 2 } else { 1 };
        format!("ECLIPSE-BUILD-v{v}|{}|{}|{}|{}|{}", self.build, self.version, self.archivo, self.tamano, self.sha256).into_bytes()
    }
    /// La ficha llega de Internet: solo vale si la firmó el estudio.
    fn check(self, keys: &[&str]) -> Res<Self> {
        let ok = self.sha256.len() == 64 && self.tamano > 0 && signed_by(keys, &self.message(), &self.firma);
        if ok { Ok(self) } else { Err(AppError::new("BAD_SIGNATURE", "Esta versión no está firmada por STUDIO ECLIPSE. Por seguridad, no se instalará.")) }
    }
    fn news(&self) -> Vec<NewsItem> {
        if self.notas.trim().is_empty() { return vec![]; }
        vec![NewsItem { date: String::new(), title: format!("ECLIPSE v{}", self.version), body: self.notas.clone() }]
    }
}

#[derive(Serialize, Deserialize, Clone)]
#[serde(default)]
pub struct Settings {
    pub auto: bool,
    pub canal: String,
    /// Build que se dejó atrás al volver a la versión anterior: no se instala solo otra vez.
    pub skip: u32,
    /// Último build que llegó a arrancar bien en este equipo.
    pub good: u32,
}
impl Default for Settings {
    fn default() -> Self { Self { auto: true, canal: "estable".into(), skip: 0, good: 0 } }
}
fn settings(base: &Path) -> Settings { read_json(&base.join("eclipse.settings.json")).unwrap_or_default() }
fn save(base: &Path, s: &Settings) -> Res<()> { write_json(&base.join("eclipse.settings.json"), s) }

// ---------- Carpetas ----------
fn side(base: &Path, what: &str) -> PathBuf { base.join("games").join(format!("{MAIN_GAME}.{what}")) }
pub fn prev_dir(base: &Path) -> PathBuf { side(base, "prev") }
fn previous(base: &Path) -> Option<Installed> {
    let i: Installed = read_json(&prev_dir(base).join(MARK))?;
    prev_dir(base).join(&i.exe).is_file().then_some(i)
}
/// Si el equipo se apagó justo durante el cambio de carpetas, se recupera lo que hubiera.
pub fn recover(base: &Path) {
    let cur = game_dir(base, MAIN_GAME);
    let tmp = side(base, "swap");
    if !cur.exists() {
        let from = if tmp.exists() { tmp } else { prev_dir(base) };
        let _ = fs::rename(from, &cur).map(|_| sync_record(base));
    } else if tmp.exists() && !prev_dir(base).exists() {
        let _ = fs::rename(&tmp, prev_dir(base));
    }
}
fn sync_record(base: &Path) {
    if let Some(i) = read_json::<Installed>(&game_dir(base, MAIN_GAME).join(MARK)) {
        let _ = write_json(&install_file(base, MAIN_GAME), &i);
    }
}
fn in_use() -> AppError { AppError::new("IN_USE", "ECLIPSE está abierto. Ciérralo e inténtalo de nuevo.") }
/// ¿Está abierto el ECLIPSE instalado, lo haya abierto quien lo haya abierto? El sistema no deja
/// escribir en un programa en marcha; se pregunta sin llegar a cambiar nada.
pub fn is_open(base: &Path) -> bool {
    let Some(i) = installed_ok(base, MAIN_GAME) else { return false };
    let busy = if cfg!(windows) { 32 } else { 26 };
    fs::OpenOptions::new().write(true).open(game_dir(base, MAIN_GAME).join(&i.exe)).is_err_and(|e| e.raw_os_error() == Some(busy))
}
fn not_open(base: &Path) -> Res<()> { if is_open(base) { Err(in_use()) } else { Ok(()) } }

// ---------- Servidor ----------
/// Distingue "no tienes Internet" de "el servidor está en pausa o caído".
pub(super) async fn explain(e: AppError) -> AppError {
    if e.code != "NETWORK" { return e; }
    let up = match client() {
        Ok(c) => c.head("https://github.com").timeout(Duration::from_secs(8)).send().await.is_ok(),
        Err(_) => false,
    };
    if up { server_down() } else { e }
}
fn server_down() -> AppError {
    AppError::new("SERVER_DOWN", "El servidor de STUDIO ECLIPSE no responde: puede estar en pausa. Puedes jugar a la versión instalada; las descargas volverán cuando se reactive.")
}
pub(super) async fn answer(resp: reqwest::Response) -> Res<serde_json::Value> {
    let status = resp.status().as_u16();
    let v: serde_json::Value = resp.json().await.unwrap_or_default();
    if (200..300).contains(&status) { return Ok(v); }
    let why = v.get("error").or_else(|| v.get("message")).and_then(|m| m.as_str()).map(String::from);
    Err(match (status, why) {
        (401, _) => AppError::new("NEED_LOGIN", "Tu sesión ha caducado. Vuelve a iniciar sesión."),
        (540, _) | (520..=530, _) | (500..=599, None) => server_down(),
        (_, Some(w)) => AppError::new("SERVER", w),
        _ => AppError::new("SERVER", "El servidor no pudo atender la petición."),
    })
}
pub(super) fn with_login(r: reqwest::RequestBuilder, access: &str) -> reqwest::RequestBuilder {
    r.header("apikey", SUPABASE_KEY).header(reqwest::header::AUTHORIZATION, format!("Bearer {access}")).timeout(Duration::from_secs(30))
}
pub(super) fn api(path: &str) -> String { format!("{}/{path}", SUPABASE_URL.trim_end_matches('/')) }
/// Versiones que esta cuenta puede ver, de la más nueva a la más antigua. El permiso lo decide la base de datos.
async fn versions(access: &str, canal: &str, extra: &str) -> Res<Vec<Version>> {
    // Quien prueba recibe también las estables si son más nuevas.
    let which = if canal == "pruebas" { "in.(pruebas,estable)" } else { "eq.estable" };
    let url = api(&format!("rest/v1/versiones?select=build,version,archivo,tamano,sha256,notas,canal,firma,creada&activa=is.true&canal={which}&order=build.desc{extra}"));
    let v = answer(with_login(client()?.get(url), access).send().await.map_err(net_err)?).await?;
    serde_json::from_value(v).map_err(|_| AppError::new("BAD_RESPONSE", "La ficha de la versión no es válida."))
}
async fn latest(access: &str, canal: &str, build: Option<u32>) -> Res<Version> {
    let extra = build.map_or("&limit=1".into(), |b| format!("&limit=1&build=eq.{b}"));
    versions(access, canal, &extra).await?.into_iter().next()
        .ok_or_else(|| AppError::new("NO_BUILD", "Todavía no hay ninguna versión publicada."))?
        .check(SIGN_KEYS)
}
async fn link(access: &str, build: u32) -> Res<String> {
    let r = with_login(client()?.post(api("functions/v1/eclipse/descarga")), access).json(&serde_json::json!({ "build": build }));
    let v = answer(r.send().await.map_err(net_err)?).await?;
    v.get("url").and_then(|u| u.as_str()).map(String::from).ok_or_else(|| AppError::new("BAD_RESPONSE", "El servidor no dio un enlace válido."))
}
/// Envía el feedback al servidor, que comprueba la sesión y lo pasa a Discord.
pub async fn feedback(access: &str, form: reqwest::multipart::Form) -> Res<()> {
    let r = with_login(client()?.post(api("functions/v1/eclipse/feedback")), access).multipart(form).timeout(Duration::from_secs(60));
    match r.send().await.map_err(net_err) {
        Ok(resp) => answer(resp).await.map(|_| ()),
        Err(e) => Err(explain(e).await),
    }
}

// ---------- Estado ----------
fn cache(base: &Path) -> PathBuf { base.join("eclipse.version.json") }
fn view(base: &Path, v: Option<Version>, error: Option<AppError>, online: bool) -> CatalogView {
    let installed = installed_ok(base, MAIN_GAME);
    let s = settings(base);
    // Lo guardado por un launcher anterior sirve de texto mientras no haya otra cosa.
    let old: Option<Catalog> = if v.is_none() { read_json(&games::cache_file(base, MAIN_GAME)) } else { None };
    CatalogView {
        game: MAIN_GAME.into(),
        update_available: online && installed.as_ref().zip(v.as_ref()).is_some_and(|(i, v)| v.build > i.build && v.build != s.skip),
        version: v.as_ref().map(|v| v.version.clone()).or_else(|| installed.as_ref().map(|i| i.version.clone())).unwrap_or_default(),
        size: v.as_ref().map_or(0, |v| v.tamano),
        news: v.as_ref().map(|v| v.news()).or(old.map(|c| c.news)).unwrap_or_default(),
        released: v.as_ref().filter(|v| !v.creada.is_empty()).map(|v| v.creada.clone()),
        build: v.as_ref().map_or(0, |v| v.build),
        channel: v.as_ref().map(|v| v.canal.clone()).unwrap_or_default(),
        previous: previous(base).map(|p| p.version),
        installed,
        error,
    }
}
pub fn cached_view(base: &Path, error: Option<AppError>) -> CatalogView { view(base, read_json(&cache(base)), error, false) }
pub async fn online_view(app: &AppHandle, base: &Path) -> CatalogView {
    let state = app.state::<AppState>();
    let got = async { latest(&user_access(app, &state).await?, &settings(base).canal, None).await }.await;
    match got {
        Ok(v) => {
            let _ = write_json(&cache(base), &v);
            view(base, Some(v), None, true)
        }
        Err(e) => cached_view(base, Some(explain(e).await)),
    }
}
/// Novedades de todas las versiones que esta cuenta puede ver: (build, versión, noticias).
pub async fn history(app: &AppHandle) -> Vec<(u32, String, Vec<NewsItem>)> {
    let state = app.state::<AppState>();
    let Ok(access) = user_access(app, &state).await else { return vec![] };
    let canal = base_dir(app).map(|b| settings(&b).canal).unwrap_or_default();
    versions(&access, &canal, "&limit=50").await.unwrap_or_default().into_iter().map(|v| (v.build, v.version.clone(), v.news())).collect()
}

// ---------- Instalar ----------
type Step<'a> = &'a (dyn Fn(&'static str, u64, u64, f64, Option<String>) + Sync);

pub async fn install(app: &AppHandle, base: &Path, force: bool) -> Res<Installed> {
    let state = app.state::<AppState>();
    recover(base);
    not_open(base)?;
    let access = match user_access(app, &state).await { Ok(a) => a, Err(e) => return Err(explain(e).await) };
    let s = settings(base);
    let now_in = installed_ok(base, MAIN_GAME);
    // Reparar repone la versión que ya se tenía; si ya no está disponible, la última.
    let same = match now_in.as_ref().filter(|i| force && i.build > 0) {
        Some(i) => latest(&access, &s.canal, Some(i.build)).await.ok(),
        None => None,
    };
    let v = match same {
        Some(v) => v,
        None => match latest(&access, &s.canal, None).await { Ok(v) => v, Err(e) => return Err(explain(e).await) },
    };
    if let Some(i) = now_in {
        if !force && v.build <= i.build { return Ok(i); }
    }
    let step: Step = &|phase, done, total, speed, message| { let _ = app.emit("progress", games::Progress { phase, done, total, speed, message }); };
    let fresh = || async { user_access(app, &state).await };
    let part = download(base, &state, &v, &fresh, step).await?;
    let (b, a2) = (base.to_path_buf(), app.clone());
    tauri::async_runtime::spawn_blocking(move || {
        partidas::auto(&b, "version");
        place(&b, &part, &v, force, &|phase, done, total| { let _ = a2.emit("progress", games::Progress { phase, done, total, speed: 0.0, message: None }); })
    })
    .await
    .map_err(|_| AppError::new("IO_ERROR", "Error al instalar."))?
    .map_err(|e| e.at("install"))
}

/// Descarga a un archivo temporal. En cada corte pide un enlace nuevo y sigue donde iba.
async fn download<F, Fut>(base: &Path, state: &AppState, v: &Version, access: &F, step: Step<'_>) -> Res<PathBuf>
where F: Fn() -> Fut, Fut: std::future::Future<Output = Res<String>> {
    let dir = base.join("downloads");
    fs::create_dir_all(&dir).map_err(io_err)?;
    let keep = games::part_name(MAIN_GAME, &v.sha256);
    let part = dir.join(&keep);
    for e in fs::read_dir(&dir).map_err(io_err)?.flatten() {
        if games::is_stale_part(&e.file_name().to_string_lossy(), MAIN_GAME, &keep) { let _ = fs::remove_file(e.path()); }
    }
    let mut attempt = 0;
    loop {
        let before = part_len(&part);
        let r = async {
            if before == v.tamano { return Ok(()); }
            let url = link(&access().await?, v.build).await?;
            download_to(&|d, t, s| step("download", d, t, s, None), state, &url, v.tamano, &part).await
        }.await;
        let e = match r { Ok(()) => return Ok(part), Err(e) => e };
        // Enlace caducado o conexión cortada: se reintenta. Lo demás (disco, permisos, pausa) no.
        if !matches!(e.code.as_str(), "NETWORK" | "DOWNLOAD_FAILED" | "SERVER_DOWN") { return Err(e); }
        if part_len(&part) > before { attempt = 0; }
        attempt += 1;
        if attempt > MAX_RETRIES { return Err(explain(e).await); }
        step("download", part_len(&part), v.tamano, 0.0, Some(format!("Reconectando ({attempt}/{MAX_RETRIES})…")));
        tokio::time::sleep(Duration::from_millis(if cfg!(test) { 50 } else { 2000 * attempt as u64 })).await;
        if state.pause.load(Ordering::SeqCst) { return Err(AppError::new("PAUSED", "Descarga en pausa.")); }
    }
}

/// Comprueba el archivo y lo pone en su sitio. La versión que había pasa a ser "la anterior",
/// salvo al reparar: una copia dañada no debe ocupar el lugar de la buena.
fn place(base: &Path, part: &Path, v: &Version, damaged: bool, step: &dyn Fn(&'static str, u64, u64)) -> Res<Installed> {
    step("verify", 0, v.tamano);
    let mut last = Instant::now();
    let digest = hash_file(part, |done| if last.elapsed() >= Duration::from_millis(150) { last = Instant::now(); step("verify", done, v.tamano); })?;
    if part_len(part) != v.tamano || !digest.eq_ignore_ascii_case(&v.sha256) {
        let _ = fs::remove_file(part);
        return Err(AppError::new("HASH_MISMATCH", "La descarga está dañada y se ha borrado. Tu juego sigue como estaba. Pulsa REINTENTAR."));
    }
    step("install", 0, 1);
    let (cur, new, prev, tmp) = (game_dir(base, MAIN_GAME), side(base, "new"), prev_dir(base), side(base, "swap"));
    let _ = fs::remove_dir_all(&new);
    fs::create_dir_all(&new).map_err(io_err)?;
    let folder = v.folder();
    // Si algo falla, la descarga ya comprobada se conserva para no repetirla.
    let keep = || if folder { let _ = fs::remove_dir_all(&new); } else { let _ = fs::rename(new.join(EXE), part); };
    if folder {
        let last = std::cell::Cell::new(Instant::now());
        let show = |d, t| if last.get().elapsed() >= Duration::from_millis(150) { last.set(Instant::now()); step("install", d, t); };
        let files = unzip(fs::File::open(part).map_err(io_err)?, &new, show).inspect_err(|_| keep())?;
        if !new.join(EXE).is_file() {
            keep();
            return Err(AppError::new("NO_EXE", "No se encontró el ejecutable del juego en el paquete."));
        }
        write_json(&new.join(FILES), &Manifest { sha256: v.sha256.to_lowercase(), files })?;
    } else {
        fs::rename(part, new.join(EXE)).map_err(io_err)?;
    }
    let inst = Installed { version: v.version.clone(), exe: EXE.into(), sha256: v.sha256.to_lowercase(), installed_at: now(), build: v.build };
    write_json(&new.join(MARK), &inst)?;
    not_open(base).inspect_err(|_| keep())?;
    let old = installed_ok(base, MAIN_GAME);
    if cur.exists() {
        if let Some(o) = &old { write_json(&cur.join(MARK), o)?; } // las instaladas por un launcher antiguo no lo llevan
        let _ = fs::remove_dir_all(&tmp);
        fs::rename(&cur, &tmp).map_err(|_| { keep(); in_use() })?;
    }
    if let Err(e) = fs::rename(&new, &cur) {
        let _ = fs::rename(&tmp, &cur);
        return Err(io_err(e));
    }
    if folder { let _ = fs::remove_file(part); }
    if tmp.exists() {
        if damaged || old.is_none() {
            let _ = fs::remove_dir_all(&tmp);
        } else {
            let _ = fs::remove_dir_all(&prev);
            let _ = fs::rename(&tmp, &prev);
        }
    }
    sync_record(base);
    step("install", 1, 1);
    Ok(inst)
}

/// Cambia la versión instalada por la anterior (y al revés, si se repite).
fn swap(base: &Path) -> Res<Installed> {
    recover(base);
    not_open(base)?;
    let back = previous(base).ok_or_else(|| AppError::new("NO_PREVIOUS", "No hay una versión anterior guardada."))?;
    let (cur, prev, tmp) = (game_dir(base, MAIN_GAME), prev_dir(base), side(base, "swap"));
    let left = installed_ok(base, MAIN_GAME);
    if let Some(l) = &left { write_json(&cur.join(MARK), l)?; }
    let _ = fs::remove_dir_all(&tmp);
    if cur.exists() { fs::rename(&cur, &tmp).map_err(|_| in_use())?; }
    if let Err(e) = fs::rename(&prev, &cur) {
        let _ = fs::rename(&tmp, &cur);
        return Err(io_err(e));
    }
    if tmp.exists() { let _ = fs::rename(&tmp, &prev); }
    sync_record(base);
    let mut s = settings(base);
    s.skip = left.map_or(0, |l| l.build);
    save(base, &s)?;
    Ok(back)
}

/// Comprueba lo instalado: el .exe o, si vino como carpeta, todos sus archivos. `step` recibe bytes revisados y totales.
pub fn verify(base: &Path, inst: &Installed, mut step: impl FnMut(u64, u64)) -> VerifyResult {
    let dir = game_dir(base, MAIN_GAME);
    let ok = match read_json::<Manifest>(&dir.join(FILES)) {
        Some(m) => m.sha256 == inst.sha256 && damaged_files(&dir, &m, step).is_empty(),
        None => {
            let exe = dir.join(&inst.exe);
            let total = part_len(&exe);
            hash_file(&exe, |d| step(d, total)).is_ok_and(|h| h.eq_ignore_ascii_case(&inst.sha256))
        }
    };
    VerifyResult { ok, message: if ok { "Todo correcto: ECLIPSE está intacto.".into() } else { "ECLIPSE está dañado.".into() } }
}
pub fn uninstall(base: &Path) {
    for d in ["prev", "new", "swap"] { let _ = fs::remove_dir_all(side(base, d)); }
}
/// Al cerrarse el juego: ¿arrancó bien? Devuelve true si conviene ofrecer la versión anterior.
pub fn closed(base: &Path, build: u32, ok: bool, secs: u64) -> bool {
    let mut s = settings(base);
    if ok || secs >= 30 {
        if s.good != build { s.good = build; let _ = save(base, &s); }
        return false;
    }
    build > 0 && s.good != build && previous(base).is_some()
}

// ---------- Comandos ----------
#[tauri::command]
pub fn eclipse_settings(app: AppHandle) -> Res<Settings> { Ok(settings(&base_dir(&app)?)) }
#[tauri::command]
pub fn eclipse_settings_save(app: AppHandle, auto: bool, canal: String) -> Res<()> {
    let base = base_dir(&app)?;
    let mut s = settings(&base);
    s.auto = auto;
    s.canal = if canal == "pruebas" { canal } else { "estable".into() };
    save(&base, &s)
}
#[tauri::command(async)]
pub fn eclipse_open(app: AppHandle) -> Res<bool> { Ok(is_open(&base_dir(&app)?)) }
#[tauri::command(async)]
pub fn eclipse_rollback(app: AppHandle, state: State<'_, AppState>) -> Res<Installed> {
    require_user(&state)?;
    games::not_playing(&state, MAIN_GAME)?;
    if state.running.swap(true, Ordering::SeqCst) { return Err(AppError::new("BUSY", "Ya hay una operación en curso.")); }
    let r = base_dir(&app).and_then(|b| { partidas::auto(&b, "version"); swap(&b) });
    state.running.store(false, Ordering::SeqCst);
    r
}
/// Lista de versiones para el owner, y cambio de canal o de estado. El permiso lo comprueba el servidor.
#[tauri::command]
pub async fn eclipse_versions(app: AppHandle, state: State<'_, AppState>) -> Res<serde_json::Value> {
    let a = user_access(&app, &state).await?;
    supabase_rpc_user(&a, "versiones_admin", serde_json::json!({})).await
}
#[tauri::command]
pub async fn eclipse_version_set(app: AppHandle, state: State<'_, AppState>, build: u32, canal: String, activa: bool) -> Res<()> {
    let a = user_access(&app, &state).await?;
    supabase_rpc_user(&a, "version_cambiar", serde_json::json!({ "p_build": build, "p_canal": canal, "p_activa": activa })).await.map(|_| ())
}

#[cfg(test)]
#[path = "eclipse_tests.rs"]
mod tests;

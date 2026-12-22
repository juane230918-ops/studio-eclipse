// Datos que acompañan a un mensaje al estudio: versión del juego, sistema y, si la persona quiere,
// el final del registro del juego. Nada de esto se envía solo: siempre lo manda alguien pulsando Enviar.
use super::*;

const LOG_TAIL: u64 = 48 * 1024;

/// «Windows 11 23H2 (22631.4602)». Se pregunta una vez.
pub fn system() -> &'static str {
    static NAME: std::sync::OnceLock<String> = std::sync::OnceLock::new();
    NAME.get_or_init(|| {
        let mut c = std::process::Command::new("reg");
        c.args(["query", r"HKLM\SOFTWARE\Microsoft\Windows NT\CurrentVersion"]);
        #[cfg(windows)]
        std::os::windows::process::CommandExt::creation_flags(&mut c, 0x0800_0000); // sin ventana negra
        c.output().ok().and_then(|o| windows_name(&String::from_utf8_lossy(&o.stdout))).unwrap_or_else(|| if cfg!(windows) { "Windows".into() } else { std::env::consts::OS.into() })
    })
}
fn windows_name(reg: &str) -> Option<String> {
    let get = |k: &str| reg.lines().find_map(|l| { let mut w = l.split_whitespace(); (w.next() == Some(k)).then(|| w.nth(1).map(String::from)).flatten() });
    let build: u32 = get("CurrentBuildNumber")?.parse().ok()?;
    let name = if build >= 22000 { "11" } else if build >= 10240 { "10" } else { "(antiguo)" }; // el registro dice «10» también en Windows 11
    let edition = get("DisplayVersion").map(|v| format!(" {v}")).unwrap_or_default();
    let patch = get("UBR").and_then(|u| u32::from_str_radix(u.trim_start_matches("0x"), 16).ok()).map(|u| format!(".{u}")).unwrap_or_default();
    Some(format!("Windows {name}{edition} ({build}{patch})"))
}

/// Final del registro de ECLIPSE, sin el nombre de la carpeta personal.
fn game_log() -> Option<String> {
    let dir = partidas::saves()?;
    let text = tail(&dir.join("logs").join("godot.log"))?;
    let home = std::env::var("USERPROFILE").unwrap_or_default();
    Some(scrub(&text, &home))
}
fn tail(p: &Path) -> Option<String> {
    use std::io::{Seek, SeekFrom};
    let mut f = fs::File::open(p).ok()?;
    let len = f.metadata().ok()?.len();
    if len == 0 { return None; }
    f.seek(SeekFrom::Start(len.saturating_sub(LOG_TAIL))).ok()?;
    let mut b = vec![];
    f.take(LOG_TAIL).read_to_end(&mut b).ok()?;
    Some(String::from_utf8_lossy(&b).into_owned())
}
fn scrub(text: &str, home: &str) -> String {
    let name = home.rsplit(['\\', '/']).next().unwrap_or("");
    if name.is_empty() { return text.into(); }
    // Solo dentro de rutas: un nombre corto podría ser también una palabra normal del registro.
    let (low, key) = (text.to_ascii_lowercase(), name.to_ascii_lowercase());
    let (mut out, mut at) = (String::with_capacity(text.len()), 0);
    while let Some(i) = low[at..].find(&key).map(|i| i + at) {
        let end = i + key.len();
        let sep = |c: Option<u8>| matches!(c, Some(b'\\' | b'/'));
        out.push_str(&text[at..i]);
        out.push_str(if sep(i.checked_sub(1).map(|j| low.as_bytes()[j])) && (end == low.len() || !low.as_bytes()[end].is_ascii_alphanumeric()) { "<usuario>" } else { &text[i..end] });
        at = end;
    }
    out.push_str(&text[at..]);
    out
}

fn game_version(base: &Path, game: &str) -> Option<String> {
    let i = games::installed_ok(base, game)?;
    Some(if i.build > 0 { format!("v{} (build {})", i.version, i.build) } else { format!("v{}", i.version) })
}
#[derive(Serialize)]
pub struct Info { sistema: String, version: Option<String>, registro: bool }
/// Lo que se va a adjuntar, para enseñarlo antes de enviar.
#[tauri::command(async)]
pub fn feedback_info(app: AppHandle, game: String) -> Res<Info> {
    let base = base_dir(&app)?;
    Ok(Info { sistema: system().into(), version: game_version(&base, &game), registro: game == games::MAIN_GAME && game_log().is_some() })
}
/// Añade los datos al mensaje. `game` vacío: el mensaje trata del launcher.
pub fn attach(form: reqwest::multipart::Form, base: &Path, game: &str, title: &str, log: bool) -> reqwest::multipart::Form {
    let mut form = form.text("sistema", system());
    if !game.is_empty() { form = form.text("juego", title.chars().take(60).collect::<String>()).text("version_juego", game_version(base, game).unwrap_or_default()); }
    if let Some(t) = (log && game == games::MAIN_GAME).then(game_log).flatten() {
        form = form.part("registro", reqwest::multipart::Part::text(t).file_name("registro-del-juego.txt"));
    }
    form
}
/// Cuenta la partida en el estado de esa versión (solo cuántas y si acabó bien).
pub async fn ended(app: &AppHandle, build: u32, ok: bool) {
    let state = app.state::<AppState>();
    if let Ok(a) = user_access(app, &state).await {
        let _ = supabase_rpc_user(&a, "partida_fin", serde_json::json!({ "p_build": build, "p_ok": ok })).await;
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn nombre_de_windows() {
        let r = |b: &str| format!("\r\nHKEY_LOCAL_MACHINE\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\r\n    ProductName    REG_SZ    Windows 10 Pro\r\n    CurrentBuild    REG_SZ    {b}\r\n    CurrentBuildNumber    REG_SZ    {b}\r\n    DisplayVersion    REG_SZ    23H2\r\n    UBR    REG_DWORD    0x11fa\r\n    RegisteredOwner    REG_SZ    Pepe\r\n");
        assert_eq!(windows_name(&r("22631")).unwrap(), "Windows 11 23H2 (22631.4602)");
        assert_eq!(windows_name(&r("19045")).unwrap(), "Windows 10 23H2 (19045.4602)");
        assert_eq!(windows_name("ERROR: acceso denegado"), None);
        assert!(!system().is_empty());
    }
    #[test]
    fn registro_sin_nombre_personal() {
        let t = "Cargando C:\\Users\\Ana\\AppData y C:/users/ANA/x; Ana ganó. Canasta \\Anabel\\ ñ";
        assert_eq!(scrub(t, "C:\\Users\\Ana"), "Cargando C:\\Users\\<usuario>\\AppData y C:/users/<usuario>/x; Ana ganó. Canasta \\Anabel\\ ñ");
        assert_eq!(scrub(t, ""), t);
        let p = std::env::temp_dir().join(format!("se-log-{}", std::process::id()));
        fs::write(&p, "a".repeat(60_000) + "FIN").unwrap();
        let l = tail(&p).unwrap();
        assert!(l.len() as u64 == LOG_TAIL && l.ends_with("FIN"));
        fs::remove_file(p).unwrap();
    }
}

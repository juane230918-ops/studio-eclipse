// Copias de seguridad de las partidas de ECLIPSE. La carpeta del juego solo se LEE:
// nunca se escribe, se mueve ni se borra nada en ella. Las copias van dentro de la del launcher.
use super::*;

const MAX_BYTES: u64 = 300 * 1024 * 1024;
/// Copias que se guardan de cada tipo: por día de juego y antes de cambiar de versión.
const KEEP_DAILY: usize = 7;
const KEEP_UPDATE: usize = 4;
/// Carpetas que Godot vuelve a crear solo; no son partidas.
const SKIP: [&str; 4] = ["logs", "shader_cache", "vulkan", "pipeline_cache"];

#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Copia { pub id: String, pub at: u64, pub motivo: String, pub bytes: u64 }

/// Carpeta de partidas de ECLIPSE (la decide Godot).
pub fn saves() -> Option<PathBuf> { std::env::var_os("APPDATA").map(|a| PathBuf::from(a).join("Godot").join("app_userdata").join("ECLIPSE")) }
fn store(base: &Path) -> PathBuf { base.join("copias-partidas") }

type Item = (PathBuf, u64, u64); // ruta relativa, tamaño y fecha
fn scan(root: &Path) -> std::io::Result<Vec<Item>> {
    let (mut out, mut todo) = (vec![], vec![PathBuf::new()]);
    while let Some(rel) = todo.pop() {
        for e in fs::read_dir(root.join(&rel))? {
            let e = e?;
            let (kind, r) = (e.file_type()?, rel.join(e.file_name()));
            if kind.is_dir() {
                if !(rel.as_os_str().is_empty() && SKIP.iter().any(|s| e.file_name().eq_ignore_ascii_case(s))) { todo.push(r); }
            } else if kind.is_file() { // los enlaces a otros sitios no se siguen
                let m = e.metadata()?;
                let t = m.modified().ok().and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok()).map_or(0, |d| d.as_nanos() as u64);
                out.push((r, m.len(), t));
            }
        }
    }
    out.sort();
    Ok(out)
}
fn stamp(items: &[Item]) -> String {
    let mut h = Sha256::new();
    for (p, n, t) in items { h.update(format!("{}|{n}|{t}\n", p.display())); }
    hex::encode(h.finalize())
}
/// De la más nueva a la más antigua. El nombre lleva la fecha y el motivo: `1766370000-partida`.
pub fn list(base: &Path) -> Vec<Copia> {
    let mut l: Vec<Copia> = fs::read_dir(store(base)).into_iter().flatten().flatten().filter_map(|e| {
        let id = e.file_name().into_string().ok()?;
        let (at, motivo) = id.split_once('-')?;
        let (at, motivo) = (at.parse().ok()?, motivo.to_string());
        if !matches!(motivo.as_str(), "partida" | "version" | "manual") { return None; }
        let bytes = scan(&e.path()).ok()?.iter().map(|i| i.1).sum();
        Some(Copia { id, at, motivo, bytes })
    }).collect();
    l.sort_by(|a, b| b.at.cmp(&a.at).then(b.id.cmp(&a.id)));
    l
}
/// Copia `from` si ha cambiado algo desde la última vez. `None`: no había nada que copiar.
pub fn copy(base: &Path, from: &Path, motivo: &str, at: u64) -> Res<Option<Copia>> {
    if !from.is_dir() { return Ok(None); }
    let items = scan(from).map_err(io_err)?;
    let bytes: u64 = items.iter().map(|i| i.1).sum();
    if items.is_empty() { return Ok(None); }
    if bytes > MAX_BYTES { return Err(AppError::new("TOO_BIG", "Las partidas ocupan demasiado para copiarlas solas.")); }
    let (dir, mark) = (store(base), store(base).join("ultima.txt"));
    let sum = stamp(&items);
    let before = list(base);
    if !before.is_empty() && fs::read_to_string(&mark).is_ok_and(|m| m == sum) { return Ok(None); }
    // Se prepara aparte y se pone su nombre al final: una copia a medias nunca cuenta como buena.
    let tmp = dir.join("preparando");
    let _ = fs::remove_dir_all(&tmp);
    let done = (|| {
        for (p, n, _) in &items {
            let to = tmp.join(p);
            if let Some(d) = to.parent() { fs::create_dir_all(d)?; }
            if fs::copy(from.join(p), &to)? != *n { return Err(std::io::Error::other("el archivo ha cambiado")); }
        }
        Ok(())
    })();
    if let Err(e) = done { let _ = fs::remove_dir_all(&tmp); return Err(io_err(e)); }
    let mut at = at;
    while dir.join(format!("{at}-{motivo}")).exists() { at += 1; }
    let id = format!("{at}-{motivo}");
    fs::rename(&tmp, dir.join(&id)).map_err(io_err)?;
    let _ = fs::write(&mark, &sum);
    // De cada día de juego queda la última; las hechas a mano no se borran nunca.
    let (mut days, mut news) = (vec![], 0);
    for c in list(base) {
        let old = match c.motivo.as_str() {
            "partida" => { let d = c.at / 86400; if days.contains(&d) { true } else { days.push(d); days.len() > KEEP_DAILY } }
            "version" => { news += 1; news > KEEP_UPDATE }
            _ => false,
        };
        if old { let _ = fs::remove_dir_all(dir.join(&c.id)); }
    }
    Ok(Some(Copia { id, at, motivo: motivo.into(), bytes }))
}
/// Copia automática: si falla, el juego y la actualización siguen adelante.
pub fn auto(base: &Path, motivo: &str) { if let Some(s) = saves() { let _ = copy(base, &s, motivo, now()); } }

#[tauri::command(async)]
pub fn saves_list(app: AppHandle) -> Res<Vec<Copia>> { Ok(list(&base_dir(&app)?)) }
#[tauri::command(async)]
pub fn saves_copy(app: AppHandle) -> Res<Option<Copia>> {
    let base = base_dir(&app)?;
    if eclipse::is_open(&base) { return Err(AppError::new("IN_USE", "ECLIPSE está abierto. Ciérralo e inténtalo de nuevo.")); }
    match saves() { Some(s) => copy(&base, &s, "manual", now()), None => Ok(None) }
}
/// Abre en el Explorador las copias o la carpeta de partidas. Restaurar lo hace la persona, a mano.
#[tauri::command]
pub fn saves_open(app: AppHandle, original: bool) -> Res<()> {
    let dir = if original { saves().filter(|d| d.is_dir()) } else { Some(store(&base_dir(&app)?)).filter(|d| d.is_dir()) };
    let dir = dir.ok_or_else(|| AppError::new("NOT_FOUND", "Todavía no hay partidas guardadas."))?;
    std::process::Command::new("explorer").arg(dir).spawn().map(|_| ()).map_err(|e| AppError::new("OPEN_FAILED", format!("No se pudo abrir la carpeta: {e}")))
}

#[cfg(test)]
mod tests {
    use super::*;
    const DAY: u64 = 86400;
    fn tmp(n: &str) -> (PathBuf, PathBuf) {
        let d = std::env::temp_dir().join(format!("se-par-{}-{n}", std::process::id()));
        let _ = fs::remove_dir_all(&d);
        let s = d.join("juego");
        fs::create_dir_all(s.join("mundos/uno")).unwrap();
        fs::create_dir_all(s.join("logs")).unwrap();
        fs::write(s.join("mundos/uno/save.dat"), "nivel 1").unwrap();
        fs::write(s.join("ajustes.cfg"), "volumen=1").unwrap();
        fs::write(s.join("logs/godot.log"), "ruido").unwrap();
        (d.join("launcher"), s)
    }
    #[test]
    fn copia_fiel_y_sin_tocar_el_original() {
        let (b, s) = tmp("fiel");
        let before = scan(&s).unwrap();
        let c = copy(&b, &s, "version", 100).unwrap().unwrap();
        let d = store(&b).join(&c.id);
        assert_eq!(fs::read(d.join("mundos/uno/save.dat")).unwrap(), b"nivel 1");
        assert!(d.join("ajustes.cfg").is_file() && !d.join("logs").exists());
        assert_eq!(scan(&s).unwrap(), before);
        assert!(s.join("logs/godot.log").is_file());
        // Sin cambios no se repite; con cambios, sí, y la anterior se conserva.
        assert_eq!(copy(&b, &s, "version", 200).unwrap(), None);
        fs::write(s.join("mundos/uno/save.dat"), "nivel 20").unwrap();
        copy(&b, &s, "version", 300).unwrap().unwrap();
        assert_eq!(fs::read(d.join("mundos/uno/save.dat")).unwrap(), b"nivel 1");
        assert_eq!(list(&b).len(), 2);
    }
    #[test]
    fn limpieza() {
        let (b, s) = tmp("limpia");
        let mut n = 0;
        let mut go = |m: &str, at: u64| { n += 1; fs::write(s.join("ajustes.cfg"), "x".repeat(n)).unwrap(); copy(&b, &s, m, at).unwrap().unwrap() };
        go("manual", 5);
        for d in 1..=10 { go("partida", d * DAY + 10); go("partida", d * DAY + 20); }
        for d in 1..=6 { go("version", d * DAY + 30); }
        let l = list(&b);
        let of = |m: &str| l.iter().filter(|c| c.motivo == m).map(|c| c.at).collect::<Vec<_>>();
        assert_eq!(of("partida"), (4..=10).rev().map(|d| d * DAY + 20).collect::<Vec<_>>());
        assert_eq!(of("version"), (3..=6).rev().map(|d| d * DAY + 30).collect::<Vec<_>>());
        assert_eq!(of("manual"), vec![5]);
    }
    #[test]
    fn sin_partidas() {
        let (b, s) = tmp("vacia");
        assert_eq!(copy(&b, &s.join("no-existe"), "partida", 1).unwrap(), None);
        assert!(list(&b).is_empty());
    }
}

use super::*;

fn tmp(name: &str) -> PathBuf {
    let d = std::env::temp_dir().join(format!("se-ecl-{}-{name}", std::process::id()));
    let _ = fs::remove_dir_all(&d);
    fs::create_dir_all(d.join("downloads")).unwrap();
    fs::create_dir_all(d.join("partidas")).unwrap();
    fs::write(d.join("partidas/save1.dat"), "mi partida").unwrap();
    d
}
fn ver(build: u32, body: &[u8]) -> Version {
    Version { build, version: format!("0.{build}"), archivo: format!("build-{build}/ECLIPSE.exe"), tamano: body.len() as u64, sha256: hex::encode(Sha256::digest(body)), notas: String::new(), canal: "estable".into(), firma: String::new(), creada: String::new() }
}
fn put(b: &Path, v: &Version, body: &[u8], damaged: bool) -> Res<Installed> {
    let part = b.join("downloads/x.part");
    fs::write(&part, body).unwrap();
    place(b, &part, v, damaged, &|_, _, _| {})
}
fn exe(b: &Path) -> Vec<u8> { fs::read(b.join("games/eclipse/ECLIPSE.exe")).unwrap() }
fn build(b: &Path) -> u32 { installed_ok(b, MAIN_GAME).unwrap().build }
fn state() -> AppState {
    AppState { pause: AtomicBool::new(false), running: AtomicBool::new(false), admin: Mutex::new(None), user: Mutex::new(None), session: Default::default(), admin_account: Mutex::new(false), token: Mutex::new(None),
        playing: Arc::new(Mutex::new(vec![])), releases: Mutex::new(None), limit_kb: Default::default(), tray_on: AtomicBool::new(true) }
}
/// Un programa de verdad que se queda abierto unos segundos.
fn sleeper() -> (PathBuf, Vec<&'static str>) {
    if cfg!(windows) { (PathBuf::from(r"C:\Windows\System32\PING.EXE"), vec!["-n", "4", "127.0.0.1"]) } else { (PathBuf::from("/bin/sleep"), vec!["3"]) }
}

#[test]
fn instalar_actualizar_y_volver() {
    let b = tmp("ciclo");
    put(&b, &ver(1, b"uno"), b"uno", false).unwrap();
    assert!(build(&b) == 1 && previous(&b).is_none());
    put(&b, &ver(2, b"dos"), b"dos", false).unwrap();
    assert!(build(&b) == 2 && exe(&b) == b"dos" && previous(&b).unwrap().build == 1);
    // Vuelta atrás: el build 2 no se ofrece otra vez solo, pero uno más nuevo sí.
    assert_eq!(swap(&b).unwrap().build, 1);
    assert!(exe(&b) == b"uno" && settings(&b).skip == 2 && previous(&b).unwrap().build == 2);
    assert!(!view(&b, Some(ver(2, b"dos")), None, true).update_available);
    assert!(view(&b, Some(ver(3, b"tres")), None, true).update_available);
    // …y de nuevo adelante
    assert_eq!(swap(&b).unwrap().build, 2);
    // Nunca se ofrece un build menor o igual
    assert!(!view(&b, Some(ver(1, b"uno")), None, true).update_available);
    assert!(!view(&b, Some(ver(2, b"dos")), None, true).update_available);
    uninstall(&b);
    assert!(previous(&b).is_none());
    assert_eq!(fs::read(b.join("partidas/save1.dat")).unwrap(), b"mi partida");
    fs::remove_dir_all(b).unwrap();
}

#[test]
fn archivo_danado_y_reparar() {
    let b = tmp("roto");
    put(&b, &ver(1, b"uno"), b"uno", false).unwrap();
    put(&b, &ver(2, b"dos"), b"dos", false).unwrap();
    fs::write(b.join("downloads/otro@juego.part"), "otro").unwrap();
    for bad in [&b"tre!"[..], b"tr"] {
        assert_eq!(put(&b, &ver(3, b"tres"), bad, false).unwrap_err().code, "HASH_MISMATCH");
    }
    // Solo desaparece el temporal: ni el juego ni la descarga de otro juego.
    assert!(!b.join("downloads/x.part").exists() && b.join("downloads/otro@juego.part").exists() && exe(&b) == b"dos");
    let inst = installed_ok(&b, MAIN_GAME).unwrap();
    assert!(verify(&b, &inst, |_, _| {}).ok);
    fs::write(b.join("games/eclipse/ECLIPSE.exe"), "d0s").unwrap();
    assert!(!verify(&b, &inst, |_, _| {}).ok);
    put(&b, &ver(2, b"dos"), b"dos", true).unwrap();
    assert!(exe(&b) == b"dos" && previous(&b).unwrap().build == 1); // la copia dañada no pisa la anterior buena
    fs::remove_dir_all(b).unwrap();
}

fn zipped(files: &[(&str, &str)]) -> Vec<u8> {
    let mut z = zip::ZipWriter::new(std::io::Cursor::new(vec![]));
    for (n, t) in files {
        z.start_file(*n, zip::write::SimpleFileOptions::default()).unwrap();
        z.write_all(t.as_bytes()).unwrap();
    }
    z.finish().unwrap().into_inner()
}
fn zver(build: u32, body: &[u8]) -> Version {
    Version { archivo: format!("build-{build}/ECLIPSE.zip"), ..ver(build, body) }
}

/// Versiones con .dll al lado del .exe: se cambia, se revisa y se vuelve atrás con la carpeta entera.
#[test]
fn carpeta_con_dll() {
    let b = tmp("carpeta");
    let d = b.join("games/eclipse");
    put(&b, &ver(1, b"uno"), b"uno", false).unwrap(); // la de ahora, un solo .exe
    let z2 = zipped(&[("ECLIPSE.exe", "dos"), ("libeosg.dll", "a"), ("vieja.dll", "v"), ("x64/xaudio.dll", "x")]);
    put(&b, &zver(2, &z2), &z2, false).unwrap();
    assert!(exe(&b) == b"dos" && d.join("x64/xaudio.dll").is_file() && build(&b) == 2 && !b.join("downloads/x.part").exists());
    let inst = installed_ok(&b, MAIN_GAME).unwrap();
    assert!(verify(&b, &inst, |_, _| {}).ok);
    let z3 = zipped(&[("ECLIPSE.exe", "tres"), ("libeosg.dll", "b")]);
    put(&b, &zver(3, &z3), &z3, false).unwrap();
    assert!(!d.join("vieja.dll").exists() && fs::read(d.join("libeosg.dll")).unwrap() == b"b"); // no quedan restos
    // Una .dll cambiada o borrada se detecta, y reparar la repone
    let inst = installed_ok(&b, MAIN_GAME).unwrap();
    fs::write(d.join("libeosg.dll"), "mal").unwrap();
    assert!(!verify(&b, &inst, |_, _| {}).ok);
    fs::remove_file(d.join("libeosg.dll")).unwrap();
    assert!(!verify(&b, &inst, |_, _| {}).ok);
    put(&b, &zver(3, &z3), &z3, true).unwrap();
    assert!(verify(&b, &inst, |_, _| {}).ok && previous(&b).unwrap().build == 2);
    // Volver atrás recupera también las .dll de entonces, y a la de un solo .exe si hace falta
    swap(&b).unwrap();
    assert!(d.join("vieja.dll").is_file() && verify(&b, &installed_ok(&b, MAIN_GAME).unwrap(), |_, _| {}).ok);
    put(&b, &ver(4, b"cuatro"), b"cuatro", false).unwrap();
    assert!(!d.join("libeosg.dll").exists() && verify(&b, &installed_ok(&b, MAIN_GAME).unwrap(), |_, _| {}).ok);
    // Sin ECLIPSE.exe, o dañado, el juego se queda como estaba
    let z5 = zipped(&[("otro.exe", "5")]);
    assert_eq!(put(&b, &zver(5, &z5), &z5, false).unwrap_err().code, "NO_EXE");
    assert_eq!(put(&b, &zver(5, b"no es un zip"), b"no es un zip", false).unwrap_err().code, "BAD_ARCHIVE");
    let z6 = zipped(&[("../fuera.dll", "6"), ("ECLIPSE.exe", "seis")]);
    assert!(exe(&b) == b"cuatro" && build(&b) == 4);
    put(&b, &zver(6, &z6), &z6, false).unwrap();
    assert!(!b.join("games/fuera.dll").exists() && fs::read(b.join("partidas/save1.dat")).unwrap() == b"mi partida");
    // La firma distingue el tipo: el launcher antiguo solo conoce la v1
    assert!(zver(7, b"x").message().starts_with(b"ECLIPSE-BUILD-v2|") && ver(7, b"x").message().starts_with(b"ECLIPSE-BUILD-v1|"));
    // Ficha y .zip hechos de verdad por publicar.mjs, si la prueba los recibe
    if let Ok(dir) = std::env::var("PRUEBA_CARPETA") {
        let dir = PathBuf::from(dir);
        let v: Version = read_json(&dir.join("ficha.json")).unwrap();
        let v = v.check(SIGN_KEYS).unwrap();
        put(&b, &v, &fs::read(dir.join("ECLIPSE.zip")).unwrap(), false).unwrap();
        assert!(verify(&b, &installed_ok(&b, MAIN_GAME).unwrap(), |_, _| {}).ok && d.join("EOSSDK-Win64-Shipping.dll").is_file());
        fs::write(dir.join("ok"), "1").unwrap();
    }
    fs::remove_dir_all(b).unwrap();
}

#[test]
fn desde_el_launcher_antiguo() {
    let b = tmp("viejo");
    fs::create_dir_all(b.join("games/eclipse")).unwrap();
    fs::write(b.join("games/eclipse/ECLIPSE_0111.exe"), "viejo").unwrap();
    fs::write(b.join("eclipse.install.json"), r#"{"version":"0.111p","exe":"ECLIPSE_0111.exe","sha256":"aa","installed_at":1}"#).unwrap();
    assert_eq!(build(&b), 0);
    assert!(view(&b, Some(ver(1, b"uno")), None, true).update_available);
    put(&b, &ver(1, b"uno"), b"uno", false).unwrap();
    assert_eq!(previous(&b).unwrap().version, "0.111p");
    let back = swap(&b).unwrap();
    assert!(back.exe == "ECLIPSE_0111.exe" && b.join("games/eclipse/ECLIPSE_0111.exe").is_file());
    fs::remove_dir_all(b).unwrap();
}

#[test]
fn apagon_a_mitad_del_cambio() {
    let b = tmp("apagon");
    put(&b, &ver(1, b"uno"), b"uno", false).unwrap();
    put(&b, &ver(2, b"dos"), b"dos", false).unwrap();
    let g = b.join("games");
    fs::rename(g.join("eclipse"), g.join("eclipse.swap")).unwrap();
    recover(&b);
    assert!(build(&b) == 2 && previous(&b).unwrap().build == 1);
    fs::rename(g.join("eclipse"), g.join("perdido")).unwrap();
    recover(&b);
    assert_eq!(build(&b), 1);
    fs::remove_dir_all(b).unwrap();
}

#[test]
fn juego_abierto_por_otro() {
    let b = tmp("abierto");
    let (prog, args) = sleeper();
    let body = fs::read(prog).unwrap();
    put(&b, &ver(1, &body), &body, false).unwrap();
    let exe_path = b.join("games/eclipse/ECLIPSE.exe");
    #[cfg(unix)]
    { use std::os::unix::fs::PermissionsExt; fs::set_permissions(&exe_path, fs::Permissions::from_mode(0o755)).unwrap(); }
    assert!(!is_open(&b));
    let mut child = std::process::Command::new(&exe_path).args(args).stdout(std::process::Stdio::null()).spawn().unwrap();
    std::thread::sleep(Duration::from_millis(400));
    assert!(is_open(&b));
    assert_eq!(put(&b, &ver(2, b"dos"), b"dos", false).unwrap_err().code, "IN_USE");
    assert!(b.join("downloads/x.part").exists() && build(&b) == 1); // lo descargado se conserva
    assert_eq!(swap(&b).unwrap_err().code, "IN_USE");
    child.wait().unwrap();
    assert!(!is_open(&b));
    put(&b, &ver(2, b"dos"), b"dos", false).unwrap();
    assert_eq!(build(&b), 2);
    fs::remove_dir_all(b).unwrap();
}

#[test]
fn si_la_nueva_no_arranca() {
    let b = tmp("fallo");
    put(&b, &ver(1, b"uno"), b"uno", false).unwrap();
    assert!(!closed(&b, 1, false, 1)); // no hay anterior a la que volver
    put(&b, &ver(2, b"dos"), b"dos", false).unwrap();
    assert!(closed(&b, 2, false, 1));
    assert!(!closed(&b, 2, true, 5));
    assert!(!closed(&b, 2, false, 1)); // ya había arrancado bien antes: es otro problema
    fs::remove_dir_all(b).unwrap();
}

#[test]
fn firmas() {
    let k = SigningKey::from_bytes(&[9; 32]);
    let pk = hex::encode(k.verifying_key().to_bytes());
    let mut v = ver(5, b"cinco");
    v.firma = hex::encode(k.sign(&v.message()).to_bytes());
    assert!(v.clone().check(&["00", &pk]).is_ok());
    assert!(v.clone().check(SIGN_KEYS).is_err());
    for f in [|v: &mut Version| v.build = 6, |v: &mut Version| v.tamano = 9, |v: &mut Version| v.sha256 = "ab".repeat(32), |v: &mut Version| v.version = "9".into()] {
        let mut m = v.clone();
        f(&mut m);
        assert!(m.check(&[&pk]).is_err());
    }
    assert!(signing_key("una contraseña cualquiera").is_none() && signing_key(&"11".repeat(32)).is_none());
}

/// Recorrido completo contra el banco local (base de datos, función del servidor y GitHub simulado).
#[test]
#[ignore]
fn banco() {
    tauri::async_runtime::block_on(recorrido());
}
async fn recorrido() {
    let env = |k: &str| std::env::var(k).unwrap();
    let (owner, player, ctl) = (env("BANCO_OWNER"), env("BANCO_JUGADOR"), env("BANCO_CONTROL"));
    let b = tmp("banco");
    let st = state();
    let set = |q: &str| { let u = format!("{ctl}?{q}"); async move { client().unwrap().get(u).send().await.unwrap().text().await.unwrap() } };
    let tok = |t: &str| { let t = t.to_string(); move || { let t = t.clone(); async move { Ok(t) } } };
    let step: Step = &|_, _, _, _, _| {};

    // Canales: el jugador ve el 1 (estable); el owner, el 2 (pruebas)
    let v1 = latest(&player, "estable", None).await.unwrap();
    assert_eq!(v1.build, 1);
    assert_eq!(latest(&player, "pruebas", None).await.unwrap().build, 1);
    let v2 = latest(&owner, "pruebas", None).await.unwrap();
    assert_eq!((v2.build, latest(&owner, "estable", None).await.unwrap().build), (2, 1));
    assert_eq!(link(&player, 2).await.unwrap_err().message, "Esa versión no está disponible.");
    assert_eq!(link("eymalo.x.y", 1).await.unwrap_err().code, "NEED_LOGIN");

    // Primera instalación, normal
    let p = download(&b, &st, &v1, &tok(&player), step).await.unwrap();
    place(&b, &p, &v1, false, &|_, _, _| {}).unwrap();
    // Actualización con la conexión cortándose y cada enlace caducando tras un trozo
    set("corta=700000&caduca=1").await;
    let p = download(&b, &st, &v2, &tok(&owner), step).await.unwrap();
    let log: serde_json::Value = serde_json::from_str(&set("corta=0&caduca=0").await).unwrap();
    assert!(log["enlaces"].as_u64().unwrap() >= 4 && log["rangos"].as_u64().unwrap() >= 3, "{log}");
    place(&b, &p, &v2, false, &|_, _, _| {}).unwrap();
    assert!(build(&b) == 2 && previous(&b).unwrap().build == 1);
    // Archivo dañado en el servidor
    set("dana=1").await;
    let p = download(&b, &st, &v1, &tok(&player), step).await.unwrap();
    assert_eq!(place(&b, &p, &v1, false, &|_, _, _| {}).unwrap_err().code, "HASH_MISMATCH");
    assert!(!p.exists() && build(&b) == 2);
    set("dana=0").await;
    // Pausa: se conserva lo descargado
    set("corta=700000").await;
    let paused = download(&b, &st, &v1, &|| { st.pause.store(part_len(&b.join("downloads").join(games::part_name(MAIN_GAME, &v1.sha256))) > 0, Ordering::SeqCst); let t = player.clone(); async move { Ok(t) } }, step).await;
    assert_eq!(paused.unwrap_err().code, "PAUSED");
    assert_eq!(fs::read(b.join("partidas/save1.dat")).unwrap(), b"mi partida");
    // Feedback por el servidor
    let form = || reqwest::multipart::Form::new().text("tipo", "bug").text("mensaje", "se cae @everyone").text("version", "2.2.0").part("captura", reqwest::multipart::Part::bytes(vec![1, 2, 3]).file_name("a.png"));
    for _ in 0..5 { feedback(&player, form()).await.unwrap(); }
    assert!(feedback(&player, form()).await.unwrap_err().message.starts_with("Demasiados intentos"));
    // Servidor en pausa
    set("pausa=1").await;
    let e = explain(latest(&player, "estable", None).await.unwrap_err()).await;
    assert_eq!(e.code, "SERVER_DOWN");
    let view = cached_view(&b, Some(e));
    assert!(view.installed.is_some() && !view.update_available);
    set("pausa=0").await;
    fs::remove_dir_all(b).unwrap();
}

/// Sin "Recordar sesión" se puede usar todo, pero en el disco no queda nada.
#[test]
fn sesion_en_memoria() {
    let (b, st) = (tmp("sesion"), state());
    let val = serde_json::json!({ "access_token": "acceso", "refresh_token": "renovar", "expires_in": 3600, "user": { "created_at": "2026-01-01" } });
    let file = b.join("session.json");
    fs::write(&file, "{}").unwrap();
    finish_login(&b, &st, "a@b.c", "Ana", &val, false).unwrap();
    assert!(!file.exists());
    {
        let s = st.session.lock().unwrap();
        assert!(s.refresh_token.as_deref() == Some("renovar") && s.email.as_deref() == Some("a@b.c") && s.created_at.is_some());
        assert_eq!(st.token.lock().unwrap().as_ref().unwrap().0, "acceso");
    }
    finish_login(&b, &st, "a@b.c", "Ana", &val, true).unwrap();
    let saved = fs::read_to_string(&file).unwrap();
    assert!(saved.contains("renovar") && !saved.contains("acceso"));
    Session::default().store(&b).unwrap();
    assert!(!file.exists());
    fs::remove_dir_all(b).unwrap();
}

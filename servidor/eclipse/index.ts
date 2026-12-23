// STUDIO ECLIPSE — función del servidor (Supabase Edge Function "eclipse").
//   POST /eclipse/descarga   {build}             → enlace temporal de GitHub (exige sesión)
//   POST /eclipse/feedback   formulario          → mensaje a Discord (exige sesión)
//   POST /eclipse/registrar  ficha firmada       → alta de una versión (exige la firma del estudio)
// El juego nunca pasa por aquí: solo se devuelve el enlace.
// Secretos: GITHUB_DESCARGAS_TOKEN (solo lectura), DISCORD_FEEDBACK_WEBHOOK y, si se quiere otro canal
// para los avisos de build nueva, DISCORD_BUILDS_WEBHOOK.

const env = (k: string) => (Deno.env.get(k) ?? "").trim();
const SB = env("SUPABASE_URL").replace(/\/$/, "");
const GH = env("GITHUB_API") || "https://api.github.com";
// Clave PÚBLICA de firma: solo sirve para comprobar, no para firmar.
const FIRMA_PUBLICA = env("ECLIPSE_FIRMA_PUBLICA") || "da474584e71c92b58a212c024fadff7ebbc941525980e9d3f1421187e28e5cdf";
// No es secreto; se puede cambiar con la variable del mismo nombre.
const REPO = env("GITHUB_DESCARGAS_REPO") || "juane230918-ops/eclipse-descargas";
const LIMITE_GITHUB = 2 * 1024 ** 3;

class Fallo extends Error {
  constructor(public estado: number, mensaje: string) { super(mensaje); }
}
const json = (cuerpo: unknown, estado = 200) =>
  new Response(JSON.stringify(cuerpo), { status: estado, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

/** Llama a la base de datos con la sesión de quien pide: es ella quien decide si puede. */
async function rpc(nombre: string, cuerpo: unknown, cabeceras: Record<string, string>) {
  const r = await fetch(`${SB}/rest/v1/rpc/${nombre}`, {
    method: "POST", headers: { "Content-Type": "application/json", ...cabeceras }, body: JSON.stringify(cuerpo),
  });
  const v = await r.json().catch(() => null);
  if (r.ok) return v;
  if (r.status === 401) throw new Fallo(401, "Tu sesión ha caducado. Vuelve a iniciar sesión.");
  // P0001 = aviso escrito por nosotros; lo demás no se enseña.
  throw new Fallo(v?.code === "P0001" ? 403 : 500, v?.code === "P0001" ? v.message : "Error del servidor. Inténtalo más tarde.");
}
function sesion(req: Request) {
  const autorizacion = req.headers.get("authorization") ?? "", apikey = req.headers.get("apikey") ?? "";
  if (!/^Bearer ey/.test(autorizacion) || !apikey) throw new Fallo(401, "Inicia sesión para continuar.");
  return { Authorization: autorizacion, apikey };
}
function servicio(): Record<string, string> {
  let clave = "";
  try { clave = JSON.parse(env("SUPABASE_SECRET_KEYS")).default ?? ""; } catch { /* proyecto con las claves clásicas */ }
  clave ||= env("SUPABASE_SERVICE_ROLE_KEY");
  return clave.startsWith("sb_") ? { apikey: clave } : { apikey: clave, Authorization: `Bearer ${clave}` };
}

// ---------- GitHub ----------
type Archivo = { url: string; name: string; size: number; state: string; digest?: string };
const cabGitHub = (acepta: string) => ({
  Accept: acepta, Authorization: `Bearer ${env("GITHUB_DESCARGAS_TOKEN")}`, "User-Agent": "studio-eclipse", "X-GitHub-Api-Version": "2022-11-28",
});
async function buscarArchivo(archivo: string): Promise<Archivo> {
  const [etiqueta, nombre] = archivo.split("/");
  const r = await fetch(`${GH}/repos/${REPO}/releases/tags/${encodeURIComponent(etiqueta)}`, { headers: cabGitHub("application/vnd.github+json") });
  if (!r.ok) {
    await r.body?.cancel();
    console.error("GitHub, release", r.status); // 401/403: la clave ha caducado o no tiene permiso
    throw new Fallo(502, "El servidor de descargas no está disponible ahora. Inténtalo más tarde.");
  }
  const a = (await r.json()).assets?.find((x: Archivo) => x.name === nombre && x.state === "uploaded");
  if (!a) throw new Fallo(404, "No se encuentra el archivo de esa versión.");
  return a;
}
async function descarga(req: Request) {
  const { build } = await req.json().catch(() => ({}));
  if (!Number.isInteger(build)) throw new Fallo(400, "Falta el número de build.");
  const v = await rpc("descarga_permiso", { p_build: build }, sesion(req));
  const a = await buscarArchivo(v.archivo);
  if (a.size !== v.tamano) throw new Fallo(502, "El archivo publicado no coincide con su ficha.");
  const r = await fetch(a.url, { headers: cabGitHub("application/octet-stream"), redirect: "manual" });
  await r.body?.cancel(); // el archivo no se lee nunca aquí
  const url = r.headers.get("location");
  if (r.status !== 302 || !url) { console.error("GitHub, enlace", r.status); throw new Fallo(502, "No se pudo preparar la descarga. Inténtalo más tarde."); }
  return json({ url, tamano: v.tamano });
}

// ---------- Feedback ----------
async function feedback(req: Request) {
  const cab = sesion(req);
  if (Number(req.headers.get("content-length") ?? 0) > 9 * 1024 * 1024) throw new Fallo(413, "La captura es demasiado grande (máximo 8 MB).");
  const f = await req.formData().catch(() => { throw new Fallo(400, "Mensaje no válido."); });
  const texto = String(f.get("mensaje") ?? "").trim().slice(0, 1700), foto = f.get("captura");
  if (!texto) throw new Fallo(400, "Escribe tu mensaje antes de enviar.");
  if (foto instanceof File && (foto.size > 8 * 1024 * 1024 || !/\.(png|jpe?g|webp|gif|bmp)$/i.test(foto.name))) throw new Fallo(400, "La captura no es válida (imagen de hasta 8 MB).");
  const webhook = env("DISCORD_FEEDBACK_WEBHOOK");
  if (!webhook) throw new Fallo(503, "El envío de feedback no está activado todavía.");
  const { usuario } = await rpc("feedback_permiso", {}, cab);
  const tipo = f.get("tipo") === "bug" ? "🐞 Reporte de fallo" : "💡 Sugerencia de mejora";
  const corto = (k: string, n = 60) => String(f.get(k) ?? "").replace(/[^\p{L}\p{N} .,:()_-]/gu, "").trim().slice(0, n);
  // La versión que importa es la del juego; la del launcher solo se enseña si el mensaje trata de él.
  const juego = corto("juego"), del = corto("version_juego", 30), sistema = corto("sistema"), launcher = corto("version", 20);
  const datos = [`**De:** ${usuario ?? "?"}`, juego ? `**Juego:** ${juego} ${del || "(sin instalar)"}` : `**Launcher:** v${launcher}`, ...(sistema ? [`**Sistema:** ${sistema}`] : [])];
  const registro = f.get("registro");
  const sale = new FormData();
  sale.set("payload_json", JSON.stringify({ content: `${tipo}\n${datos.join(" · ")}\n\n${texto}`, allowed_mentions: { parse: [] } }));
  if (foto instanceof File) sale.set("files[0]", foto, foto.name);
  if (registro instanceof File && registro.size <= 64 * 1024) sale.set("files[1]", registro, "registro-del-juego.txt");
  const r = await fetch(webhook, { method: "POST", body: sale });
  await r.body?.cancel();
  if (!r.ok) { console.error("Discord", r.status); throw new Fallo(502, "No se pudo enviar. Inténtalo más tarde."); }
  return json({ ok: true });
}

// ---------- Alta de versiones ----------
const bytes = (hex: string) => new Uint8Array((hex.match(/../g) ?? []).map((b) => parseInt(b, 16)));
async function firmaValida(firma: string, texto: string) {
  if (!/^[0-9a-f]{128}$/.test(firma)) return false;
  const k = await crypto.subtle.importKey("raw", bytes(FIRMA_PUBLICA), { name: "Ed25519" }, false, ["verify"]);
  return crypto.subtle.verify("Ed25519", k, bytes(firma), new TextEncoder().encode(texto));
}
async function registrar(req: Request) {
  const texto = await req.text();
  // La firma de la petición es la que autoriza: solo la tiene quien guarda la clave privada.
  if (texto.length > 40000 || !await firmaValida(req.headers.get("x-firma") ?? "", texto)) throw new Fallo(401, "Firma no válida.");
  const v = JSON.parse(texto);
  if (Math.abs(Date.now() - Date.parse(v.fecha)) > 15 * 60000 || !v.fecha) throw new Fallo(400, "La petición ha caducado. Vuelve a lanzarla.");
  // Un .zip (carpeta con .dll) se firma como v2, para que los launchers que no saben abrirlo lo rechacen.
  if (!await firmaValida(v.firma, `ECLIPSE-BUILD-v${String(v.archivo).endsWith(".zip") ? 2 : 1}|${v.build}|${v.version}|${v.archivo}|${v.tamano}|${v.sha256}`)) throw new Fallo(400, "La firma de la ficha no coincide con sus datos.");
  if (!(v.tamano < LIMITE_GITHUB)) throw new Fallo(400, "El archivo llega a 2 GB y GitHub no lo admite.");
  if (!/^build-\d+\/[\w.-]+\.(exe|zip)$/.test(v.archivo) || v.archivo.split("/")[0] !== `build-${v.build}`) throw new Fallo(400, "El campo archivo no es válido.");
  const a = await buscarArchivo(v.archivo);
  if (a.size !== v.tamano || (a.digest && a.digest !== `sha256:${v.sha256}`)) throw new Fallo(400, "El archivo subido a GitHub no coincide con la ficha.");
  const build = await rpc("version_registrar", { p: v }, servicio());
  await avisarBuild(v);
  return json({ ok: true, build });
}
/** Avisa en Discord. Si falla, la versión ya está registrada: no se deshace nada. */
async function avisarBuild(v: { version: string; build: number; canal: string; activa: boolean; tamano: number; notas?: string }) {
  const webhook = env("DISCORD_BUILDS_WEBHOOK") || env("DISCORD_FEEDBACK_WEBHOOK");
  if (!webhook) return;
  const quien = !v.activa ? "sin activar" : v.canal === "estable" ? "estable, para todos" : "pruebas, solo tú y los probadores";
  const content = `🚀 **Nueva build de ECLIPSE: v${v.version} (build ${v.build})**\n**Canal:** ${quien} · **Tamaño:** ${Math.round(v.tamano / 1024 ** 2)} MB\n\n${String(v.notas ?? "").slice(0, 1500)}`;
  try {
    const r = await fetch(webhook, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ content, allowed_mentions: { parse: [] } }), signal: AbortSignal.timeout(8000) });
    await r.body?.cancel();
    if (!r.ok) console.error("Discord, build", r.status);
  } catch (e) { console.error("Discord, build", e instanceof Error ? e.name : "error"); }
}

const rutas: Record<string, (r: Request) => Promise<Response>> = { descarga, feedback, registrar };
Deno.serve(async (req) => {
  try {
    const ruta = rutas[new URL(req.url).pathname.split("/").pop() ?? ""];
    if (!ruta || req.method !== "POST") throw new Fallo(404, "No existe.");
    return await ruta(req);
  } catch (e) {
    if (e instanceof Fallo) return json({ error: e.message }, e.estado);
    console.error(e);
    return json({ error: "Error del servidor. Inténtalo más tarde." }, 500);
  }
});

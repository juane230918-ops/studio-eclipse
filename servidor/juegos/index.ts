// STUDIO ECLIPSE — función del servidor (Supabase Edge Function "juegos").
// Juegos con su propio repositorio PRIVADO, uno por juego. ECLIPSE no pasa por aquí.
//   POST /juegos/version   {juego}           → última versión que puede recibir esta cuenta (exige sesión)
//   POST /juegos/versiones {juego}           → todas, con quién las recibe (solo el dueño)
//   POST /juegos/descarga  {juego, version}  → enlace temporal de GitHub (exige sesión)
// Una Release cuenta si su etiqueta es vX.Y y lleva el .zip y su ficha firmada (catalog-<juego>.json).
// Las marcadas como "pre-release" solo las reciben los probadores, salvo que el dueño diga otra cosa desde el
// launcher (tabla juego_canales). El .zip nunca pasa por aquí.
// Secreto: GITHUB_DESCARGAS_TOKEN (solo lectura, con acceso a todos los repositorios de la lista).

const env = (k: string) => (Deno.env.get(k) ?? "").trim();
const SB = env("SUPABASE_URL").replace(/\/$/, "");
const GH = env("GITHUB_API") || "https://api.github.com";
const JUEGOS: Record<string, { repo: string; archivo: string; titulo: string }> = {
  bajalavoz: { repo: "juane230918-ops/baja-la-voz", archivo: "BajaLaVoz", titulo: "Baja la voz" },
};

class Fallo extends Error {
  constructor(public estado: number, mensaje: string) { super(mensaje); }
}
const json = (cuerpo: unknown, estado = 200) =>
  new Response(JSON.stringify(cuerpo), { status: estado, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
const caido = () => new Fallo(502, "El servidor de descargas no está disponible ahora. Inténtalo más tarde.");

/** La base de datos decide, con la sesión de quien pide, si puede recibir el juego. */
async function permiso(req: Request, juego: string, bajar: boolean): Promise<{ pruebas: boolean; owner?: boolean; canales?: Record<string, string> }> {
  const autorizacion = req.headers.get("authorization") ?? "", apikey = req.headers.get("apikey") ?? "";
  if (!/^Bearer ey/.test(autorizacion) || !apikey) throw new Fallo(401, "Inicia sesión para continuar.");
  const r = await fetch(`${SB}/rest/v1/rpc/juego_permiso`, {
    method: "POST", headers: { "Content-Type": "application/json", Authorization: autorizacion, apikey }, body: JSON.stringify({ p_slug: juego, p_bajar: bajar }),
  });
  const v = await r.json().catch(() => null);
  if (r.ok) return v;
  if (r.status === 401) throw new Fallo(401, "Tu sesión ha caducado. Vuelve a iniciar sesión.");
  throw new Fallo(v?.code === "P0001" ? 403 : 500, v?.code === "P0001" ? v.message : "Error del servidor. Inténtalo más tarde.");
}

// ---------- GitHub ----------
type Archivo = { url: string; name: string; size: number; state: string; digest?: string };
type Release = { tag_name: string; draft: boolean; prerelease: boolean; published_at: string; body?: string; assets: Archivo[] };
type Version = { version: string; pruebas: boolean; fecha: string; notas: string; zip: Archivo; ficha: Archivo };
const cab = (acepta: string) => ({
  Accept: acepta, Authorization: `Bearer ${env("GITHUB_DESCARGAS_TOKEN")}`, "User-Agent": "studio-eclipse", "X-GitHub-Api-Version": "2022-11-28",
});
/** Dirección temporal de un archivo, sin leerlo. */
async function enlace(a: Archivo): Promise<string> {
  const r = await fetch(a.url, { headers: cab("application/octet-stream"), redirect: "manual" });
  await r.body?.cancel();
  const url = r.headers.get("location");
  if (r.status !== 302 || !url) { console.error("GitHub, enlace", r.status); throw caido(); }
  return url;
}
const partes = (v: string) => v.split(".").map(Number);
export function masNueva(a: string, b: string) {
  const x = partes(a), y = partes(b);
  for (let i = 0; i < 4; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (y[i] ?? 0) - (x[i] ?? 0);
  return 0;
}
// Un minuto de memoria: muchos launchers abiertos a la vez no gastan el límite de GitHub.
const memoria = new Map<string, { hasta: number; lista: Version[] }>();
async function versiones(juego: string): Promise<Version[]> {
  const m = memoria.get(juego);
  if (m && m.hasta > Date.now()) return m.lista;
  const j = JUEGOS[juego];
  const r = await fetch(`${GH}/repos/${j.repo}/releases?per_page=50`, { headers: cab("application/vnd.github+json") });
  if (!r.ok) {
    await r.body?.cancel();
    console.error("GitHub, versiones", juego, r.status); // 401: clave caducada · 404: la clave no tiene acceso a ese repositorio
    throw caido();
  }
  const lista: Version[] = [];
  for (const x of (await r.json()) as Release[]) {
    const version = /^v(\d{1,5}(?:\.\d{1,5}){1,3})$/.exec(x.tag_name)?.[1];
    if (!version || x.draft) continue;
    const de = (n: string) => x.assets.find((a) => a.name === n && a.state === "uploaded");
    const zip = de(`${j.archivo}_v${version}.zip`), ficha = de(`catalog-${juego}.json`);
    if (zip && ficha) lista.push({ version, pruebas: x.prerelease, fecha: x.published_at, notas: (x.body ?? "").trim().slice(0, 8000), zip, ficha });
  }
  lista.sort((a, b) => masNueva(a.version, b.version));
  memoria.set(juego, { hasta: Date.now() + 60000, lista });
  return lista;
}
const fichas = new Map<string, Record<string, unknown>>(); // por archivo: si se vuelve a subir, cambia su dirección
async function leerFicha(v: Version) {
  const ya = fichas.get(v.ficha.url);
  if (ya) return ya;
  if (v.ficha.size > 20000) throw caido();
  const r = await fetch(await enlace(v.ficha));
  if (!r.ok) { await r.body?.cancel(); throw caido(); }
  const f = await r.json().catch(() => { throw caido(); });
  fichas.set(v.ficha.url, f);
  return f;
}

// ---------- Rutas ----------
async function pedir(req: Request, bajar: boolean) {
  const c = await req.json().catch(() => ({}));
  if (typeof c?.juego !== "string" || !Object.hasOwn(JUEGOS, c.juego)) throw new Fallo(404, "Ese juego no existe.");
  const { pruebas, owner, canales = {} } = await permiso(req, c.juego, bajar);
  const todas = (await versiones(c.juego)).map((v) => ({ ...v, canal: canales[v.version] ?? (v.pruebas ? "pruebas" : "estable") }));
  return { juego: c.juego as string, version: c.version, owner, todas, lista: todas.filter((v) => v.canal === "estable" || (pruebas && v.canal === "pruebas")) };
}
async function version(req: Request) {
  const { juego, lista } = await pedir(req, false);
  const noticias = (v: Version) => (v.notas ? [{ date: "", title: `${JUEGOS[juego].titulo} v${v.version}`, body: v.notas }] : []);
  const v = lista[0];
  if (!v) return json({ catalogo: null, historial: [] });
  // La firma la comprueba el launcher: aquí solo se añaden las novedades.
  const catalogo = { ...await leerFicha(v), news: noticias(v) };
  return json({ catalogo, canal: v.canal, publicada: v.fecha, historial: lista.map((x) => ({ version: x.version, news: noticias(x) })) });
}
async function versionesDueno(req: Request) {
  const { owner, todas } = await pedir(req, false);
  if (!owner) throw new Fallo(403, "Solo la cuenta del estudio puede hacer esto.");
  return json({ versiones: todas.map((v) => ({ version: v.version, canal: v.canal, tamano: v.zip.size, fecha: v.fecha })) });
}
async function descarga(req: Request) {
  const { lista, version: pedida } = await pedir(req, true);
  const v = lista.find((x) => x.version === pedida);
  if (!v) throw new Fallo(404, "Esa versión ya no está disponible.");
  return json({ url: await enlace(v.zip) });
}

const rutas: Record<string, (r: Request) => Promise<Response>> = { version, versiones: versionesDueno, descarga };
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

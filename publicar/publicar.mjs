#!/usr/bin/env node
// Publica una versión de ECLIPSE: firma el .exe (o la carpeta con sus .dll), lo sube al repositorio privado de descargas y registra su ficha.
// Sin dependencias (Node 20 o superior). Las claves llegan por variables de entorno y nunca se muestran.
//   node publicar.mjs --exe ECLIPSE.exe --build 12 --version 0.112 --notas notas.md [--canal pruebas|estable] [--inactiva]
//   node publicar.mjs --carpeta salida --build 13 …     (ECLIPSE.exe y todo lo que tenga al lado, en un .zip)
import { createHash, createPrivateKey, sign } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { createReadStream, mkdtempSync, readdirSync, readFileSync, statSync, utimesSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const arg = (n) => { const i = process.argv.indexOf('--' + n); return i < 0 ? undefined : process.argv[i + 1]; };
const fin = (m) => { console.error('ERROR: ' + m); process.exit(1); };
const env = (k) => (process.env[k] || '').trim() || fin('falta ' + k);

const carpeta = arg('carpeta') && resolve(arg('carpeta')), exe = carpeta ? join(carpeta, 'ECLIPSE.exe') : arg('exe') || fin('falta --exe o --carpeta'), build = Number(arg('build')), version = arg('version') || fin('falta --version');
const canal = arg('canal') || 'pruebas', notas = arg('notas') ? readFileSync(arg('notas'), 'utf8').trim() : '';
if (!Number.isInteger(build) || build < 1) fin('--build debe ser un número entero mayor que 0');
if (!['pruebas', 'estable'].includes(canal)) fin('--canal debe ser pruebas o estable');
if (!/^[\w.-]{1,32}$/.test(version)) fin('--version solo admite letras, números, punto, guion y _');
if (notas.length > 8000) fin('las notas pasan de 8000 caracteres');

const repo = env('DESCARGAS_REPO'), token = env('DESCARGAS_TOKEN'), servidor = env('SUPABASE_URL').replace(/\/$/, '');
const semilla = env('ECLIPSE_FIRMA_PRIVADA');
if (!/^[0-9a-f]{64}$/i.test(semilla)) fin('ECLIPSE_FIRMA_PRIVADA no tiene el formato correcto');
const clave = createPrivateKey({ key: Buffer.concat([Buffer.from('302e020100300506032b657004220420', 'hex'), Buffer.from(semilla, 'hex')]), format: 'der', type: 'pkcs8' });
const firmar = (t) => sign(null, Buffer.from(t), clave).toString('hex');

const cab = await new Promise((ok, mal) => createReadStream(exe, { end: 1 }).on('data', ok).on('error', mal)).catch(() => fin('no se encuentra ' + exe));
if (cab.toString('latin1') !== 'MZ') fin('ese archivo no es un .exe de Windows');
/** Comprime la carpeta. Con los mismos archivos sale siempre el mismo .zip, así se puede repetir una subida cortada. */
function comprimir() {
  const lista = readdirSync(carpeta, { recursive: true }).map((f) => f.replaceAll('\\', '/')).filter((f) => statSync(join(carpeta, f)).isFile()).sort();
  if (lista.some((f) => /(^|\/)epic\.cfg$/i.test(f))) fin('la carpeta lleva epic.cfg: quítalo. Los datos de Epic los pasa el launcher');
  const raro = lista.find((f) => /(^|\/)\.|\.(pdb|lib|exp|zip|log|cfg|env|pem|key)$/i.test(f) || /[\r\n]/.test(f));
  if (raro) fin(`en la carpeta sobra ${raro}: deja solo lo que necesita el jugador`);
  if (!lista.some((f) => /\.dll$/i.test(f))) fin('en la carpeta no hay ningún .dll. Si es un solo .exe, usa --exe');
  const fecha = new Date('2000-01-01T00:00:00Z'), zip = join(mkdtempSync(join(tmpdir(), 'eclipse-')), 'ECLIPSE.zip');
  lista.forEach((f) => utimesSync(join(carpeta, f), fecha, fecha));
  execFileSync('zip', ['-q', '-X', '-D', zip, '-@'], { cwd: carpeta, input: lista.join('\n'), env: { ...process.env, TZ: 'UTC' } });
  console.log(`Carpeta: ${lista.join(', ')}`);
  return zip;
}
const subir = carpeta ? comprimir() : exe, nombre = carpeta ? 'ECLIPSE.zip' : 'ECLIPSE.exe';
const tamano = statSync(subir).size, GB = 1024 ** 3;
if (tamano >= 2 * GB) fin('el archivo pesa 2 GB o más y GitHub no lo admite');
if (tamano >= 1.7 * GB) console.log(`::warning::El archivo pesa ${(tamano / GB).toFixed(2)} GB. El máximo es 2 GB.`);
const h = createHash('sha256');
for await (const t of createReadStream(subir)) h.update(t);
const sha256 = h.digest('hex'), etiqueta = `build-${build}`, archivo = `${etiqueta}/${nombre}`;

// ---------- GitHub ----------
const API = (process.env.GITHUB_API_DESCARGAS || 'https://api.github.com') + '/repos/' + repo;
const gh = async (metodo, url, cuerpo, extra = {}) => {
  const r = await fetch(url.startsWith('http') ? url : API + url, { method: metodo, body: cuerpo, headers: { Accept: 'application/vnd.github+json', Authorization: 'Bearer ' + token, 'User-Agent': 'studio-eclipse', ...extra }, ...(cuerpo && typeof cuerpo !== 'string' ? { duplex: 'half' } : {}) });
  return { estado: r.status, v: await r.json().catch(() => null) };
};
const info = await gh('GET', '');
if (info.estado !== 200) fin(`no se puede entrar en ${repo} (${info.estado}). Revisa DESCARGAS_TOKEN`);
if (!info.v.private) fin(`${repo} es PÚBLICO. Tiene que ser privado: no se sube nada`);
let rel = await gh('GET', '/releases/tags/' + etiqueta);
if (rel.estado === 404) rel = await gh('POST', '/releases', JSON.stringify({ tag_name: etiqueta, name: `ECLIPSE ${version} (build ${build})`, prerelease: canal === 'pruebas' }));
if (rel.estado >= 300) fin(`GitHub no deja crear la Release (${rel.estado}). El repositorio necesita al menos un archivo, por ejemplo un README`);
const ya = rel.v.assets.find((a) => a.name === nombre);
if (ya && ya.state === 'uploaded' && ya.size === tamano && ya.digest === 'sha256:' + sha256) console.log('El archivo ya estaba subido.');
else {
  // Solo puede ser una subida a medias de este mismo build; si ya hay otro .exe completo, no se pisa.
  if (ya && ya.state === 'uploaded') fin(`el build ${build} ya tiene otro archivo. Usa un número mayor`);
  if (ya) await gh('DELETE', ya.url);
  console.log(`Subiendo ${(tamano / 1048576).toFixed(0)} MB…`);
  const sube = await gh('POST', rel.v.upload_url.replace(/\{.*$/, '') + '?name=' + nombre, createReadStream(subir), { 'Content-Type': 'application/octet-stream', 'Content-Length': String(tamano) });
  if (sube.estado !== 201) fin(`falló la subida (${sube.estado}). Vuelve a lanzar el proceso`);
}

// ---------- Ficha ----------
const ficha = { build, version, archivo, tamano, sha256, notas, canal, activa: !process.argv.includes('--inactiva'), firma: firmar(`ECLIPSE-BUILD-v${carpeta ? 2 : 1}|${build}|${version}|${archivo}|${tamano}|${sha256}`), fecha: new Date().toISOString() };
const texto = JSON.stringify(ficha);
const r = await fetch(servidor + '/functions/v1/eclipse/registrar', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-firma': firmar(texto) }, body: texto });
const v = await r.json().catch(() => ({}));
if (!r.ok) fin(`no se registró la ficha (${r.status}): ${v.error || 'sin respuesta'}`);
console.log(`Listo: ECLIPSE ${version}, build ${build}, canal ${canal}. sha256 ${sha256}`);

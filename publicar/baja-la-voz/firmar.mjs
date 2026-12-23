#!/usr/bin/env node
// Comprueba el .zip de una versión de Baja la voz y crea su ficha firmada para el launcher STUDIO ECLIPSE.
//   node firmar.mjs v3.5 carpeta     (en la carpeta tiene que estar BajaLaVoz_v3.5.zip)
// La clave llega por ECLIPSE_FIRMA_PRIVADA y nunca se muestra.
import { createHash, createPrivateKey, createPublicKey, sign } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { createReadStream, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const JUEGO = 'bajalavoz', EXE = 'BajaLaVoz.exe', PUBLICA = 'da474584e71c92b58a212c024fadff7ebbc941525980e9d3f1421187e28e5cdf';
const fin = (m) => { console.error('::error::' + m); process.exit(1); };
const [etiqueta = '', carpeta = '.'] = process.argv.slice(2);
const version = /^v(\d{1,5}(?:\.\d{1,5}){1,3})$/.exec(etiqueta)?.[1] || fin('La etiqueta tiene que ser como v3.5');
const zip = `BajaLaVoz_v${version}.zip`, ruta = join(carpeta, zip);

let tamano = 0;
try { tamano = statSync(ruta).size; } catch { fin(`Falta ${zip} en la versión`); }
if (tamano >= 2 * 1024 ** 3) fin('El .zip pesa 2 GB o más y GitHub no lo admite');
let dentro;
try { execFileSync('unzip', ['-tqq', ruta]); dentro = execFileSync('unzip', ['-Z1', ruta], { maxBuffer: 1e8 }).toString().split('\n').filter(Boolean); } catch { fin(`${zip} está dañado`); }
if (dentro.some((f) => f.startsWith('/') || f.includes('\\') || f.split('/').includes('..') || /^[a-z]:/i.test(f))) fin('El .zip tiene rutas no válidas');
const juntos = dentro.every((f) => f.includes('/')) && new Set(dentro.map((f) => f.split('/')[0])).size === 1; // todo dentro de una carpeta: también vale
const raiz = dentro.map((f) => (juntos ? f.slice(f.indexOf('/') + 1) : f)).filter((f) => f && !f.endsWith('/'));
if (!raiz.includes(EXE)) fin(`${EXE} tiene que estar en la raíz del .zip`);
if (raiz.filter((f) => /\.txt$/i.test(f)).length < 2) fin('Faltan las licencias .txt en el .zip');
if (raiz.some((f) => /(^|\/)epic\.cfg$/i.test(f))) fin('El .zip lleva epic.cfg: quítalo. Los datos de Epic los pasa el launcher');

const h = createHash('sha256');
for await (const t of createReadStream(ruta)) h.update(t);
const sha256 = h.digest('hex');

const semilla = (process.env.ECLIPSE_FIRMA_PRIVADA || '').trim();
if (!/^[0-9a-f]{64}$/i.test(semilla)) fin('Falta el secreto ECLIPSE_FIRMA_PRIVADA, o no tiene 64 caracteres');
const clave = createPrivateKey({ key: Buffer.concat([Buffer.from('302e020100300506032b657004220420', 'hex'), Buffer.from(semilla, 'hex')]), format: 'der', type: 'pkcs8' });
if (createPublicKey(clave).export({ format: 'der', type: 'spki' }).subarray(-32).toString('hex') !== PUBLICA) fin('Esa clave no es la de STUDIO ECLIPSE');
const sig = sign(null, Buffer.from(`ECLIPSE-CATALOG-v2|${JUEGO}|${version}|${EXE}|${zip}|${tamano}|${sha256}`), clave).toString('hex');
writeFileSync(join(carpeta, `catalog-${JUEGO}.json`), JSON.stringify({ game: JUEGO, version, pak: zip, exe: EXE, size: tamano, sha256, sig, news: [] }, null, 1));
console.log(`Lista: ${zip}, ${(tamano / 1048576).toFixed(1)} MB, ${raiz.length} archivos`);

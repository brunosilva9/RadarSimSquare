#!/usr/bin/env node
/**
 * backlog-comments.mjs — lo que deja el ATC en `#/backlog` del radar (N-14). Solo lectura.
 *
 *   node tools/backlog-comments.mjs            # todo, con «NUEVO» en lo que no se había leído
 *   node tools/backlog-comments.mjs --nuevos   # solo lo nuevo o editado desde la última lectura
 *   node tools/backlog-comments.mjs --leido    # da todo por leído sin listarlo
 *   node tools/backlog-comments.mjs N-13       # solo los de N-13
 *   node tools/backlog-comments.mjs general    # solo «Sugerencias y errores»
 *
 * Quien trabaja un ítem lee antes sus comentarios (skill `backlog`): ahí están las fuentes y los
 * valores que el ATC no puede dejar en el repositorio. «Sugerencias y errores» no es un ítem: sale
 * primero, con el tipo de cada entrada. Marca como cerrado el ítem que ya no está en
 * docs/BACKLOG.md, porque sus comentarios se conservan.
 *
 * Lee `radarBacklogComments` con la credencial de administrador (`tools/serviceAccountKey.json`, que
 * no se versiona, o la ruta de GOOGLE_APPLICATION_CREDENTIALS), que no pasa por las reglas: lee
 * aunque la regla no esté publicada. No escribe nada.
 *
 * La marca de lectura es local (`tools/.backlog-comments-read.json`, tampoco versionada): guarda el
 * `updatedAt` de cada entrada ya vista, así que «nuevo» no depende del reloj de esta máquina ni de
 * cuándo se corrió por última vez. Una entrada es nueva si no estaba, y vuelve a serlo si el ATC la
 * editó. La marca solo se mueve cuando se listan todas: pedir un ítem suelto no puede dar por leído
 * el resto.
 */

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { cert, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

const here = dirname(fileURLToPath(import.meta.url));
const keyPath = process.env.GOOGLE_APPLICATION_CREDENTIALS || join(here, 'serviceAccountKey.json');
if (!existsSync(keyPath)) {
  console.error('Falta la credencial: tools/serviceAccountKey.json, o GOOGLE_APPLICATION_CREDENTIALS con su ruta.');
  process.exit(1);
}
initializeApp({ credential: cert(JSON.parse(readFileSync(keyPath, 'utf8'))) });

// Los mismos valores que apps/radar/src/backlog/backlog.ts y el firestore.rules de ATCsimS.
const COLLECTION = 'radarBacklogComments';
const FEEDBACK_ITEM = 'general';
const KIND_LABEL = { recomendacion: 'Recomendación', sugerencia: 'Sugerencia', error: 'Error' };
const MARK_PATH = join(here, '.backlog-comments-read.json');
const OPTIONS = ['--nuevos', '--leido'];

/** `{ id: updatedAt }` de lo ya leído, o null si nunca se leyó (o la marca quedó ilegible). */
function readMark() {
  try {
    const data = JSON.parse(readFileSync(MARK_PATH, 'utf8'));
    const seen = data?.entradas;
    return typeof seen === 'object' && seen !== null ? seen : null;
  } catch {
    return null;
  }
}

/** La marca es una comodidad: si no se puede guardar, se avisa y la lectura sigue valiendo. */
function writeMark(comments) {
  const entradas = {};
  for (const c of comments) entradas[c.id] = c.updatedAt;
  try {
    writeFileSync(MARK_PATH, `${JSON.stringify({ leido: new Date().toISOString(), entradas }, null, 2)}\n`);
  } catch (err) {
    console.error(`Aviso: no se pudo guardar la marca de lectura en ${MARK_PATH} (${err.message}).`);
  }
}

const args = process.argv.slice(2);
const flags = args.filter((a) => a.startsWith('-'));
const unknown = flags.filter((f) => !OPTIONS.includes(f));
if (unknown.length > 0) {
  console.error(`Opción desconocida: ${unknown.join(', ')}. Las que hay son ${OPTIONS.join(' y ')}.`);
  process.exit(1);
}
const onlyNew = flags.includes('--nuevos');
const markOnly = flags.includes('--leido');
const wanted = new Set(args.filter((a) => !a.startsWith('-')).map((a) => a.toUpperCase()));

const backlog = readFileSync(resolve(here, '..', 'docs', 'BACKLOG.md'), 'utf8');
const openItems = new Set([...backlog.matchAll(/^### ([NM]-\d+)/gm)].map((m) => m[1]));
// Un ítem que pasó de Maybe a Next conserva el anterior entre paréntesis: sus comentarios quedaron
// con el identificador viejo y no son de un ítem cerrado, sino del mismo trabajo con otro número.
const promoted = new Map([...backlog.matchAll(/^### (N-\d+) \((M-\d+)\)/gm)].map((m) => [m[2], m[1]]));

/** Vacío si el ítem sigue en el backlog; si no, a dónde fue a parar. */
const state = (id) => (openItems.has(id) ? '' : promoted.has(id) ? ` → ${promoted.get(id)}` : ' (cerrado)');

const stamp = (ms) => new Date(ms).toISOString().slice(0, 16).replace('T', ' ') + ' UTC';

const snap = await getFirestore().collection(COLLECTION).get();
const all = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
const seen = readMark();
const isNew = (c) => seen === null || seen[c.id] === undefined || c.updatedAt > seen[c.id];
const nuevas = all.filter(isNew).length;

if (markOnly) {
  writeMark(all);
  console.log(`Leídas las ${all.length} entradas de ${COLLECTION}; ${nuevas} eran nuevas o editadas.`);
  process.exit(0);
}

if (seen === null) console.log('\nPrimera lectura: no hay marca anterior, así que todo cuenta como nuevo.');

let list = all;
if (wanted.size > 0) list = list.filter((c) => wanted.has(String(c.itemId).toUpperCase()));
if (onlyNew) list = list.filter(isNew);

const byItem = new Map();
for (const c of list) {
  if (!byItem.has(c.itemId)) byItem.set(c.itemId, []);
  byItem.get(c.itemId).push(c);
}

if (byItem.size === 0) {
  const scope = wanted.size > 0 ? ` de ${[...wanted].join(', ')}` : '';
  console.log(onlyNew ? `Sin novedades${scope}: ${all.length} entradas, todas leídas.` : `Sin comentarios${scope}.`);
  process.exit(0);
}

const ids = [...byItem.keys()].sort((a, b) => (a === FEEDBACK_ITEM ? -1 : b === FEEDBACK_ITEM ? 1 : a.localeCompare(b, 'es', { numeric: true })));
for (const id of ids) {
  const items = byItem.get(id).sort((a, b) => a.createdAt - b.createdAt);
  const plural = items.length === 1 ? '' : 's';
  if (id === FEEDBACK_ITEM) console.log(`\nSugerencias y errores · ${items.length} entrada${plural}`);
  else console.log(`\n${id}${state(id)} · ${items.length} comentario${plural}`);
  for (const c of items) {
    const edited = c.updatedAt - c.createdAt > 1000 ? `, editado ${stamp(c.updatedAt)}` : '';
    const kind = c.kind ? `[${KIND_LABEL[c.kind] ?? c.kind}] ` : '';
    // En `--nuevos` sobra la marca: ahí todo lo que se imprime es nuevo.
    const tag = !onlyNew && isNew(c) ? 'NUEVO · ' : '';
    console.log(`\n  ${tag}${kind}${stamp(c.createdAt)} · ${c.authorEmail || 'sin autor'}${edited}`);
    for (const line of String(c.text).split('\n')) console.log(`    ${line}`);
  }
}

console.log('');
if (wanted.size > 0) {
  console.log(`La marca de lectura no se movió: se pidió ${[...wanted].join(', ')} y no todo. Hay ${nuevas} entrada(s) nueva(s) en total.`);
} else {
  writeMark(all);
  console.log(nuevas === 0 ? 'Nada nuevo desde la última lectura.' : `${nuevas} entrada(s) nueva(s) o editada(s); quedan leídas.`);
}
console.log('');

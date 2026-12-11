#!/usr/bin/env node
/**
 * backlog-comments.mjs — lo que deja el ATC en `#/backlog` del radar (N-14). Solo lectura.
 *
 *   node tools/backlog-comments.mjs            # todo: «Sugerencias y errores» y cada ítem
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
 */

import { existsSync, readFileSync } from 'node:fs';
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

const backlog = readFileSync(resolve(here, '..', 'docs', 'BACKLOG.md'), 'utf8');
const openItems = new Set([...backlog.matchAll(/^### ([NM]-\d+)/gm)].map((m) => m[1]));

const args = process.argv.slice(2);
const wanted = new Set(args.map((a) => a.toUpperCase()));
const stamp = (ms) => new Date(ms).toISOString().slice(0, 16).replace('T', ' ') + ' UTC';

const snap = await getFirestore().collection(COLLECTION).get();
const byItem = new Map();
for (const d of snap.docs) {
  const c = d.data();
  if (wanted.size > 0 && !wanted.has(String(c.itemId).toUpperCase())) continue;
  if (!byItem.has(c.itemId)) byItem.set(c.itemId, []);
  byItem.get(c.itemId).push(c);
}

if (byItem.size === 0) {
  console.log(args.length > 0 ? `Sin comentarios para ${args.join(', ')}.` : 'Sin comentarios.');
  process.exit(0);
}

const ids = [...byItem.keys()].sort((a, b) => (a === FEEDBACK_ITEM ? -1 : b === FEEDBACK_ITEM ? 1 : a.localeCompare(b, 'es', { numeric: true })));
for (const id of ids) {
  const list = byItem.get(id).sort((a, b) => a.createdAt - b.createdAt);
  const plural = list.length === 1 ? '' : 's';
  if (id === FEEDBACK_ITEM) console.log(`\nSugerencias y errores · ${list.length} entrada${plural}`);
  else console.log(`\n${id}${openItems.has(id) ? '' : ' (cerrado)'} · ${list.length} comentario${plural}`);
  for (const c of list) {
    const edited = c.updatedAt - c.createdAt > 1000 ? `, editado ${stamp(c.updatedAt)}` : '';
    const kind = c.kind ? `[${KIND_LABEL[c.kind] ?? c.kind}] ` : '';
    console.log(`\n  ${kind}${stamp(c.createdAt)} · ${c.authorEmail || 'sin autor'}${edited}`);
    for (const line of String(c.text).split('\n')) console.log(`    ${line}`);
  }
}
console.log('');

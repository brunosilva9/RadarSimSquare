/**
 * Guarda el registro de un ejercicio en `radarRuns` (N-08). Es la única escritura del modo
 * individual: nada se escribe mientras se juega (PLAN.md §5.2), y esta la pide el alumno al
 * terminar, con un botón.
 *
 * Las reglas de `radarRuns` viven en el `firestore.rules` de ATCsimS (anexo B de PLAN.md); hasta
 * que se apliquen en la consola, la base rechaza la escritura y la pantalla lo dice.
 */

import { addDoc, Bytes, collection } from 'firebase/firestore';

import { db } from '../lib/firebase.js';
import { MAX_LOG_BYTES, RUNS_COLLECTION, runDocument, SaveRunFailure, type RunFile } from '../runs/record.js';

/** Devuelve el id del documento creado. */
export async function saveRun(file: RunFile, uid: string): Promise<string> {
  const document = await runDocument(file, uid, Date.now());
  if (document.log.byteLength > MAX_LOG_BYTES) throw new SaveRunFailure('TOO_LARGE');
  const ref = await addDoc(collection(db, RUNS_COLLECTION), { ...document, log: Bytes.fromUint8Array(document.log) });
  return ref.id;
}

/**
 * Lectura y escritura de una sesión multipuesto en Firestore (N-09, PLAN.md §5).
 *
 * Cada función recibe la instancia de Firestore: la aplicación pasa la del proyecto y las pruebas,
 * una conectada al emulador. Las escrituras son pocas y en momentos precisos (PLAN.md §5.2): abrir,
 * sumarse, medir el reloj, cada evento, cada cambio del reloj, un *snapshot* por minuto y cerrar.
 * Ninguna lleva posiciones.
 */

import {
  Bytes,
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  type Firestore,
  type FirestoreError,
  type Unsubscribe,
} from 'firebase/firestore';

import { clockOffset, stateHash, type ClockSample, type SessionClock, type SessionEvent, type SessionState } from '@atcsims-radar/session';
import { DT_S } from '@atcsims-radar/sim';

import { gunzipJson, gzipJson } from '../lib/gzip.js';
import {
  eventDocId,
  fromEventDoc,
  SESSIONS_COLLECTION,
  snapshotDocId,
  toEventDoc,
  type EventDoc,
  type SessionDoc,
  type StationRole,
  type WorldPayload,
} from './documents.js';

export type MultiProblem = 'NO_SESSION' | 'NO_WORLD' | 'NO_CLOCK';

export class MultiFailure extends Error {
  readonly problem: MultiProblem;
  constructor(problem: MultiProblem) {
    super(problem);
    this.problem = problem;
  }
}

const sessionRef = (db: Firestore, id: string) => doc(db, SESSIONS_COLLECTION, id);

/**
 * Abre la sesión. Primero el documento y después la base: las reglas dejan escribir la base solo
 * a quien ya figura como anfitrión.
 */
export async function createRadarSession(
  db: Firestore,
  hostUid: string,
  world: WorldPayload,
  clock: SessionClock,
  engineVersion: string,
  nowMs: number,
): Promise<string> {
  const ref = doc(collection(db, SESSIONS_COLLECTION));
  const session: SessionDoc = {
    hostUid,
    participants: { [hostUid]: 'instructor' },
    engineVersion,
    dtMs: DT_S * 1000,
    clock,
    status: 'OPEN',
    createdAt: nowMs,
    updatedAt: nowMs,
  };
  await setDoc(ref, session);
  const packed = await gzipJson(world);
  await setDoc(doc(ref, 'world', 'base'), {
    data: Bytes.fromUint8Array(packed.data),
    bytes: packed.size,
    engineVersion,
    createdAt: nowMs,
    updatedAt: nowMs,
  });
  return ref.id;
}

/** Se suma a la sesión (si no estaba) y trae lo necesario para abrir su motor. */
export async function joinRadarSession(
  db: Firestore,
  sessionId: string,
  uid: string,
  role: StationRole,
  nowMs: number,
): Promise<{ readonly session: SessionDoc; readonly world: WorldPayload }> {
  const ref = sessionRef(db, sessionId);
  const snap = await getDoc(ref);
  if (!snap.exists()) throw new MultiFailure('NO_SESSION');
  let session = snap.data() as SessionDoc;
  if (session.participants[uid] === undefined) {
    // Sumarse antes de leer la base: las reglas solo se la muestran a los participantes.
    await updateDoc(ref, { [`participants.${uid}`]: role, updatedAt: nowMs });
    session = { ...session, participants: { ...session.participants, [uid]: role } };
  }
  return { session, world: await readWorld(db, sessionId) };
}

export async function readWorld(db: Firestore, sessionId: string): Promise<WorldPayload> {
  const snap = await getDoc(doc(sessionRef(db, sessionId), 'world', 'base'));
  if (!snap.exists()) throw new MultiFailure('NO_WORLD');
  return gunzipJson<WorldPayload>((snap.data() as { data: Bytes }).data.toUint8Array());
}

/**
 * Desfase del reloj local con el del servidor: escribe la hora del servidor en su propio documento
 * y la lee de vuelta, varias veces, y se queda con la medición de menos demora (`clockOffset`).
 */
export async function measureOffset(
  db: Firestore,
  sessionId: string,
  uid: string,
  samples = 3,
  now: () => number = Date.now,
): Promise<number> {
  const ref = doc(sessionRef(db, sessionId), 'pings', uid);
  const taken: ClockSample[] = [];
  for (let i = 0; i < samples; i++) {
    const sentMs = now();
    await setDoc(ref, { at: serverTimestamp(), updatedAt: sentMs });
    const receivedMs = now();
    const at = (await getDoc(ref)).get('at') as unknown;
    if (at instanceof Timestamp) taken.push({ sentMs, serverMs: at.toMillis(), receivedMs });
  }
  const offset = clockOffset(taken);
  if (offset === null) throw new MultiFailure('NO_CLOCK');
  return offset;
}

export async function publishEvent(db: Firestore, sessionId: string, event: SessionEvent, role: StationRole, nowMs: number): Promise<void> {
  await setDoc(doc(sessionRef(db, sessionId), 'events', eventDocId(event)), toEventDoc(event, role, nowMs));
}

/** Entrega los eventos nuevos, los propios incluidos: el puesto ignora los que ya tiene. */
export function watchEvents(
  db: Firestore,
  sessionId: string,
  onEvents: (events: SessionEvent[]) => void,
  onError: (error: FirestoreError) => void,
): Unsubscribe {
  return onSnapshot(
    collection(sessionRef(db, sessionId), 'events'),
    (snap) => {
      const added = snap
        .docChanges()
        .filter((change) => change.type === 'added')
        .map((change) => fromEventDoc(change.doc.data() as EventDoc));
      if (added.length > 0) onEvents(added);
    },
    onError,
  );
}

export function watchSession(
  db: Firestore,
  sessionId: string,
  onSession: (session: SessionDoc) => void,
  onError: (error: FirestoreError) => void,
): Unsubscribe {
  return onSnapshot(
    sessionRef(db, sessionId),
    (snap) => {
      if (snap.exists()) onSession(snap.data() as SessionDoc);
    },
    onError,
  );
}

/** Pausa, reanuda o cambia la velocidad. Lo hace el anfitrión. */
export async function updateClock(db: Firestore, sessionId: string, clock: SessionClock, nowMs: number): Promise<void> {
  await updateDoc(sessionRef(db, sessionId), { clock, updatedAt: nowMs });
}

export async function closeRadarSession(db: Firestore, sessionId: string, nowMs: number): Promise<void> {
  await updateDoc(sessionRef(db, sessionId), { status: 'CLOSED', updatedAt: nowMs });
}

/** El estado completo, comprimido, para que un puesto que llega tarde no rehaga desde el comienzo. */
export async function writeSnapshot(db: Firestore, sessionId: string, state: SessionState, nowMs: number): Promise<void> {
  const packed = await gzipJson(state);
  await setDoc(doc(sessionRef(db, sessionId), 'snapshots', snapshotDocId(state.sim.step)), {
    step: state.sim.step,
    state: Bytes.fromUint8Array(packed.data),
    hash: stateHash(state),
    bytes: packed.size,
    createdAt: nowMs,
    updatedAt: nowMs,
  });
}

/** El último *snapshot*, como JSON para `resumeSession`, o null si todavía no hay. */
export async function latestSnapshot(
  db: Firestore,
  sessionId: string,
): Promise<{ readonly step: number; readonly json: string; readonly hash: string } | null> {
  const snap = await getDocs(query(collection(sessionRef(db, sessionId), 'snapshots'), orderBy('step', 'desc'), limit(1)));
  const latest = snap.docs[0];
  if (latest === undefined) return null;
  const data = latest.data() as { step: number; state: Bytes; hash: string };
  const state = await gunzipJson<SessionState>(data.state.toUint8Array());
  return { step: data.step, json: JSON.stringify(state), hash: data.hash };
}

/** Todos los eventos publicados, para un puesto que entra. */
export async function readEvents(db: Firestore, sessionId: string, fromStep = 0): Promise<SessionEvent[]> {
  const snap = await getDocs(collection(sessionRef(db, sessionId), 'events'));
  return snap.docs.map((d) => fromEventDoc(d.data() as EventDoc)).filter((e) => e.step >= fromStep);
}

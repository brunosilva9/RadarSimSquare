/**
 * Las reglas de Firestore contra el emulador, con las escrituras reales de la aplicación: la
 * multipuesto (N-09), `radarRuns` (N-08) y los comentarios del backlog (N-14). Corre con `npm run test:emulator`, en el proyecto
 * `demo-radarsim`: nunca toca la base real.
 *
 * El radar comparte proyecto con ATCsimS, y un proyecto tiene un solo conjunto de reglas: el
 * `firestore.rules` de ATCsimS (su N-16). Aquí no hay copia: la prueba carga ese archivo entero,
 * el mismo que se pega en la consola, desde la rama `main` de ATCsimS. Para probar un cambio antes
 * de subirlo, `ATCSIMS_RULES` apunta al archivo local. Al terminar deja las reglas abiertas, como
 * las encuentran las otras pruebas del emulador.
 */

import { readFileSync } from 'node:fs';

import { deleteApp, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  addDoc,
  Bytes,
  collection,
  connectFirestoreEmulator,
  deleteDoc,
  doc,
  getDoc,
  getFirestore,
  serverTimestamp,
  setDoc,
  updateDoc,
  type Firestore,
} from 'firebase/firestore';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { ENGINE_VERSION, openSession, type RunLog, type SessionEvent, type SessionSetup } from '@atcsims-radar/session';

import { scenarioPlans, SSR_BLOCKS } from '../../../packages/fdp/test/harness.js';
import { mssr, psr } from '../../../packages/rdp/test/harness.js';
import { scenario, scenarioSpecs, testBase } from '../../../packages/sim/test/fixtures.js';
import { SESSIONS_COLLECTION, eventDocId, toEventDoc, worldPayload } from '../src/multi/documents.js';
import {
  closeRadarSession,
  createRadarSession,
  joinRadarSession,
  latestSnapshot,
  measureOffset,
  publishEvent,
  readEvents,
  readWorld,
  updateClock,
  writeSnapshot,
} from '../src/multi/firestore.js';
import { encodePayload, PAYLOAD_VERSION } from '@brunosilva9/atcsims-core';

import { FEEDBACK_ITEM } from '../src/backlog/backlog.js';
import { BACKLOG_COMMENTS_COLLECTION, addComment, editComment, listComments, removeComment } from '../src/backlog/comments.js';
import { readRecipeBank } from '../src/lib/bank.js';
import { openingClock } from '../src/multi/open.js';
import { loadNavBase } from '../src/navdata/load.js';
import { RUNS_COLLECTION, runDocument, runFile } from '../src/runs/record.js';
import { buildRecipe, readLink } from '../src/world/atcsims.js';
import { demoDefinition, type ExerciseDefinition } from '../src/world/definition.js';
import { exerciseBase, RECIPE } from './fixtures.js';

const EMULATOR = process.env['FIRESTORE_EMULATOR_HOST'] ?? '127.0.0.1:8089';
const PROJECT = 'demo-radarsim';

const OPEN_RULES = `rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /{document=**} { allow read, write: if true; }
  }
}`;

const ATCSIMS_RULES_URL = 'https://raw.githubusercontent.com/brunosilva9/ATCsimS/main/firestore.rules';

/** El `firestore.rules` de ATCsimS: el de `ATCSIMS_RULES` si se indica, o el de su rama `main`. */
async function atcsimsRules(): Promise<string> {
  const local = process.env['ATCSIMS_RULES'];
  if (local !== undefined && local !== '') return readFileSync(local, 'utf8');
  const response = await fetch(ATCSIMS_RULES_URL);
  if (!response.ok) throw new Error(`No se pudo leer firestore.rules de ATCsimS: ${response.status}`);
  return response.text();
}

async function setRules(content: string): Promise<void> {
  const response = await fetch(`http://${EMULATOR}/emulator/v1/projects/${PROJECT}:securityRules`, {
    method: 'PUT',
    body: JSON.stringify({ rules: { files: [{ name: 'firestore.rules', content }] } }),
  });
  if (!response.ok) throw new Error(`El emulador rechazó las reglas: ${response.status} ${await response.text()}`);
}

const apps: FirebaseApp[] = [];

/** Un cliente con la sesión iniciada como `uid`, o sin sesión. */
function client(uid: string | null): Firestore {
  const app = initializeApp({ projectId: PROJECT, apiKey: 'demo-key' }, `${uid ?? 'anon'}-${apps.length}`);
  apps.push(app);
  const db = getFirestore(app);
  const [host, port] = EMULATOR.split(':');
  connectFirestoreEmulator(db, host ?? '127.0.0.1', Number(port), uid === null ? {} : { mockUserToken: { sub: uid } });
  return db;
}

const denied = (pending: Promise<unknown>) => expect(pending).rejects.toMatchObject({ code: 'permission-denied' });

/** Los roles de `users/{uid}` en ATCsimS, con el de pseudopiloto que agrega su N-16. */
const USERS = {
  'uid-adm': 'admin',
  'uid-adm2': 'admin',
  'uid-ins': 'instructor',
  'uid-ins2': 'instructor',
  'uid-ctl': 'student',
  'uid-ctl2': 'student',
  'uid-pil': 'pseudopiloto',
  'uid-out': 'student',
} as const;

const base = testBase({ qnhHpa: 1009 });
const setup: SessionSetup = {
  base,
  sensors: [psr(), mssr()],
  fdp: { qnhHpa: base.qnhHpa, ssrBlocks: SSR_BLOCKS },
  seed: 7,
  aircraft: scenarioSpecs(4),
  plans: scenarioPlans(scenario(base, 4)),
  pilotMode: 'PSEUDOPILOT',
};
const definition = demoDefinition({ aircraft: setup.aircraft, plans: setup.plans }, 4);

const db = {} as Record<keyof typeof USERS | 'anon', Firestore>;
let sessionId = '';
let rules = '';

beforeAll(async () => {
  await setRules(OPEN_RULES);
  const seeder = client(null);
  for (const [uid, role] of Object.entries(USERS)) await setDoc(doc(seeder, 'users', uid), { role });
  await setDoc(doc(seeder, 'fixes', 'TEST'), { id: 'TEST' });
  await setDoc(doc(seeder, 'scenarios', 'TEST'), { name: 'TEST' });
  await setDoc(doc(seeder, 'radarScenarios', 'TEST'), { name: 'TEST' });
  rules = await atcsimsRules();
  await setRules(rules);
  for (const uid of Object.keys(USERS) as (keyof typeof USERS)[]) db[uid] = client(uid);
  db.anon = client(null);
});

afterAll(async () => {
  await setRules(OPEN_RULES);
  for (const app of apps) await deleteApp(app);
});

const instruction = (author: string, seq: number): SessionEvent => ({
  kind: 'INSTRUCTION',
  step: 40 + seq,
  author,
  seq,
  aircraftId: 'AC00',
  instructionId: `${author}-tx${seq}/0`,
  instruction: { kind: 'HEADING', headingDeg: 270, turn: null },
});

describe('reglas de la multipuesto', () => {
  it('abre la sesión un instructor, como anfitrión; un alumno no', async () => {
    sessionId = await createRadarSession(db['uid-ins'], 'uid-ins', worldPayload(setup, definition), openingClock(Date.now()), ENGINE_VERSION, Date.now());
    expect(sessionId).not.toBe('');
    await denied(createRadarSession(db['uid-ctl'], 'uid-ctl', worldPayload(setup, definition), openingClock(Date.now()), ENGINE_VERSION, Date.now()));
    // Tampoco a nombre de otro.
    await denied(createRadarSession(db['uid-ins2'], 'uid-ins', worldPayload(setup, definition), openingClock(Date.now()), ENGINE_VERSION, Date.now()));
  });

  it('cada uno se suma con su puesto; el de pseudopiloto pide ese rol o el de instructor', async () => {
    const ctl = await joinRadarSession(db['uid-ctl'], sessionId, 'uid-ctl', 'alumno', Date.now());
    expect(ctl.world.setup.seed).toBe(7);
    await joinRadarSession(db['uid-pil'], sessionId, 'uid-pil', 'pseudopiloto', Date.now());
    await joinRadarSession(db['uid-ins2'], sessionId, 'uid-ins2', 'pseudopiloto', Date.now());
    await denied(joinRadarSession(db['uid-ctl2'], sessionId, 'uid-ctl2', 'pseudopiloto', Date.now()));
    // Nadie se suma como instructor: ese puesto es del anfitrión.
    await denied(joinRadarSession(db['uid-ctl2'], sessionId, 'uid-ctl2', 'instructor', Date.now()));
    // El anfitrión ya figura: entra sin escribir.
    expect((await joinRadarSession(db['uid-ins'], sessionId, 'uid-ins', 'instructor', Date.now())).session.participants).toEqual({
      'uid-ins': 'instructor',
      'uid-ctl': 'alumno',
      'uid-pil': 'pseudopiloto',
      'uid-ins2': 'pseudopiloto',
    });
  });

  it('quien no participa ve que la sesión existe, pero no el ejercicio ni los eventos', async () => {
    expect((await getDoc(doc(db['uid-out'], SESSIONS_COLLECTION, sessionId))).exists()).toBe(true);
    await denied(readWorld(db['uid-out'], sessionId));
    await denied(readEvents(db['uid-out'], sessionId));
    await denied(getDoc(doc(db.anon, SESSIONS_COLLECTION, sessionId)));
  });

  it('cada uno mide su reloj en su propio documento', async () => {
    expect(Number.isFinite(await measureOffset(db['uid-ctl'], sessionId, 'uid-ctl', 1))).toBe(true);
    await denied(setDoc(doc(db['uid-ctl'], SESSIONS_COLLECTION, sessionId, 'pings', 'uid-pil'), { at: serverTimestamp(), updatedAt: 0 }));
    await denied(measureOffset(db['uid-out'], sessionId, 'uid-out', 1));
  });

  it('los eventos son de quien los firma, con su puesto, y no se cambian', async () => {
    await publishEvent(db['uid-ctl'], sessionId, instruction('uid-ctl', 0), 'alumno', Date.now());
    await publishEvent(db['uid-ins'], sessionId, { kind: 'SENSOR', step: 60, author: 'uid-ins', seq: 0, sensorId: 'mssr-test', enabled: false }, 'instructor', Date.now());
    await denied(publishEvent(db['uid-ctl'], sessionId, instruction('uid-pil', 1), 'alumno', Date.now()));
    await denied(publishEvent(db['uid-ctl'], sessionId, instruction('uid-ctl', 2), 'pseudopiloto', Date.now()));
    await denied(publishEvent(db['uid-out'], sessionId, instruction('uid-out', 0), 'alumno', Date.now()));
    // Reescribirlo es cambiarlo.
    await denied(publishEvent(db['uid-ctl'], sessionId, instruction('uid-ctl', 0), 'alumno', Date.now()));
    // Un campo de más tampoco.
    const extra = { ...toEventDoc(instruction('uid-ctl', 3), 'alumno', Date.now()), note: 'x' };
    await denied(setDoc(doc(db['uid-ctl'], SESSIONS_COLLECTION, sessionId, 'events', eventDocId(instruction('uid-ctl', 3))), extra));
    expect((await readEvents(db['uid-pil'], sessionId)).map((e) => `${e.author}/${e.seq}`).sort()).toEqual(['uid-ctl/0', 'uid-ins/0']);
  });

  it('un participante no cambia el puesto de otro ni quién es el anfitrión', async () => {
    const ref = doc(db['uid-ctl'], SESSIONS_COLLECTION, sessionId);
    await denied(updateDoc(ref, { 'participants.uid-pil': 'alumno', updatedAt: Date.now() }));
    await denied(updateDoc(ref, { hostUid: 'uid-ctl', updatedAt: Date.now() }));
  });

  it('solo el anfitrión maneja el reloj, guarda snapshots y cierra; un snapshot no se reescribe', async () => {
    const clock = { ...openingClock(Date.now()), paused: false };
    await denied(updateClock(db['uid-ctl'], sessionId, clock, Date.now()));
    await updateClock(db['uid-ins'], sessionId, clock, Date.now());

    const state = openSession(setup).state;
    await denied(writeSnapshot(db['uid-ctl'], sessionId, state, Date.now()));
    await writeSnapshot(db['uid-ins'], sessionId, state, Date.now());
    await denied(writeSnapshot(db['uid-ins'], sessionId, state, Date.now()));
    expect((await latestSnapshot(db['uid-pil'], sessionId))?.step).toBe(0);
    await denied(latestSnapshot(db['uid-out'], sessionId));

    await denied(closeRadarSession(db['uid-ctl'], sessionId, Date.now()));
    await closeRadarSession(db['uid-ins'], sessionId, Date.now());
  });
});

describe('reglas de radarRuns', () => {
  const log = { engineVersion: ENGINE_VERSION, setup: {}, events: [], finalStep: 480, finalHash: 'abcd1234' } as unknown as RunLog;
  const summary = { durationS: 120, aircraft: 4, instructions: 1, readbacks: 1, unable: 0, tracksDropped: 0, stcaAlerts: 0, levelAlerts: 0 };
  const closed = { definition, log, summary, replay: { matches: true, hash: 'abcd1234' }, language: 'es' as const };
  const save = async (as: Firestore, uid: string, file: ReturnType<typeof runFile>) => {
    const document = await runDocument(file, uid, Date.now());
    // La misma escritura que `saveRun`, con el cliente de la prueba.
    return addDoc(collection(as, RUNS_COLLECTION), { ...document, log: Bytes.fromUint8Array(document.log) });
  };

  it('el instructor guarda el de la sesión, y lo leen sus controladores y nadie más', async () => {
    const ref = await save(db['uid-ins'], 'uid-ins', runFile({ ...closed, students: ['uid-ctl'] }));
    expect((await getDoc(doc(db['uid-ctl'], RUNS_COLLECTION, ref.id))).get('mode')).toBe('MULTI');
    await denied(getDoc(doc(db['uid-ctl2'], RUNS_COLLECTION, ref.id)));
  });

  it('el alumno guarda el suyo del modo individual, pero no a nombre de otros', async () => {
    const ref = await save(db['uid-ctl'], 'uid-ctl', runFile(closed));
    expect((await getDoc(doc(db['uid-ctl'], RUNS_COLLECTION, ref.id))).get('mode')).toBe('INDIVIDUAL');
    await denied(save(db['uid-ctl'], 'uid-ctl', runFile({ ...closed, students: ['uid-ctl2'] })));
    await denied(save(db['uid-ctl'], 'uid-ctl2', runFile(closed)));
  });

  it('el de un ejercicio de ATCsimS guarda el Scenario del enlace tal como llegó (N-12)', async () => {
    const { scenario } = buildRecipe(exerciseBase(), RECIPE);
    const read = readLink(`https://x.io/#/exercise?e=${encodePayload({ version: PAYLOAD_VERSION, scenario, instructions: [] })}`);
    if (!read.ok) throw new Error(read.message);
    const atcsims: ExerciseDefinition = {
      ...definition,
      source: { kind: 'ATCSIMS', origin: { kind: 'LINK', scenario: read.payload.scenario }, name: RECIPE.name, configuration: 'SUR', runway: '17L' },
    };
    const ref = await save(db['uid-ctl'], 'uid-ctl', runFile({ ...closed, definition: atcsims }));
    const stored = (await getDoc(doc(db['uid-ctl'], RUNS_COLLECTION, ref.id))).get('scenario') as { origin: { scenario: { flights: unknown[] } } };
    expect(stored.origin.scenario).toEqual(read.payload.scenario);
  });
});

describe('la base de navegación del radar', () => {
  it('la carga cualquier cuenta, también las colecciones planificadas que todavía están vacías', async () => {
    const { base, loaded } = await loadNavBase(db['uid-ctl']);
    expect(base.airspaces).toEqual([]);
    expect(loaded.find((l) => l.collection === 'fixes')?.count).toBe(1);
    await denied(loadNavBase(db.anon));
  });

  it('si la regla de airspaces no está publicada, la colección queda como dato que falta', async () => {
    const without = rules.replace(/^\s*match \/airspaces\/\{doc\}.*$/m, '');
    expect(without).not.toBe(rules);
    await setRules(without);
    try {
      await denied(getDoc(doc(db['uid-ctl'], 'airspaces', 'X')));
      const { base, loaded } = await loadNavBase(db['uid-ctl']);
      expect(base.airspaces).toBeNull();
      expect(loaded.find((l) => l.collection === 'airspaces')?.count).toBeNull();
    } finally {
      await setRules(rules);
    }
  });

  it('las colecciones planificadas de la base las lee cualquier cuenta y las edita solo admin', async () => {
    for (const name of ['airspaces', 'minimumAltitudes', 'routingRules']) {
      await getDoc(doc(db['uid-ctl'], name, 'X'));
      await denied(getDoc(doc(db.anon, name, 'X')));
      await denied(setDoc(doc(db['uid-ins'], name, 'X'), { id: 'X' }));
      await setDoc(doc(db['uid-adm'], name, 'X'), { id: 'X' });
    }
  });
});

describe('escenarios, perfiles y fraseología del radar', () => {
  it('los escenarios son del instructor, como el banco: el alumno no los ve', async () => {
    expect((await getDoc(doc(db['uid-ins'], 'radarScenarios', 'TEST'))).exists()).toBe(true);
    await setDoc(doc(db['uid-ins'], 'radarScenarios', 'NUEVO'), { name: 'NUEVO' });
    await denied(getDoc(doc(db['uid-ctl'], 'radarScenarios', 'TEST')));
    await denied(getDoc(doc(db['uid-pil'], 'radarScenarios', 'TEST')));
    await denied(setDoc(doc(db['uid-ctl'], 'radarScenarios', 'X'), { name: 'X' }));
  });

  it('los perfiles de safety nets los lee el puesto del alumno y los edita el instructor', async () => {
    await setDoc(doc(db['uid-ins'], 'radarSafetyNetProfiles', 'P1'), { name: 'P1' });
    expect((await getDoc(doc(db['uid-ctl'], 'radarSafetyNetProfiles', 'P1'))).exists()).toBe(true);
    await denied(setDoc(doc(db['uid-ctl'], 'radarSafetyNetProfiles', 'P1'), { name: 'otro' }));
    await denied(getDoc(doc(db.anon, 'radarSafetyNetProfiles', 'P1')));
  });

  it('la fraseología la lee cualquier cuenta y la edita solo admin', async () => {
    await setDoc(doc(db['uid-adm'], 'radarPhraseology', 'es'), { language: 'es' });
    expect((await getDoc(doc(db['uid-ctl'], 'radarPhraseology', 'es'))).exists()).toBe(true);
    await denied(setDoc(doc(db['uid-ins'], 'radarPhraseology', 'es'), { language: 'es' }));
  });
});

describe('comentarios del backlog del radar (N-14)', () => {
  const author = (uid: keyof typeof USERS) => ({ uid, email: `${uid}@example.com` });
  /** Un documento escrito a mano, para probar lo que la aplicación nunca manda. */
  const raw = (fields: Record<string, unknown>) => ({ text: 'x', authorUid: 'uid-adm', authorEmail: '', createdAt: 1, updatedAt: 1, ...fields });

  it('admin comenta un ítem y deja sugerencias y errores con su tipo; nadie más los lee ni escribe', async () => {
    await addComment(db['uid-adm'], 'N-13', 'fuente del umbral', author('uid-adm'), null, 1);
    await addComment(db['uid-adm'], FEEDBACK_ITEM, 'el blanco salta al cambiar de escala', author('uid-adm'), 'error', 2);
    const list = await listComments(db['uid-adm']);
    expect(list.map((c) => [c.itemId, c.kind, c.text])).toEqual(
      expect.arrayContaining([
        ['N-13', null, 'fuente del umbral'],
        [FEEDBACK_ITEM, 'error', 'el blanco salta al cambiar de escala'],
      ]),
    );
    for (const uid of ['uid-ins', 'uid-ctl', 'uid-pil'] as const) {
      await denied(listComments(db[uid]));
      await denied(addComment(db[uid], FEEDBACK_ITEM, 'x', author(uid), 'sugerencia', 3));
    }
  });

  it('la entrada general lleva siempre un tipo conocido y el comentario de ítem nunca', async () => {
    const comments = collection(db['uid-adm'], BACKLOG_COMMENTS_COLLECTION);
    await denied(addDoc(comments, raw({ itemId: FEEDBACK_ITEM })));
    await denied(addDoc(comments, raw({ itemId: FEEDBACK_ITEM, kind: 'queja' })));
    await denied(addDoc(comments, raw({ itemId: 'N-13', kind: 'error' })));
    await denied(addDoc(comments, raw({ itemId: FEEDBACK_ITEM, kind: 'error', extra: true })));
    await denied(addDoc(comments, raw({ itemId: FEEDBACK_ITEM, kind: 'error', authorUid: 'uid-adm2' })));
    await denied(addDoc(comments, raw({ itemId: FEEDBACK_ITEM, kind: 'error', text: '' })));
  });

  it('cada autor cambia solo el texto de lo suyo y lo borra; otro admin no', async () => {
    const ref = await addDoc(collection(db['uid-adm'], BACKLOG_COMMENTS_COLLECTION), raw({ itemId: FEEDBACK_ITEM, kind: 'sugerencia' }));
    await editComment(db['uid-adm'], ref.id, 'texto corregido', 5);
    await denied(updateDoc(doc(db['uid-adm'], BACKLOG_COMMENTS_COLLECTION, ref.id), { kind: 'error' }));
    await denied(editComment(db['uid-adm2'], ref.id, 'ajeno', 6));
    await denied(removeComment(db['uid-adm2'], ref.id));
    await removeComment(db['uid-adm'], ref.id);
    expect((await listComments(db['uid-adm'])).some((c) => c.id === ref.id)).toBe(false);
  });
});

describe('las reglas propias de ATCsimS siguen igual', () => {
  it('los comentarios del backlog de ATCsimS admiten «Sugerencias y errores» con su tipo (ATCsimS N-22)', async () => {
    const comments = collection(db['uid-adm'], 'backlogComments');
    const ref = await addDoc(comments, { itemId: 'N-21', text: 'x', authorUid: 'uid-adm', authorEmail: '', createdAt: 1, updatedAt: 1 });
    await addDoc(comments, { itemId: FEEDBACK_ITEM, kind: 'recomendacion', text: 'x', authorUid: 'uid-adm', authorEmail: '', createdAt: 1, updatedAt: 1 });
    await denied(addDoc(comments, { itemId: FEEDBACK_ITEM, text: 'x', authorUid: 'uid-adm', authorEmail: '', createdAt: 1, updatedAt: 1 }));
    await denied(addDoc(collection(db['uid-ins'], 'backlogComments'), { itemId: 'N-21', text: 'x', authorUid: 'uid-ins', authorEmail: '', createdAt: 1, updatedAt: 1 }));
    await denied(deleteDoc(doc(db['uid-adm2'], 'backlogComments', ref.id)));
  });

  it('la base de navegación la lee cualquier cuenta y no la edita un pseudopiloto', async () => {
    expect((await getDoc(doc(db['uid-pil'], 'fixes', 'TEST'))).exists()).toBe(true);
    await denied(setDoc(doc(db['uid-pil'], 'fixes', 'TEST'), { id: 'TEST' }));
    await denied(setDoc(doc(db['uid-ins'], 'fixes', 'TEST'), { id: 'TEST' }));
    await denied(getDoc(doc(db.anon, 'fixes', 'TEST')));
  });

  it('el banco de ATCsimS es de los instructores; el pseudopiloto no lo ve', async () => {
    expect((await getDoc(doc(db['uid-ins'], 'scenarios', 'TEST'))).exists()).toBe(true);
    await denied(getDoc(doc(db['uid-pil'], 'scenarios', 'TEST')));
    await denied(getDoc(doc(db['uid-ctl'], 'scenarios', 'TEST')));
  });

  it('la preparación del radar muestra el banco solo a instructor y admin, según su rol (N-12)', async () => {
    for (const uid of ['uid-ins', 'uid-adm'] as const) {
      expect(await readRecipeBank(db[uid], uid)).toMatchObject({ status: 'READY', recipes: [{ name: 'TEST' }] });
    }
    expect(await readRecipeBank(db['uid-ctl'], 'uid-ctl')).toEqual({ status: 'NONE' });
    expect(await readRecipeBank(db['uid-pil'], 'uid-pil')).toEqual({ status: 'NONE' });
    expect(await readRecipeBank(db['uid-out'], 'uid-out')).toEqual({ status: 'NONE' });
  });

  it('cada uno lee solo su rol, y nadie lo cambia desde la app', async () => {
    expect((await getDoc(doc(db['uid-pil'], 'users', 'uid-pil'))).get('role')).toBe('pseudopiloto');
    await denied(getDoc(doc(db['uid-pil'], 'users', 'uid-ins')));
    await denied(setDoc(doc(db['uid-pil'], 'users', 'uid-pil'), { role: 'instructor' }));
  });
});

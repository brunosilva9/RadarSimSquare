/**
 * La multipuesto contra el emulador de Firestore (N-09): `npm run test:emulator -w @atcsims-radar/app`,
 * que necesita firebase-tools y Java. El proyecto es `demo-radarsim`: el emulador no toca la base
 * real, y sin archivo de reglas deja leer y escribir todo (las reglas son de ATCsimS N-16).
 *
 * Tres clientes de Firestore hacen de tres navegadores: el anfitrión abre la sesión, los otros dos
 * se suman, cada uno mide su reloj, dan eventos, el anfitrión pausa y todos terminan en el mismo
 * estado. Un cuarto entra tarde con el último *snapshot*. Corre en tiempo real, unos 10 s.
 */

import { deleteApp, initializeApp, type FirebaseApp } from 'firebase/app';
import { connectFirestoreEmulator, getFirestore, type Firestore } from 'firebase/firestore';
import { afterAll, describe, expect, it } from 'vitest';

import {
  ENGINE_VERSION,
  joinStation,
  requestClock,
  startClock,
  stateHash,
  stationClock,
  stationReceive,
  stationSend,
  stationTick,
  type OwnEvent,
  type SessionClock,
  type SessionSetup,
  type Station,
} from '@atcsims-radar/session';

import { scenarioPlans, SSR_BLOCKS } from '../../../packages/fdp/test/harness.js';
import { farMssr, mssr, psr } from '../../../packages/rdp/test/harness.js';
import { scenario, scenarioSpecs, spec, testBase } from '../../../packages/sim/test/fixtures.js';
import type { StationRole, WorldPayload } from '../src/multi/documents.js';
import {
  createRadarSession,
  joinRadarSession,
  latestSnapshot,
  measureOffset,
  publishEvent,
  readEvents,
  updateClock,
  watchEvents,
  watchSession,
  writeSnapshot,
} from '../src/multi/firestore.js';

const EMULATOR = process.env['FIRESTORE_EMULATOR_HOST'] ?? '127.0.0.1:8089';
const apps: FirebaseApp[] = [];

function client(name: string): Firestore {
  const app = initializeApp({ projectId: 'demo-radarsim', apiKey: 'demo-key' }, name);
  apps.push(app);
  const db = getFirestore(app);
  const [host, port] = EMULATOR.split(':');
  connectFirestoreEmulator(db, host ?? '127.0.0.1', Number(port));
  return db;
}

afterAll(async () => {
  for (const app of apps) await deleteApp(app);
});

const base = testBase({ qnhHpa: 1009 });
const setup: SessionSetup = {
  base,
  sensors: [psr(), mssr(), farMssr()],
  fdp: { qnhHpa: base.qnhHpa, ssrBlocks: SSR_BLOCKS },
  seed: 20261208,
  aircraft: scenarioSpecs(8),
  plans: scenarioPlans(scenario(base, 8)),
};
const world: WorldPayload = {
  setup,
  entries: [{ kind: 'ENTER', step: 20, author: 'exercise', seq: 0, aircraftId: 'F01', spec: spec({ id: 'F01', squawk: '4321' }) }],
  exercise: { source: { kind: 'DEMO', count: 8 }, startTime: null, language: 'es' },
};

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const sameClock = (a: SessionClock, b: SessionClock) =>
  a.refStep === b.refStep && a.refServerMs === b.refServerMs && a.speed === b.speed && a.paused === b.paused;

interface Live {
  readonly station: Station;
  readonly db: Firestore;
  readonly role: StationRole;
  readonly stop: () => void;
}

describe('sesión multipuesto en el emulador de Firestore', () => {
  it('tres puestos terminan en el mismo estado, y uno que llega tarde también', async () => {
    const errors: string[] = [];
    const fail = (error: { message: string }) => errors.push(error.message);
    const people: readonly (readonly [string, StationRole, Firestore])[] = [
      ['uid-ins', 'instructor', client('ins')],
      ['uid-ctl', 'alumno', client('ctl')],
      ['uid-pil', 'pseudopiloto', client('pil')],
    ];
    const [hostUid, , hostDb] = people[0] as (typeof people)[number];

    const id = await createRadarSession(hostDb, hostUid, world, startClock(0, Date.now()), ENGINE_VERSION, Date.now());
    for (const [uid, role, db] of people.slice(1)) {
      const joined = await joinRadarSession(db, id, uid, role, Date.now());
      expect(joined.world).toEqual(JSON.parse(JSON.stringify(world)));
    }
    const { session } = await joinRadarSession(hostDb, id, hostUid, 'instructor', Date.now());
    expect(session.participants).toEqual({ 'uid-ins': 'instructor', 'uid-ctl': 'alumno', 'uid-pil': 'pseudopiloto' });

    // El emulador corre en este equipo: el desfase medido tiene que ser chico.
    const offsets = await Promise.all(people.map(([uid, , db]) => measureOffset(db, id, uid)));
    for (const offset of offsets) expect(Math.abs(offset)).toBeLessThan(1000);

    const live: Live[] = people.map(([uid, role, db], i) => {
      const joined = joinStation(setup, { author: uid, engineVersion: ENGINE_VERSION, clock: session.clock, offsetMs: offsets[i] as number }, world.entries, Date.now());
      if (!joined.ok) throw new Error('no entró');
      const station = joined.station;
      const stopEvents = watchEvents(db, id, (events) => events.forEach((e) => stationReceive(station, e)), fail);
      const stopSession = watchSession(db, id, (doc) => !sameClock(doc.clock, station.clock) && stationClock(station, doc.clock, Date.now()), fail);
      const timer = setInterval(() => stationTick(station, Date.now()), 100);
      return { station, db, role, stop: () => (clearInterval(timer), stopEvents(), stopSession()) };
    });

    const send = async (i: number, event: OwnEvent) => {
      const { station, db, role } = live[i] as Live;
      stationTick(station, Date.now());
      await publishEvent(db, id, stationSend(station, event), role, Date.now());
    };

    try {
      await wait(1500);
      await send(1, { kind: 'INSTRUCTION', aircraftId: 'AC00', instructionId: 'uid-ctl-tx1/0', instruction: { kind: 'HEADING', headingDeg: 135, turn: 'LEFT' } });
      await wait(600);
      await send(2, { kind: 'PILOT_SQUAWK', aircraftId: 'AC05', code: '7000' });
      await send(0, { kind: 'SENSOR', sensorId: 'mssr-test', enabled: false });
      await wait(1500);

      const host = (live[0] as Live).station;
      const paused = requestClock(host, Date.now(), { paused: true });
      stationClock(host, paused, Date.now());
      await updateClock(hostDb, id, paused, Date.now());
      await wait(2500);

      expect(errors).toEqual([]);
      const steps = live.map((l) => l.station.session.state.sim.step);
      expect(new Set(steps).size).toBe(1);
      expect(steps[0]).toBeGreaterThan(20);
      const hashes = live.map((l) => stateHash(l.station.session.state));
      expect(new Set(hashes).size).toBe(1);
      // La entrada de la preparación y los tres eventos publicados.
      expect(live.map((l) => l.station.session.events.length)).toEqual([4, 4, 4]);

      // Uno que llega tarde: el último snapshot y los eventos posteriores.
      await writeSnapshot(hostDb, id, host.session.state, Date.now());
      const latecomer = client('late');
      await joinRadarSession(latecomer, id, 'uid-late', 'alumno', Date.now());
      const latest = await latestSnapshot(latecomer, id);
      if (latest === null) throw new Error('sin snapshot');
      expect(latest.hash).toBe(hashes[0]);
      const events = await readEvents(latecomer, id, latest.step);
      const late = joinStation(setup, { author: 'uid-late', engineVersion: ENGINE_VERSION, clock: paused, offsetMs: 0, snapshot: latest.json }, events, Date.now());
      if (!late.ok) throw new Error('no entró');
      expect(stateHash(late.station.session.state)).toBe(hashes[0]);
    } finally {
      live.forEach((l) => l.stop());
    }
  }, 60_000);
});

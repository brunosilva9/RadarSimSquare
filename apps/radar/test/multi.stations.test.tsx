/**
 * Los puestos de la multipuesto de punta a punta (N-09): cuatro `useStation` en Firefox, cada uno
 * con su Web Worker y su cliente de Firestore contra el emulador (proyecto `demo-radarsim`, nunca
 * la base real). Corre dentro de `npm run test:emulator -w @atcsims-radar/app`.
 *
 * El instructor abre la sesión en pausa y la comienza; el controlador transmite, el pseudopiloto
 * ve la instrucción esperando y la ejecuta, y el controlador recibe la colación. El instructor
 * guarda un snapshot, un segundo pseudopiloto entra tarde con él, y al pausar los cuatro muestran
 * el mismo cuadro. Al cerrar, el registro se repite igual.
 */

import { deleteApp, initializeApp, type FirebaseApp } from 'firebase/app';
import { connectFirestoreEmulator, getFirestore, type Firestore } from 'firebase/firestore';
import { createRoot, type Root } from 'react-dom/client';
import { afterAll, describe, expect, it } from 'vitest';

import { ENGINE_VERSION } from '@atcsims-radar/session';

import { AIRCRAFT_TYPES, CATEGORY_PERFORMANCE, PERFORMANCE } from '../../../packages/sim/test/fixtures.js';
import { worldPayload, type StationRole } from '../src/multi/documents.js';
import { createRadarSession, latestSnapshot } from '../src/multi/firestore.js';
import { openingClock, sessionSetup } from '../src/multi/open.js';
import { useStation, type Station, type StationHandlers } from '../src/multi/useStation.js';
import type { ClosedMessage, ReplyMessage } from '../src/session/protocol.js';
import { buildWorld } from '../src/world/build.js';
import { demoDefinition } from '../src/world/definition.js';
import { demoTraffic } from '../src/world/demoTraffic.js';
import { base, fix, procedure } from './fixtures.js';

/** El puerto de `test/emulator/firebase.json`. */
const EMULATOR_PORT = 8089;

const nav = base({
  fixes: [fix('ALFA', 'WAYPOINT', -33.0, -70.3), fix('BRAVO', 'WAYPOINT', -33.2, -70.6), fix('CHARLY', 'WAYPOINT', -33.35, -70.75)],
  procedures: [procedure('ALFA1A', 'SUR', ['ALFA', 'BRAVO', 'CHARLY'])],
  aerodromes: [{ icao: 'SCEL', name: 'Santiago', lat: -33.393, lon: -70.786 }],
  performance: PERFORMANCE,
  categoryPerformance: CATEGORY_PERFORMANCE,
  aircraftTypes: AIRCRAFT_TYPES,
  ssrBlocks: [{ base: '5110', series: '51', codes: ['5110', '5111', '5112', '5113', '5114', '5115', '5116', '5117', '5120', '5121', '5122'] }],
});

const apps: FirebaseApp[] = [];
const roots: Root[] = [];
const probes: Probe[] = [];

function client(name: string): Firestore {
  const app = initializeApp({ projectId: 'demo-radarsim', apiKey: 'demo-key' }, `${name}-${Date.now()}`);
  apps.push(app);
  const db = getFirestore(app);
  connectFirestoreEmulator(db, '127.0.0.1', EMULATOR_PORT);
  return db;
}

afterAll(async () => {
  for (const root of roots) root.unmount();
  for (const app of apps) await deleteApp(app);
});

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function until(check: () => boolean, ms: number, what: string): Promise<void> {
  const deadline = performance.now() + ms;
  while (!check()) {
    if (performance.now() > deadline) {
      const states = probes.map((p) => ({ status: p.station?.status, session: p.station?.session !== null, client: p.station?.client !== null, step: p.station?.view?.frame.step ?? null, write: p.station?.writeProblem }));
      throw new Error(`No pasó a tiempo: ${what}. Puestos: ${JSON.stringify(states)}`);
    }
    await wait(100);
  }
}

/** Lo que el test ve de un puesto: el último render del hook y lo que le llegó. */
interface Probe {
  station: Station | null;
  replies: ReplyMessage[];
  closed: ClosedMessage | null;
}

function Harness({ db, sessionId, uid, role, probe }: { db: Firestore; sessionId: string; uid: string; role: StationRole; probe: Probe }) {
  const handlers: StationHandlers = {
    onReply: (message) => probe.replies.push(message),
    onClosed: (message) => {
      probe.closed = message;
    },
  };
  probe.station = useStation(db, sessionId, uid, role, handlers);
  return null;
}

function mount(sessionId: string, uid: string, role: StationRole): Probe {
  const probe: Probe = { station: null, replies: [], closed: null };
  probes.push(probe);
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  roots.push(root);
  root.render(<Harness db={client(uid)} sessionId={sessionId} uid={uid} role={role} probe={probe} />);
  return probe;
}

const running = (p: Probe) => p.station?.status.kind === 'RUNNING' && p.station.view !== null;
const step = (p: Probe) => p.station?.view?.frame.step ?? -1;

describe('puestos de la multipuesto contra el emulador', () => {
  it('instructor, controlador y pseudopilotos ven lo mismo, y el registro repite igual', async () => {
    const world = buildWorld(nav).world;
    if (world === null) throw new Error('sin mundo');
    const { traffic } = demoTraffic(nav, world, 12);
    if (traffic === null) throw new Error('sin tránsito');
    const definition = demoDefinition(traffic, 12, 'es');
    const setup = sessionSetup(world, definition, 'PSEUDOPILOT');
    const sessionId = await createRadarSession(client('host'), 'uid-ins', worldPayload(setup, definition), openingClock(Date.now()), ENGINE_VERSION, Date.now());

    const ins = mount(sessionId, 'uid-ins', 'instructor');
    const ctl = mount(sessionId, 'uid-ctl', 'alumno');
    const pil = mount(sessionId, 'uid-pil', 'pseudopiloto');
    await until(() => [ins, ctl, pil].every(running), 20_000, 'los tres puestos corren');
    // Abre en pausa: nadie avanza hasta que el instructor la comienza.
    expect([ins, ctl, pil].map(step)).toEqual([0, 0, 0]);
    expect(ctl.station?.pilot).toEqual([]);
    expect(pil.station?.pilot.length).toBe(traffic.aircraft.length);

    ins.station?.client?.requestClock({ paused: false, speed: 4 });
    await until(() => [ins, ctl, pil].every((p) => step(p) > 80), 20_000, 'el reloj común corre en los tres');

    const target = traffic.plans[0];
    if (target === undefined) throw new Error('sin planes');
    ctl.station?.client?.transmit({ transmissionId: 'uid-ctl-tx1', callsign: target.callsign, instructions: [{ kind: 'HEADING', headingDeg: 270, turn: 'LEFT' }] });
    await until(() => (pil.station?.pilot ?? []).some((a) => a.awaiting.length > 0), 10_000, 'la instrucción llega al pseudopiloto');
    const awaiting = pil.station?.pilot.find((a) => a.awaiting.length > 0);
    expect(awaiting?.callsign).toBe(target.callsign);
    // El instructor también la ve esperando.
    await until(() => (ins.station?.pilot ?? []).some((a) => a.awaiting.length > 0), 10_000, 'el instructor ve la instrucción');
    expect(ctl.replies).toEqual([]);

    pil.station?.client?.pilot({ kind: 'PILOT_ANSWER', aircraftId: awaiting?.id ?? '', instructionId: awaiting?.awaiting[0]?.instructionId ?? '', accept: true });
    await until(() => ctl.replies.length > 0, 10_000, 'el controlador recibe la colación');
    expect(ctl.replies.map((r) => r.answers)).toEqual([[{ accepted: true, problem: null }]]);

    // El snapshot es uno asentado: con ×4, a los pocos segundos ya hay uno.
    ins.station?.client?.snapshot();
    const checker = client('check');
    let saved: Awaited<ReturnType<typeof latestSnapshot>> = null;
    const poll = setInterval(() => void latestSnapshot(checker, sessionId).then((s) => (saved = s)), 500);
    try {
      await until(() => saved !== null, 10_000, 'el instructor guarda un snapshot');
    } finally {
      clearInterval(poll);
    }

    const late = mount(sessionId, 'uid-pil2', 'pseudopiloto');
    await until(() => running(late), 20_000, 'el que llega tarde corre');

    ins.station?.client?.requestClock({ paused: true });
    const all = [ins, ctl, pil, late];
    await until(() => all.every((p) => p.station?.view?.paused === true), 10_000, 'los cuatro en pausa');
    await wait(1500);
    expect(new Set(all.map(step)).size).toBe(1);
    const tracks = all.map((p) => JSON.stringify(p.station?.view?.frame.tracks));
    expect(new Set(tracks).size).toBe(1);
    expect(all.every((p) => p.station?.writeProblem === null)).toBe(true);

    // Las medidas de los criterios: el instructor recibió la instrucción y la respuesta, y cada
    // puesto cuenta sus escrituras (3 mediciones del reloj, más sus eventos, reloj y snapshot).
    expect(ins.station?.view?.network.received).toBe(2);
    expect(ctl.station?.view?.network.received).toBe(1);
    for (const p of all) expect(p.station?.view?.network.late ?? 0).toBeLessThanOrEqual(p.station?.view?.network.received ?? 0);
    expect(all.map((p) => p.station?.writes)).toEqual([3 + 3, 3 + 1, 3 + 1, 3]);

    ins.station?.client?.close();
    await until(() => ins.closed !== null, 20_000, 'el instructor cierra con el registro');
    expect(ins.closed?.replay.matches).toBe(true);
    expect(ins.closed?.log.setup.pilotMode).toBe('PSEUDOPILOT');
    expect(ins.closed?.log.events.map((e) => e.kind)).toEqual(['INSTRUCTION', 'PILOT_ANSWER']);
  }, 120_000);
});

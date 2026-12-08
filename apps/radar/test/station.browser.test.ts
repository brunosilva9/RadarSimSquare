/**
 * Dos puestos de la multipuesto en sus Web Workers, en Firefox (N-09): un controlador y un
 * pseudopiloto, unidos por un relevo con demora que hace de Firestore. El controlador transmite,
 * el pseudopiloto ve la instrucción esperando y la acata, el controlador recibe la colación, y al
 * pausar los dos muestran el mismo cuadro. El registro del cierre repite igual.
 */

import { describe, expect, it } from 'vitest';

import type { ScopeFrame } from '@atcsims-radar/scope';
import { ENGINE_VERSION, startClock, type SessionSetup } from '@atcsims-radar/session';

import { AIRCRAFT_TYPES, CATEGORY_PERFORMANCE, PERFORMANCE } from '../../../packages/sim/test/fixtures.js';
import type { PilotAircraft } from '../src/session/pilotView.js';
import type { ClosedMessage, ReplyMessage } from '../src/session/protocol.js';
import { startStation, type StationClient } from '../src/session/stationClient.js';
import type { FromStation } from '../src/session/stationProtocol.js';
import { buildWorld } from '../src/world/build.js';
import { DEMO_SEED, demoTraffic } from '../src/world/demoTraffic.js';
import { testSensors } from '../src/world/testSensors.js';
import { base, fix, procedure } from './fixtures.js';

const nav = base({
  fixes: [fix('ALFA', 'WAYPOINT', -33.0, -70.3), fix('BRAVO', 'WAYPOINT', -33.2, -70.6), fix('CHARLY', 'WAYPOINT', -33.35, -70.75)],
  procedures: [procedure('ALFA1A', 'SUR', ['ALFA', 'BRAVO', 'CHARLY'])],
  aerodromes: [{ icao: 'SCEL', name: 'Santiago', lat: -33.393, lon: -70.786 }],
  performance: PERFORMANCE,
  categoryPerformance: CATEGORY_PERFORMANCE,
  aircraftTypes: AIRCRAFT_TYPES,
  ssrBlocks: [{ base: '5110', series: '51', codes: ['5110', '5111', '5112', '5113', '5114', '5115', '5116', '5117', '5120', '5121', '5122'] }],
});

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function until(check: () => boolean, ms: number): Promise<void> {
  const deadline = performance.now() + ms;
  while (performance.now() < deadline && !check()) await wait(100);
}

/** Lo último que recibió cada puesto. */
interface Seen {
  frame: ScopeFrame | null;
  paused: boolean;
  pilot: readonly PilotAircraft[];
  replies: ReplyMessage[];
  closed: ClosedMessage | null;
  snapshots: number;
  errors: string[];
}

describe('puestos de la multipuesto en sus workers', () => {
  it('el controlador transmite, el pseudopiloto acata y los dos ven lo mismo', async () => {
    const world = buildWorld(nav).world;
    if (world === null) throw new Error('sin mundo');
    const { traffic } = demoTraffic(nav, world, 12);
    if (traffic === null) throw new Error('sin tránsito');
    const setup: SessionSetup = {
      base: world.base,
      sensors: testSensors(),
      fdp: world.fdp,
      seed: DEMO_SEED,
      aircraft: traffic.aircraft,
      plans: traffic.plans,
      pilotMode: 'PSEUDOPILOT',
    };
    const clock = startClock(0, Date.now());
    const seen: Seen[] = [0, 1].map(() => ({ frame: null, paused: false, pilot: [], replies: [], closed: null, snapshots: 0, errors: [] }));
    const clients: StationClient[] = [];
    // El relevo: lo que publica uno le llega al otro 150 ms después, como por Firestore.
    const relay = (from: number) => (message: FromStation) => {
      const mine = seen[from] as Seen;
      const other = () => clients[1 - from] as StationClient;
      if (message.type === 'FRAME') {
        mine.frame = message.frame;
        mine.paused = message.paused;
      } else if (message.type === 'PILOT_FRAME') mine.pilot = message.aircraft;
      else if (message.type === 'REPLY') mine.replies.push(message);
      else if (message.type === 'CLOSED') mine.closed = message;
      else if (message.type === 'SNAPSHOT_OUT') mine.snapshots++;
      else if (message.type === 'OUT') setTimeout(() => other().receive([message.event]), 150);
      else if (message.type === 'CLOCK_OUT') setTimeout(() => other().setClock(message.clock), 150);
      else if (message.type === 'ERROR' || message.type === 'REJECTED') mine.errors.push(message.type);
    };
    const common = { setup, events: [], clock, offsetMs: 0, engineVersion: ENGINE_VERSION };
    clients.push(startStation({ ...common, author: 'uid-ctl', role: 'alumno' }, relay(0)));
    clients.push(startStation({ ...common, author: 'uid-pil', role: 'pseudopiloto' }, relay(1)));
    const [ctl, pil] = clients as [StationClient, StationClient];
    const [ctlSeen, pilSeen] = seen as [Seen, Seen];

    try {
      await until(() => (ctlSeen.frame?.tracks.length ?? 0) >= 10, 20_000);
      expect(ctlSeen.errors).toEqual([]);
      // A ×4, para que al pausar ya haya un snapshot asentado (10 s de simulación).
      ctl.requestClock({ speed: 4 });
      await until(() => (ctlSeen.frame?.step ?? 0) > 120, 15_000);
      // El controlador no recibe la vista del piloto; el pseudopiloto sí.
      expect(ctlSeen.pilot).toEqual([]);
      expect(pilSeen.pilot.length).toBe(traffic.aircraft.length);

      const target = traffic.plans[0];
      if (target === undefined) throw new Error('sin planes');
      ctl.transmit({ transmissionId: 'uid-ctl-tx1', callsign: target.callsign, instructions: [{ kind: 'HEADING', headingDeg: 270, turn: 'LEFT' }] });

      // Sin pseudopiloto que conteste, nadie colaciona: la instrucción espera.
      await until(() => pilSeen.pilot.some((a) => a.awaiting.length > 0), 5000);
      const awaiting = pilSeen.pilot.find((a) => a.awaiting.length > 0);
      expect(awaiting?.callsign).toBe(target.callsign);
      expect(ctlSeen.replies).toEqual([]);

      pil.pilot({ kind: 'PILOT_ANSWER', aircraftId: awaiting?.id ?? '', instructionId: awaiting?.awaiting[0]?.instructionId ?? '', accept: true });
      await until(() => ctlSeen.replies.length > 0, 5000);
      expect(ctlSeen.replies.map((r) => r.answers)).toEqual([[{ accepted: true, problem: null }]]);

      // El controlador pausa (aquí hace de anfitrión): los dos se detienen en el mismo paso.
      ctl.requestClock({ paused: true });
      await until(() => ctlSeen.paused && pilSeen.paused, 5000);
      await wait(1500);
      expect(ctlSeen.frame?.step).toBe(pilSeen.frame?.step);
      expect(JSON.stringify(ctlSeen.frame?.tracks)).toBe(JSON.stringify(pilSeen.frame?.tracks));

      // En pausa el snapshot asentado no cambia: se entrega una vez, porque las reglas no dejan reescribirlo.
      ctl.snapshot();
      ctl.snapshot();
      await wait(300);
      expect(ctlSeen.snapshots).toBe(1);

      ctl.close();
      await until(() => ctlSeen.closed !== null, 10_000);
      expect(ctlSeen.closed?.replay.matches).toBe(true);
      expect(ctlSeen.closed?.log.setup.pilotMode).toBe('PSEUDOPILOT');
      expect(ctlSeen.closed?.log.events.map((e) => e.kind)).toEqual(['INSTRUCTION', 'PILOT_ANSWER']);
    } finally {
      clients.forEach((c) => c.stop());
    }
  }, 60_000);
});

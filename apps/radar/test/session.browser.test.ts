/**
 * La sesión en su Web Worker, en Firefox (`npm run test:browser -w @atcsims-radar/app`): el mundo
 * armado con la base, el tránsito de demostración y los sensores de prueba llegan como cuadros
 * del scope, con los tres símbolos de CU-04, y la pausa detiene el reloj. Una instrucción de rumbo
 * llega al piloto con ese indicativo, que la colaciona; a un indicativo que no existe no contesta
 * nadie (N-07). A ×4 el reloj simulado corre cuatro veces más rápido, y al terminar el worker
 * devuelve el registro, que repite igual fuera de él (N-08). Corre en tiempo real.
 */

import { describe, expect, it } from 'vitest';

import type { ScopeFrame } from '@atcsims-radar/scope';

import { replay } from '@atcsims-radar/session';

import type { ClosedMessage, ReplyMessage } from '../src/session/protocol.js';

import { AIRCRAFT_TYPES, CATEGORY_PERFORMANCE, PERFORMANCE } from '../../../packages/sim/test/fixtures.js';
import { startSession } from '../src/session/client.js';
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

describe('sesión en el Web Worker', () => {
  it('manda cuadros con las pistas de cada sensor y se pausa', async () => {
    const world = buildWorld(nav).world;
    if (world === null) throw new Error('sin mundo');
    const { traffic } = demoTraffic(nav, world, 12);
    if (traffic === null) throw new Error('sin tránsito');

    let latest: { frame: ScopeFrame; paused: boolean } | null = null;
    let error: string | null = null;
    const replies: ReplyMessage[] = [];
    const silent: string[] = [];
    let closed: ClosedMessage | null = null;
    const client = startSession(
      {
        setup: { base: world.base, sensors: testSensors(), fdp: world.fdp, seed: DEMO_SEED, aircraft: traffic.aircraft, plans: traffic.plans },
        entries: [],
      },
      {
        onMessage: (message) => {
          if (message.type === 'FRAME') latest = { frame: message.frame, paused: message.paused };
          else if (message.type === 'REPLY') replies.push(message);
          else if (message.type === 'NO_REPLY') silent.push(message.transmissionId);
          else if (message.type === 'CLOSED') closed = message;
          else error = message.message;
        },
      },
    );
    try {
      // Dos barridos de 4 s confirman las pistas; se espera un poco más por el arranque del worker.
      const deadline = performance.now() + 20_000;
      while (performance.now() < deadline && ((latest as { frame: ScopeFrame } | null)?.frame.tracks.length ?? 0) < 12) await wait(250);
      expect(error).toBeNull();
      const frame = (latest as { frame: ScopeFrame } | null)?.frame;
      expect(frame?.tracks.length).toBeGreaterThanOrEqual(10);
      const symbols = new Set(frame?.tracks.map((t) => t.symbol));
      expect(symbols.has('COMBINED')).toBe(true);
      expect(symbols.has('PSR')).toBe(true);
      expect(frame?.plans.length).toBe(traffic.plans.length);
      expect(frame?.tracksWithoutPlan.length).toBeGreaterThan(0);

      const callsign = traffic.plans[0]?.callsign ?? '';
      client.transmit({ transmissionId: 'tx1', callsign, instructions: [{ kind: 'HEADING', headingDeg: 270, turn: 'LEFT' }, { kind: 'DIRECT', fix: 'NINGUNO' }] });
      client.transmit({ transmissionId: 'tx2', callsign: 'XXX999', instructions: [{ kind: 'IDENT' }] });
      // La colación llega tras la demora del piloto, unos segundos.
      const replyDeadline = performance.now() + 15_000;
      while (performance.now() < replyDeadline && replies.length === 0) await wait(250);
      expect(replies.map((r) => [r.transmissionId, r.answers])).toEqual([
        ['tx1', [{ accepted: true, problem: null }, { accepted: false, problem: 'UNKNOWN_FIX' }]],
      ]);
      expect(silent).toEqual(['tx2']);

      // A ×4 se simulan cuatro segundos por segundo real: el paso no cambia, cambia cuántos.
      client.setSpeed(4);
      await wait(300);
      const fastFrom = (latest as { frame: ScopeFrame } | null)?.frame.step ?? 0;
      await wait(2000);
      const fastTo = (latest as { frame: ScopeFrame; speed?: number } | null)?.frame.step ?? 0;
      expect(fastTo - fastFrom).toBeGreaterThan(20);
      client.setSpeed(1);

      client.setPaused(true);
      await wait(500);
      const pausedStep = (latest as { frame: ScopeFrame; paused: boolean } | null)?.frame.step;
      expect((latest as { paused: boolean } | null)?.paused).toBe(true);
      await wait(1000);
      expect((latest as { frame: ScopeFrame } | null)?.frame.step).toBe(pausedStep);

      // Terminar devuelve el registro en el paso de la pausa, ya repetido dentro del worker.
      client.close();
      const closeDeadline = performance.now() + 15_000;
      while (performance.now() < closeDeadline && closed === null) await wait(100);
      const done = closed as ClosedMessage | null;
      expect(done?.log.finalStep).toBe(pausedStep);
      expect(done?.replay.matches).toBe(true);
      expect(done?.summary.instructions).toBe(2);
      expect(done?.summary.unable).toBe(1);
      // Y repite igual en el hilo de la pantalla, después de pasar por JSON como al guardarlo.
      if (done === null) throw new Error('sin registro');
      expect(replay(JSON.parse(JSON.stringify(done.log)) as typeof done.log).hash).toBe(done.log.finalHash);
    } finally {
      client.stop();
    }
  }, 50_000);
});

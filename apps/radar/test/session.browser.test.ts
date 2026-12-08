/**
 * La sesión en su Web Worker, en Firefox (`npm run test:browser -w @atcsims-radar/app`): el mundo
 * armado con la base, el tránsito de demostración y los sensores de prueba llegan como cuadros
 * del scope, con los tres símbolos de CU-04, y la pausa detiene el reloj. Corre en tiempo real.
 */

import { describe, expect, it } from 'vitest';

import type { ScopeFrame } from '@atcsims-radar/scope';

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
    const client = startSession(
      { base: world.base, sensors: testSensors(), fdp: world.fdp, seed: DEMO_SEED, aircraft: traffic.aircraft, plans: traffic.plans },
      {
        onMessage: (message) => {
          if (message.type === 'FRAME') latest = { frame: message.frame, paused: message.paused };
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

      client.setPaused(true);
      await wait(500);
      const pausedStep = (latest as { frame: ScopeFrame; paused: boolean } | null)?.frame.step;
      expect((latest as { paused: boolean } | null)?.paused).toBe(true);
      await wait(1000);
      expect((latest as { frame: ScopeFrame } | null)?.frame.step).toBe(pausedStep);
    } finally {
      client.stop();
    }
  }, 30_000);
});

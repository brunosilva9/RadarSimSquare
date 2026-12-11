/**
 * Criterio de aceptación de N-08: un ejercicio de 30 minutos con 12 aeronaves se juega de
 * principio a fin sin escrituras intermedias, y su registro repite igual.
 *
 * El motor corre aquí como en el Web Worker (`openSession`, eventos, `advanceTo`). Que nada se
 * escriba mientras se juega se comprueba en el código: fuera de la multipuesto, la única escritura
 * en la base es la del registro, y la pide el alumno al terminar.
 */

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

import { describe, expect, it } from 'vitest';

import { addEvent, advanceTo, openSession, replay, runLog, runSummary } from '@atcsims-radar/session';
import { stepsFor, type RadarInstruction } from '@atcsims-radar/sim';

import { AIRCRAFT_TYPES, CATEGORY_PERFORMANCE, PERFORMANCE } from '../../../packages/sim/test/fixtures.js';
import { buildWorld } from '../src/world/build.js';
import { demoDefinition } from '../src/world/definition.js';
import { demoTraffic } from '../src/world/demoTraffic.js';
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

const THIRTY_MINUTES = stepsFor(30 * 60);

/** Lo que un controlador daría cada dos minutos, rotando entre las aeronaves. */
function instructionFor(i: number): RadarInstruction {
  switch (i % 3) {
    case 0:
      return { kind: 'HEADING', headingDeg: (90 + i * 40) % 360, turn: null };
    case 1:
      return { kind: 'LEVEL_CHANGE', altitudeFt: 7000 + (i % 4) * 1000, reference: 'ALT' };
    default:
      return { kind: 'SPEED_RESTRICTION', iasKt: 210 };
  }
}

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx)$/.test(name) ? [path] : [];
  });
}

describe('ejercicio completo (criterio de N-08)', () => {
  it('30 minutos con 12 aeronaves de principio a fin, y el registro repite igual', () => {
    const world = buildWorld(nav).world;
    if (world === null) throw new Error('sin mundo');
    const { traffic } = demoTraffic(nav, world, 12);
    if (traffic === null) throw new Error('sin tránsito');
    const definition = demoDefinition(traffic, 12);
    const setup = { base: world.base, sensors: testSensors(), fdp: world.fdp, seed: definition.seed, aircraft: definition.aircraft, plans: definition.plans };
    const session = openSession(setup);

    // Cada instrucción llega en el paso en que se da, como desde la radio: la sesión avanza hasta
    // ahí, recibe el evento y sigue.
    let seq = 0;
    for (let step = stepsFor(60); step < THIRTY_MINUTES; step += stepsFor(120)) {
      advanceTo(session, step);
      const aircraft = traffic.aircraft[seq % traffic.aircraft.length];
      if (aircraft === undefined) throw new Error('sin aeronaves');
      addEvent(session, { kind: 'INSTRUCTION', step, author: 'ctl', seq, aircraftId: aircraft.id, instructionId: `tx${seq}/0`, instruction: instructionFor(seq) });
      seq++;
    }
    advanceTo(session, THIRTY_MINUTES);

    const summary = runSummary(session);
    expect(summary).toMatchObject({ durationS: 1800, aircraft: 12, instructions: 15 });
    expect(summary.readbacks + summary.unable).toBe(15);

    const log = JSON.parse(JSON.stringify(runLog(setup, session))) as ReturnType<typeof runLog>;
    expect(replay(log).matches).toBe(true);
  }, 60_000);

  it('en el modo individual, la única escritura en la base es la del registro, al terminar', () => {
    const root = join(import.meta.dirname, '../src');
    const writers = sourceFiles(root)
      .filter((path) => /\b(addDoc|setDoc|updateDoc|deleteDoc|writeBatch|runTransaction)\b/.test(readFileSync(path, 'utf8')))
      .map((path) => relative(root, path).replace(/\\/g, '/'))
      .sort();
    // La multipuesto escribe sus eventos (N-09); el modo individual no la usa. Los comentarios del
    // backlog (N-14) son texto del ATC, sin nada del ejercicio, y solo los escribe `#/backlog`.
    expect(writers).toEqual(['backlog/comments.ts', 'multi/firestore.ts', 'state/runs.ts']);
    for (const file of ['routes/Individual.tsx', 'session/worker.ts', 'session/client.ts']) {
      expect(readFileSync(join(root, file), 'utf8')).not.toMatch(/from '\.\.\/(multi|backlog)\//);
    }
    // Y solo la pantalla de cierre la llama, a través de la ruta: la del modo individual y la del instructor.
    const callers = sourceFiles(root)
      .filter((path) => /\bsaveRun\(/.test(readFileSync(path, 'utf8')))
      .map((path) => relative(root, path).replace(/\\/g, '/'))
      .sort();
    expect(callers).toEqual(['routes/Individual.tsx', 'routes/Instructor.tsx', 'state/runs.ts']);
  });
});

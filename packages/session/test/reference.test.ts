/**
 * Prueba de referencia (RNF-01, PLAN.md §4.3): un escenario fijo de 10 minutos con 3 sensores, 12
 * aeronaves y sus planes deja un estado cuyo resumen está guardado aquí. Corre en Node con
 * `npm test` y en Firefox con `npm run test:firefox -w @atcsims-radar/session`: si los dos motores
 * de JavaScript dan el mismo número, el multipuesto entre navegadores es posible.
 *
 * Si un cambio del motor cambia el resumen a propósito, se actualiza en el mismo commit y el
 * mensaje dice por qué. Si cambia sin querer, se busca la fuente de no determinismo.
 */

import { DEFAULT_SAFETY, rdpConfig } from '@atcsims-radar/rdp';
import { describe, expect, it } from 'vitest';
import { scenarioPlans, SSR_BLOCKS } from '../../fdp/test/harness.js';
import { farMssr, mssr, psr } from '../../rdp/test/harness.js';
import { scenario, scenarioSpecs, testBase } from '../../sim/test/fixtures.js';
import {
  addEvent,
  advanceTo,
  createSession,
  ENGINE_VERSION,
  initialState,
  openSession,
  stateHash,
  type SessionEvent,
  type World,
} from '../src/index.js';

const REFERENCE_HASH = '0f78a1fb';

const base = testBase({ qnhHpa: 1009 });
const world: World = {
  base,
  rdp: rdpConfig([psr(), mssr(), farMssr()]),
  fdp: { qnhHpa: base.qnhHpa, ssrBlocks: SSR_BLOCKS },
  safety: DEFAULT_SAFETY,
};

const EVENTS: readonly SessionEvent[] = [
  { kind: 'INSTRUCTION', step: 40, author: 'ctl', seq: 1, aircraftId: 'AC00', instructionId: 'r1', instruction: { kind: 'HEADING', headingDeg: 135, turn: 'LEFT' } },
  { kind: 'INSTRUCTION', step: 80, author: 'ctl', seq: 2, aircraftId: 'AC03', instructionId: 'r2', instruction: { kind: 'LEVEL_CHANGE', altitudeFt: 5000, reference: 'ALT' } },
  { kind: 'INSTRUCTION', step: 120, author: 'ctl', seq: 3, aircraftId: 'AC05', instructionId: 'r3', instruction: { kind: 'SPEED_RESTRICTION', iasKt: 210 } },
  { kind: 'INSTRUCTION', step: 400, author: 'ctl', seq: 4, aircraftId: 'AC07', instructionId: 'r4', instruction: { kind: 'DIRECT', fix: 'WEST' } },
  { kind: 'INSTRUCTION', step: 700, author: 'ctl', seq: 5, aircraftId: 'AC02', instructionId: 'r5', instruction: { kind: 'SQUAWK', code: '6543' } },
  { kind: 'SENSOR', step: 1200, author: 'ins', seq: 1, sensorId: 'mssr-test', enabled: false },
  { kind: 'SENSOR', step: 1600, author: 'ins', seq: 2, sensorId: 'mssr-test', enabled: true },
  { kind: 'PILOT_SQUAWK', step: 1700, author: 'pil', seq: 1, aircraftId: 'AC05', code: '7000' },
  { kind: 'PLAN_STATUS', step: 1800, author: 'ctl', seq: 6, planId: 'AC01', status: 'TRANSFERRED' },
];

describe('prueba de referencia', () => {
  it('10 minutos con 3 sensores, 12 aeronaves y sus planes dan el resumen guardado', () => {
    const sim = scenario(base, 12);
    const session = createSession(world, initialState(world, sim, scenarioPlans(sim)));
    for (const event of EVENTS) addEvent(session, event);
    advanceTo(session, 2400);
    expect(session.state.rdp.tracks.filter((t) => t.status !== 'TENTATIVE').length).toBeGreaterThanOrEqual(12);
    expect(session.state.fdp.plans.filter((p) => p.trackId !== null).length).toBeGreaterThanOrEqual(10);
    expect(stateHash(session.state)).toBe(REFERENCE_HASH);
  });

  it('la versión del motor de los registros lleva este resumen', () => {
    // Si el resumen cambia, cambia la versión: un registro viejo puede no repetir igual (N-08).
    expect(ENGINE_VERSION).toBe(`ref-${REFERENCE_HASH}`);
    const session = openSession({
      base,
      sensors: [psr(), mssr(), farMssr()],
      fdp: world.fdp,
      seed: 20261208,
      aircraft: scenarioSpecs(12),
      plans: scenarioPlans(scenario(base, 12)),
    });
    for (const event of EVENTS) addEvent(session, event);
    advanceTo(session, 2400);
    expect(stateHash(session.state)).toBe(REFERENCE_HASH);
  });
});

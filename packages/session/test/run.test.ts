/**
 * Registro de la corrida y repetición (N-08, criterio 12 de REQUISITOS.md §10): lo guardado, pasado
 * por JSON como cuando se guarda en la base, tiene que volver a dar el mismo estado final.
 */

import type { InstructionEvent, RadarInstruction } from '@atcsims-radar/sim';
import { describe, expect, it } from 'vitest';
import { scenarioPlans, SSR_BLOCKS } from '../../fdp/test/harness.js';
import { farMssr, mssr, psr } from '../../rdp/test/harness.js';
import { scenario, scenarioSpecs, spec, testBase } from '../../sim/test/fixtures.js';
import {
  addEvent,
  advanceTo,
  openSession,
  replay,
  runLog,
  runSummary,
  stateHash,
  type RunLog,
  type Session,
  type SessionSetup,
} from '../src/index.js';

const base = testBase({ qnhHpa: 1009 });
const setup: SessionSetup = {
  base,
  sensors: [psr(), mssr(), farMssr()],
  fdp: { qnhHpa: base.qnhHpa, ssrBlocks: SSR_BLOCKS },
  seed: 20261208,
  aircraft: scenarioSpecs(12),
  plans: scenarioPlans(scenario(base, 12)),
};

function instruction(step: number, aircraftId: string, seq: number, value: RadarInstruction): InstructionEvent {
  return { kind: 'INSTRUCTION', step, author: 'ctl', seq, aircraftId, instructionId: `ctl-${seq}`, instruction: value };
}

/** Una corrida con todo lo que el registro tiene que conservar: una entrada, un evento tardío y uno posterior al cierre. */
function playedSession(): Session {
  const session = openSession(setup);
  addEvent(session, { kind: 'ENTER', step: 200, author: 'exercise', seq: 0, aircraftId: 'F01', spec: spec({ id: 'F01', squawk: '4321' }) });
  addEvent(session, instruction(40, 'AC00', 1, { kind: 'HEADING', headingDeg: 135, turn: 'LEFT' }));
  advanceTo(session, 300);
  // Llega tarde: la sesión rehace desde el estado guardado anterior.
  addEvent(session, instruction(250, 'AC03', 2, { kind: 'LEVEL_CHANGE', altitudeFt: 5000, reference: 'ALT' }));
  addEvent(session, instruction(300, 'F01', 3, { kind: 'DIRECT', fix: 'NINGUNO' }));
  advanceTo(session, 1000);
  // Se dio en el último instante: queda en el registro, pero el cierre llegó antes de su paso.
  addEvent(session, instruction(1000, 'AC05', 4, { kind: 'SPEED_RESTRICTION', iasKt: 210 }));
  return session;
}

function throughJson(log: RunLog): RunLog {
  return JSON.parse(JSON.stringify(log)) as RunLog;
}

describe('registro de la corrida', () => {
  it('repetir el registro, pasado por JSON, da el mismo estado final y los mismos avisos', () => {
    const session = playedSession();
    const log = throughJson(runLog(setup, session));
    expect(log.finalStep).toBe(1000);
    expect(log.events).toHaveLength(5);

    const result = replay(log);
    expect(result.sameEngine).toBe(true);
    expect(result.matches).toBe(true);
    expect(result.hash).toBe(stateHash(session.state));
    expect(result.session.notices).toEqual(session.notices);
  });

  it('un registro alterado no coincide', () => {
    const log = throughJson(runLog(setup, playedSession()));
    const withoutLate: RunLog = { ...log, events: log.events.filter((e) => e.seq !== 2 || e.author !== 'ctl') };
    expect(replay(withoutLate).matches).toBe(false);
    expect(replay({ ...log, engineVersion: 'ref-00000000' }).sameEngine).toBe(false);
  });

  it('el resumen cuenta lo aplicado hasta el cierre', () => {
    const summary = runSummary(playedSession());
    expect(summary.durationS).toBe(250);
    expect(summary.aircraft).toBe(13);
    // La del paso 1000 no se aplicó: el cierre fue antes.
    expect(summary.instructions).toBe(3);
    expect(summary.unable).toBe(1);
    expect(summary.readbacks).toBe(2);
    expect(summary.tracksDropped).toBeGreaterThanOrEqual(0);
  });
});

describe('registro con pseudopiloto (N-09)', () => {
  it('una respuesta que llega tarde da lo mismo, y el registro guarda el modo y repite igual', () => {
    const pseudoSetup: SessionSetup = { ...setup, pilotMode: 'PSEUDOPILOT' };
    const order = instruction(40, 'AC00', 1, { kind: 'HEADING', headingDeg: 135, turn: 'LEFT' });
    const answer = { kind: 'PILOT_ANSWER', step: 120, author: 'pil', seq: 0, aircraftId: 'AC00', instructionId: order.instructionId, accept: true } as const;

    const onTime = openSession(pseudoSetup);
    addEvent(onTime, order);
    addEvent(onTime, answer);
    advanceTo(onTime, 600);

    const late = openSession(pseudoSetup);
    addEvent(late, order);
    advanceTo(late, 400);
    addEvent(late, answer);
    advanceTo(late, 600);
    expect(stateHash(late.state)).toBe(stateHash(onTime.state));
    expect(late.notices.sim.map((n) => [n.step, n.kind])).toEqual([
      [120, 'READBACK'],
      [120, 'EXECUTED'],
    ]);

    const log = throughJson(runLog(pseudoSetup, late));
    expect(log.setup.pilotMode).toBe('PSEUDOPILOT');
    expect(replay(log).matches).toBe(true);
    // Sin el modo, el mismo registro daría otro estado: el piloto automático habría colacionado antes.
    expect(replay({ ...log, setup: { ...log.setup, pilotMode: 'AUTO' } }).matches).toBe(false);
  });
});

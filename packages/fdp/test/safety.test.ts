/**
 * Alerta de discrepancia de nivel (N-13 punto 4, CU-12.4, EO-08): la comparación con el nivel
 * autorizado la hace el FDP y la alerta la lleva la red de seguridad, con la tolerancia y el tiempo
 * de activación del ejercicio.
 */

import { DEFAULT_SAFETY, type LevelAlert, type SafetyParams } from '@atcsims-radar/rdp';
import type { InstructionEvent, RadarInstruction } from '@atcsims-radar/sim';
import { describe, expect, it } from 'vitest';
import { IDEAL, mssr, spec } from '../../rdp/test/harness.js';
import { clearedLevels, findPlan, LEVEL_TOLERANCE_FT } from '../src/index.js';
import { harness, planFor, runFor, seconds, type Harness } from './harness.js';

/** A 10 000 ft nivelada, con su plan autorizado a ese mismo nivel. */
const A = spec({ id: 'A1', callsign: 'LAN100', position: { x: 20, y: 0 }, headingDeg: 0, pressureAltFt: 10_000, squawk: '4123' });

function instruction(s: number, seq: number, value: RadarInstruction): InstructionEvent {
  return { kind: 'INSTRUCTION', step: seconds(s), author: 'ctl', seq, aircraftId: 'A1', instructionId: `c${seq}`, instruction: value };
}

const levelAlerts = (h: Harness) => h.safety.alerts.filter((a): a is LevelAlert => a.kind === 'LEVEL');

function params(over: Partial<SafetyParams['level']> = {}): SafetyParams {
  return { ...DEFAULT_SAFETY, level: { ...DEFAULT_SAFETY.level, ...over } };
}

describe('alerta de discrepancia de nivel', () => {
  it('la tolerancia de fábrica es la misma del FDP', () => {
    // `rdp` no puede importar `fdp`: el número está en los dos lados y tiene que seguir siendo uno.
    expect(DEFAULT_SAFETY.level.toleranceFt).toBe(LEVEL_TOLERANCE_FT);
  });

  it('en su nivel no hay alerta, ni mientras va al autorizado', () => {
    const h = harness([mssr(IDEAL)], [A], [planFor(A)]);
    runFor(h, 60);
    expect(levelAlerts(h)).toEqual([]);
    // Autorizada a bajar: mientras baja hay diferencia pero no discrepancia.
    runFor(h, 120, [instruction(60, 1, { kind: 'LEVEL_CHANGE', altitudeFt: 6000, reference: 'FL' })]);
    expect(levelAlerts(h)).toEqual([]);
    expect(h.safetyNotices).toEqual([]);
  });

  it('respeta el tiempo de activación y dice en qué sentido se alejó', () => {
    // El plan autoriza 8000 ft y la aeronave vuela a 10 000: discrepancia desde el primer barrido.
    const h = harness([mssr(IDEAL)], [A], [planFor(A, { clearedLevelFt: 8000 })], params({ activationS: 30 }));
    runFor(h, 20);
    expect(levelAlerts(h)).toEqual([]);
    expect(h.safety.pending.map((p) => p.id)).toEqual(['level:A1']);

    runFor(h, 40);
    const alert = levelAlerts(h)[0];
    expect(alert).toMatchObject({ id: 'level:A1', planId: 'A1', state: 'ACTIVE', discrepancy: 'NOT_AT_LEVEL' });
    // Por encima del nivel autorizado: la diferencia es positiva.
    expect(alert?.diffFt).toBeCloseTo(2000, -2);
    expect(alert?.toleranceFt).toBe(DEFAULT_SAFETY.level.toleranceFt);
    expect(h.safetyNotices).toEqual([{ step: expect.any(Number), kind: 'LEVEL_ALERT', subject: 'level:A1' }]);
    expect(h.safety.pending).toEqual([]);
  });

  it('con una tolerancia mayor que la diferencia no hay alerta', () => {
    const h = harness([mssr(IDEAL)], [A], [planFor(A, { clearedLevelFt: 9800 })], params({ toleranceFt: 500 }));
    runFor(h, 120);
    expect(levelAlerts(h)).toEqual([]);

    // La misma diferencia con la tolerancia de fábrica sí alerta.
    const estricto = harness([mssr(IDEAL)], [A], [planFor(A, { clearedLevelFt: 9600 })]);
    runFor(estricto, 120);
    expect(levelAlerts(estricto)[0]?.state).toBe('ACTIVE');
  });

  it('la alerta se resuelve cuando la aeronave vuelve al nivel autorizado', () => {
    const h = harness([mssr(IDEAL)], [A], [planFor(A, { clearedLevelFt: 8000 })]);
    runFor(h, 60);
    expect(levelAlerts(h)[0]?.state).toBe('ACTIVE');

    // El piloto baja a lo autorizado: al ir hacia el nivel ya no hay discrepancia.
    runFor(h, 20, [instruction(60, 1, { kind: 'LEVEL_CHANGE', altitudeFt: 8000, reference: 'FL' })]);
    const alert = levelAlerts(h)[0];
    expect(alert?.state).toBe('RESOLVED');
    expect(alert?.resolvedStep).not.toBeNull();
    expect(h.safetyNotices.map((n) => n.kind)).toEqual(['LEVEL_ALERT', 'LEVEL_RESOLVED']);
    expect(findPlan(h.fdp, 'A1')?.cleared.levelFt).toBe(8000);

    // Baja y se queda en el nivel: la resuelta sale de la lista y no vuelve a encenderse.
    runFor(h, 180);
    expect(levelAlerts(h)).toEqual([]);
    expect(h.safetyNotices.map((n) => n.kind)).toEqual(['LEVEL_ALERT', 'LEVEL_RESOLVED']);
  });

  it('apagada la alerta de nivel, el FDP sigue informando la discrepancia para la etiqueta', () => {
    const h = harness([mssr(IDEAL)], [A], [planFor(A, { clearedLevelFt: 8000 })], params({ enabled: false }));
    runFor(h, 120);
    expect(levelAlerts(h)).toEqual([]);
    expect(clearedLevels(h.fdpConfig, h.fdp, h.rdp, h.sim.step)[0]?.discrepancy).toBe('NOT_AT_LEVEL');
  });
});

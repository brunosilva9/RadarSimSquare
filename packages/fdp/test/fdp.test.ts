import type { Flight } from '@brunosilva9/atcsims-core';
import type { InstructionEvent, RadarInstruction } from '@atcsims-radar/sim';
import { describe, expect, it } from 'vitest';
import { IDEAL, mssr, psr, spec } from '../../rdp/test/harness.js';
import {
  codeMismatch,
  correlationSummary,
  createFdpState,
  findPlan,
  levelDiscrepancy,
  planFromFlight,
  type FdpEvent,
  type FlightPlanRecord,
} from '../src/index.js';
import { harness, planFor, runFor, seconds, SSR_BLOCKS, type Harness } from './harness.js';

const A = spec({ id: 'A1', callsign: 'LAN100', position: { x: 20, y: 0 }, headingDeg: 0, pressureAltFt: 10000, squawk: '4123' });
const B = spec({ id: 'B1', callsign: 'SKU200', position: { x: 15, y: 20 }, headingDeg: 270, pressureAltFt: 8000, squawk: '5210' });

function plan(h: Harness, id: string): FlightPlanRecord {
  const p = findPlan(h.fdp, id);
  if (p === undefined) throw new Error(`falta el plan ${id}`);
  return p;
}

function trackOf(h: Harness, p: FlightPlanRecord) {
  const t = h.rdp.tracks.find((x) => x.id === p.trackId);
  if (t === undefined) throw new Error(`el plan ${p.id} no tiene pista`);
  return t;
}

function instruction(s: number, aircraftId: string, seq: number, value: RadarInstruction): InstructionEvent {
  return { kind: 'INSTRUCTION', step: seconds(s), author: 'ctl', seq, aircraftId, instructionId: `c${seq}`, instruction: value };
}

function fdpEvent<K extends FdpEvent['kind']>(s: number, seq: number, kind: K, rest: Omit<Extract<FdpEvent, { kind: K }>, 'kind' | 'step' | 'author' | 'seq'>): FdpEvent {
  return { kind, step: seconds(s), author: 'ctl', seq, ...rest } as unknown as FdpEvent;
}

describe('planes', () => {
  it('el plan sin código toma el primero libre de los bloques SSR, en el orden de su base', () => {
    const state = createFdpState({ qnhHpa: 1013, ssrBlocks: SSR_BLOCKS }, [
      planFor(A, { assignedCode: '5100' }),
      planFor(B, { assignedCode: null }),
      planFor(spec({ id: 'C1' }), { assignedCode: null }),
    ]);
    expect(state.plans.map((p) => [p.id, p.assignedCode, p.status])).toEqual([
      ['A1', '5100', 'PENDING'],
      ['B1', '5101', 'PENDING'],
      ['C1', '5102', 'PENDING'],
    ]);
  });

  it('un vuelo de ATCsimS se convierte en plan con el nivel de su primer fix como autorizado', () => {
    const flight = {
      id: 'F1',
      callsign: 'LAN601',
      ssr: '4521',
      icaoType: 'A320',
      registration: null,
      tasKt: 450,
      adep: 'SCFA',
      ades: 'SCEL',
      operator: 'LAN',
      kind: 'ARRIVAL',
      procedureIdent: 'AMIBO1A',
      airway: null,
      cruiseLevelFt: 34000,
      entryTime: 600,
      transferFix: null,
      legs: [
        { seq: 1, fix: 'AMIBO', levelFt: 15000 },
        { seq: 2, fix: 'TOY', levelFt: null },
      ],
    } as unknown as Flight;
    expect(planFromFlight(flight, 'M')).toMatchObject({
      id: 'F1',
      callsign: 'LAN601',
      rules: 'I',
      route: ['AMIBO', 'TOY'],
      procedure: 'AMIBO1A',
      requestedLevelFt: 34000,
      assignedCode: '4521',
      clearedLevelFt: 15000,
    });
  });

  it('crea, modifica, transfiere, finaliza y elimina planes, y lo deja en el historial', () => {
    const h = harness([psr(), mssr()], [A], [planFor(A)]);
    // La pista se confirma en el segundo barrido; desde ahí el plan está correlacionado.
    runFor(h, 20, [
      fdpEvent(12, 1, 'PLAN_CREATE', { plan: planFor(B, { assignedCode: null }) }),
      fdpEvent(13, 2, 'PLAN_CREATE', { plan: planFor(B) }),
      fdpEvent(14, 3, 'PLAN_UPDATE', { planId: 'A1', changes: { route: ['NORTH', 'EAST'], ades: 'SCIE' } }),
      fdpEvent(15, 4, 'PLAN_STATUS', { planId: 'A1', status: 'TRANSFERRED' }),
      fdpEvent(16, 5, 'PLAN_DELETE', { planId: 'B1' }),
      fdpEvent(17, 6, 'PLAN_DELETE', { planId: 'X9' }),
    ]);
    const a = plan(h, 'A1');
    expect(a).toMatchObject({ status: 'TRANSFERRED', route: ['NORTH', 'EAST'], ades: 'SCIE' });
    expect(a.trackId).not.toBeNull();
    expect(a.history.map((e) => e.kind)).toEqual(['CREATED', 'CORRELATED', 'STATUS', 'UPDATED', 'STATUS']);
    expect(findPlan(h.fdp, 'B1')).toBeUndefined();
    expect(h.fdpNotices.map((n) => [n.kind, n.subject])).toEqual([
      ['DUPLICATE_PLAN', 'B1'],
      ['UNKNOWN_PLAN', 'X9'],
    ]);

    runFor(h, 1, [fdpEvent(20, 7, 'PLAN_STATUS', { planId: 'A1', status: 'FINISHED' })]);
    expect(plan(h, 'A1')).toMatchObject({ status: 'FINISHED', trackId: null });
  });
});

describe('correlación (criterio 7 de REQUISITOS §10, CU-08)', () => {
  it('por código único: el plan pasa a activo con su pista', () => {
    const h = harness([psr(), mssr()], [A, B], [planFor(A), planFor(B)]);
    runFor(h, 20);
    for (const id of ['A1', 'B1']) {
      const p = plan(h, id);
      expect(p.status).toBe('ACTIVE');
      expect(trackOf(h, p).code).toBe(p.assignedCode);
    }
    expect(correlationSummary(h.fdp, h.rdp)).toEqual({ tracksWithoutPlan: [], plansWithoutTrack: [] });
  });

  it('por FlightID de modo S aunque el código esté repetido; el código repetido no se correlaciona solo', () => {
    const withModeS = spec({ ...A, squawk: '4000', modeSAddress: 'E80001', flightId: 'LAN100' });
    const plain = spec({ ...B, squawk: '4000' });
    const h = harness([psr(), mssr()], [withModeS, plain], [planFor(withModeS), planFor(plain)]);
    runFor(h, 20);
    expect(trackOf(h, plan(h, 'A1')).flightId).toBe('LAN100');
    expect(plan(h, 'B1')).toMatchObject({ status: 'PENDING', trackId: null });
    const summary = correlationSummary(h.fdp, h.rdp);
    expect(summary.plansWithoutTrack).toEqual(['B1']);
    expect(summary.tracksWithoutPlan).toHaveLength(1);

    // Correlación manual de la pista que quedó sola.
    const orphan = summary.tracksWithoutPlan[0] as number;
    runFor(h, 1, [fdpEvent(20, 1, 'CORRELATE', { planId: 'B1', trackId: orphan })]);
    expect(plan(h, 'B1')).toMatchObject({ status: 'ACTIVE', trackId: orphan });
    expect(plan(h, 'B1').history.at(-2)).toMatchObject({ kind: 'CORRELATED', manual: true });
  });

  it('la correlación manual rechaza una pista ajena o inexistente', () => {
    const h = harness([psr(), mssr()], [A, B], [planFor(A), planFor(B)]);
    runFor(h, 20);
    const taken = plan(h, 'A1').trackId as number;
    runFor(h, 1, [fdpEvent(20, 1, 'CORRELATE', { planId: 'B1', trackId: taken }), fdpEvent(20, 2, 'CORRELATE', { planId: 'B1', trackId: 999 })]);
    expect(h.fdpNotices.map((n) => n.kind)).toEqual(['TRACK_TAKEN', 'UNKNOWN_TRACK']);
  });

  it('desasociado a mano, el plan no se vuelve a correlacionar solo', () => {
    const h = harness([psr(), mssr()], [A], [planFor(A)]);
    runFor(h, 20);
    runFor(h, 20, [fdpEvent(20, 1, 'DECORRELATE', { planId: 'A1' })]);
    expect(plan(h, 'A1').trackId).toBeNull();
    expect(correlationSummary(h.fdp, h.rdp).tracksWithoutPlan).toHaveLength(1);
  });

  it('EO-14: una aeronave sin plan es una pista sin plan, y un plan sin aeronave queda sin pista', () => {
    const h = harness([psr(), mssr()], [A, B], [planFor(A), planFor(spec({ id: 'Z1', squawk: '7001' }))]);
    runFor(h, 20);
    const summary = correlationSummary(h.fdp, h.rdp);
    expect(summary.plansWithoutTrack).toEqual(['Z1']);
    expect(summary.tracksWithoutPlan).toHaveLength(1);
    expect(h.rdp.tracks.find((t) => t.id === summary.tracksWithoutPlan[0])?.code).toBe('5210');
  });

  it('si la pista se pierde, el plan sigue activo y se vuelve a correlacionar cuando reaparece', () => {
    const h = harness([psr(IDEAL), mssr(IDEAL)], [A], [planFor(A)]);
    runFor(h, 20);
    const off = (s: number, seq: number, enabled: boolean) => [
      { kind: 'SENSOR' as const, step: seconds(s), author: 'ins', seq, sensorId: 'psr-test', enabled },
      { kind: 'SENSOR' as const, step: seconds(s), author: 'ins', seq: seq + 1, sensorId: 'mssr-test', enabled },
    ];
    runFor(h, 30, off(20, 1, false));
    expect(plan(h, 'A1')).toMatchObject({ status: 'ACTIVE', trackId: null });
    expect(h.fdpNotices.map((n) => n.kind)).toEqual(['TRACK_LOST']);
    runFor(h, 20, off(50, 3, true));
    expect(plan(h, 'A1').trackId).not.toBeNull();
  });
});

describe('cambio de código (criterio 4 de REQUISITOS §10, EO-04)', () => {
  it('el controlador asigna un código: el plan lo toma al instante y la pista cuando el piloto lo pone', () => {
    const h = harness([psr(), mssr()], [B], [planFor(B)]);
    runFor(h, 20);
    const trackId = plan(h, 'B1').trackId;
    runFor(h, 1, [instruction(20, 'B1', 1, { kind: 'SQUAWK', code: '6543' })]);
    expect(plan(h, 'B1').assignedCode).toBe('6543');
    expect(codeMismatch(plan(h, 'B1'), trackOf(h, plan(h, 'B1')))).toBe(true);
    runFor(h, 30);
    const p = plan(h, 'B1');
    expect(p.trackId).toBe(trackId);
    expect(trackOf(h, p).code).toBe('6543');
    expect(codeMismatch(p, trackOf(h, p))).toBe(false);
  });

  it('el pseudopiloto cambia el código por su cuenta: la correlación sigue y se marca la diferencia', () => {
    const h = harness([psr(), mssr()], [B], [planFor(B)]);
    runFor(h, 20);
    const trackId = plan(h, 'B1').trackId;
    runFor(h, 20, [{ kind: 'PILOT_SQUAWK', step: seconds(20), author: 'pil', seq: 1, aircraftId: 'B1', code: '7000' }]);
    const p = plan(h, 'B1');
    expect(p).toMatchObject({ trackId, assignedCode: '5210' });
    expect(trackOf(h, p).code).toBe('7000');
    expect(codeMismatch(p, trackOf(h, p))).toBe(true);
  });
});

describe('autorizaciones y nivel (CU-10, EO-08)', () => {
  it('cada instrucción queda como autorización vigente y en el historial', () => {
    const h = harness([mssr()], [A], [planFor(A)]);
    runFor(h, 10, [
      instruction(1, 'A1', 1, { kind: 'LEVEL_CHANGE', altitudeFt: 6000, reference: 'ALT' }),
      instruction(2, 'A1', 2, { kind: 'HEADING', headingDeg: 270, turn: 'LEFT' }),
      instruction(3, 'A1', 3, { kind: 'SPEED_RESTRICTION', iasKt: 210 }),
      instruction(4, 'A1', 4, { kind: 'DIRECT', fix: 'WEST' }),
    ]);
    const p = plan(h, 'A1');
    expect(p.cleared).toEqual({ levelFt: 6000, reference: 'ALT', levelStep: seconds(1), lateral: { mode: 'DIRECT', fix: 'WEST' }, iasKt: 210 });
    expect(p.history.filter((e) => e.kind === 'INSTRUCTION')).toHaveLength(4);
  });

  it('la espera queda autorizada con lo que dictó el controlador (N-21)', () => {
    const h = harness([mssr()], [A], [planFor(A)]);
    runFor(h, 10, [instruction(1, 'A1', 1, { kind: 'HOLD', fix: 'WEST', inboundDeg: null, turn: 'LEFT' })]);
    expect(plan(h, 'A1').cleared.lateral).toEqual({ mode: 'HOLD', fix: 'WEST', inboundDeg: null, turn: 'LEFT' });
  });

  it('sin discrepancia mientras la aeronave va al nivel autorizado y cuando llega', () => {
    const h = harness([mssr(IDEAL)], [A], [planFor(A)]);
    runFor(h, 20);
    runFor(h, 1, [instruction(20, 'A1', 1, { kind: 'LEVEL_CHANGE', altitudeFt: 6000, reference: 'FL' })]);
    for (let s = 0; s < 40; s++) {
      runFor(h, 10);
      const p = plan(h, 'A1');
      expect(levelDiscrepancy(h.fdpConfig, p, trackOf(h, p), h.sim.step)).toBeNull();
    }
    expect(trackOf(h, plan(h, 'A1')).modeCFt).toBe(6000);
  });

  it('la aeronave que se queda en otro nivel o se aleja del autorizado da discrepancia', () => {
    // El plan es otro identificador que la aeronave: la instrucción al piloto no llega al plan, como
    // una aeronave que hace algo distinto de lo autorizado.
    const level = harness([mssr(IDEAL)], [A], [planFor(A, { id: 'P1', clearedLevelFt: 8000 })]);
    runFor(level, 20);
    const p1 = plan(level, 'P1');
    expect(levelDiscrepancy(level.fdpConfig, p1, trackOf(level, p1), level.sim.step)).toBe('NOT_AT_LEVEL');

    const away = harness([mssr(IDEAL)], [A], [planFor(A, { id: 'P1', clearedLevelFt: 12000 })]);
    runFor(away, 60, [instruction(0, 'A1', 1, { kind: 'LEVEL_CHANGE', altitudeFt: 6000, reference: 'FL' })]);
    const p2 = plan(away, 'P1');
    expect(levelDiscrepancy(away.fdpConfig, p2, trackOf(away, p2), away.sim.step)).toBe('MOVING_AWAY');
  });

  it('una autorización en altitud se compara en altitud de presión con el QNH, y recién autorizada no avisa', () => {
    // QNH 1013 del banco: 6000 ft de altitud son 6006,75 ft de presión.
    const h = harness([mssr(IDEAL)], [spec({ ...A, pressureAltFt: 6000 })], [planFor(A, { clearedLevelFt: null })]);
    runFor(h, 20, [instruction(0, 'A1', 1, { kind: 'LEVEL_CHANGE', altitudeFt: 6000, reference: 'ALT' })]);
    runFor(h, 20);
    const p = plan(h, 'A1');
    expect(levelDiscrepancy(h.fdpConfig, p, trackOf(h, p), h.sim.step)).toBeNull();

    runFor(h, 1, [instruction(40, 'A1', 2, { kind: 'LEVEL_CHANGE', altitudeFt: 9000, reference: 'ALT' })]);
    expect(levelDiscrepancy(h.fdpConfig, plan(h, 'A1'), trackOf(h, p), h.sim.step)).toBeNull();
  });
});

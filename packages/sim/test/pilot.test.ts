import { describe, expect, it } from 'vitest';
import {
  DT_S,
  addAircraft,
  createSimState,
  stepSim,
  stepsFor,
  type InstructionEvent,
  type PilotActionEvent,
  type PilotAnswerEvent,
  type RadarInstruction,
  type SimBase,
  type SimEvent,
  type SimNotice,
  type SimState,
} from '../src/index.js';
import { spec, testBase } from './fixtures.js';

let nextSeq = 0;
function event(step: number, aircraftId: string, instruction: RadarInstruction, author = 'ctl'): InstructionEvent {
  nextSeq++;
  return { kind: 'INSTRUCTION', step, author, seq: nextSeq, aircraftId, instructionId: `i${nextSeq}`, instruction };
}

/** Simula `steps` pasos aplicando los eventos en su paso; devuelve los avisos. */
function run(base: SimBase, state: SimState, steps: number, events: readonly InstructionEvent[]): SimNotice[] {
  const notices: SimNotice[] = [];
  for (let i = 0; i < steps; i++) {
    stepSim(base, state, events.filter((e) => e.step === state.step), notices);
  }
  return notices;
}

function setup(): { base: SimBase; state: SimState } {
  const base = testBase({ qnhHpa: 1003.25 });
  const state = createSimState(99);
  addAircraft(base, state, spec({ id: 'A', pressureAltFt: 10000, route: ['NORTH', 'EAST'] }));
  return { base, state };
}

describe('piloto automático', () => {
  it('colaciona y ejecuta con demoras dentro de los valores provisionales', () => {
    const { base, state } = setup();
    const ev = event(4, 'A', { kind: 'LEVEL_CHANGE', altitudeFt: 7000, reference: 'FL' });
    const ac = state.aircraft[0]!;
    // Antes de ejecutar, la aeronave sigue con el nivel que tenía: autorizado no es seleccionado.
    const notices: SimNotice[] = [];
    let executedAt: number | null = null;
    for (let i = 0; i < 200 && executedAt === null; i++) {
      const before = ac.targetAltFt;
      stepSim(base, state, state.step === ev.step ? [ev] : [], notices);
      if (notices.some((n) => n.kind === 'EXECUTED')) executedAt = state.step - 1;
      else expect(before).toBe(10000);
    }
    const readback = notices.find((n) => n.kind === 'READBACK')!;
    const executed = notices.find((n) => n.kind === 'EXECUTED')!;
    expect((readback.step - ev.step) * DT_S).toBeGreaterThanOrEqual(2);
    expect((readback.step - ev.step) * DT_S).toBeLessThanOrEqual(5);
    expect((executed.step - readback.step) * DT_S).toBeGreaterThanOrEqual(1);
    expect((executed.step - readback.step) * DT_S).toBeLessThanOrEqual(4);
    expect(ac.targetAltFt).toBe(7000);
    // Seleccionado no es real: la altitud recién empieza a cambiar.
    expect(ac.pressureAltFt).toBeGreaterThan(9990);
  });

  it('una altitud QNH se convierte a altitud de presión y se declara', () => {
    const { base, state } = setup();
    run(base, state, 80, [event(0, 'A', { kind: 'LEVEL_CHANGE', altitudeFt: 7000, reference: 'ALT' })]);
    const ac = state.aircraft[0]!;
    // QNH 1003,25: 10 hPa bajo el estándar → 270 ft más de altitud de presión.
    expect(ac.targetAltFt).toBe(7270);
    expect(ac.assumptions.map((a) => a.code)).toContain('ALTITUDE_FROM_QNH_LINEAR');
  });

  it('vira a la izquierda los grados indicados desde el rumbo al ejecutar', () => {
    const { base, state } = setup();
    const ac = state.aircraft[0]!;
    ac.lateral = { mode: 'HEADING', headingDeg: 90, turn: null };
    ac.headingDeg = 90;
    run(base, state, 80, [event(0, 'A', { kind: 'TURN_BY', degrees: 30, turn: 'LEFT' })]);
    expect(ac.lateral.mode).toBe('HEADING');
    run(base, state, 120, []);
    expect(ac.headingDeg).toBe(60);
  });

  it('no puede ir directo a un fix desconocido: lo colaciona como imposible y sigue igual', () => {
    const { base, state } = setup();
    const notices = run(base, state, 80, [event(0, 'A', { kind: 'DIRECT', fix: 'NOWHERE' })]);
    expect(notices.map((n) => [n.kind, n.problem])).toEqual([['UNABLE', 'UNKNOWN_FIX']]);
    expect(state.aircraft[0]!.lateral).toEqual({ mode: 'ROUTE' });
  });

  it('un código de transpondedor inválido se rechaza', () => {
    const { base, state } = setup();
    const notices = run(base, state, 80, [event(0, 'A', { kind: 'SQUAWK', code: '7779' })]);
    expect(notices.map((n) => [n.kind, n.problem])).toEqual([['UNABLE', 'INVALID_VALUE']]);
    expect(state.aircraft[0]!.transponder.code).toBe('2000');
  });

  it('colaciona un cambio de frecuencia sin cambiar el vuelo, y rechaza una fuera de la banda VHF', () => {
    const { base, state } = setup();
    const before = JSON.stringify(state.aircraft[0]!.lateral);
    const notices = run(base, state, 80, [
      event(0, 'A', { kind: 'CONTACT', frequencyKhz: 119700 }),
      event(0, 'A', { kind: 'CONTACT', frequencyKhz: 108000 }, 'ctl2'),
    ]);
    expect(notices.map((n) => [n.kind, n.problem])).toEqual(
      expect.arrayContaining([
        ['READBACK', null],
        ['EXECUTED', null],
        ['UNABLE', 'INVALID_VALUE'],
      ]),
    );
    expect(JSON.stringify(state.aircraft[0]!.lateral)).toBe(before);
  });

  it('cambia el código y hace IDENT durante 18 s', () => {
    const { base, state } = setup();
    const ac = state.aircraft[0]!;
    run(base, state, 80, [
      event(0, 'A', { kind: 'SQUAWK', code: '4521' }),
      event(0, 'A', { kind: 'IDENT' }, 'ctl2'),
    ]);
    expect(ac.transponder.code).toBe('4521');
    const until = ac.transponder.identUntilStep!;
    expect(until).toBeGreaterThan(state.step);
    run(base, state, until - state.step, []);
    expect(ac.transponder.identUntilStep).toBe(until);
    run(base, state, 1, []);
    expect(ac.transponder.identUntilStep).toBeNull();
    expect(stepsFor(18)).toBe(72);
  });

  it('directo a un fix de la ruta: sigue la ruta desde ese fix', () => {
    const { base, state } = setup();
    run(base, state, 80, [event(0, 'A', { kind: 'DIRECT', fix: 'EAST' })]);
    const ac = state.aircraft[0]!;
    expect(ac.lateral).toEqual({ mode: 'ROUTE' });
    expect(ac.routeIndex).toBe(1);
  });

  it('avisa una instrucción para una aeronave inexistente', () => {
    const { base, state } = setup();
    const notices = run(base, state, 1, [event(0, 'ZZ', { kind: 'IDENT' })]);
    expect(notices.map((n) => n.kind)).toEqual(['UNKNOWN_AIRCRAFT']);
  });

  it('no acepta un evento en un paso que no es el suyo', () => {
    const { base, state } = setup();
    expect(() => stepSim(base, state, [event(5, 'A', { kind: 'IDENT' })])).toThrow();
  });
});

describe('pseudopiloto (N-09)', () => {
  function pseudo(): { base: SimBase; state: SimState } {
    const base = testBase({ qnhHpa: 1013.25 });
    const state = createSimState(99, 'PSEUDOPILOT');
    addAircraft(base, state, spec({ id: 'A', pressureAltFt: 10000, headingDeg: 0, route: ['NORTH', 'EAST'] }));
    return { base, state };
  }

  function answer(step: number, instructionId: string, accept: boolean): PilotAnswerEvent {
    nextSeq++;
    return { kind: 'PILOT_ANSWER', step, author: 'pil', seq: nextSeq, aircraftId: 'A', instructionId, accept };
  }

  function play(base: SimBase, state: SimState, steps: number, events: readonly SimEvent[]): SimNotice[] {
    const notices: SimNotice[] = [];
    for (let i = 0; i < steps; i++) stepSim(base, state, events.filter((e) => e.step === state.step), notices);
    return notices;
  }

  it('sin piloto automático el estado no lleva el modo: el de siempre no cambia', () => {
    expect('pilotMode' in createSimState(1)).toBe(false);
    expect(createSimState(1, 'PSEUDOPILOT').pilotMode).toBe('PSEUDOPILOT');
  });

  it('la instrucción espera: no se colaciona sola', () => {
    const { base, state } = pseudo();
    const ev = event(4, 'A', { kind: 'HEADING', headingDeg: 90, turn: 'RIGHT' });
    const notices = play(base, state, stepsFor(30), [ev]);
    expect(notices).toEqual([]);
    expect(state.aircraft[0]?.pilot.awaiting).toEqual([{ instructionId: ev.instructionId, instruction: ev.instruction, receivedStep: 4 }]);
    expect(state.aircraft[0]?.lateral).toEqual({ mode: 'ROUTE' });
  });

  it('acatada, colaciona y ejecuta en el paso de la respuesta', () => {
    const { base, state } = pseudo();
    const ev = event(4, 'A', { kind: 'HEADING', headingDeg: 90, turn: 'RIGHT' });
    const notices = play(base, state, 40, [ev, answer(30, ev.instructionId, true)]);
    expect(notices.map((n) => [n.step, n.kind, n.instructionId])).toEqual([
      [30, 'READBACK', ev.instructionId],
      [30, 'EXECUTED', ev.instructionId],
    ]);
    expect(state.aircraft[0]?.lateral).toEqual({ mode: 'HEADING', headingDeg: 90, turn: 'RIGHT' });
    expect(state.aircraft[0]?.pilot.awaiting).toEqual([]);
  });

  it('no acatada, la aeronave sigue igual y se avisa como incumplimiento', () => {
    const { base, state } = pseudo();
    const ev = event(4, 'A', { kind: 'HEADING', headingDeg: 90, turn: 'RIGHT' });
    const notices = play(base, state, 40, [ev, answer(20, ev.instructionId, false), answer(30, ev.instructionId, true)]);
    // La segunda respuesta llega a una instrucción ya contestada: no hace nada.
    expect(notices.map((n) => [n.step, n.kind, n.problem])).toEqual([[20, 'UNABLE', 'REFUSED']]);
    expect(state.aircraft[0]?.lateral).toEqual({ mode: 'ROUTE' });
  });

  it('acatar algo imposible se colaciona como imposible', () => {
    const { base, state } = pseudo();
    const ev = event(4, 'A', { kind: 'DIRECT', fix: 'NINGUNO' });
    const notices = play(base, state, 20, [ev, answer(10, ev.instructionId, true)]);
    expect(notices.map((n) => [n.kind, n.problem])).toEqual([['UNABLE', 'UNKNOWN_FIX']]);
  });

  it('por su cuenta, el pseudopiloto ejecuta sin colación', () => {
    const { base, state } = pseudo();
    nextSeq++;
    const action: PilotActionEvent = { kind: 'PILOT_ACTION', step: 6, author: 'pil', seq: nextSeq, aircraftId: 'A', instruction: { kind: 'LEVEL_CHANGE', altitudeFt: 12000, reference: 'FL' } };
    const notices = play(base, state, 10, [action]);
    expect(notices.map((n) => [n.step, n.kind, n.instructionId])).toEqual([[6, 'EXECUTED', null]]);
    expect(state.aircraft[0]?.targetAltFt).toBe(12000);
  });
});

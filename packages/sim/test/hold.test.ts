import { describe, expect, it } from 'vitest';
import {
  DT_S,
  addAircraft,
  createSimState,
  entryFor,
  findFix,
  holdingSpeedKt,
  planeDistanceNm,
  sinDeg,
  cosDeg,
  standardLegSeconds,
  stepSim,
  validateInstruction,
  type AircraftState,
  type HoldInput,
  type HoldTarget,
  type RadarInstruction,
  type SimBase,
  type SimNotice,
  type SimState,
} from '../src/index.js';
import { spec, testBase } from './fixtures.js';

function single(base: SimBase, overrides: Parameters<typeof spec>[0]): { state: SimState; ac: AircraftState } {
  const state = createSimState(7);
  const ac = addAircraft(base, state, spec(overrides));
  return { state, ac };
}

/** Da la instrucción en el paso actual y simula ese paso. */
function instruct(base: SimBase, state: SimState, instruction: RadarInstruction, notices: SimNotice[] | null = null): void {
  stepSim(base, state, [{ kind: 'INSTRUCTION', step: state.step, author: 'ctl', seq: 0, aircraftId: 'A', instructionId: 'i1', instruction }], notices);
}

function run(base: SimBase, state: SimState, seconds: number, each?: () => void, notices: SimNotice[] | null = null): void {
  const steps = Math.round(seconds / DT_S);
  for (let i = 0; i < steps; i++) {
    stepSim(base, state, [], notices);
    each?.();
  }
}

function hold(ac: AircraftState): HoldTarget {
  if (ac.lateral.mode !== 'HOLD') throw new Error(`No está en espera: ${ac.lateral.mode}.`);
  return ac.lateral;
}

/** Pasos en que la aeronave cruzó el fix de la espera ya entrada (empieza el viraje de alejamiento). */
function crossings(base: SimBase, state: SimState, ac: AircraftState, seconds: number): { step: number; headingDeg: number; distanceNm: number }[] {
  const found: { step: number; headingDeg: number; distanceNm: number }[] = [];
  let previous = ac.lateral.mode === 'HOLD' ? ac.lateral.phase : null;
  run(base, state, seconds, () => {
    const lateral = ac.lateral;
    if (lateral.mode !== 'HOLD') return;
    if (lateral.phase === 'OUTBOUND_TURN' && previous !== 'OUTBOUND_TURN') {
      found.push({ step: state.step, headingDeg: ac.headingDeg, distanceNm: planeDistanceNm(ac, findFix(base, lateral.fix)!) });
    }
    previous = lateral.phase;
  });
  return found;
}

/** Distancia con signo a la derecha de la derrota de acercamiento que pasa por el fix. */
function crossTrack(ac: AircraftState, fix: { x: number; y: number }, inboundDeg: number): number {
  return (ac.x - fix.x) * cosDeg(inboundDeg) - (ac.y - fix.y) * sinDeg(inboundDeg);
}

const angleGap = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);

describe('reglas de OACI', () => {
  it('velocidad máxima y alejamiento estándar según el nivel', () => {
    expect(holdingSpeedKt(14000)).toBe(230);
    expect(holdingSpeedKt(14001)).toBe(240);
    expect(holdingSpeedKt(20000)).toBe(240);
    expect(holdingSpeedKt(25000)).toBe(265);
    expect(standardLegSeconds(14000)).toBe(60);
    expect(standardLegSeconds(16000)).toBe(90);
  });

  it('elige la entrada por el sector del rumbo de llegada', () => {
    // Espera a la derecha con acercamiento 090: el alejamiento es 270 y la espera queda al sur.
    expect(entryFor(90, 90, 'RIGHT')).toBe('DIRECT');
    expect(entryFor(300, 90, 'RIGHT')).toBe('OFFSET');
    expect(entryFor(340, 90, 'RIGHT')).toBe('OFFSET');
    expect(entryFor(200, 90, 'RIGHT')).toBe('PARALLEL');
    expect(entryFor(160, 90, 'RIGHT')).toBe('PARALLEL');
    expect(entryFor(150, 90, 'RIGHT')).toBe('DIRECT');
    expect(entryFor(0, 90, 'RIGHT')).toBe('DIRECT');
    // A la izquierda, los sectores se espejan.
    expect(entryFor(240, 90, 'LEFT')).toBe('OFFSET');
    expect(entryFor(340, 90, 'LEFT')).toBe('PARALLEL');
    expect(entryFor(90, 90, 'LEFT')).toBe('DIRECT');
  });

  it('valida el acercamiento y rechaza el fix desconocido', () => {
    expect(validateInstruction({ kind: 'HOLD', fix: 'EAST', inboundDeg: 400, turn: null })).toBe('INVALID_VALUE');
    expect(validateInstruction({ kind: 'HOLD', fix: 'EAST', inboundDeg: null, turn: 'LEFT' })).toBeNull();
    const base = testBase();
    const { state } = single(base, { id: 'A' });
    const notices: SimNotice[] = [];
    instruct(base, state, { kind: 'HOLD', fix: 'NOWHERE', inboundDeg: null, turn: null }, notices);
    run(base, state, 20, undefined, notices);
    expect(notices.find((n) => n.kind === 'UNABLE')?.problem).toBe('UNKNOWN_FIX');
  });
});

describe('espera estándar sobre un fix de la ruta', () => {
  // EAST está a unas 30 NM al este del origen; la ruta sigue a SOUTH.
  const setup = (altitudeFt: number) => {
    const base = testBase();
    const { state, ac } = single(base, { id: 'A', headingDeg: 90, pressureAltFt: altitudeFt, route: ['EAST', 'SOUTH'] });
    instruct(base, state, { kind: 'HOLD', fix: 'EAST', inboundDeg: null, turn: null });
    run(base, state, 15);
    return { base, state, ac, fix: findFix(base, 'EAST')! };
  };

  it('acercamiento por la derrota de llegada, virajes a la derecha, y lo declara', () => {
    const { ac } = setup(10000);
    const h = hold(ac);
    expect(h.source).toBe('STANDARD');
    expect(h.turn).toBe('RIGHT');
    expect(angleGap(h.inboundDeg, 90)).toBeLessThan(1);
    expect(ac.assumptions).toContainEqual({ code: 'STANDARD_HOLD', detail: 'EAST' });
  });

  it('entra directa y da vueltas iguales, del lado de la espera y sin derivar', () => {
    const { base, state, ac, fix } = setup(10000);
    let maxDistance = 0;
    let wrongSide = 0;
    const laps = crossings(base, state, ac, 2400);
    expect(hold(ac).entry).toBe('DIRECT');
    // Llega al fix a los 7 min y cada vuelta dura unos 5 min a 250 kt de GS: dos virajes de 180° a
    // 2°/s, 1 min de alejamiento y lo que tarda en volver.
    expect(laps.length).toBeGreaterThanOrEqual(5);
    const durations = laps.slice(1).map((c, i) => (c.step - (laps[i] as { step: number }).step) * DT_S);
    for (const d of durations.slice(1)) expect(Math.abs(d - (durations[0] as number))).toBeLessThan(3);
    for (const c of laps.slice(1)) {
      // Cruza el fix sobre la derrota de acercamiento.
      expect(angleGap(c.headingDeg, 90)).toBeLessThan(10);
      expect(c.distanceNm).toBeLessThan(0.5);
    }
    run(base, state, 600, () => {
      maxDistance = Math.max(maxDistance, planeDistanceNm(ac, fix));
      // A la derecha de la derrota 090 es el sur: la espera no pasa al norte.
      if (crossTrack(ac, fix, 90) < -0.5) wrongSide++;
    });
    expect(maxDistance).toBeLessThan(8);
    expect(wrongSide).toBe(0);
  });

  it('sobre 14000 ft reduce a 240 kt y aleja 1,5 min', () => {
    const { base, state, ac, fix } = setup(16000);
    // A 30 NM todavía no reduce; a menos de 3 min del fix, sí.
    let reducedAt: number | null = null;
    run(base, state, 600, () => {
      if (reducedAt === null && ac.tasKt < 329) reducedAt = planeDistanceNm(ac, fix);
    });
    expect(reducedAt).not.toBeNull();
    expect(reducedAt!).toBeLessThan((330 * 3) / 60 + 1);
    // FL160 en la tabla: IAS 280 y GS 330; a 240 kt de IAS, 240 · 330 / 280.
    expect(ac.tasKt).toBeCloseTo((240 * 330) / 280, 1);
    const laps = crossings(base, state, ac, 1200);
    const lap = ((laps[2] as { step: number }).step - (laps[1] as { step: number }).step) * DT_S;
    // Dos virajes de 180° y dos tramos; el de alejamiento dura 90 s.
    expect(lap).toBeGreaterThan(90 + 90 + 120);
  });

  it('sale con un directo y retoma la ruta después del fix', () => {
    const { base, state, ac } = setup(10000);
    crossings(base, state, ac, 900);
    expect(ac.routeIndex).toBe(1);
    instruct(base, state, { kind: 'RESUME_OWN_NAVIGATION' });
    run(base, state, 30);
    expect(ac.lateral.mode).toBe('ROUTE');
    expect(ac.route[ac.routeIndex]).toBe('SOUTH');
    instruct(base, state, { kind: 'HOLD', fix: 'EAST', inboundDeg: null, turn: null });
    run(base, state, 30);
    instruct(base, state, { kind: 'DIRECT', fix: 'NORTH' });
    run(base, state, 30);
    expect(ac.lateral).toEqual({ mode: 'DIRECT', fix: 'NORTH' });
  });
});

describe('entradas desde los tres sectores (espera dictada: acercamiento 090, a la derecha)', () => {
  const cases: [string, number, 'DIRECT' | 'PARALLEL' | 'OFFSET'][] = [
    ['directa', 90, 'DIRECT'],
    ['desplazada', 300, 'OFFSET'],
    ['paralela', 200, 'PARALLEL'],
  ];
  for (const [name, arrival, entry] of cases) {
    it(`${name}: llega con rumbo ${arrival} y termina en el circuito`, () => {
      const base = testBase();
      const fix = findFix(base, 'EAST')!;
      // Parte a 15 NM del fix, ya con el rumbo de llegada.
      const start = { x: fix.x - 15 * sinDeg(arrival), y: fix.y - 15 * cosDeg(arrival) };
      const { state, ac } = single(base, { id: 'A', position: start, headingDeg: arrival });
      instruct(base, state, { kind: 'HOLD', fix: 'EAST', inboundDeg: 90, turn: 'RIGHT' });
      const laps = crossings(base, state, ac, 1200);
      expect(hold(ac).source).toBe('INSTRUCTED');
      expect(hold(ac).entry).toBe(entry);
      expect(ac.assumptions.some((a) => a.code === 'STANDARD_HOLD')).toBe(false);
      // Después de la entrada, cruza el fix sobre la derrota y en el sentido del acercamiento.
      expect(laps.length).toBeGreaterThanOrEqual(3);
      for (const c of laps.slice(1)) {
        expect(angleGap(c.headingDeg, 90)).toBeLessThan(15);
        expect(c.distanceNm).toBeLessThan(0.6);
      }
    });
  }
});

describe('espera publicada (ATCsimS N-27)', () => {
  const published: HoldInput = { fix: 'EAST', lowerLevelFt: 9000, upperLevelFt: 12000, inboundCourseDeg: 177, turn: 'L', legMinutes: 1.5, maxIasKt: 210 };

  it('usa el acercamiento publicado en verdadero, el viraje, el alejamiento y la velocidad', () => {
    const base = testBase({ holds: [published], variationDeg: 3 });
    const { state, ac } = single(base, { id: 'A', headingDeg: 90, pressureAltFt: 10000, route: ['EAST'] });
    instruct(base, state, { kind: 'HOLD', fix: 'EAST', inboundDeg: null, turn: null });
    run(base, state, 15);
    const h = hold(ac);
    expect(h.source).toBe('PUBLISHED');
    expect(h.inboundDeg).toBe(180);
    expect(h.turn).toBe('LEFT');
    expect(h.legSeconds).toBe(90);
    expect(ac.assumptions.some((a) => a.code === 'STANDARD_HOLD')).toBe(false);
    run(base, state, 900);
    // FL100 en la tabla: IAS 230 y GS 250; a 210 kt de IAS, 210 · 250 / 230.
    expect(ac.tasKt).toBeCloseTo((210 * 250) / 230, 1);
  });

  it('lo que dicta el controlador manda sobre lo publicado', () => {
    const base = testBase({ holds: [published], variationDeg: 3 });
    const { state, ac } = single(base, { id: 'A', headingDeg: 90, route: ['EAST'] });
    instruct(base, state, { kind: 'HOLD', fix: 'EAST', inboundDeg: 45, turn: 'RIGHT' });
    run(base, state, 15);
    expect(hold(ac)).toMatchObject({ source: 'INSTRUCTED', inboundDeg: 45, turn: 'RIGHT', legSeconds: 90 });
  });

  it('colaciona de dónde saca la forma y avisa si el nivel queda fuera de la espera', () => {
    const base = testBase({ holds: [published], variationDeg: 3 });
    const outside = single(base, { id: 'A', pressureAltFt: 16000 });
    const notices: SimNotice[] = [];
    instruct(base, outside.state, { kind: 'HOLD', fix: 'EAST', inboundDeg: null, turn: null }, notices);
    run(base, outside.state, 15, undefined, notices);
    expect(notices.find((n) => n.kind === 'READBACK')?.hold).toEqual({ source: 'PUBLISHED', levelOutside: { lowerFt: 9000, upperFt: 12000 } });
    // Cumple igual: la decisión es del controlador.
    expect(outside.ac.lateral.mode).toBe('HOLD');

    const inside = single(base, { id: 'A', pressureAltFt: 10000 });
    const quiet: SimNotice[] = [];
    instruct(base, inside.state, { kind: 'HOLD', fix: 'WEST', inboundDeg: null, turn: null }, quiet);
    run(base, inside.state, 15, undefined, quiet);
    expect(quiet.find((n) => n.kind === 'READBACK')?.hold).toEqual({ source: 'STANDARD', levelOutside: null });
  });

  it('el nivel que cuenta es el de la autorización que el piloto tiene pendiente', () => {
    const base = testBase({ holds: [published], variationDeg: 3 });
    const { state } = single(base, { id: 'A', pressureAltFt: 16000 });
    const notices: SimNotice[] = [];
    stepSim(
      base,
      state,
      [
        { kind: 'INSTRUCTION', step: 0, author: 'ctl', seq: 0, aircraftId: 'A', instructionId: 'h', instruction: { kind: 'HOLD', fix: 'EAST', inboundDeg: null, turn: null } },
        { kind: 'INSTRUCTION', step: 0, author: 'ctl', seq: 1, aircraftId: 'A', instructionId: 'n', instruction: { kind: 'LEVEL_CHANGE', altitudeFt: 11000, reference: 'FL' } },
      ],
      notices,
    );
    run(base, state, 15, undefined, notices);
    expect(notices.find((n) => n.instructionId === 'h' && n.kind === 'READBACK')?.hold?.levelOutside).toBeNull();
  });
});

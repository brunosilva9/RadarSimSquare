import { describe, expect, it } from 'vitest';
import {
  DT_S,
  addAircraft,
  createSimState,
  findFix,
  planeDistanceNm,
  stepSim,
  turnRateDegPerS,
  type AircraftState,
  type AssumptionCode,
  type EnterEvent,
  type SimBase,
  type SimState,
} from '../src/index.js';
import { CATEGORY_PERFORMANCE, spec, testBase } from './fixtures.js';

/** Simula hasta que `done` se cumpla y devuelve los segundos transcurridos. */
function runUntil(base: SimBase, state: SimState, done: () => boolean, maxSeconds = 1200): number {
  const start = state.step;
  while (!done()) {
    if ((state.step - start) * DT_S > maxSeconds) throw new Error('No terminó en el tiempo esperado.');
    stepSim(base, state, []);
  }
  return (state.step - start) * DT_S;
}

function single(base: SimBase, overrides: Parameters<typeof spec>[0]): { state: SimState; ac: AircraftState } {
  const state = createSimState(1);
  const ac = addAircraft(base, state, spec(overrides));
  return { state, ac };
}

function codes(ac: AircraftState): AssumptionCode[] {
  return ac.assumptions.map((a) => a.code);
}

describe('viraje (criterio 5 de REQUISITOS §10)', () => {
  it('a 250 kt TAS, un viraje de 90° tarda 44 ± 1 s', () => {
    const base = testBase();
    // A 10000 ft la tabla de jet da 250 kt de GS, y el A320 no tiene tope por debajo de 440 kt.
    const { state, ac } = single(base, { id: 'A', pressureAltFt: 10000 });
    expect(ac.tasKt).toBe(250);
    ac.lateral = { mode: 'HEADING', headingDeg: 90, turn: null };
    const seconds = runUntil(base, state, () => ac.headingDeg === 90);
    expect(Math.abs(seconds - 44)).toBeLessThanOrEqual(1);
    expect(ac.tasKt).toBe(250);
  });

  it('a 150 kt TAS vira a 3°/s: 90° en 30 ± 1 s', () => {
    const base = testBase();
    const { state, ac } = single(base, { id: 'A', icaoType: 'PSTN', planTasKt: 150, pressureAltFt: 10000 });
    expect(ac.tasKt).toBe(150);
    expect(turnRateDegPerS(150)).toBe(3);
    ac.lateral = { mode: 'HEADING', headingDeg: 270, turn: null };
    const seconds = runUntil(base, state, () => ac.headingDeg === 270);
    expect(Math.abs(seconds - 30)).toBeLessThanOrEqual(1);
  });

  it('respeta el sentido indicado aunque el otro sea más corto', () => {
    const base = testBase();
    const { state, ac } = single(base, { id: 'A', headingDeg: 0 });
    ac.lateral = { mode: 'HEADING', headingDeg: 330, turn: 'RIGHT' };
    let passedSouth = false;
    runUntil(base, state, () => {
      if (Math.abs(ac.headingDeg - 180) < 3) passedSouth = true;
      return ac.headingDeg === 330;
    });
    expect(passedSouth).toBe(true);
    // Alcanzado el rumbo, el sentido se olvida.
    expect(ac.lateral).toEqual({ mode: 'HEADING', headingDeg: 330, turn: null });
  });

  it('el rumbo cambia de a poco, nunca de golpe', () => {
    const base = testBase();
    const { state, ac } = single(base, { id: 'A', headingDeg: 0 });
    ac.lateral = { mode: 'HEADING', headingDeg: 180, turn: 'LEFT' };
    let previous = ac.headingDeg;
    for (let i = 0; i < 200; i++) {
      stepSim(base, state, []);
      const change = Math.abs(((ac.headingDeg - previous + 540) % 360) - 180);
      expect(change).toBeLessThanOrEqual(turnRateDegPerS(ac.tasKt) * DT_S + 1e-9);
      previous = ac.headingDeg;
    }
  });
});

describe('ascenso y descenso (criterio 6 de REQUISITOS §10)', () => {
  it('de FL100 a FL060 desciende con el régimen de su tabla y no se pasa del nivel', () => {
    const base = testBase();
    const { state, ac } = single(base, { id: 'A', pressureAltFt: 10000 });
    ac.targetAltFt = 6000;
    const ratesAt = new Map<number, number>();
    let lowest = Infinity;
    runUntil(base, state, () => {
      lowest = Math.min(lowest, ac.pressureAltFt);
      for (const probe of [9300, 8500, 7200, 6300]) {
        if (!ratesAt.has(probe) && ac.pressureAltFt <= probe) ratesAt.set(probe, ac.verticalFpm);
      }
      return ac.pressureAltFt === 6000 && ac.verticalFpm === 0;
    });
    // Tabla de jet: 9000 ft → 1000 ft/min, 8000 → 800, 7000 → 750, 6000 → 500.
    expect(ratesAt.get(9300)).toBeCloseTo(-1000, 6);
    expect(ratesAt.get(8500)).toBeCloseTo(-800, 6);
    expect(ratesAt.get(7200)).toBeCloseTo(-750, 6);
    expect(ratesAt.get(6300)).toBeCloseTo(-500, 6);
    expect(lowest).toBe(6000);
    expect(codes(ac)).not.toContain('CLIMB_USES_DESCENT_RATE');
    // La velocidad sigue al perfil: a 6000 ft la tabla da 180 kt.
    runUntil(base, state, () => ac.tasKt === 180);
  });

  it('un jet que asciende declara que usa el régimen de descenso de la tabla', () => {
    const base = testBase();
    const { state, ac } = single(base, { id: 'A', pressureAltFt: 6000 });
    ac.targetAltFt = 9000;
    let highest = -Infinity;
    runUntil(base, state, () => {
      highest = Math.max(highest, ac.pressureAltFt);
      return ac.pressureAltFt === 9000 && ac.verticalFpm === 0;
    });
    expect(highest).toBe(9000);
    expect(codes(ac)).toContain('CLIMB_USES_DESCENT_RATE');
  });

  it('un pistón que desciende declara que usa el régimen de ascenso de su tabla', () => {
    const base = testBase();
    const { state, ac } = single(base, { id: 'A', icaoType: 'PSTN', pressureAltFt: 10000 });
    ac.targetAltFt = 8000;
    runUntil(base, state, () => ac.pressureAltFt === 8000 && ac.verticalFpm === 0);
    expect(codes(ac)).toContain('DESCENT_USES_CLIMB_RATE');
  });
});

describe('velocidad', () => {
  it('convierte la IAS asignada con la razón GS/IAS de la tabla en ese nivel (D-07)', () => {
    const base = testBase();
    const { state, ac } = single(base, { id: 'A', pressureAltFt: 19000 });
    ac.speed = { mode: 'ASSIGNED', iasKt: 250 };
    // FL190: IAS 280 kt, GS 330 kt → 250 × 330 / 280.
    const expected = (250 * 330) / 280;
    runUntil(base, state, () => ac.tasKt === expected);
    expect(codes(ac)).not.toContain('ASSIGNED_SPEED_AS_GROUND_SPEED');
  });

  it('sin IAS en la tabla toma la asignada como GS y lo declara', () => {
    const base = testBase();
    const { state, ac } = single(base, { id: 'A', icaoType: 'TPRP', pressureAltFt: 10000 });
    ac.speed = { mode: 'ASSIGNED', iasKt: 200 };
    runUntil(base, state, () => ac.tasKt === 200);
    expect(codes(ac)).toContain('ASSIGNED_SPEED_AS_GROUND_SPEED');
  });

  it('nunca supera el tope de la aeronave', () => {
    const base = testBase();
    const { state, ac } = single(base, { id: 'A', icaoType: 'TPRP', pressureAltFt: 20000 });
    // Tabla de turbohélice a FL200: 360 kt; tope del tipo: 280 kt.
    expect(ac.speedCapKt).toBe(280);
    expect(ac.tasKt).toBe(280);
    for (let i = 0; i < 100; i++) stepSim(base, state, []);
    expect(ac.tasKt).toBe(280);
  });
});

describe('navegación', () => {
  it('sigue la ruta fix a fix, salta y declara el fix sin coordenadas', () => {
    const base = testBase();
    const { state, ac } = single(base, {
      id: 'A',
      position: { x: 0, y: 0 },
      route: ['NORTH', 'MISSING', 'NORTHEAST', 'EAST'],
    });
    expect(ac.route).toEqual(['NORTH', 'NORTHEAST', 'EAST']);
    expect(ac.assumptions).toContainEqual({ code: 'FIX_WITHOUT_COORDINATES', detail: 'MISSING' });
    const closest = new Map<string, number>();
    runUntil(base, state, () => {
      for (const ident of ac.route) {
        const d = planeDistanceNm(ac, findFix(base, ident)!);
        closest.set(ident, Math.min(closest.get(ident) ?? Infinity, d));
      }
      return ac.lateral.mode === 'HEADING';
    }, 3000);
    expect(ac.routeIndex).toBe(3);
    // Los intermedios se vuelan con anticipación del viraje (fly-by); el último se sobrevuela.
    expect(closest.get('NORTH')).toBeLessThan(1.5);
    expect(closest.get('NORTHEAST')).toBeLessThan(1.5);
    expect(closest.get('EAST')).toBeLessThan(0.3);
  });

  it('directo a un fix fuera de la ruta: al pasarlo mantiene el rumbo', () => {
    const base = testBase();
    const { state, ac } = single(base, { id: 'A', headingDeg: 0 });
    ac.lateral = { mode: 'DIRECT', fix: 'EAST' };
    runUntil(base, state, () => ac.lateral.mode === 'HEADING');
    expect(planeDistanceNm(ac, findFix(base, 'EAST')!)).toBeLessThan(0.5);
    expect(Math.abs(ac.headingDeg - 90)).toBeLessThan(5);
  });
});

describe('supuestos al crear la aeronave', () => {
  it('declara el tipo desconocido, la tabla incompleta y la falta de tope', () => {
    const incomplete = CATEGORY_PERFORMANCE.map((l) => (l.category === 'piston' ? { ...l, climbFtPerMin: null } : l));
    const base = testBase({ categoryPerformance: incomplete });
    const state = createSimState(1);
    const unknown = addAircraft(base, state, spec({ id: 'A', icaoType: 'ZZZZ' }));
    const piston = addAircraft(base, state, spec({ id: 'B', icaoType: 'PSTN' }));
    expect(codes(unknown)).toEqual(['UNKNOWN_TYPE', 'NO_SPEED_CAP']);
    expect(unknown.table).toBe('jet');
    expect(piston.assumptions).toContainEqual({ code: 'CATEGORY_TABLE_INCOMPLETE', detail: 'piston' });
    expect(piston.table).toBe('jet');
    expect(piston.category).toBe('piston');
  });

  it('las aeronaves quedan ordenadas por identificador y no se repiten', () => {
    const base = testBase();
    const state = createSimState(1);
    addAircraft(base, state, spec({ id: 'B' }));
    addAircraft(base, state, spec({ id: 'A' }));
    expect(state.aircraft.map((a) => a.id)).toEqual(['A', 'B']);
    expect(() => addAircraft(base, state, spec({ id: 'A' }))).toThrow();
  });
});

describe('entrada al ejercicio (N-08)', () => {
  const enter = (step: number, overrides: Parameters<typeof spec>[0], author = 'exercise', seq = 0): EnterEvent => ({
    kind: 'ENTER',
    step,
    author,
    seq,
    aircraftId: overrides.id,
    spec: spec(overrides),
  });

  it('la aeronave aparece en su paso, no antes', () => {
    const base = testBase();
    const state = createSimState(1);
    stepSim(base, state, []);
    expect(state.aircraft).toEqual([]);
    stepSim(base, state, [enter(1, { id: 'A' })]);
    expect(state.aircraft.map((a) => a.id)).toEqual(['A']);
  });

  it('una instrucción del mismo paso la encuentra, sea cual sea su autor', () => {
    const base = testBase();
    const state = createSimState(1);
    const notices: Parameters<typeof stepSim>[3] = [];
    stepSim(
      base,
      state,
      [
        { kind: 'INSTRUCTION', step: 0, author: 'aaa', seq: 0, aircraftId: 'A', instructionId: 'i1', instruction: { kind: 'IDENT' } },
        enter(0, { id: 'A' }, 'zzz'),
      ],
      notices,
    );
    expect(notices?.some((n) => n.kind === 'UNKNOWN_AIRCRAFT')).toBe(false);
    expect(state.aircraft[0]?.pilot.pending.map((p) => p.instructionId)).toEqual(['i1']);
  });

  it('con altitud objetivo sube sin instrucción, como una salida por su SID', () => {
    const base = testBase();
    const state = createSimState(1);
    stepSim(base, state, [enter(0, { id: 'A', pressureAltFt: 3000, targetAltFt: 9000 })]);
    const ac = state.aircraft[0] as AircraftState;
    runUntil(base, state, () => ac.pressureAltFt >= 9000);
    expect(ac.pressureAltFt).toBe(9000);
  });

  it('una entrada repetida o con otro identificador es un error del ejercicio', () => {
    const base = testBase();
    const state = createSimState(1);
    stepSim(base, state, [enter(0, { id: 'A' })]);
    expect(() => stepSim(base, state, [enter(1, { id: 'A' })])).toThrow();
    const wrong = { ...enter(1, { id: 'B' }), aircraftId: 'C' };
    expect(() => stepSim(base, state, [wrong])).toThrow();
  });
});

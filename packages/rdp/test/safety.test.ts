/**
 * Redes de seguridad (N-13): la geometría del STCA y la vida de la alerta.
 *
 * La geometría se prueba con pistas armadas a mano, para que la hora prevista de la pérdida sea una
 * cuenta exacta y no dependa del ruido de los sensores; el último caso la prueba con dos aeronaves
 * de verdad, con sus plots, su filtro y su modo C.
 */

import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SAFETY,
  createSafetyState,
  pairKey,
  probePair,
  RESOLVED_KEEP_S,
  SAFETY_PERIOD_STEPS,
  stepSafety,
  type SafetyEvent,
  type SafetyParams,
  type SafetyState,
  type StcaAlert,
  type Track,
} from '../src/index.js';
import { harness, IDEAL, mssr, runFor, spec } from './harness.js';

const DT_S = 0.25;

/** El instante que describe el estado al final del paso `step`, como en `stepSafety`. */
const at = (step: number) => (step + 1) * DT_S;

function track(id: number, over: Partial<Track> = {}): Track {
  return {
    id,
    status: 'CONFIRMED',
    x: 0,
    y: 0,
    vxKt: 0,
    vyKt: 0,
    time: at(0),
    scans: 5,
    hits: [],
    code: null,
    modeCFt: null,
    modeC: [],
    modeSAddress: null,
    flightId: null,
    spi: false,
    history: [],
    refuses: null,
    ...over,
  };
}

/** Nivel constante: dos muestras iguales dan régimen cero. */
function level(ft: number): Partial<Track> {
  return { modeCFt: ft, modeC: [{ ft, time: 0 }, { ft, time: 20 }] };
}

/** Régimen vertical medido: de `from` a `to` en 60 s. */
function through(from: number, to: number): Partial<Track> {
  return { modeCFt: to, modeC: [{ ft: from, time: 0 }, { ft: to, time: 60 }] };
}

/** Dos pistas de frente a 300 kt cada una, separadas por `apartNm` sobre el eje este. */
function headOn(apartNm: number, one: Partial<Track> = {}, other: Partial<Track> = {}) {
  return [track(1, { x: 0, y: 0, vxKt: 300, ...level(10_000), ...one }), track(2, { x: apartNm, y: 0, vxKt: -300, ...level(10_000), ...other })] as const;
}

function params(over: Partial<SafetyParams> = {}): SafetyParams {
  return { ...DEFAULT_SAFETY, ...over };
}

/** Un paso de las redes con las pistas dadas y sin planes correlacionados. */
function step(p: SafetyParams, state: SafetyState, tracks: readonly Track[], at: number, events: readonly SafetyEvent[] = []) {
  const notices: Parameters<typeof stepSafety>[5] = [];
  stepSafety(p, state, { tracks, cleared: [] }, at, events, notices);
  return notices;
}

const stca = (state: SafetyState) => state.alerts.filter((a): a is StcaAlert => a.kind === 'STCA');

describe('geometría del STCA', () => {
  it('dos pistas convergentes pierden la separación a la hora prevista', () => {
    // 20 NM de por medio, 600 kt de acercamiento: 15 NM hasta la mínima de 5, a 0,1667 NM/s.
    const [one, other] = headOn(20);
    const probe = probePair(one, other, at(0), 120, 5, 1000);
    expect(probe?.inS).toBeCloseTo(90, 6);
    expect(probe?.minSepNm).toBeCloseTo(0, 6);
    expect(probe?.verticalFt).toBe(0);
  });

  it('más allá de la anticipación todavía no se avisa', () => {
    const [one, other] = headOn(20);
    expect(probePair(one, other, at(0), 60, 5, 1000)).toBeNull();
    expect(probePair(one, other, at(0), 89, 5, 1000)).toBeNull();
    expect(probePair(one, other, at(0), 91, 5, 1000)?.inS).toBeCloseTo(90, 6);
  });

  it('con 1000 ft de diferencia no hay pérdida, aunque se crucen', () => {
    const [one, other] = headOn(20, level(10_000), level(11_000));
    expect(probePair(one, other, at(0), 120, 5, 1000)).toBeNull();
    // 900 ft es menos que la mínima vertical: entonces sí.
    const [low, high] = headOn(20, level(10_000), level(10_900));
    expect(probePair(low, high, at(0), 120, 5, 1000)).not.toBeNull();
  });

  it('una que baja hacia el nivel de la otra alerta cuando las dos mínimas se pierden', () => {
    // 40 NM a 600 kt: la mínima horizontal se pierde a los 210 s. La segunda baja 500 ft/min desde
    // 1500 ft por encima: entra en la ventana vertical a los 60 s, así que manda la horizontal.
    const [one, other] = headOn(40, level(10_000), through(12_000, 11_500));
    const probe = probePair(one, other, at(0), 300, 5, 1000);
    expect(probe?.inS).toBeCloseTo(210, 6);
    expect(probe?.verticalFt).toBeCloseTo(250, 6);

    // Si en cambio solo pasa cerca del nivel antes de acercarse, no hay pérdida: las dos mínimas
    // tienen que perderse a la vez.
    const [low, fast] = headOn(40, level(10_000), through(13_000, 12_000));
    expect(probePair(low, fast, at(0), 300, 5, 1000)).toBeNull();
  });

  it('paralelas a la misma velocidad no alertan, y a 4 NM sí', () => {
    const near = [track(1, { x: 0, y: 0, vyKt: 300, ...level(8000) }), track(2, { x: 4, y: 0, vyKt: 300, ...level(8000) })] as const;
    expect(probePair(near[0], near[1], at(0), 120, 5, 1000)?.inS).toBe(0);
    const far = [track(1, { x: 0, y: 0, vyKt: 300, ...level(8000) }), track(2, { x: 6, y: 0, vyKt: 300, ...level(8000) })] as const;
    expect(probePair(far[0], far[1], at(0), 120, 5, 1000)).toBeNull();
  });

  it('sin modo C de alguna, la separación vertical no se mide y la alerta lo dice', () => {
    const [one, other] = headOn(20, level(10_000), { modeCFt: null, modeC: [] });
    const probe = probePair(one, other, at(0), 120, 5, 1000);
    expect(probe?.inS).toBeCloseTo(90, 6);
    expect(probe?.verticalFt).toBeNull();
  });
});

describe('vida de la alerta de STCA', () => {
  it('prevista, activa y resuelta, con el par como identificador', () => {
    const p = params();
    const state = createSafetyState();
    const [one, other] = headOn(20);
    const first = step(p, state, [one, other], 0);
    expect(first).toEqual([{ step: 0, kind: 'STCA_PREDICTED', subject: 'stca:1+2' }]);
    expect(stca(state)[0]).toMatchObject({ state: 'PREDICTED', trackIds: [1, 2], sinceStep: 0, activeStep: null });
    expect(pairKey(2, 1)).toBe('1+2');

    // Ya a 4 NM: la pérdida está ocurriendo.
    const close = headOn(4);
    const second = step(p, state, close, 8);
    expect(second).toEqual([{ step: 8, kind: 'STCA_ACTIVE', subject: 'stca:1+2' }]);
    expect(stca(state)[0]).toMatchObject({ state: 'ACTIVE', activeStep: 8, inS: 0 });

    // Separadas y lejos: se resuelve, pero no antes de sostenerse `holdS`.
    const apart = [track(1, { x: 0, y: 0, vxKt: -300, ...level(10_000) }), track(2, { x: 30, y: 0, vxKt: 300, ...level(10_000) })] as const;
    expect(step(p, state, apart, 20)).toEqual([]);
    expect(stca(state)[0]?.state).toBe('ACTIVE');
    const third = step(p, state, apart, 60);
    expect(third).toEqual([{ step: 60, kind: 'STCA_RESOLVED', subject: 'stca:1+2' }]);
    expect(stca(state)[0]).toMatchObject({ state: 'RESOLVED', resolvedStep: 60 });

    // La resuelta sigue a la vista un rato y después sale de la lista.
    step(p, state, apart, 60 + Math.round(RESOLVED_KEEP_S / DT_S));
    expect(state.alerts).toEqual([]);
  });

  it('la histéresis sostiene la alerta en el límite de la mínima, pero no enciende otra', () => {
    const p = params();
    const state = createSafetyState();
    // 5,5 NM paralelas: más que la mínima, menos que la mínima por el factor de histéresis.
    const edge = [track(1, { x: 0, y: 0, vyKt: 300, ...level(8000) }), track(2, { x: 5.5, y: 0, vyKt: 300, ...level(8000) })] as const;
    expect(step(p, state, edge, 0)).toEqual([]);
    expect(state.alerts).toEqual([]);

    // Con la alerta encendida, la misma geometría la mantiene.
    const close = [track(1, { x: 0, y: 0, vyKt: 300, ...level(8000) }), track(2, { x: 4, y: 0, vyKt: 300, ...level(8000) })] as const;
    step(p, state, close, 0);
    expect(stca(state)[0]?.state).toBe('ACTIVE');
    step(p, state, edge, 100);
    expect(stca(state)[0]?.state).toBe('ACTIVE');
    // Pasado el factor, se resuelve.
    const out = [track(1, { x: 0, y: 0, vyKt: 300, ...level(8000) }), track(2, { x: 6.5, y: 0, vyKt: 300, ...level(8000) })] as const;
    step(p, state, out, 200);
    expect(stca(state)[0]?.state).toBe('RESOLVED');
  });

  it('mira las pistas una vez por segundo y no en cada paso de 0,25 s', () => {
    const p = params();
    const state = createSafetyState();
    const close = headOn(4);
    // Un paso que no cae en el barrido no cambia nada: ni enciende, ni actualiza, ni resuelve.
    expect(step(p, state, close, SAFETY_PERIOD_STEPS - 1)).toEqual([]);
    expect(state.alerts).toEqual([]);
    expect(step(p, state, close, SAFETY_PERIOD_STEPS)).toHaveLength(1);
  });

  it('el par excluido por el instructor no se vigila, y vuelve a vigilarse', () => {
    const p = params();
    const state = createSafetyState();
    const close = headOn(4);
    const excluir: SafetyEvent = { kind: 'SAFETY_EXCLUDE', step: 0, author: 'ins', seq: 1, trackIds: [2, 1], excluded: true };
    expect(step(p, state, close, 0, [excluir])).toEqual([]);
    expect(state.excluded).toEqual(['1+2']);
    expect(state.alerts).toEqual([]);

    const volver: SafetyEvent = { kind: 'SAFETY_EXCLUDE', step: 4, author: 'ins', seq: 2, trackIds: [1, 2], excluded: false };
    expect(step(p, state, close, 4, [volver])).toHaveLength(1);
    expect(state.excluded).toEqual([]);
  });

  it('apagado el STCA no hay alertas, y cada alerta declara con qué mínima se midió', () => {
    const apagado = params({ stca: { ...DEFAULT_SAFETY.stca, enabled: false } });
    const state = createSafetyState();
    step(apagado, state, headOn(4), 0);
    expect(state.alerts).toEqual([]);

    const propia = params({ stca: { ...DEFAULT_SAFETY.stca, horizontalNm: 3, source: 'INSTRUCTOR', approachGap: null } });
    const otro = createSafetyState();
    step(propia, otro, headOn(2.5), 0);
    expect(stca(otro)[0]?.minimum).toEqual({ horizontalNm: 3, verticalFt: 1000, source: 'INSTRUCTOR', approachGap: null });

    const defecto = createSafetyState();
    step(params(), defecto, headOn(4), 0);
    expect(stca(defecto)[0]?.minimum).toEqual({ horizontalNm: 5, verticalFt: 1000, source: 'PROVISIONAL_RADAR', approachGap: 'EXERCISE_OPTIONS' });
  });

  it('una pista que desaparece deja resolverse a su alerta', () => {
    const p = params();
    const state = createSafetyState();
    step(p, state, headOn(4), 0);
    expect(stca(state)[0]?.state).toBe('ACTIVE');
    step(p, state, [track(1, { ...level(10_000) })], 100);
    expect(stca(state)[0]?.state).toBe('RESOLVED');
  });
});

describe('con aeronaves de verdad', () => {
  it('EO-12: dos convergentes alertan antes de perder la separación', () => {
    // Una al este rumbo norte y otra al norte rumbo este, al mismo nivel: se cruzan en el origen.
    const north = spec({ id: 'AA1', callsign: 'AA1', position: { x: 0, y: -25 }, headingDeg: 0, squawk: '5110', pressureAltFt: 9000 });
    const east = spec({ id: 'BB2', callsign: 'BB2', position: { x: -25, y: 0 }, headingDeg: 90, squawk: '5111', pressureAltFt: 9000 });
    const h = harness([mssr(IDEAL)], [north, east]);
    const p = params();
    const state = createSafetyState();
    const notices: Parameters<typeof stepSafety>[5] = [];
    /** Distancia real entre las dos aeronaves cuando se encendió la alerta. */
    const firstAlertNm: number[] = [];

    // 9 minutos: se acercan 25 NM cada una, se cruzan y siguen de largo hasta separarse.
    runFor(h, 540, [], () => {
      const tracks = h.rdp.tracks.filter((t) => t.status !== 'TENTATIVE');
      stepSafety(p, state, { tracks, cleared: [] }, h.sim.step - 1, [], notices);
      const [one, other] = h.sim.aircraft;
      if (firstAlertNm.length === 0 && state.alerts.length > 0 && one !== undefined && other !== undefined) {
        const dx = other.x - one.x;
        const dy = other.y - one.y;
        firstAlertNm.push(Math.sqrt(dx * dx + dy * dy));
      }
    });

    // Avisó con las aeronaves todavía separadas, y antes de que quedaran a la mínima.
    expect(firstAlertNm).toHaveLength(1);
    expect(firstAlertNm[0] ?? 0).toBeGreaterThan(5);
    expect(notices.some((n) => n.kind === 'STCA_PREDICTED')).toBe(true);
    expect(notices.some((n) => n.kind === 'STCA_ACTIVE')).toBe(true);
    // Siguieron de largo: la alerta se resolvió sola.
    expect(notices.some((n) => n.kind === 'STCA_RESOLVED')).toBe(true);
    expect(state.alerts.every((a) => a.state === 'RESOLVED')).toBe(true);
  });
});

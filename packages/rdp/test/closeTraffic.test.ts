/**
 * Aeronaves cercanas (N-11): dos o tres tránsitos a menos de 1 NM en distinto nivel, uno sin
 * transpondedor, como en una espera o en un cruce con separación vertical. Cada aeronave tiene que
 * conservar su pista y su símbolo, y el eco primario de una no puede abrir ni deformar la pista de
 * otra.
 */

import type { AircraftSpec } from '@atcsims-radar/sim';
import { describe, expect, it } from 'vitest';
import {
  duplicateCodes,
  indexSensors,
  trackPlots,
  trackPositionAt,
  trackSources,
  type Plot,
  type Track,
  type TrackerState,
} from '../src/index.js';
import { harness, IDEAL, mssr, psr, runFor, spec, type Harness } from './harness.js';

/**
 * Hasta aquí las pistas se están adquiriendo: dos barridos, el retardo de la asociación y margen
 * para una detección perdida, que deja caer la pista tentativa y obliga a empezar de nuevo.
 */
const WARM_UP_S = 20;

/** Una pista es de una aeronave si su posición prevista está a menos de esto y es la más cercana. */
const OWN_TRACK_NM = 0.35;

interface Follow {
  /** Identificadores de las pistas que siguieron a cada aeronave, en orden de aparición. */
  readonly ids: Map<string, number[]>;
  /** Barridos en que una aeronave no tuvo pista propia. */
  readonly missing: Map<string, number>;
  /** Pistas confirmadas de más cerca del grupo: duplicadas o ajenas. */
  readonly extra: number;
  /** Pasos con código duplicado. */
  readonly duplicates: number;
  /** Pistas de aeronaves sin transpondedor que recibieron un plot secundario. */
  readonly ssrOnPrimary: number;
  /** Pistas de aeronaves con transpondedor que mostraron un código ajeno. */
  readonly wrongCode: number;
}

/**
 * Corre la prueba y, después de la adquisición, mira a qué pista corresponde cada aeronave. Con
 * `skipWithinNm`, no atribuye pistas mientras otra aeronave esté más cerca que eso: en un cruce,
 * la pista más cercana puede ser la de la otra sin que haya ningún error.
 */
function follow(h: Harness, seconds: number, skipWithinNm = 0): Follow {
  const ids = new Map<string, number[]>();
  const missing = new Map<string, number>();
  let extra = 0;
  let duplicates = 0;
  let ssrOnPrimary = 0;
  let wrongCode = 0;
  runFor(h, seconds, [], () => {
    const now = h.sim.step * 0.25;
    if (now < WARM_UP_S) return;
    const tracks = h.rdp.tracks.filter((t) => t.status !== 'TENTATIVE');
    const claimed = new Set<number>();
    for (const ac of h.sim.aircraft) {
      if (h.sim.aircraft.some((o) => o !== ac && Math.hypot(o.x - ac.x, o.y - ac.y) < skipWithinNm)) continue;
      const own = nearestTrack(tracks, ac.x, ac.y, now);
      if (own === null) {
        missing.set(ac.id, (missing.get(ac.id) ?? 0) + 1);
        continue;
      }
      claimed.add(own.id);
      const seen = ids.get(ac.id) ?? [];
      if (seen[seen.length - 1] !== own.id) seen.push(own.id);
      ids.set(ac.id, seen);
      if (!ac.transponder.on && trackSources(own, h.config.index, now).ssr) ssrOnPrimary++;
      if (ac.transponder.on && own.code !== null && own.code !== ac.transponder.code) wrongCode++;
    }
    const centre = h.sim.aircraft[0];
    if (centre !== undefined) {
      extra += tracks.filter((t) => {
        if (claimed.has(t.id)) return false;
        const p = trackPositionAt(t, now);
        return Math.hypot(p.x - centre.x, p.y - centre.y) < 3;
      }).length;
    }
    if (duplicateCodes(h.rdp.tracks).length > 0) duplicates++;
  });
  return { ids, missing, extra, duplicates, ssrOnPrimary, wrongCode };
}

function nearestTrack(tracks: readonly Track[], x: number, y: number, now: number): Track | null {
  let best: Track | null = null;
  let bestD = OWN_TRACK_NM;
  for (const t of tracks) {
    const p = trackPositionAt(t, now);
    const d = Math.hypot(p.x - x, p.y - y);
    if (d < bestD) [best, bestD] = [t, d];
  }
  return best;
}

/** Cada aeronave con una sola pista, distinta de las demás, y nada sobrante. */
function expectEachKeepsItsTrack(result: Follow, aircraft: readonly AircraftSpec[]): void {
  const ids = aircraft.map((a) => result.ids.get(a.id) ?? []);
  expect(ids.map((list) => list.length), 'una pista por aeronave durante toda la prueba').toEqual(aircraft.map(() => 1));
  expect(new Set(ids.map((list) => list[0])).size, 'pistas distintas').toBe(aircraft.length);
  expect(Object.fromEntries(result.missing), 'barridos sin pista propia').toEqual({});
  expect(result.extra, 'pistas sobrantes junto al grupo').toBe(0);
  expect(result.duplicates, 'pasos con código duplicado').toBe(0);
  expect(result.ssrOnPrimary, 'plots secundarios en una pista primaria').toBe(0);
  expect(result.wrongCode, 'códigos ajenos').toBe(0);
}

/** Con transpondedor, hacia el norte a 10000 ft. */
const COMBINED = spec({ id: 'C1', position: { x: 20, y: 0 }, headingDeg: 0, pressureAltFt: 10000, squawk: '5115' });
/** Sin transpondedor, a 0,6 NM al este y 1000 ft más abajo. */
const PRIMARY = spec({ id: 'P1', position: { x: 20.6, y: 0 }, headingDeg: 0, pressureAltFt: 9000, transponderOn: false });
/** Con modo S, a 0,7 NM al oeste y 1000 ft más arriba. */
const MODE_S = spec({ id: 'S1', position: { x: 19.3, y: 0.3 }, headingDeg: 0, pressureAltFt: 11000, squawk: '4421', modeSAddress: 'E80042' });

const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8];

describe('aeronaves cercanas en distinto nivel (N-11)', () => {
  it('sin ruido, una combinada y una solo primaria a 0,6 NM conservan sus pistas y sus símbolos', () => {
    const aircraft = [COMBINED, PRIMARY];
    const h = harness([psr(IDEAL), mssr(IDEAL)], aircraft);
    expectEachKeepsItsTrack(follow(h, 180), aircraft);
    const now = h.sim.step * 0.25;
    const [c, p] = aircraft.map((a) => {
      const ac = h.sim.aircraft.find((x) => x.id === a.id);
      const t = ac === undefined ? null : nearestTrack(h.rdp.tracks, ac.x, ac.y, now);
      return t === null ? null : trackSources(t, h.config.index, now);
    });
    expect(c).toEqual({ psr: true, ssr: true });
    expect(p).toEqual({ psr: true, ssr: false });
  });

  it.each(SEEDS)('con ruido (semilla %i), una combinada y una solo primaria a 0,6 NM conservan sus pistas', (seed) => {
    const aircraft = [COMBINED, PRIMARY];
    const h = harness([psr(), mssr()], aircraft, seed);
    expectEachKeepsItsTrack(follow(h, 180), aircraft);
  });

  it.each(SEEDS)('con ruido (semilla %i), tres aeronaves a menos de 1 NM, una sin transpondedor', (seed) => {
    const aircraft = [COMBINED, PRIMARY, MODE_S];
    const h = harness([psr(), mssr()], aircraft, seed);
    expectEachKeepsItsTrack(follow(h, 180), aircraft);
  });

  it.each(SEEDS)('con ruido (semilla %i), una solo primaria cruza una combinada con 1000 ft de separación', (seed) => {
    // Rumbos perpendiculares que se cruzan a los 72 s; a los 180 s están a 10 NM.
    const north = spec({ id: 'C1', position: { x: 20, y: -5 }, headingDeg: 0, pressureAltFt: 10000, squawk: '5115' });
    const east = spec({ id: 'P1', position: { x: 15, y: 0 }, headingDeg: 90, pressureAltFt: 9000, transponderOn: false });
    const h = harness([psr(), mssr()], [north, east], seed);
    // En el cruce las dos están a menos de la ventana de una pista; lo que se exige es que cada
    // una salga del cruce con su pista, sin pistas nuevas.
    const result = follow(h, 180, 1);
    for (const id of ['C1', 'P1']) expect(result.ids.get(id), id).toHaveLength(1);
    expect(result.duplicates).toBe(0);
    expect(result.ssrOnPrimary).toBe(0);
    expect(result.wrongCode).toBe(0);
  });
});

describe('recuperación por identidad (N-11)', () => {
  const sensors = indexSensors([mssr(IDEAL)]);

  function ssrPlot(time: number, x: number, y: number, identity: { code: string; modeSAddress?: string }): Plot {
    return {
      sensorId: 'mssr-test',
      kind: 'SSR',
      time,
      x,
      y,
      code: identity.code,
      modeCFt: 10000,
      modeSAddress: identity.modeSAddress ?? null,
      flightId: null,
      spi: false,
    };
  }

  /** Una pista con dos barridos hacia el norte a 252 kt y la velocidad deformada después. */
  function corrupted(identity: { code: string; modeSAddress?: string }): TrackerState {
    const tracker: TrackerState = { tracks: [], nextTrackId: 1 };
    trackPlots(tracker, sensors, [ssrPlot(0, 20, 0, identity)], []);
    trackPlots(tracker, sensors, [ssrPlot(4, 20, 0.28, identity)], []);
    const track = tracker.tracks[0] as Track;
    // Lo que dejó el eco ajeno de N-11: una velocidad que ya no explica dónde está la aeronave.
    track.vxKt = -1000;
    return tracker;
  }

  it.each([
    ['su código', { code: '5115' }],
    ['su dirección de modo S', { code: '5115', modeSAddress: 'E80042' }],
  ])('una pista con la velocidad deformada se recupera por %s, sin abrir otra', (_, identity) => {
    const tracker = corrupted(identity);
    // A 1,1 NM de la posición prevista, fuera de la ventana; a 0,28 NM de la última.
    trackPlots(tracker, sensors, [ssrPlot(8, 20, 0.56, identity)], []);
    expect(tracker.tracks.map((t) => t.id)).toEqual([1]);
    const track = tracker.tracks[0] as Track;
    expect(track.x).toBe(20);
    expect(track.vxKt).toBeCloseTo(0, 6);
    expect(track.vyKt).toBeCloseTo(252, 6);
  });

  it('sin identidad, el mismo plot fuera de la ventana abre una pista nueva', () => {
    const tracker = corrupted({ code: '5115' });
    trackPlots(tracker, sensors, [ssrPlot(8, 20, 0.56, { code: '6001' })], []);
    expect(tracker.tracks.map((t) => t.id)).toEqual([1, 2]);
  });

  it('con el código de una pista viva demasiado lejos para ser la misma aeronave, abre otra', () => {
    const tracker = corrupted({ code: '5115' });
    // 5 NM en 4 s serían 4500 kt.
    trackPlots(tracker, sensors, [ssrPlot(8, 25, 0.28, { code: '5115' })], []);
    expect(tracker.tracks.map((t) => t.id)).toEqual([1, 2]);
  });
});

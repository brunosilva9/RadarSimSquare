import { stepsFor, type AircraftState, type InstructionEvent } from '@atcsims-radar/sim';
import { describe, expect, it } from 'vitest';
import { duplicateCodes, trackSources, verticalTrend, type RdpEvent, type Track } from '../src/index.js';
import { confirmed, farMssr, harness, IDEAL, mssr, psr, runFor, spec, type Harness } from './harness.js';

/** Con modo S, hacia el norte a 10000 ft. */
const A = spec({ id: 'A1', position: { x: 20, y: 0 }, headingDeg: 0, pressureAltFt: 10000, squawk: '4123', modeSAddress: 'E80001' });
/** Sin modo S: solo el código la identifica. */
const B = spec({ id: 'B1', position: { x: 15, y: 20 }, headingDeg: 270, pressureAltFt: 8000, squawk: '5210' });

function aircraft(h: Harness, id: string): AircraftState {
  const ac = h.sim.aircraft.find((a) => a.id === id);
  if (ac === undefined) throw new Error(`falta ${id}`);
  return ac;
}

/** Pistas no tentativas a menos de 2 NM de la aeronave: los ecos falsos quedan fuera. */
function near(h: Harness, id: string): Track[] {
  const ac = aircraft(h, id);
  return confirmed(h).filter((t) => Math.hypot(t.x - ac.x, t.y - ac.y) < 2);
}

function now(h: Harness): number {
  return h.sim.step * 0.25;
}

function sources(h: Harness, track: Track) {
  return trackSources(track, h.config.index, now(h));
}

/** Corre y junta los identificadores de las pistas que siguieron a la aeronave. */
function idsAlong(h: Harness, id: string, seconds: number, events: readonly (RdpEvent | InstructionEvent)[] = []): Set<number> {
  const ids = new Set<number>();
  runFor(h, seconds, events, () => {
    for (const t of near(h, id)) ids.add(t.id);
  });
  return ids;
}

function sensorEvent(seconds: number, sensorId: string, enabled: boolean, seq: number): RdpEvent {
  return { kind: 'SENSOR', step: stepsFor(seconds), author: 'ins', seq, sensorId, enabled };
}

describe('criterios 1, 2 y 3 de REQUISITOS §10', () => {
  it('1: con el transpondedor apagado, la aeronave aparece como pista primaria sin código', () => {
    const h = harness([psr(), mssr()], [{ ...A, transponderOn: false }]);
    runFor(h, 30);
    const [track, ...rest] = near(h, 'A1');
    expect(rest).toHaveLength(0);
    expect(sources(h, track as Track)).toEqual({ psr: true, ssr: false });
    expect(track?.code).toBeNull();
  });

  it('2: fuera del alcance del PSR y dentro del MSSR, aparece como pista secundaria con código y nivel', () => {
    // A 100 NM de la antena: el PSR llega a 80 y el MSSR a 250.
    const far = { ...A, position: { x: 98, y: 6 }, pressureAltFt: 20000 };
    const h = harness([psr(), mssr()], [far]);
    runFor(h, 30);
    const [track, ...rest] = near(h, 'A1');
    expect(rest).toHaveLength(0);
    expect(sources(h, track as Track)).toEqual({ psr: false, ssr: true });
    expect(track).toMatchObject({ code: '4123', modeCFt: 20000, modeSAddress: 'E80001' });
  });

  it('3: PSR y SSR del mismo avión dan una sola pista combinada', () => {
    const h = harness([psr(), mssr()], [A, B]);
    const ids = idsAlong(h, 'A1', 120);
    expect(ids.size).toBe(1);
    const [track] = near(h, 'A1');
    expect(sources(h, track as Track)).toEqual({ psr: true, ssr: true });
    expect(near(h, 'B1')).toHaveLength(1);
  });
});

describe('pérdida de un sensor (EO-05, EO-06)', () => {
  it('con el SSR apagado la pista sigue con PSR y al volver se combina, sin duplicarse', () => {
    const h = harness([psr(), mssr()], [B]);
    const off = idsAlong(h, 'B1', 60, [sensorEvent(30, 'mssr-test', false, 1)]);
    const during = near(h, 'B1')[0] as Track;
    expect(sources(h, during)).toEqual({ psr: true, ssr: false });
    const on = idsAlong(h, 'B1', 60, [sensorEvent(80, 'mssr-test', true, 2)]);
    expect(new Set([...off, ...on])).toEqual(new Set([during.id]));
    expect(sources(h, near(h, 'B1')[0] as Track)).toEqual({ psr: true, ssr: true });
  });

  it('con el PSR apagado la pista sigue con SSR, sin duplicarse', () => {
    const h = harness([psr(), mssr()], [B]);
    const ids = idsAlong(h, 'B1', 60, [sensorEvent(30, 'psr-test', false, 1)]);
    expect(ids.size).toBe(1);
    expect(sources(h, near(h, 'B1')[0] as Track)).toEqual({ psr: false, ssr: true });
  });
});

describe('seguimiento (CU-05)', () => {
  it('con 15 rpm la pista se actualiza cada 4 s; con 12 rpm, cada 5 s', () => {
    for (const [sensor, period] of [
      [psr(IDEAL), 4],
      [farMssr(IDEAL), 5],
    ] as const) {
      const h = harness([sensor], [A]);
      const updates: number[] = [];
      runFor(h, 60, [], () => {
        const t = h.rdp.tracks[0];
        if (t !== undefined && updates[updates.length - 1] !== t.time) updates.push(t.time);
      });
      expect(updates.length).toBeGreaterThanOrEqual(60 / period - 1);
      for (let i = 1; i < updates.length; i++) expect((updates[i] as number) - (updates[i - 1] as number)).toBeCloseTo(period, 1);
    }
  });

  it('adquisición, confirmación, memoria, recuperación y baja', () => {
    const h = harness([mssr(IDEAL)], [A]);
    runFor(h, 4);
    expect(h.rdp.tracks[0]?.status).toBe('TENTATIVE');
    runFor(h, 6);
    const track = h.rdp.tracks[0] as Track;
    expect(track.status).toBe('CONFIRMED');

    // 8 s sin sensor: más de barrido y medio, menos de tres barridos y medio.
    runFor(h, 8, [sensorEvent(10, 'mssr-test', false, 1)]);
    expect(h.rdp.tracks[0]).toMatchObject({ id: track.id, status: 'COASTING' });
    runFor(h, 6, [sensorEvent(18, 'mssr-test', true, 2)]);
    expect(h.rdp.tracks[0]).toMatchObject({ id: track.id, status: 'CONFIRMED' });

    runFor(h, 20, [sensorEvent(24, 'mssr-test', false, 3)]);
    expect(h.rdp.tracks).toHaveLength(0);
    expect(h.notices.filter((n) => n.kind === 'TRACK_DROPPED')).toEqual([expect.objectContaining({ subject: String(track.id) })]);
    runFor(h, 10, [sensorEvent(44, 'mssr-test', true, 4)]);
    expect(h.rdp.tracks[0]?.id).toBeGreaterThan(track.id);
  });

  it('guarda hasta 5 posiciones y su velocidad es la de la aeronave', () => {
    const h = harness([psr(IDEAL), mssr(IDEAL)], [A]);
    runFor(h, 60);
    const track = h.rdp.tracks[0] as Track;
    const ac = aircraft(h, 'A1');
    expect(track.history).toHaveLength(5);
    for (let i = 1; i < 5; i++) expect((track.history[i]?.y as number) > (track.history[i - 1]?.y as number)).toBe(true);
    expect(track.vyKt).toBeCloseTo(ac.tasKt, -1);
    expect(Math.abs(track.vxKt)).toBeLessThan(3);
    expect(verticalTrend(track)).toBe('LEVEL');
  });

  it('la tendencia vertical sale del modo C', () => {
    const h = harness([mssr(IDEAL)], [A]);
    const descend: InstructionEvent = {
      kind: 'INSTRUCTION',
      step: 0,
      author: 'ctl',
      seq: 1,
      aircraftId: 'A1',
      instructionId: 'c1',
      instruction: { kind: 'LEVEL_CHANGE', altitudeFt: 6000, reference: 'FL' },
    };
    runFor(h, 40, [descend]);
    expect(verticalTrend(h.rdp.tracks[0] as Track)).toBe('DESCEND');
  });

  it('EO-04: el cambio de código sigue en la misma pista, aun sin modo S', () => {
    const h = harness([psr(), mssr()], [B]);
    const squawk: InstructionEvent = {
      kind: 'INSTRUCTION',
      step: stepsFor(20),
      author: 'ctl',
      seq: 1,
      aircraftId: 'B1',
      instructionId: 'c1',
      instruction: { kind: 'SQUAWK', code: '6543' },
    };
    const ids = idsAlong(h, 'B1', 60, [squawk]);
    expect(ids.size).toBe(1);
    expect(near(h, 'B1')[0]?.code).toBe('6543');
  });

  it('dos aeronaves que se cruzan con 1000 ft de separación conservan sus pistas', () => {
    const up = spec({ id: 'N1', position: { x: 10, y: -10 }, headingDeg: 0, pressureAltFt: 10000, squawk: '1111' });
    const down = spec({ id: 'S1', position: { x: 10, y: 10 }, headingDeg: 180, pressureAltFt: 11000, squawk: '2222' });
    const h = harness([psr(), mssr()], [up, down]);
    // A 250 kt se cruzan a los 144 s; a los 240 s están a 13 NM.
    runFor(h, 240);
    expect(near(h, 'N1').map((t) => t.code)).toEqual(['1111']);
    expect(near(h, 'S1').map((t) => t.code)).toEqual(['2222']);
  });

  it('avisa el código duplicado', () => {
    const one = spec({ id: 'D1', position: { x: 20, y: 0 }, squawk: '4000' });
    const two = spec({ id: 'D2', position: { x: -20, y: 30 }, squawk: '4000' });
    const h = harness([mssr()], [one, two, B]);
    runFor(h, 20);
    const tracks = [near(h, 'D1')[0]?.id, near(h, 'D2')[0]?.id].sort();
    expect(duplicateCodes(h.rdp.tracks)).toEqual([{ code: '4000', trackIds: tracks }]);
  });
});

describe('asociación manual (CU-04)', () => {
  it('desasociar parte la pista combinada en dos; asociar las vuelve a unir', () => {
    const h = harness([psr(IDEAL), mssr(IDEAL)], [A]);
    runFor(h, 20);
    const combined = near(h, 'A1')[0] as Track;
    const dissociate: RdpEvent = { kind: 'DISSOCIATE', step: h.sim.step, author: 'ctl', seq: 1, trackId: combined.id };
    runFor(h, 20, [dissociate]);
    const split = near(h, 'A1');
    expect(split).toHaveLength(2);
    const ssr = split.find((t) => t.id === combined.id) as Track;
    const primary = split.find((t) => t.id !== combined.id) as Track;
    expect(sources(h, ssr)).toEqual({ psr: false, ssr: true });
    expect(sources(h, primary)).toEqual({ psr: true, ssr: false });
    expect(primary.code).toBeNull();

    const associate: RdpEvent = { kind: 'ASSOCIATE', step: h.sim.step, author: 'ctl', seq: 2, trackIds: [primary.id, combined.id] };
    runFor(h, 12, [associate]);
    const [merged, ...rest] = near(h, 'A1');
    expect(rest).toHaveLength(0);
    expect(merged?.id).toBe(combined.id);
    expect(sources(h, merged as Track)).toEqual({ psr: true, ssr: true });
  });

  it('avisa si la pista no existe o no es combinada', () => {
    const h = harness([mssr(IDEAL)], [A]);
    runFor(h, 12);
    const id = h.rdp.tracks[0]?.id as number;
    runFor(h, 1, [
      { kind: 'DISSOCIATE', step: h.sim.step, author: 'ctl', seq: 1, trackId: id },
      { kind: 'DISSOCIATE', step: h.sim.step, author: 'ctl', seq: 2, trackId: 999 },
    ]);
    expect(h.notices.map((n) => n.kind)).toEqual(['NOT_COMBINED', 'UNKNOWN_TRACK']);
  });
});

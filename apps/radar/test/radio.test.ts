/**
 * La radio de N-07 sin navegador: la línea del controlador se arma con lo que muestra el scope,
 * el rumbo magnético se pasa a verdadero, y en la sesión el piloto con ese indicativo colaciona
 * la transmisión completa una sola vez.
 */

import { beforeAll, describe, expect, it } from 'vitest';

import { DEFAULT_SAFETY, rdpConfig } from '@atcsims-radar/rdp';
import { buildFrame, formatLevel, labelLines, type ScopeFrame } from '@atcsims-radar/scope';
import { advanceBy, createSession, initialState, type Session } from '@atcsims-radar/session';
import { addAircraft, createSimState, stepsFor } from '@atcsims-radar/sim';

import { AIRCRAFT_TYPES, CATEGORY_PERFORMANCE, PERFORMANCE } from '../../../packages/sim/test/fixtures.js';
import { callsignOfTrack, contextFor, prepare, toSimulator } from '../src/comms/controller.js';
import { collectReplies, createRadio, transmit } from '../src/session/radio.js';
import { buildWorld } from '../src/world/build.js';
import { DEMO_SEED, demoTraffic } from '../src/world/demoTraffic.js';
import { testSensors } from '../src/world/testSensors.js';
import { base, fix, procedure } from './fixtures.js';

const nav = base({
  fixes: [fix('ALFA', 'WAYPOINT', -33.0, -70.3), fix('BRAVO', 'WAYPOINT', -33.2, -70.6), fix('CHARLY', 'WAYPOINT', -33.35, -70.75)],
  procedures: [procedure('ALFA1A', 'SUR', ['ALFA', 'BRAVO', 'CHARLY'])],
  aerodromes: [{ icao: 'SCEL', name: 'Santiago', lat: -33.393, lon: -70.786 }],
  performance: PERFORMANCE,
  categoryPerformance: CATEGORY_PERFORMANCE,
  aircraftTypes: AIRCRAFT_TYPES,
  ssrBlocks: [{ base: '5110', series: '51', codes: ['5110', '5111', '5112', '5113', '5114', '5115', '5116', '5117', '5120', '5121', '5122'] }],
});

/** La sesión como la arma el worker, con el tránsito de demostración de 12. */
function demoSession(navBase = nav): Session {
  const built = buildWorld(navBase).world;
  if (built === null) throw new Error('sin mundo');
  const { traffic } = demoTraffic(navBase, built, 12);
  if (traffic === null) throw new Error('sin tránsito');
  const world = { base: built.base, rdp: rdpConfig(testSensors()), fdp: built.fdp, safety: DEFAULT_SAFETY };
  const sim = createSimState(DEMO_SEED);
  for (const spec of traffic.aircraft) addAircraft(world.base, sim, spec);
  return createSession(world, initialState(world, sim, traffic.plans));
}

describe('del lado del controlador', () => {
  let frame: ScopeFrame;

  beforeAll(() => {
    // Dos barridos confirman las pistas y correlacionan los planes.
    const session = demoSession();
    advanceBy(session, stepsFor(20));
    frame = buildFrame(session.world, session.state, session.state.sim.step);
  });

  function correlated(): { trackId: number; callsign: string } {
    const plan = frame.plans.find((p) => p.trackId !== null);
    if (plan === undefined || plan.trackId === null) throw new Error('ningún plan correlacionado');
    return { trackId: plan.trackId, callsign: plan.callsign };
  }

  it('el indicativo de una pista es el de su plan', () => {
    const { trackId, callsign } = correlated();
    expect(callsignOfTrack(frame, trackId)).toBe(callsign);
    expect(callsignOfTrack(frame, -1)).toBeNull();
    expect(callsignOfTrack(null, trackId)).toBeNull();
  });

  it('sin indicativo en la línea, las órdenes van a la pista seleccionada', () => {
    const { trackId, callsign } = correlated();
    const outcome = prepare({ line: 'r 090 n 120', frame, selected: trackId, variationDeg: 2 });
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.prepared.callsign).toBe(callsign);
    // La frase lleva el magnético que dijo el controlador; el simulador recibe el verdadero.
    expect(outcome.prepared.spoken.map((s) => s.instruction)).toEqual([
      { kind: 'HEADING', headingDeg: 90, turn: null },
      { kind: 'LEVEL_CHANGE', altitudeFt: 12000, reference: 'FL' },
    ]);
    expect(outcome.prepared.instructions).toEqual([
      { kind: 'HEADING', headingDeg: 92, turn: null },
      { kind: 'LEVEL_CHANGE', altitudeFt: 12000, reference: 'FL' },
    ]);
    expect(outcome.prepared.spoken[0]?.context).toEqual(contextFor(frame, callsign));
  });

  it('una línea sin destinatario o con errores no sale', () => {
    expect(prepare({ line: 'r 090', frame, selected: null, variationDeg: 2 })).toEqual({ ok: false, errors: [], noTarget: true });
    const { trackId } = correlated();
    const outcome = prepare({ line: 'r 090 zz', frame, selected: trackId, variationDeg: 2 });
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.noTarget).toBe(false);
    expect(outcome.errors.map((e) => e.problem)).toEqual(['UNKNOWN_COMMAND']);
  });

  it('el contexto de la frase sale del modo C de la pista', () => {
    const { trackId, callsign } = correlated();
    const track = frame.tracks.find((t) => t.id === trackId);
    expect(contextFor(frame, callsign).referenceLevelFt).toBe(track?.modeCFt ?? null);
    expect(contextFor(frame, 'NADIE')).toEqual({ referenceLevelFt: null, currentIasKt: null });
  });

  it('pasa el rumbo magnético a verdadero con la variación, sin salir de (0, 360]', () => {
    expect(toSimulator({ kind: 'HEADING', headingDeg: 359, turn: 'RIGHT' }, 2)).toEqual({ kind: 'HEADING', headingDeg: 1, turn: 'RIGHT' });
    expect(toSimulator({ kind: 'HEADING', headingDeg: 2, turn: null }, -2)).toEqual({ kind: 'HEADING', headingDeg: 360, turn: null });
    expect(toSimulator({ kind: 'HEADING', headingDeg: 90, turn: null }, null)).toEqual({ kind: 'HEADING', headingDeg: 90, turn: null });
    expect(toSimulator({ kind: 'TURN_BY', degrees: 20, turn: 'LEFT' }, 2)).toEqual({ kind: 'TURN_BY', degrees: 20, turn: 'LEFT' });
    // El acercamiento de una espera dictada también es magnético; sin dictar, no hay nada que convertir (N-21).
    expect(toSimulator({ kind: 'HOLD', fix: 'LOSAN', inboundDeg: 177, turn: 'RIGHT' }, 3)).toEqual({ kind: 'HOLD', fix: 'LOSAN', inboundDeg: 180, turn: 'RIGHT' });
    expect(toSimulator({ kind: 'HOLD', fix: 'UGOLA', inboundDeg: null, turn: null }, 3)).toEqual({ kind: 'HOLD', fix: 'UGOLA', inboundDeg: null, turn: null });
  });
});

describe('la radio en la sesión', () => {
  it('el piloto colaciona la transmisión completa una sola vez', () => {
    const session = demoSession();
    const radio = createRadio();
    const callsign = session.state.sim.aircraft[0]?.callsign ?? '';
    const sent = transmit(session, radio, {
      type: 'TRANSMIT',
      transmissionId: 'tx1',
      callsign: callsign.toLowerCase(),
      instructions: [
        { kind: 'HEADING', headingDeg: 270, turn: 'LEFT' },
        { kind: 'DIRECT', fix: 'NINGUNO' },
      ],
    });
    expect(sent).toBe(true);
    expect(collectReplies(session, radio)).toEqual([]);

    const replies = [];
    for (let s = 0; s < stepsFor(20) && replies.length === 0; s++) {
      advanceBy(session, 1);
      replies.push(...collectReplies(session, radio));
    }
    expect(replies).toHaveLength(1);
    expect(replies[0]).toMatchObject({
      type: 'REPLY',
      transmissionId: 'tx1',
      answers: [
        { accepted: true, problem: null },
        { accepted: false, problem: 'UNKNOWN_FIX' },
      ],
    });
    // La colación lleva el paso en que contestó el piloto, después de su demora.
    expect(replies[0]?.step).toBeGreaterThan(0);
    expect(replies[0]?.step).toBeLessThanOrEqual(session.state.sim.step);

    advanceBy(session, stepsFor(10));
    expect(collectReplies(session, radio)).toEqual([]);
  });

  it('la espera publicada se colaciona con el aviso de nivel fuera de sus límites (N-21)', () => {
    const holding = { ...nav, holdings: [{ fix: 'BRAVO', lowerLevelFt: 4000, upperLevelFt: 6000, mclFt: null, note: null }] };
    const session = demoSession(holding);
    const radio = createRadio();
    const callsign = session.state.sim.aircraft[0]?.callsign ?? '';
    transmit(session, radio, {
      type: 'TRANSMIT',
      transmissionId: 'h1',
      callsign,
      instructions: [
        { kind: 'LEVEL_CHANGE', altitudeFt: 10_000, reference: 'ALT' },
        { kind: 'HOLD', fix: 'BRAVO', inboundDeg: null, turn: null },
      ],
    });
    const replies = [];
    for (let s = 0; s < stepsFor(20) && replies.length === 0; s++) {
      advanceBy(session, 1);
      replies.push(...collectReplies(session, radio));
    }
    // La base tiene los niveles de BRAVO pero no su forma: el piloto vuela la estándar y avisa que
    // el nivel autorizado en la misma transmisión queda fuera de la espera.
    expect(replies[0]?.answers[1]).toEqual({ accepted: true, problem: null, hold: { source: 'STANDARD', levelOutside: { lowerFt: 4000, upperFt: 6000 } } });
  });

  it('a un indicativo que no vuela, o sin órdenes, no hay a quién entregar', () => {
    const session = demoSession();
    const radio = createRadio();
    const callsign = session.state.sim.aircraft[0]?.callsign ?? '';
    expect(transmit(session, radio, { type: 'TRANSMIT', transmissionId: 'a', callsign: 'XXX999', instructions: [{ kind: 'IDENT' }] })).toBe(false);
    expect(transmit(session, radio, { type: 'TRANSMIT', transmissionId: 'b', callsign, instructions: [] })).toBe(false);
    expect(session.events).toEqual([]);
  });

  it('dos transmisiones seguidas se colacionan cada una por su lado', () => {
    const session = demoSession();
    const radio = createRadio();
    const [first, second] = session.state.sim.aircraft;
    if (first === undefined || second === undefined) throw new Error('faltan aeronaves');
    transmit(session, radio, { type: 'TRANSMIT', transmissionId: 'a', callsign: first.callsign, instructions: [{ kind: 'IDENT' }] });
    transmit(session, radio, { type: 'TRANSMIT', transmissionId: 'b', callsign: second.callsign, instructions: [{ kind: 'SQUAWK', code: '7000' }] });
    advanceBy(session, stepsFor(20));
    const replies = collectReplies(session, radio);
    expect(replies.map((r) => r.transmissionId).sort()).toEqual(['a', 'b']);
    expect(radio.pending).toEqual([]);
  });
});

describe('criterio 8 de REQUISITOS §10: la etiqueta cambia con lo que dice el controlador', () => {
  it('nivel, código e IDENT dados por radio se ven en la etiqueta de la pista', () => {
    const session = demoSession();
    const radio = createRadio();
    advanceBy(session, stepsFor(20));
    const before = buildFrame(session.world, session.state, session.state.sim.step);
    const plan = before.plans.find((p) => p.trackId !== null && p.clearedLevelFt !== null);
    if (plan === undefined || plan.clearedLevelFt === null) throw new Error('ningún plan correlacionado con nivel');
    const levelFt = plan.clearedLevelFt - 2000;
    const sent = transmit(session, radio, {
      type: 'TRANSMIT',
      transmissionId: 'tx',
      callsign: plan.callsign,
      instructions: [
        { kind: 'LEVEL_CHANGE', altitudeFt: levelFt, reference: 'FL' },
        { kind: 'SQUAWK', code: '4521' },
        { kind: 'IDENT' },
      ],
    });
    expect(sent).toBe(true);

    // La demora del piloto y un barrido para que el sensor vea el código nuevo.
    advanceBy(session, stepsFor(12));
    const after = buildFrame(session.world, session.state, session.state.sim.step);
    const nowPlan = after.plans.find((p) => p.id === plan.id);
    const track = after.tracks.find((t) => t.id === plan.trackId);
    if (nowPlan === undefined || track === undefined) throw new Error('se perdió la pista o el plan');
    expect(nowPlan.trackId).toBe(track.id);
    const cells = labelLines(track, nowPlan).flat();
    const text = (field: string) => cells.find((c) => c.field === field)?.text ?? null;
    expect(text('CLEARED_LEVEL')).toBe(formatLevel(levelFt));
    expect(track.code).toBe('4521');
    expect(track.codeMismatch).toBe(false);
    expect(text('SPI')).toBe('ID');
  });
});

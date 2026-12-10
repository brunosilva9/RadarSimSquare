/**
 * El registro del ejercicio terminado (N-08): lo que se descarga y lo que va a `radarRuns` tienen
 * todo lo necesario para repetir la corrida, y repetirla da el mismo estado final (criterio 12).
 */

import { describe, expect, it } from 'vitest';

import type { Scenario } from '@brunosilva9/atcsims-core';

import { addEvent, advanceTo, openSession, replay, runLog, runSummary, stateHash, type RunLog } from '@atcsims-radar/session';

import { AIRCRAFT_TYPES, CATEGORY_PERFORMANCE, PERFORMANCE } from '../../../packages/sim/test/fixtures.js';
import { gunzipJson, gzipJson } from '../src/lib/gzip.js';
import {
  runDocument,
  runFile,
  runFileName,
  runScenario,
  SaveRunFailure,
  saveRunErrorOf,
  type ClosedRun,
} from '../src/runs/record.js';
import { buildWorld } from '../src/world/build.js';
import { demoDefinition, type ExerciseSource } from '../src/world/definition.js';
import { demoTraffic } from '../src/world/demoTraffic.js';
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

/** Una corrida corta del tránsito de demostración, con una instrucción, cerrada a los 2 minutos. */
function closedRun(): ClosedRun {
  const world = buildWorld(nav).world;
  if (world === null) throw new Error('sin mundo');
  const { traffic } = demoTraffic(nav, world, 6);
  if (traffic === null) throw new Error('sin tránsito');
  const definition = demoDefinition(traffic, 6);
  const setup = { base: world.base, sensors: testSensors(), fdp: world.fdp, seed: definition.seed, aircraft: definition.aircraft, plans: definition.plans };
  const session = openSession(setup);
  const aircraftId = traffic.aircraft[0]?.id ?? '';
  addEvent(session, { kind: 'INSTRUCTION', step: 40, author: 'ctl', seq: 0, aircraftId, instructionId: 'tx1/0', instruction: { kind: 'HEADING', headingDeg: 200, turn: null } });
  advanceTo(session, 480);
  const log = runLog(setup, session);
  const check = replay(log);
  return { definition, log, summary: runSummary(session), replay: { matches: check.matches, hash: check.hash }, language: 'es' };
}

describe('registro del ejercicio', () => {
  it('del generador se guarda la petición con la semilla usada, no el tránsito entero', () => {
    const source = {
      kind: 'GENERATED',
      configuration: 'SUR',
      runway: '17L',
      request: { seed: 'usada', arrivals: 5, departures: 1, targetEncounters: 2, startTime: 660, spreadMin: 12, focusFix: null, geometry: null },
      result: { seed: 'usada', flights: [{}, {}] },
    } as unknown as ExerciseSource;
    expect(runScenario(source)).toEqual({
      kind: 'GENERATED',
      configuration: 'SUR',
      runway: '17L',
      request: { seed: 'usada', arrivals: 5, departures: 1, targetEncounters: 2, startTime: 660, spreadMin: 12, focusFix: null, geometry: null },
    });
    expect(runScenario({ kind: 'DEMO', count: 12 })).toEqual({ kind: 'DEMO', count: 12 });
  });

  it('de ATCsimS se guarda el id de la receta, o el Scenario del enlace o del archivo (N-12)', () => {
    const fromBank: ExerciseSource = {
      kind: 'ATCSIMS',
      origin: { kind: 'BANK', recipeId: 'ej-1', updatedAt: 1_765_195_200_000 },
      name: 'Secuencia',
      configuration: 'SUR',
      runway: '17L',
    };
    expect(runScenario(fromBank)).toEqual(fromBank);
    const scenario = { id: 'ej-1', name: 'Secuencia', flights: [] } as unknown as Scenario;
    const fromLink: ExerciseSource = { ...fromBank, origin: { kind: 'LINK', scenario } };
    expect(runScenario(fromLink)).toEqual({ ...fromBank, origin: { kind: 'LINK', scenario } });
  });

  it('el archivo descargado, leído de vuelta, repite la corrida hasta el mismo estado', () => {
    const run = closedRun();
    expect(run.replay.matches).toBe(true);
    expect(run.summary).toMatchObject({ durationS: 120, aircraft: 6, instructions: 1, readbacks: 1, unable: 0 });

    const file = runFile(run);
    expect(file).toMatchObject({ schema: 1, mode: 'INDIVIDUAL', scenario: { kind: 'DEMO', count: 6 }, startTime: null, language: 'es', replayMatches: true });
    const read = JSON.parse(JSON.stringify(file)) as typeof file;
    const again = replay(read.log);
    expect(again.matches).toBe(true);
    expect(again.hash).toBe(stateHash(again.session.state));
  });

  it('el documento de radarRuns lleva el registro comprimido y los campos que piden las reglas', async () => {
    const file = runFile(closedRun());
    const doc = await runDocument(file, 'uid-1', 1_765_000_000_000);
    expect(doc).toMatchObject({
      closedBy: 'uid-1',
      studentUids: ['uid-1'],
      engineVersion: file.log.engineVersion,
      finalStep: 480,
      finalHash: file.log.finalHash,
      createdAt: 1_765_000_000_000,
      updatedAt: 1_765_000_000_000,
      summary: file.summary,
    });
    expect('result' in doc.scenario).toBe(false);
    expect(doc.log.byteLength).toBeLessThan(doc.logBytes);
    const log = await gunzipJson<RunLog>(doc.log);
    expect(log).toEqual(JSON.parse(JSON.stringify(file.log)));
    expect(replay(log).matches).toBe(true);
  });

  it('en la multipuesto el registro es del modo MULTI y lo leen los controladores de la sesión', async () => {
    const file = runFile({ ...closedRun(), students: ['uid-ctl-a', 'uid-ctl-b'] });
    expect(file.mode).toBe('MULTI');
    expect(file.students).toEqual(['uid-ctl-a', 'uid-ctl-b']);
    const doc = await runDocument(file, 'uid-ins', 1_765_000_000_000);
    expect(doc).toMatchObject({ mode: 'MULTI', closedBy: 'uid-ins', studentUids: ['uid-ctl-a', 'uid-ctl-b'] });
    // Las reglas aceptan solo sus campos: la lista va en `studentUids`, no como `students`.
    expect('students' in doc).toBe(false);
    expect('students' in (await runDocument(runFile(closedRun()), 'uid-1', 0))).toBe(false);
  });

  it('comprimir y descomprimir devuelve lo mismo', async () => {
    const value = { a: [1, 2.5, -3], b: 'ñandú', c: null };
    const packed = await gzipJson(value);
    expect(packed.size).toBe(new TextEncoder().encode(JSON.stringify(value)).byteLength);
    expect(await gunzipJson(packed.data)).toEqual(value);
  });

  it('el nombre del archivo lleva la fecha local y la semilla sin caracteres raros', () => {
    const file = runFile(closedRun());
    expect(runFileName(file, new Date(2026, 11, 8, 9, 5))).toBe('radar-20261208-0905-demo.json');
    const generated = { ...file, scenario: { kind: 'GENERATED', configuration: 'SUR', runway: null, request: { seed: 'mi semilla/1' } } } as unknown as typeof file;
    expect(runFileName(generated, new Date(2026, 0, 2, 23, 59))).toBe('radar-20260102-2359-mi_semilla_1.json');
    const bank = { ...file, scenario: { kind: 'ATCSIMS', origin: { kind: 'BANK', recipeId: 'ej-2026 1208' } } } as unknown as typeof file;
    expect(runFileName(bank, new Date(2026, 0, 2, 23, 59))).toBe('radar-20260102-2359-ej-2026_1208.json');
    const linked = { ...file, scenario: { kind: 'ATCSIMS', origin: { kind: 'FILE', scenario: { id: 'ej-9' } } } } as unknown as typeof file;
    expect(runFileName(linked, new Date(2026, 0, 2, 23, 59))).toBe('radar-20260102-2359-ej-9.json');
  });

  it('cada error de la base tiene su motivo', () => {
    expect(saveRunErrorOf(new SaveRunFailure('TOO_LARGE'))).toBe('TOO_LARGE');
    expect(saveRunErrorOf({ code: 'permission-denied' })).toBe('PERMISSION_DENIED');
    expect(saveRunErrorOf({ code: 'unavailable' })).toBe('OFFLINE');
    expect(saveRunErrorOf(new Error('x'))).toBe('GENERIC');
  });
});

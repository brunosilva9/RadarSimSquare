/**
 * El generador de ATCsimS con la base del radar (N-08): el catálogo se arma como en ATCsimS, con
 * los procedimientos de la configuración elegida, y la misma semilla da el mismo ejercicio.
 */

import { describe, expect, it } from 'vitest';

import type { Procedure } from '@brunosilva9/atcsims-core';

import { AIRCRAFT_TYPES, CATEGORY_PERFORMANCE, PERFORMANCE } from '../../../packages/sim/test/fixtures.js';
import type { NavBase } from '../src/navdata/types.js';
import { buildWorld, type RadarWorld } from '../src/world/build.js';
import { availableTemplates, detectOptions, generateExercise, generatorCatalogue, runwayInUse } from '../src/world/generator.js';
import { base, fix } from './fixtures.js';

function star(ident: string, configuration: 'SUR' | 'NORTE', fixes: readonly string[], complete = true): Procedure {
  const n = fixes.length;
  return {
    ident,
    type: 'STAR',
    runway: configuration === 'SUR' ? '17L' : '35R',
    configuration,
    requiresSivigats: false,
    entryFix: fixes[0] ?? null,
    exitFix: fixes[n - 1] ?? '',
    totalDistNm: (n - 1) * 15,
    legs: fixes.map((f, i) => ({ seq: i + 1, fix: f, distToEndNm: complete || i > 0 ? (n - 1 - i) * 15 : null, legDistNm: i === 0 ? null : 15 })),
  };
}

const nav: NavBase = base({
  fixes: [
    fix('ALFA', 'WAYPOINT', -33.0, -70.3),
    { ...fix('BRAVO', 'WAYPOINT', -33.2, -70.6), scope: 'ACC' },
    { ...fix('CHARLY', 'WAYPOINT', -33.35, -70.75), scope: 'ACC' },
  ],
  procedures: [
    star('ALFA1A', 'SUR', ['ALFA', 'BRAVO', 'CHARLY']),
    star('ALFA1B', 'NORTE', ['ALFA', 'CHARLY']),
    star('ROTA1A', 'SUR', ['ALFA', 'CHARLY'], false),
  ],
  aerodromes: [{ icao: 'SCEL', name: 'Santiago', lat: -33.393, lon: -70.786 }],
  performance: PERFORMANCE,
  categoryPerformance: CATEGORY_PERFORMANCE,
  aircraftTypes: AIRCRAFT_TYPES,
  ssrBlocks: [{ base: '5110', series: '51', codes: ['5110', '5111', '5112', '5113'] }],
  sampleFlights: [
    { callsign: 'LAN100', operator: 'LAN', icaoType: 'A320', tasKt: 450, adep: 'SPJC', ades: 'SCEL', ssr: '' },
    { callsign: 'SKU200', operator: 'SKU', icaoType: 'A320', tasKt: 450, adep: 'SCFA', ades: 'SCEL', ssr: '' },
    { callsign: 'LAN300', operator: 'LAN', icaoType: 'A320', tasKt: 450, adep: 'SCEL', ades: 'SAEZ', ssr: '' },
  ],
  separation: [{ runway: '17L', sivigats: false, withDepartures: null, lvp: false, value: 5, unit: 'NM' }],
  approaches: [
    { code: 'ILS17L', type: 'ILS', runway: '17L', requiresSivigats: false, iaf: 'BRAVO', daMdaFt: null, note: null },
    { code: 'RNP17L', type: 'RNP', runway: '17L', requiresSivigats: false, iaf: 'BRAVO', daMdaFt: null, note: null },
    { code: 'VOR17R', type: 'VOR', runway: '17R', requiresSivigats: false, iaf: null, daMdaFt: null, note: null },
  ],
});

function worldOf(n: NavBase): RadarWorld {
  const outcome = buildWorld(n);
  if (outcome.world === null) throw new Error(`sin mundo: ${outcome.problem}`);
  return outcome.world;
}

const request = { seed: 'radar', arrivals: 2, departures: 0, targetEncounters: 0, startTime: 11 * 60, spreadMin: 10, focusFix: null, geometry: null };

describe('generador de ATCsimS en el radar', () => {
  it('solo los procedimientos de la configuración con todas sus distancias', () => {
    const catalogue = generatorCatalogue(nav, 'SUR');
    expect(catalogue.stars.map((p) => p.ident)).toEqual(['ALFA1A']);
    expect(catalogue.ssrCodes).toEqual(['5110', '5111', '5112', '5113']);
    expect(catalogue.templates).toHaveLength(3);
  });

  it('la pista en uso, los IAF sin repetir y los fixes del TMA', () => {
    expect(runwayInUse(nav, 'SUR')).toBe('17L');
    expect(runwayInUse(nav, 'NORTE')).toBe('35L');
    expect(detectOptions(nav, 'SUR')).toMatchObject({ approachFixes: ['BRAVO'], tmaFixes: ['ALFA'], runwayInUse: '17L', sivigats: false, lvp: false });
  });

  it('cuenta las plantillas de llegada y de salida', () => {
    expect(availableTemplates(nav)).toEqual({ arrivals: 2, departures: 1 });
  });

  it('la misma semilla da el mismo ejercicio, ubicado en el radar', () => {
    const world = worldOf(nav);
    const a = generateExercise(nav, world, 'SUR', request);
    const b = generateExercise(nav, world, 'SUR', request);
    if (!a.ok || !b.ok) throw new Error('no generó');
    expect(a.flights).toEqual(b.flights);
    expect(a.flights.map((f) => f.procedureIdent)).toEqual(['ALFA1A', 'ALFA1A']);
    expect(a.traffic.placed).toHaveLength(2);
    expect(a.traffic.unplaced).toEqual([]);
    expect(a.result.seed).toBe('radar');
  });

  it('sin procedimientos utilizables, el generador lo dice', () => {
    const world = worldOf(nav);
    const outcome = generateExercise({ ...nav, procedures: [] }, world, 'SUR', request);
    expect(outcome.ok).toBe(false);
  });
});

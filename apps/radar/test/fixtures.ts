import type { Configuration, Fix, FixType, Procedure } from '@brunosilva9/atcsims-core';

import { AIRCRAFT_TYPES, CATEGORY_PERFORMANCE, PERFORMANCE } from '../../../packages/sim/test/fixtures.js';
import type { NavBase, Radar, RadarRunway } from '../src/navdata/types.js';
import type { BankRecipe } from '../src/world/atcsims.js';

// Datos de prueba con la forma real de Firestore el 2026-12-08: radares sin antena, SCEL sin
// coordenadas, pistas sin umbral y los errores de DEP y TOY.

export function fix(ident: string, type: FixType | undefined, lat: number | null, lon: number | null): Fix {
  // `type` ausente reproduce D43AMB y EL449, que en Firestore no tienen tipo.
  return { id: null, ident, name: ident, type: type as FixType, lat, lon, elevationFt: null, scope: 'TMA', meaFt: null, mclFt: null };
}

export function procedure(ident: string, configuration: Configuration, fixes: readonly string[]): Procedure {
  return {
    ident,
    type: 'STAR',
    runway: configuration === 'SUR' ? '17L' : '35R',
    configuration,
    requiresSivigats: false,
    entryFix: fixes[0] ?? null,
    exitFix: fixes[fixes.length - 1] ?? '',
    totalDistNm: null,
    legs: fixes.map((f, i) => ({ seq: i + 1, fix: f, distToEndNm: null, legDistNm: null })),
  };
}

export function radar(equipment: string, extra: Partial<Radar> = {}): Radar {
  return { id: equipment.toLowerCase(), equipment, type: 'MSSR', rangeNm: 250, rpn: 15, unit: 'Santiago APP/ACC', ...extra };
}

export function runway(ident: string, extra: Partial<RadarRunway> = {}): RadarRunway {
  return {
    aerodrome: 'SCEL',
    ident,
    magCourse: ident.startsWith('17') ? 175 : 355,
    lengthM: 3750,
    ils: true,
    rnav: true,
    configuration: ident.startsWith('17') ? 'SUR' : 'NORTE',
    ...extra,
  };
}

export const TMA = {
  aerodrome: 'SCEL',
  name: 'TMA Santiago',
  transitionAltitudeFt: 10000,
  transitionLevel: 'FL110',
  configurations: ['SUR', 'NORTE'],
  runwaysByConfiguration: { SUR: ['17L', '17R'], NORTE: ['35L', '35R'] },
};

export function base(overrides: Partial<NavBase> = {}): NavBase {
  return {
    fixes: [
      fix('AMB', 'VOR', -33.0, -70.8),
      fix('ARSEV', 'WAYPOINT', null, null),
      fix('D25AMB', 'DME_FIX', null, null),
      fix('4000FT', 'ALTITUDE_POINT', null, null),
      fix('D43AMB', undefined, null, null),
      fix('DEP', 'WAYPOINT', 33.40488889, -70.78515833),
      fix('TOY', 'VOR', -30.2763889, -30.2763889),
      fix('LEJOS', 'WAYPOINT', null, null),
    ],
    procedures: [
      procedure('UNO1A', 'SUR', ['ARSEV', 'D25AMB', 'AMB']),
      procedure('DOS1A', 'SUR', ['4000FT', 'D43AMB', 'DEP']),
      procedure('TRES1A', 'NORTE', ['ARSEV', 'AMB']),
    ],
    runways: [runway('17L'), runway('17R'), runway('35L'), runway('35R'), runway('09', { aerodrome: 'SCTB' })],
    radars: [radar('PSR Santiago - Cerro Colorado'), radar('MSSR Santiago - Cerro Colorado'), radar('MSSR Santiago - Yerbas Buenas')],
    aerodromes: [{ icao: 'SCEL', name: 'Santiago - Arturo Merino Benítez' }, { icao: 'SCTB', name: 'Tobalaba' }],
    tma: TMA,
    operators: [
      { icaoPrefix: 'SKU', name: 'Sky Airline', country: 'Chile' },
      { icaoPrefix: 'LAN', name: 'LATAM Airlines Chile', country: 'Chile', telephony: 'LAN' },
      { icaoPrefix: 'ARG', name: 'Aerolíneas Argentinas', country: 'Argentina', telephony: '  ' },
    ],
    airspaces: null,
    sampleFlights: [],
    separation: [],
    approaches: [],
    holdings: [],
    aircraftTypes: [],
    performance: [],
    categoryPerformance: [],
    ssrBlocks: [],
    ...overrides,
  };
}

/** Un procedimiento con todas sus distancias, de 15 NM por tramo: el generador y la receta lo calculan. */
export function procedureWith(ident: string, type: 'STAR' | 'SID', fixes: readonly string[]): Procedure {
  const n = fixes.length;
  return {
    ident,
    type,
    runway: '17L',
    configuration: 'SUR',
    requiresSivigats: false,
    entryFix: type === 'STAR' ? (fixes[0] ?? null) : null,
    exitFix: fixes[n - 1] ?? '',
    totalDistNm: (n - 1) * 15,
    legs: fixes.map((f, i) => ({ seq: i + 1, fix: f, distToEndNm: (n - 1 - i) * 15, legDistNm: i === 0 ? null : 15 })),
  };
}

/** Una base con la que se pueden calcular y volar los ejercicios de ATCsimS de prueba. */
export function exerciseBase(overrides: Partial<NavBase> = {}): NavBase {
  return base({
    fixes: [fix('ALFA', 'WAYPOINT', -33.0, -70.3), fix('BRAVO', 'WAYPOINT', -33.2, -70.6), fix('CHARLY', 'WAYPOINT', -33.35, -70.75)],
    procedures: [procedureWith('ALFA1A', 'STAR', ['ALFA', 'BRAVO', 'CHARLY']), procedureWith('CHARLY1', 'SID', ['CHARLY', 'ALFA'])],
    performance: PERFORMANCE,
    categoryPerformance: CATEGORY_PERFORMANCE,
    aircraftTypes: AIRCRAFT_TYPES,
    ...overrides,
  });
}

/**
 * Una receta del banco de ATCsimS como está en Firestore: dos llegadas por ALFA1A y una con un
 * procedimiento que la base no tiene, que ATCsimS rechaza.
 */
export const RECIPE: BankRecipe = {
  id: 'ej-202612081200-a1b2',
  name: 'Secuencia por ALFA',
  configuration: 'SUR',
  runwayInUse: '17L',
  sivigats: false,
  objective: 'Secuenciar dos llegadas por ALFA.',
  weather: { qnhHpa: 1013, transitionLevel: 'FL110', vmc: true, visibilityM: null, ceilingFt: null, lvp: false },
  flights: [
    { id: 'F1', callsign: 'LAN100', ssr: '5110', icaoType: 'A320', registration: null, tasKt: 450, adep: 'SPJC', ades: 'SCEL', operator: 'LAN', kind: 'ARRIVAL', procedureIdent: 'ALFA1A', entryTime: 662, levelFl: 150 },
    { id: 'F2', callsign: 'SKU200', ssr: '5111', icaoType: 'A320', registration: null, tasKt: 450, adep: 'SCFA', ades: 'SCEL', operator: 'SKU', kind: 'ARRIVAL', procedureIdent: 'ALFA1A', entryTime: 667, levelFl: 170 },
    { id: 'F3', callsign: 'LAN999', ssr: '5112', icaoType: 'A320', registration: null, tasKt: 450, adep: 'SAEZ', ades: 'SCEL', operator: 'LAN', kind: 'ARRIVAL', procedureIdent: 'NOEXISTE1A', entryTime: 670, levelFl: 150 },
  ],
  updatedAt: 1_765_195_200_000,
  updatedBy: 'instructor',
};

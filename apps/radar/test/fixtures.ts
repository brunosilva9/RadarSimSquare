import type { Configuration, Fix, FixType, Procedure } from '@brunosilva9/atcsims-core';

import type { NavBase, Radar, RadarRunway } from '../src/navdata/types.js';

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

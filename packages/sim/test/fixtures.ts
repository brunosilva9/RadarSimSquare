/**
 * Datos de prueba del motor.
 *
 * Las tablas de performance son las de Firestore al 2026-12-08, para que las pruebas del modelo
 * usen los mismos números que el ejercicio real. Los fixes y los tipos de aeronave son sintéticos:
 * la geometría de la prueba no tiene que depender de qué coordenadas estén cargadas hoy.
 */

import type { AircraftType, CategoryPerformanceLevel, PerformanceLevel } from '@brunosilva9/atcsims-core';
import {
  addAircraft,
  buildSimBase,
  cosDeg,
  createSimState,
  planeOrigin,
  sinDeg,
  type AircraftSpec,
  type BaseFix,
  type SimBase,
  type SimBaseInput,
  type SimState,
} from '../src/index.js';

function level(level: string, altFt: number, iasKt: number, gsKt: number, nmPerMin: number, ftPerMin: number): PerformanceLevel {
  return { level, altFt, iasKt, gsKt, nmPerMin, ftPerMin, note: null, fixes: [] };
}

export const PERFORMANCE: readonly PerformanceLevel[] = [
  level('FL250', 25000, 300, 360, 6, 2000),
  level('FL240', 24000, 300, 360, 6, 2000),
  level('FL230', 23000, 300, 360, 6, 2000),
  level('FL220', 22000, 300, 360, 6, 2000),
  level('FL210', 21000, 280, 330, 5.5, 2000),
  level('FL200', 20000, 280, 330, 5.5, 2000),
  level('FL190', 19000, 280, 330, 5.5, 2000),
  level('FL180', 18000, 280, 330, 5.5, 2000),
  level('FL170', 17000, 280, 330, 5.5, 2000),
  level('FL165', 16500, 280, 330, 5.5, 2000),
  level('FL160', 16000, 280, 330, 5.5, 2000),
  level('FL150', 15000, 280, 330, 5.5, 2000),
  level('FL145', 14500, 270, 300, 5, 2000),
  level('FL140', 14000, 270, 300, 5, 1500),
  level('FL130', 13000, 250, 270, 4.5, 1500),
  level('FL120', 12000, 230, 250, 4.2, 1500),
  level('FL110', 11000, 230, 250, 4.5, 1200),
  level('10000', 10000, 230, 250, 4.2, 1000),
  level('9500', 9500, 230, 250, 4.2, 1000),
  level('9000', 9000, 230, 250, 4.2, 1000),
  level('8000', 8000, 220, 240, 4, 800),
  level('7500', 7500, 220, 240, 4, 1000),
  level('7000', 7000, 210, 210, 3.5, 750),
  level('6500', 6500, 210, 210, 3.5, 750),
  level('6000', 6000, 180, 180, 3, 500),
];

function categoryLevel(
  category: CategoryPerformanceLevel['category'],
  level: string,
  altFt: number,
  gsKt: number,
  climbFtPerMin: number,
): CategoryPerformanceLevel {
  return { category, level, altFt, gsKt, climbFtPerMin };
}

export const CATEGORY_PERFORMANCE: readonly CategoryPerformanceLevel[] = [
  categoryLevel('piston', 'FL120', 12000, 180, 1000),
  categoryLevel('piston', '10000', 10000, 160, 500),
  categoryLevel('piston', '8000', 8000, 180, 800),
  categoryLevel('piston', '6000', 6000, 160, 500),
  categoryLevel('turbohelice', 'FL250', 25000, 360, 2000),
  categoryLevel('turbohelice', 'FL200', 20000, 360, 2000),
  categoryLevel('turbohelice', 'FL150', 15000, 300, 2000),
  categoryLevel('turbohelice', 'FL120', 12000, 300, 2000),
  categoryLevel('turbohelice', '10000', 10000, 270, 1000),
  categoryLevel('turbohelice', '8000', 8000, 250, 1000),
  categoryLevel('turbohelice', '6000', 6000, 230, 800),
];

function type(icao: string, category: NonNullable<AircraftType['category']> | null, minSpeedKt: number, maxSpeedKt: number): AircraftType {
  const base = { icao, name: icao, minSpeedKt, maxSpeedKt, wake: 'M', vappKt: null };
  return category === null ? base : { ...base, category };
}

export const AIRCRAFT_TYPES: readonly AircraftType[] = [
  type('A320', 'jet', 420, 440),
  type('TPRP', 'turbohelice', 200, 280),
  type('PSTN', 'piston', 100, 160),
  type('UNCL', null, 300, 450),
];

/** Origen cerca del punto de referencia de SCEL. */
export const ORIGIN = planeOrigin({ lat: -33.393, lon: -70.786 }, 'AERODROME');

/** Una milla náutica en grados de latitud. */
const NM_LAT = 1 / 60;

/** Fixes sintéticos alrededor del origen; MISSING existe en la base pero sin coordenadas. */
export const FIXES: readonly BaseFix[] = [
  { ident: 'NORTH', lat: ORIGIN.lat + 30 * NM_LAT, lon: ORIGIN.lon },
  { ident: 'NORTHEAST', lat: ORIGIN.lat + 30 * NM_LAT, lon: ORIGIN.lon + 0.6 },
  { ident: 'EAST', lat: ORIGIN.lat, lon: ORIGIN.lon + 0.6 },
  { ident: 'SOUTH', lat: ORIGIN.lat - 30 * NM_LAT, lon: ORIGIN.lon },
  { ident: 'WEST', lat: ORIGIN.lat, lon: ORIGIN.lon - 0.6 },
  { ident: 'MISSING', lat: null, lon: null },
];

export function baseInput(overrides: Partial<SimBaseInput> = {}): SimBaseInput {
  return {
    origin: ORIGIN,
    fixes: FIXES,
    performance: PERFORMANCE,
    categoryPerformance: CATEGORY_PERFORMANCE,
    aircraftTypes: AIRCRAFT_TYPES,
    qnhHpa: 1013.25,
    transitionAltitudeFt: 10000,
    ...overrides,
  };
}

export function testBase(overrides: Partial<SimBaseInput> = {}): SimBase {
  return buildSimBase(baseInput(overrides));
}

export function spec(overrides: Partial<AircraftSpec> & Pick<AircraftSpec, 'id'>): AircraftSpec {
  return {
    callsign: overrides.id,
    icaoType: 'A320',
    planTasKt: null,
    position: { x: 0, y: 0 },
    pressureAltFt: 10000,
    headingDeg: 0,
    route: [],
    squawk: '2000',
    transponderOn: true,
    modeSAddress: null,
    flightId: null,
    ...overrides,
  };
}

/**
 * Escenario de referencia para las pruebas de determinismo: `count` aeronaves repartidas en
 * círculo alrededor del origen, con rutas, niveles y tipos variados. Las posiciones se calculan con
 * `detmath` y no con `Math.sin`: la prueba de referencia tiene que partir del mismo estado en
 * Node y en Firefox. Las aeronaves pares tienen modo S.
 */
export function scenario(base: SimBase, count: number, seed = 20261208): SimState {
  const state = createSimState(seed);
  for (const aircraft of scenarioSpecs(count)) addAircraft(base, state, aircraft);
  return state;
}

/** Las aeronaves de `scenario`, como especificaciones: lo que guarda el registro de una corrida. */
export function scenarioSpecs(count: number): AircraftSpec[] {
  const routes: readonly (readonly string[])[] = [
    ['NORTH', 'NORTHEAST', 'EAST'],
    ['EAST', 'SOUTH'],
    ['SOUTH', 'WEST', 'NORTH'],
    ['WEST', 'EAST'],
    [],
  ];
  const types = ['A320', 'TPRP', 'PSTN', 'UNCL', 'B738'];
  const specs: AircraftSpec[] = [];
  for (let i = 0; i < count; i++) {
    const angle = (360 / count) * i;
    const radius = 25 + (i % 4) * 5;
    specs.push(
      spec({
        id: `AC${String(i).padStart(2, '0')}`,
        icaoType: types[i % types.length] as string,
        position: { x: radius * sinDeg(angle), y: radius * cosDeg(angle) },
        pressureAltFt: 6000 + (i % 7) * 2000,
        headingDeg: (angle + 180) % 360,
        route: routes[i % routes.length] as readonly string[],
        // Códigos octales: 4000, 4001… 4007, 4010…
        squawk: (0o4000 + i).toString(8),
        modeSAddress: i % 2 === 0 ? (0xe80000 + i).toString(16).toUpperCase() : null,
        flightId: i % 2 === 0 ? `AC${String(i).padStart(2, '0')}` : null,
      }),
    );
  }
  return specs;
}

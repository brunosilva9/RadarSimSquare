/**
 * La base de navegación tal como la usa el radar.
 *
 * Los tipos que existen en `@brunosilva9/atcsims-core` se importan de ahí. Los de este archivo son
 * locales porque `core` 0.2.0 todavía no los tiene: hoy solo existen en `apps/web` de ATCsimS.
 * Se borran cuando ATCsimS publique la versión de `core` con N-14 (skill `base-compartida`).
 *
 * Los campos marcados «propuesto» no existen todavía en Firestore. Son los nombres que el radar
 * espera cuando ATCsimS N-13 los cargue, siguiendo el modelo de datos de PLAN_MAPA.md §6 de
 * ATCsimS. Si allá se eligen otros nombres, se cambian aquí y en `gaps.ts`.
 */

import type {
  AircraftType,
  CategoryPerformanceLevel,
  Configuration,
  Fix,
  HoldingPattern,
  PerformanceTable,
  Procedure,
  SeparationMinimum,
  Runway,
} from '@brunosilva9/atcsims-core';
import type { SampleFlight } from '@brunosilva9/atcsims-navdata';

export interface Radar {
  /** ID del documento en Firestore; el radar lo usa para derivar el flujo de ruido del sensor. */
  readonly id: string;
  readonly equipment: string;
  readonly type: string;
  readonly rangeNm: number;
  /** Vueltas por minuto con su nombre actual. ATCsimS N-13 lo renombra a `rpm`. */
  readonly rpn?: number;
  readonly rpm?: number;
  readonly unit: string;
  /** Propuesto (N-13). */
  readonly lat?: number | null;
  /** Propuesto (N-13). */
  readonly lon?: number | null;
  /** Propuesto (N-13). Elevación de la antena: define el horizonte radar. */
  readonly elevationFt?: number | null;
}

export interface Aerodrome {
  readonly icao: string;
  readonly name: string | null;
  /** Propuesto (N-13, PLAN_MAPA.md §6). */
  readonly lat?: number | null;
  /** Propuesto (N-13, PLAN_MAPA.md §6). */
  readonly lon?: number | null;
  /** Propuesto (N-13, PLAN_MAPA.md §6). */
  readonly elevationFt?: number | null;
  /** Propuesto (N-13): grados, positiva al este. Puede ir aquí o en `tma`. */
  readonly magneticVariationDeg?: number | null;
}

/** Cada documento de `runways` es un sentido de pista (17L, 35R…): su umbral es el de ese sentido. */
export interface RadarRunway extends Runway {
  /** Propuesto (N-13). */
  readonly thresholdLat?: number | null;
  /** Propuesto (N-13). */
  readonly thresholdLon?: number | null;
  /** Propuesto (N-13). */
  readonly thresholdElevationFt?: number | null;
}

export interface Tma {
  readonly aerodrome: string;
  readonly name: string;
  readonly transitionAltitudeFt: number;
  readonly transitionLevel: string;
  readonly configurations: readonly string[];
  readonly runwaysByConfiguration: Readonly<Record<string, readonly string[]>>;
  /** Propuesto (N-13): grados, positiva al este. Puede ir aquí o en el aeródromo. */
  readonly magneticVariationDeg?: number | null;
}

export interface Operator {
  readonly icaoPrefix: string;
  readonly name: string;
  readonly country: string | null;
  /** Designador radiotelefónico del Doc 8585 («LAN», «SKY»). Lo agrega ATCsimS N-15. */
  readonly telephony?: string | null;
}

export interface LatLon {
  readonly lat: number;
  readonly lon: number;
}

/**
 * Colección `airspaces` que planifica ATCsimS N-05 (PLAN_MAPA.md §6). El polígono va como lista
 * de objetos porque Firestore no admite arreglos anidados.
 */
export interface Airspace {
  readonly id: string;
  readonly type: string;
  readonly name: string;
  readonly polygon?: readonly LatLon[] | null;
  readonly lowerFt?: number | null;
  readonly upperFt?: number | null;
}

/** Un bloque de la colección `ssrBlocks`: 8 códigos que se asignan a los vuelos sin repetirse. */
export interface SsrBlock {
  readonly base: string;
  readonly series: string;
  readonly codes: readonly string[];
}

/** Lo que el radar necesita de la base, ya leído y sin las exclusiones de `navdata`. */
/** Una aproximación de `approaches`: para el generador solo importa su IAF. */
export interface Approach {
  readonly code: string;
  readonly runway: string;
  readonly iaf: string | null;
}

export interface NavBase {
  readonly fixes: readonly Fix[];
  readonly procedures: readonly Procedure[];
  readonly runways: readonly RadarRunway[];
  readonly radars: readonly Radar[];
  readonly aerodromes: readonly Aerodrome[];
  readonly tma: Tma | null;
  readonly operators: readonly Operator[];
  /** null: la colección no existe todavía o las reglas no la dejan leer. */
  readonly airspaces: readonly Airspace[] | null;
  readonly holdings: readonly HoldingPattern[];
  readonly aircraftTypes: readonly AircraftType[];
  readonly performance: PerformanceTable;
  readonly categoryPerformance: readonly CategoryPerformanceLevel[];
  readonly ssrBlocks: readonly SsrBlock[];
  /** Vuelos reales de donde el generador de ATCsimS saca indicativos, tipos y orígenes (N-08). */
  readonly sampleFlights: readonly SampleFlight[];
  /** Mínimas de separación de aproximación: el generador las usa para contar encuentros. */
  readonly separation: readonly SeparationMinimum[];
  readonly approaches: readonly Approach[];
}

/** Una fila de «Lo cargado». `count` null: la colección no se pudo leer porque no existe todavía. */
export interface LoadedCollection {
  readonly collection: string;
  readonly count: number | null;
}

export type { Configuration };

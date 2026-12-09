/**
 * La base de navegación tal como la usa el radar.
 *
 * Los tipos de las colecciones son los de `@brunosilva9/atcsims-core` desde la 0.3.0 (ATCsimS
 * N-14): ATCsimS y el radar leen la misma forma. Aquí quedan solo lo que es del radar (el ID del
 * documento de cada sensor, el `rpn` de los documentos sin migrar) y `airspaces`, que ATCsimS
 * todavía no tiene (su N-05).
 */

import type {
  Aerodrome,
  AircraftType,
  Approach,
  CategoryPerformanceLevel,
  Configuration,
  Fix,
  HoldingPattern,
  Operator,
  PerformanceTable,
  Procedure,
  Radar as RadarDocument,
  Runway,
  SeparationMinimum,
  SsrBlock,
  Tma,
} from '@brunosilva9/atcsims-core';
import type { SampleFlight } from '@brunosilva9/atcsims-navdata';

/**
 * Un documento de `radars` con su ID, del que sale el flujo de ruido del sensor. La velocidad de
 * giro se llamaba `rpn`: ATCsimS N-13 la renombró a `rpm` y cada documento queda migrado cuando se
 * guarda desde su `/admin`, así que mientras tanto puede venir con cualquiera de los dos.
 */
export interface Radar extends Omit<RadarDocument, 'rpm'> {
  readonly id: string;
  readonly rpm?: number;
  readonly rpn?: number;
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

/** Lo que el radar necesita de la base, ya leído y sin las exclusiones de `navdata`. */
export interface NavBase {
  readonly fixes: readonly Fix[];
  readonly procedures: readonly Procedure[];
  /** Cada documento es un sentido de pista con su umbral (ATCsimS N-13). */
  readonly runways: readonly Runway[];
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
  /** El generador de N-08 usa sus IAF; las aproximaciones mismas llegan con M-02. */
  readonly approaches: readonly Approach[];
}

/** Una fila de «Lo cargado». `count` null: la colección no se pudo leer porque no existe todavía. */
export interface LoadedCollection {
  readonly collection: string;
  readonly count: number | null;
}

export type { Aerodrome, Approach, Configuration, Operator, Runway, SsrBlock, Tma };

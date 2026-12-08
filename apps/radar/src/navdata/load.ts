/**
 * Lee de Firestore la base de navegación que el radar necesita, una vez por sesión.
 *
 * Sigue el criterio de `apps/web/src/state/navdata.ts` de ATCsimS: se trae todo al entrar y luego
 * se trabaja en memoria. El radar solo lee: la base es de ATCsimS y se edita en su `/admin`
 * (skill `base-compartida`). Aplica las mismas exclusiones de `@brunosilva9/atcsims-navdata`, para
 * que las dos aplicaciones vean la misma base.
 */

import { collection, doc, type DocumentData, type Firestore, getDoc, getDocs } from 'firebase/firestore';

import type {
  AircraftType,
  CategoryPerformanceLevel,
  Fix,
  HoldingPattern,
  PerformanceTable,
  Procedure,
  SeparationMinimum,
} from '@brunosilva9/atcsims-core';
import { EXCLUDED_FIXES, EXCLUDED_PROCEDURES, type SampleFlight } from '@brunosilva9/atcsims-navdata';

import type {
  Aerodrome,
  Airspace,
  Approach,
  LoadedCollection,
  NavBase,
  Operator,
  Radar,
  RadarRunway,
  SsrBlock,
  Tma,
} from './types.js';

/** `_meta` lo agrega la herramienta de subida de ATCsimS: no es parte del registro. */
function clean(data: DocumentData): Record<string, unknown> {
  const { _meta: _ignored, ...rest } = data;
  return rest;
}

async function readCollection<T>(db: Firestore, name: string, withId = false): Promise<T[]> {
  const snap = await getDocs(collection(db, name));
  return snap.docs.map((d) => (withId ? { id: d.id, ...clean(d.data()) } : clean(d.data())) as T);
}

/**
 * Se mira el código y no la clase: el SDK rechaza con `FirebaseError`, que no es instancia de la
 * `FirestoreError` que exporta `firebase/firestore`. Con `instanceof`, el rechazo de `airspaces`
 * tumbaba la carga entera.
 */
const isPermissionDenied = (err: unknown): boolean =>
  typeof err === 'object' && err !== null && (err as { code?: unknown }).code === 'permission-denied';

/**
 * Una colección que todavía no existe en ATCsimS (como `airspaces`, de su N-05) tampoco tiene
 * regla en `firestore.rules`, y Firestore niega la lectura. Eso no es un error de carga: es un
 * dato que falta, y la pantalla «Datos» lo informa.
 */
async function readOptionalCollection<T>(db: Firestore, name: string): Promise<T[] | null> {
  try {
    return await readCollection<T>(db, name, true);
  } catch (err) {
    if (isPermissionDenied(err)) return null;
    throw err;
  }
}

async function readTma(db: Firestore): Promise<Tma | null> {
  const snap = await getDoc(doc(db, 'tma', 'scel'));
  return snap.exists() ? (clean(snap.data()) as unknown as Tma) : null;
}

export interface LoadResult {
  readonly base: NavBase;
  readonly loaded: readonly LoadedCollection[];
}

export async function loadNavBase(db: Firestore): Promise<LoadResult> {
  const [
    rawFixes,
    rawProcedures,
    runways,
    radars,
    aerodromes,
    tma,
    operators,
    airspaces,
    holdings,
    aircraftTypes,
    performance,
    categoryPerformance,
    approaches,
    ssrBlocks,
    units,
    sampleFlights,
    separation,
  ] = await Promise.all([
    readCollection<Fix>(db, 'fixes'),
    readCollection<Procedure>(db, 'procedures'),
    readCollection<RadarRunway>(db, 'runways'),
    readCollection<Radar>(db, 'radars', true),
    readCollection<Aerodrome>(db, 'aerodromes'),
    readTma(db),
    readCollection<Operator>(db, 'operators'),
    readOptionalCollection<Airspace>(db, 'airspaces'),
    readCollection<HoldingPattern>(db, 'holdings'),
    readCollection<AircraftType>(db, 'aircraftTypes'),
    readCollection<PerformanceTable[number]>(db, 'performance'),
    readCollection<CategoryPerformanceLevel>(db, 'categoryPerformance'),
    // El generador de N-08 usa sus IAF; las aproximaciones mismas llegan con M-02.
    readCollection<Approach>(db, 'approaches'),
    readCollection<SsrBlock>(db, 'ssrBlocks'),
    readCollection<unknown>(db, 'units'),
    readCollection<SampleFlight>(db, 'sampleFlights'),
    readCollection<SeparationMinimum>(db, 'separation'),
  ]);

  const fixes = rawFixes.filter((f) => !EXCLUDED_FIXES.has(f.ident));
  const procedures = rawProcedures.filter((p) => !EXCLUDED_PROCEDURES.has(p.ident));

  const base: NavBase = {
    fixes,
    procedures,
    runways,
    radars,
    aerodromes,
    tma,
    operators,
    airspaces,
    holdings,
    aircraftTypes,
    performance,
    categoryPerformance,
    ssrBlocks,
    sampleFlights,
    separation,
    approaches,
  };

  const loaded: LoadedCollection[] = [
    { collection: 'fixes', count: fixes.length },
    { collection: 'procedures', count: procedures.length },
    { collection: 'runways', count: runways.length },
    { collection: 'radars', count: radars.length },
    { collection: 'aerodromes', count: aerodromes.length },
    { collection: 'tma', count: tma ? 1 : 0 },
    { collection: 'operators', count: operators.length },
    { collection: 'airspaces', count: airspaces?.length ?? null },
    { collection: 'holdings', count: holdings.length },
    { collection: 'approaches', count: approaches.length },
    { collection: 'aircraftTypes', count: aircraftTypes.length },
    { collection: 'performance', count: performance.length },
    { collection: 'categoryPerformance', count: categoryPerformance.length },
    { collection: 'ssrBlocks', count: ssrBlocks.length },
    { collection: 'units', count: units.length },
    { collection: 'sampleFlights', count: sampleFlights.length },
    { collection: 'separation', count: separation.length },
  ];

  return { base, loaded };
}

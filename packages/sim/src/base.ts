/**
 * La base de la simulación: todo lo fijo durante una sesión.
 *
 * Se arma una vez al abrir la sesión, a partir de la base de navegación de ATCsimS, y se guarda
 * con ella (PLAN.md §5.1). La proyección de los fixes al plano local se hace aquí, con `detmath`,
 * para que todos los puestos partan de las mismas coordenadas. El estado que cambia paso a paso
 * (aeronaves, PRNG) va aparte, en `SimState`.
 */

import type { AircraftType, CategoryPerformanceLevel, PerformanceTable } from '@brunosilva9/atcsims-core';
import { compareText, toPlane, type GeoPoint, type PlaneOrigin, type PlanePoint } from './geo.js';
import { planeHold, type HoldInput, type PlaneHold } from './hold.js';
import { bandsOf, categoryBands, type PerformanceBands } from './performance.js';

/** Paso de simulación en segundos. Fijo: la velocidad de simulación cambia cuántos pasos por segundo real se ejecutan, nunca este valor. */
export const DT_S = 0.25;

/** Pasos que dura un intervalo en segundos de simulación. */
export function stepsFor(seconds: number): number {
  return Math.round(seconds / DT_S);
}

export interface PlaneFix extends PlanePoint {
  readonly ident: string;
}

export interface SimBase {
  readonly origin: PlaneOrigin;
  /** Fixes con coordenadas, proyectados y ordenados por identificador. */
  readonly fixes: readonly PlaneFix[];
  readonly tables: {
    readonly jet: PerformanceBands;
    /** null = la tabla de la categoría está incompleta en la base; sus tipos vuelan con la de jet. */
    readonly turbohelice: PerformanceBands | null;
    readonly piston: PerformanceBands | null;
  };
  /** Ordenados por designador OACI. */
  readonly aircraftTypes: readonly AircraftType[];
  readonly qnhHpa: number;
  /** Altitud de transición del TMA (`tma.transitionAltitudeFt` en ATCsimS). */
  readonly transitionAltitudeFt: number;
  /**
   * Esperas publicadas, ordenadas por fix (N-21). Una sesión guardada antes de N-21 no trae el
   * campo: `findHold` lo tolera y esas aeronaves vuelan la espera estándar.
   */
  readonly holds: readonly PlaneHold[];
}

export interface BaseFix {
  readonly ident: string;
  readonly lat: number | null;
  readonly lon: number | null;
}

export interface SimBaseInput {
  readonly origin: PlaneOrigin;
  /**
   * Fixes de la base. Los que no tienen coordenadas quedan fuera del plano; una ruta que los cite
   * los salta y lo declara. Los de coordenadas imposibles (fuera de la región) tiene que filtrarlos
   * quien llama, con el mismo criterio de la pantalla «Datos».
   */
  readonly fixes: readonly BaseFix[];
  readonly performance: PerformanceTable;
  readonly categoryPerformance: readonly CategoryPerformanceLevel[];
  readonly aircraftTypes: readonly AircraftType[];
  readonly qnhHpa: number;
  readonly transitionAltitudeFt: number;
  /** Esperas de la base (`holdings`). Ausente = ninguna publicada. */
  readonly holds?: readonly HoldInput[];
  /** Variación magnética, positiva al este, para llevar a verdadero el acercamiento publicado. */
  readonly variationDeg?: number | null;
}

export function buildSimBase(input: SimBaseInput): SimBase {
  const fixes = input.fixes
    .filter((f): f is BaseFix & GeoPoint => f.lat !== null && f.lon !== null)
    .map((f) => ({ ident: f.ident, ...toPlane(input.origin, f) }))
    .sort((a, b) => compareText(a.ident, b.ident));
  for (let i = 1; i < fixes.length; i++) {
    if ((fixes[i] as PlaneFix).ident === (fixes[i - 1] as PlaneFix).ident) {
      throw new Error(`Fix repetido en la base: ${(fixes[i] as PlaneFix).ident}.`);
    }
  }
  return {
    origin: input.origin,
    fixes,
    tables: {
      jet: bandsOf(input.performance),
      turbohelice: categoryBands('turbohelice', input.categoryPerformance),
      piston: categoryBands('piston', input.categoryPerformance),
    },
    aircraftTypes: [...input.aircraftTypes].sort((a, b) => compareText(a.icao, b.icao)),
    qnhHpa: input.qnhHpa,
    transitionAltitudeFt: input.transitionAltitudeFt,
    holds: (input.holds ?? [])
      .map((h) => planeHold(h, input.variationDeg ?? null))
      .sort((a, b) => compareText(a.fix, b.fix))
      // Una espera repetida en la base vale una sola vez: la primera.
      .filter((h, i, list) => i === 0 || (list[i - 1] as PlaneHold).fix !== h.fix),
  };
}

/** Búsqueda binaria: la base está ordenada y se consulta en cada paso. */
export function findFix(base: SimBase, ident: string): PlaneFix | undefined {
  return findSorted(base.fixes, ident, (f) => f.ident);
}

export function findHold(base: SimBase, fix: string): PlaneHold | undefined {
  return findSorted(base.holds ?? [], fix, (h) => h.fix);
}

export function findAircraftType(base: SimBase, icao: string): AircraftType | undefined {
  return findSorted(base.aircraftTypes, icao, (t) => t.icao);
}

function findSorted<T>(list: readonly T[], key: string, keyOf: (item: T) => string): T | undefined {
  let low = 0;
  let high = list.length - 1;
  while (low <= high) {
    const mid = (low + high) >> 1;
    const item = list[mid] as T;
    const cmp = compareText(keyOf(item), key);
    if (cmp === 0) return item;
    if (cmp < 0) low = mid + 1;
    else high = mid - 1;
  }
  return undefined;
}

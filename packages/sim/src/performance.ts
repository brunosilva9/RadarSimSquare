/**
 * Performance por nivel, con los mismos números de ATCsimS.
 *
 * La velocidad y el régimen vertical salen de las tablas de `@brunosilva9/atcsims-core`
 * (`performance` para jet, `categoryPerformance` para turbohélice y pistón). `levelFor` de `core`
 * filtra y ordena la tabla en cada llamada, y el motor la consulta por aeronave y por paso: por eso
 * cada tabla se precalcula una vez en bandas, con los valores que dan `groundSpeedAt` y
 * `verticalRateAt` en cada nivel. Una prueba recorre todas las altitudes y comprueba que las
 * bandas devuelven exactamente lo mismo que `core`.
 */

import {
  categoryProfile,
  groundSpeedAt,
  levelFor,
  profileTable,
  verticalRateAt,
  type CategoryPerformanceLevel,
  type PerformanceTable,
  type ProfileCategory,
} from '@brunosilva9/atcsims-core';

export interface PerformanceBand {
  readonly altFt: number;
  readonly gsKt: number;
  readonly verticalFpm: number;
  /** IAS de ese nivel. null en las tablas de turbohélice y pistón, que no la traen. */
  readonly iasKt: number | null;
}

/** Bandas de mayor a menor altitud, con la misma regla de búsqueda que `levelFor`. */
export type PerformanceBands = readonly PerformanceBand[];

export function bandsOf(table: PerformanceTable): PerformanceBands {
  const usable = table.filter((l) => l.gsKt !== null || l.nmPerMin !== null);
  const sorted = [...usable].sort((a, b) => b.altFt - a.altFt);
  return sorted.map((level) => ({
    altFt: level.altFt,
    gsKt: groundSpeedAt(table, level.altFt),
    verticalFpm: verticalRateAt(table, level.altFt),
    iasKt: levelFor(table, level.altFt).iasKt,
  }));
}

/** La banda que aplica a una altitud: la más alta que no la supera, o los extremos de la tabla. */
export function bandAt(bands: PerformanceBands, altitudeFt: number): PerformanceBand {
  const first = bands[0];
  if (first === undefined) throw new Error('La tabla de performance está vacía.');
  if (altitudeFt >= first.altFt) return first;
  for (const band of bands) if (band.altFt <= altitudeFt) return band;
  return bands[bands.length - 1] as PerformanceBand;
}

/** Bandas de una categoría con tabla propia, o null si la tabla está incompleta en la base. */
export function categoryBands(
  category: ProfileCategory,
  levels: readonly CategoryPerformanceLevel[],
): PerformanceBands | null {
  const profile = categoryProfile(category, levels);
  return profile === undefined ? null : bandsOf(profileTable(profile));
}

/**
 * El generador de tránsito de ATCsimS en el radar (N-08). Es el mismo `generateTraffic` de `core`,
 * con el catálogo armado como en `TrafficGenerator.tsx` de ATCsimS: plantillas de `sampleFlights`,
 * procedimientos con todas sus distancias, códigos de `ssrBlocks`, mínimas de `separation` e IAF
 * de `approaches`.
 *
 * Una diferencia a propósito: aquí solo entran los procedimientos de la configuración elegida.
 * En ATCsimS el ejercicio es de papel y una STAR de la otra configuración no se nota; en el radar
 * la aeronave la vuela, y volaría hacia la pista que no está en uso.
 */

import {
  generateTraffic,
  type Configuration,
  type DetectOptions,
  type GeneratorCatalogue,
  type GeneratorRequest,
  type GeneratorResult,
} from '@brunosilva9/atcsims-core';

import type { NavBase } from '../navdata/types.js';
import type { RadarWorld } from './build.js';
import { fromGenerated, placeFlights, type ExerciseFlight, type ExerciseTraffic } from './exercise.js';

/** La primera pista de la configuración en `tma.runwaysByConfiguration`. */
export function runwayInUse(nav: NavBase, configuration: Configuration): string | null {
  return nav.tma?.runwaysByConfiguration[configuration]?.[0] ?? null;
}

/** Procedimientos que el generador puede calcular: todos sus tramos tienen distancia. */
export function usableProcedures(nav: NavBase, configuration: Configuration) {
  return nav.procedures.filter((p) => p.configuration === configuration && p.legs.length > 0 && p.legs.every((l) => l.distToEndNm !== null));
}

export function generatorCatalogue(nav: NavBase, configuration: Configuration): GeneratorCatalogue {
  const usable = usableProcedures(nav, configuration);
  return {
    stars: usable.filter((p) => p.type === 'STAR'),
    sids: usable.filter((p) => p.type === 'SID'),
    templates: nav.sampleFlights,
    ssrCodes: nav.ssrBlocks.flatMap((b) => b.codes),
    performance: nav.performance,
    holdings: nav.holdings,
    aircraftTypes: nav.aircraftTypes,
    categoryPerformance: nav.categoryPerformance,
  };
}

export function detectOptions(nav: NavBase, configuration: Configuration): DetectOptions {
  return {
    separation: nav.separation,
    approachFixes: [...new Set(nav.approaches.map((a) => a.iaf).filter((iaf): iaf is string => iaf !== null))],
    tmaFixes: nav.fixes.filter((f) => f.scope === 'TMA').map((f) => f.ident),
    runwayInUse: runwayInUse(nav, configuration) ?? '',
    // Sin SIVIGATS ni procedimientos de baja visibilidad en la etapa 1.
    sivigats: false,
    lvp: false,
  };
}

/** Cuántas llegadas y salidas puede sacar el generador del catálogo, como muestra ATCsimS. */
export function availableTemplates(nav: NavBase): { readonly arrivals: number; readonly departures: number } {
  return {
    arrivals: nav.sampleFlights.filter((f) => f.ades === 'SCEL').length,
    departures: nav.sampleFlights.filter((f) => f.adep === 'SCEL').length,
  };
}

export type GeneratedExercise =
  | {
      readonly ok: true;
      readonly result: GeneratorResult;
      readonly flights: readonly ExerciseFlight[];
      readonly traffic: ExerciseTraffic;
    }
  | { readonly ok: false; readonly message: string };

export function generateExercise(
  nav: NavBase,
  world: RadarWorld,
  configuration: Configuration,
  request: GeneratorRequest,
): GeneratedExercise {
  const outcome = generateTraffic(request, generatorCatalogue(nav, configuration), detectOptions(nav, configuration));
  if (!outcome.ok) return { ok: false, message: outcome.message };
  const flights = fromGenerated(outcome.flights);
  return { ok: true, result: outcome, flights, traffic: placeFlights(nav, world, flights, request.startTime) };
}

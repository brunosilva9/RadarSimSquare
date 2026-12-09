/**
 * El ejercicio que se va a correr (N-08): de dónde salió el tránsito y lo que el Web Worker
 * necesita para simularlo. Es lo que se elige en la preparación y, más adelante, lo que se guarda
 * en el registro de la corrida.
 */

import type { Configuration, GeneratorRequest, GeneratorResult, Scenario, UtcMinutes } from '@brunosilva9/atcsims-core';

import type { Language } from '@atcsims-radar/comms';
import type { PlanInput } from '@atcsims-radar/fdp';
import { fnv1a32, type AircraftSpec, type EnterEvent } from '@atcsims-radar/sim';

import { DEMO_SEED, type DemoTraffic } from './demoTraffic.js';
import { entryEvents, type ExerciseTraffic } from './exercise.js';

/**
 * De dónde salió un ejercicio de ATCsimS (N-12). Del enlace y del archivo se guarda el `Scenario`
 * tal como llegó, porque no está en ninguna otra parte; de una receta del banco basta su id y la
 * fecha de su último guardado, para saber si cambió después.
 */
export type AtcsimsOrigin =
  | { readonly kind: 'LINK' | 'FILE'; readonly scenario: Scenario }
  | { readonly kind: 'BANK'; readonly recipeId: string; readonly updatedAt: number | null };

export type ExerciseSource =
  | {
      readonly kind: 'GENERATED';
      readonly configuration: Configuration;
      readonly runway: string | null;
      /** Con la semilla que de verdad se usó: repetirla da el mismo tránsito. */
      readonly request: GeneratorRequest;
      readonly result: GeneratorResult;
    }
  | {
      readonly kind: 'ATCSIMS';
      readonly origin: AtcsimsOrigin;
      readonly name: string;
      readonly configuration: Configuration;
      readonly runway: string;
    }
  | { readonly kind: 'DEMO'; readonly count: number };

export interface ExerciseDefinition {
  readonly source: ExerciseSource;
  /** Hora UTC del comienzo, en minutos; null en la demostración, que no tiene hora. */
  readonly startTime: UtcMinutes | null;
  /** Semilla entera del motor. */
  readonly seed: number;
  /** Las que están desde el comienzo. */
  readonly aircraft: readonly AircraftSpec[];
  /** Las que entran a su hora. */
  readonly entries: readonly EnterEvent[];
  readonly plans: readonly PlanInput[];
  /** Vuelos ubicados y sin ubicar, con sus supuestos. Null en la demostración. */
  readonly traffic: ExerciseTraffic | null;
  /** Idioma de la fraseología del ejercicio (REQUISITOS.md §19.1). */
  readonly language: Language;
}

/**
 * La semilla del generador es texto («Misma semilla, mismo ejercicio»); la del motor, un entero.
 * Se deriva de la misma, así que repetir la semilla repite también el ruido de los sensores.
 */
export function engineSeed(text: string): number {
  return fnv1a32(`exercise:${text}`);
}

export function generatedDefinition(
  configuration: Configuration,
  runway: string | null,
  request: GeneratorRequest,
  result: GeneratorResult,
  traffic: ExerciseTraffic,
  language: Language,
): ExerciseDefinition {
  return {
    source: { kind: 'GENERATED', configuration, runway, request: { ...request, seed: result.seed }, result },
    startTime: request.startTime,
    seed: engineSeed(result.seed),
    aircraft: [],
    entries: entryEvents(traffic),
    plans: traffic.placed.map((p) => p.plan),
    traffic,
    language,
  };
}

/** Un ejercicio de ATCsimS: la configuración, la pista y la hora de comienzo son las suyas. */
export function atcsimsDefinition(origin: AtcsimsOrigin, scenario: Scenario, traffic: ExerciseTraffic, language: Language): ExerciseDefinition {
  // La semilla sale del ejercicio: repetirlo repite también el ruido de los sensores.
  const id = origin.kind === 'BANK' ? origin.recipeId : scenario.id;
  return {
    source: { kind: 'ATCSIMS', origin, name: scenario.name, configuration: scenario.configuration, runway: scenario.runwayInUse },
    startTime: scenario.startTime,
    seed: engineSeed(`atcsims:${id}`),
    aircraft: [],
    entries: entryEvents(traffic),
    plans: traffic.placed.map((p) => p.plan),
    traffic,
    language,
  };
}

export function demoDefinition(demo: DemoTraffic, count: number, language: Language): ExerciseDefinition {
  return {
    source: { kind: 'DEMO', count },
    startTime: null,
    seed: DEMO_SEED,
    aircraft: demo.aircraft,
    entries: [],
    plans: demo.plans,
    traffic: null,
    language,
  };
}

/** La hora del ejercicio: UTC si tiene hora de comienzo, transcurrida si no. */
export function exerciseClock(startTime: UtcMinutes | null, timeS: number): string {
  const total = Math.floor((startTime ?? 0) * 60 + timeS);
  const pad = (n: number) => String(n).padStart(2, '0');
  const seconds = ((total % 86_400) + 86_400) % 86_400;
  return `${pad(Math.floor(seconds / 3600))}:${pad(Math.floor((seconds % 3600) / 60))}:${pad(seconds % 60)}`;
}

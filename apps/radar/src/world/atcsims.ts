/**
 * Los ejercicios que arma el instructor en ATCsimS, en el radar (N-12): el enlace o el archivo
 * `.json` que reparte, y las recetas del banco `scenarios`.
 *
 * El formato del enlace y la receta son de `core` (ATCsimS N-18): aquí se leen con las mismas
 * funciones que usa ATCsimS, para que un enlace dé el mismo ejercicio en las dos aplicaciones. Lo
 * único propio es sacar el código del enlace pegado y pasar el `Scenario` al tránsito del motor.
 */

import {
  buildScenario,
  decodePayload,
  parsePayload,
  type BuildContext,
  type BuiltScenario,
  type DecodeResult,
  type Scenario,
  type ScenarioDraft,
} from '@brunosilva9/atcsims-core';

import type { NavBase } from '../navdata/types.js';
import type { RadarWorld } from './build.js';
import { fromScenario, placeFlights, type ExerciseTraffic } from './exercise.js';

/** Una receta del banco tal como está en Firestore: ATCsimS le agrega quién y cuándo la guardó. */
export interface BankRecipe extends ScenarioDraft {
  /** Epoch ms del último guardado en ATCsimS. */
  readonly updatedAt?: number;
  readonly updatedBy?: string | null;
}

/**
 * El código comprimido de un enlace de ATCsimS (`…#/exercise?e=<código>`). Se acepta también el
 * código solo, por si el instructor copió nada más esa parte.
 */
export function linkCode(text: string): string {
  const trimmed = text.trim();
  const match = /[?&]e=([^&\s#]+)/.exec(trimmed);
  return match?.[1] ?? trimmed;
}

/** Lee un enlace de ATCsimS pegado en la preparación. */
export function readLink(text: string): DecodeResult {
  return decodePayload(linkCode(text));
}

/** Lee el archivo `.json` que descarga ATCsimS (el del instructor o una entrega del alumno). */
export function readFile(json: string): DecodeResult {
  return parsePayload(json);
}

/** La base del radar en la forma que pide `buildScenario`, como `useBuildContext` de ATCsimS. */
export function buildContextOf(nav: NavBase): BuildContext {
  const procedures = new Map(nav.procedures.map((p) => [p.ident, p]));
  const types = new Map(nav.aircraftTypes.map((t) => [t.icao, t]));
  return {
    findProcedure: (ident) => procedures.get(ident),
    holdings: nav.holdings,
    performance: nav.performance,
    findAircraftType: (icao) => types.get(icao),
    categoryPerformance: nav.categoryPerformance,
  };
}

/**
 * Calcula una receta del banco con la base cargada, igual que ATCsimS al abrirla. La receta se
 * copia: el documento original no se toca.
 */
export function buildRecipe(nav: NavBase, recipe: BankRecipe): BuiltScenario {
  const { updatedAt: _updatedAt, updatedBy: _updatedBy, ...draft } = recipe;
  return buildScenario(draft, buildContextOf(nav));
}

/** El tránsito del motor para un ejercicio ya calculado: entra cada vuelo a su hora de ATCsimS. */
export function scenarioTraffic(nav: NavBase, world: RadarWorld, scenario: Scenario): ExerciseTraffic {
  return placeFlights(nav, world, fromScenario(scenario.flights), scenario.startTime);
}

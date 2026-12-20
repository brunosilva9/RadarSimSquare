/**
 * Parámetros de las redes de seguridad del ejercicio (N-13 punto 2): con qué mínima horizontal mide
 * el STCA y, cuando no es la de la base, por qué no.
 *
 * Las mínimas de aproximación que cargó el ATC son por pista, con SIVIGATS, LVP y salidas. Hoy se
 * llama con `options` en null y se mide con la separación radar provisional de `core`, declarándolo,
 * en lugar de aplicar una fila que no corresponde.
 *
 * Eso es una limitación del radar y no del dato: el escenario de ATCsimS trae `sivigats`,
 * `runwayInUse` y `weather.lvp`, y «con salidas» se deduce de sus vuelos (comprobado en Firestore el
 * 2026-12-20). Pasarlos hasta aquí es M-14; la elección de la fila ya está hecha en `stcaMinimum`.
 */

import type { SeparationMinimum } from '@brunosilva9/atcsims-core';
import { DEFAULT_SAFETY, type SafetyParams, type StcaParams } from '@atcsims-radar/rdp';

import type { ExerciseDefinition } from './definition.js';

/** Lo que una mínima de aproximación necesita saber del ejercicio. */
export interface ApproachOptions {
  readonly sivigats: boolean;
  readonly lvp: boolean;
  readonly withDepartures: boolean;
}

/** La pista en uso del ejercicio; la demostración no tiene. */
export function runwayOf(definition: ExerciseDefinition): string | null {
  const source = definition.source;
  return source.kind === 'DEMO' ? null : source.runway;
}

/**
 * La mínima horizontal del STCA. Con `options` en null —hoy, siempre— el ejercicio no puede decir
 * SIVIGATS, LVP ni salidas y se usa la separación radar.
 */
export function stcaMinimum(
  separation: readonly SeparationMinimum[],
  runway: string | null,
  options: ApproachOptions | null,
): Pick<StcaParams, 'horizontalNm' | 'source' | 'approachGap'> {
  const provisional = { horizontalNm: DEFAULT_SAFETY.stca.horizontalNm, source: 'PROVISIONAL_RADAR' } as const;
  if (options === null) return { ...provisional, approachGap: 'EXERCISE_OPTIONS' };
  if (runway === null) return { ...provisional, approachGap: 'NO_RUNWAY' };
  const ofRunway = separation.filter((m) => m.runway === runway);
  if (ofRunway.length === 0) return { ...provisional, approachGap: 'NO_RUNWAY' };
  const row = ofRunway.find(
    (m) => m.sivigats === options.sivigats && m.lvp === options.lvp && (m.withDepartures === null || m.withDepartures === options.withDepartures),
  );
  if (row === undefined) return { ...provisional, approachGap: 'NO_RUNWAY' };
  // Seis de las doce mínimas están en minutos: no son una distancia y el STCA no puede medir con ellas.
  if (row.unit !== 'NM') return { ...provisional, approachGap: 'IN_MINUTES' };
  return { horizontalNm: row.value, source: 'APPROACH', approachGap: null };
}

/** Los parámetros de fábrica del ejercicio, con la mínima que corresponde a su pista. */
export function exerciseSafety(
  separation: readonly SeparationMinimum[],
  runway: string | null,
  options: ApproachOptions | null = null,
): SafetyParams {
  return { ...DEFAULT_SAFETY, stca: { ...DEFAULT_SAFETY.stca, ...stcaMinimum(separation, runway, options) } };
}

/**
 * La mínima que eligió el instructor. Deja de ser la provisional o la de la base: la alerta dice
 * que la puso él, y ya no hay nada que declarar sobre la de aproximación.
 */
export function withHorizontalNm(params: SafetyParams, horizontalNm: number): SafetyParams {
  return { ...params, stca: { ...params.stca, horizontalNm, source: 'INSTRUCTOR', approachGap: null } };
}

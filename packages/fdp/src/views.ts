/**
 * Lo que la pantalla necesita del FDP, calculado a pedido y sin guardar: pistas sin plan, planes sin
 * pista y discrepancias entre lo autorizado y lo que el radar ve (CU-08, PLAN.md §4.7).
 */

import { verticalTrend, type ClearedLevel, type LevelAlertKind, type RdpState, type Track } from '@atcsims-radar/rdp';
import { DT_S, pressureAltitudeFt } from '@atcsims-radar/sim';
import type { FlightPlanRecord } from './plan.js';
import { CLEARANCE_GRACE_S, LEVEL_TOLERANCE_FT } from './provisional.js';
import type { FdpConfig, FdpState } from './state.js';

export interface CorrelationSummary {
  /** Pistas confirmadas o en memoria sin plan (EO-14). */
  readonly tracksWithoutPlan: readonly number[];
  /** Planes pendientes o activos sin pista. */
  readonly plansWithoutTrack: readonly string[];
}

export function correlationSummary(fdp: FdpState, rdp: RdpState): CorrelationSummary {
  const linked = new Set(fdp.plans.flatMap((p) => (p.trackId === null ? [] : [p.trackId])));
  return {
    tracksWithoutPlan: rdp.tracks.filter((t) => t.status !== 'TENTATIVE' && !linked.has(t.id)).map((t) => t.id),
    plansWithoutTrack: fdp.plans.filter((p) => p.trackId === null && (p.status === 'PENDING' || p.status === 'ACTIVE')).map((p) => p.id),
  };
}

/** El código que el radar ve no es el asignado: el piloto no cambió el código o puso otro (EO-04). */
export function codeMismatch(plan: FlightPlanRecord, track: Track): boolean {
  return track.code !== null && track.code !== plan.assignedCode;
}

/**
 * - `NOT_AT_LEVEL`: el modo C se quedó fuera del nivel autorizado, más allá de la tolerancia.
 * - `MOVING_AWAY`: el modo C se aleja del nivel autorizado, porque lo pasó o porque va al revés.
 *
 * Lo nombra `rdp`, que es donde están las redes de seguridad y quien lleva la alerta (N-13); la
 * comparación con la autorización, que es de este lado, se hace aquí.
 */
export type LevelDiscrepancy = LevelAlertKind;

/** La comparación del modo C con el nivel autorizado, con su diferencia en pies. */
export interface LevelCheck {
  readonly discrepancy: LevelDiscrepancy | null;
  /** Diferencia entre el modo C y el nivel autorizado, en ft; positiva por encima del nivel. */
  readonly diffFt: number;
}

/**
 * Compara el nivel autorizado con el reportado (EO-08). Null cuando no hay con qué comparar: sin
 * nivel autorizado, sin modo C, o dentro de los primeros segundos después de autorizar el nivel.
 * Mientras la aeronave va hacia el nivel hay diferencia pero no discrepancia.
 *
 * La tolerancia es la del ejercicio: la alerta de nivel la configura el instructor (N-13 punto 4).
 */
export function levelCheck(
  config: FdpConfig,
  plan: FlightPlanRecord,
  track: Track,
  step: number,
  toleranceFt: number = LEVEL_TOLERANCE_FT,
): LevelCheck | null {
  const cleared = plan.cleared;
  if (cleared.levelFt === null || track.modeCFt === null) return null;
  if (cleared.levelStep !== null && (step - cleared.levelStep) * DT_S < CLEARANCE_GRACE_S) return null;
  // El modo C es altitud de presión: una autorización en altitud se lleva a la misma escala.
  const target = cleared.reference === 'ALT' ? pressureAltitudeFt(cleared.levelFt, config.qnhHpa) : cleared.levelFt;
  const diffFt = track.modeCFt - target;
  if (Math.abs(diffFt) <= toleranceFt) return { discrepancy: null, diffFt };
  const trend = verticalTrend(track);
  if ((trend === 'CLIMB' && diffFt > 0) || (trend === 'DESCEND' && diffFt < 0)) return { discrepancy: 'MOVING_AWAY', diffFt };
  if (trend === 'CLIMB' || trend === 'DESCEND') return { discrepancy: null, diffFt };
  return { discrepancy: 'NOT_AT_LEVEL', diffFt };
}

/**
 * Lo que el FDP le da a las redes de seguridad: de cada plan correlacionado y no terminado, la
 * comparación de su nivel autorizado con el modo C de su pista (N-13). Ordenado por plan, como
 * `plans`. Un plan sin nada que comparar —sin nivel autorizado, sin modo C o recién autorizado— no
 * sale en la lista: para la alerta es como si no informara.
 */
export function clearedLevels(
  config: FdpConfig,
  state: FdpState,
  rdp: RdpState,
  step: number,
  toleranceFt: number = LEVEL_TOLERANCE_FT,
): ClearedLevel[] {
  const tracks = new Map(rdp.tracks.map((track) => [track.id, track]));
  const levels: ClearedLevel[] = [];
  for (const plan of state.plans) {
    if (plan.trackId === null || plan.status === 'FINISHED') continue;
    const track = tracks.get(plan.trackId);
    if (track === undefined) continue;
    const check = levelCheck(config, plan, track, step, toleranceFt);
    if (check === null) continue;
    levels.push({ trackId: track.id, planId: plan.id, discrepancy: check.discrepancy, diffFt: check.diffFt });
  }
  return levels;
}

/** Solo la discrepancia, para la etiqueta y el panel de la pista. */
export function levelDiscrepancy(
  config: FdpConfig,
  plan: FlightPlanRecord,
  track: Track,
  step: number,
  toleranceFt: number = LEVEL_TOLERANCE_FT,
): LevelDiscrepancy | null {
  return levelCheck(config, plan, track, step, toleranceFt)?.discrepancy ?? null;
}

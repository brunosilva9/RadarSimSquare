/**
 * Lo que la pantalla necesita del FDP, calculado a pedido y sin guardar: pistas sin plan, planes sin
 * pista y discrepancias entre lo autorizado y lo que el radar ve (CU-08, PLAN.md §4.7).
 */

import { verticalTrend, type RdpState, type Track } from '@atcsims-radar/rdp';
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
 */
export type LevelDiscrepancy = 'NOT_AT_LEVEL' | 'MOVING_AWAY';

/**
 * Discrepancia entre el nivel autorizado y el reportado (EO-08). Mientras la aeronave va hacia el
 * nivel no hay discrepancia; tampoco en los primeros segundos después de autorizarlo.
 */
export function levelDiscrepancy(config: FdpConfig, plan: FlightPlanRecord, track: Track, step: number): LevelDiscrepancy | null {
  const cleared = plan.cleared;
  if (cleared.levelFt === null || track.modeCFt === null) return null;
  if (cleared.levelStep !== null && (step - cleared.levelStep) * DT_S < CLEARANCE_GRACE_S) return null;
  // El modo C es altitud de presión: una autorización en altitud se lleva a la misma escala.
  const target = cleared.reference === 'ALT' ? pressureAltitudeFt(cleared.levelFt, config.qnhHpa) : cleared.levelFt;
  const diff = track.modeCFt - target;
  if (Math.abs(diff) <= LEVEL_TOLERANCE_FT) return null;
  const trend = verticalTrend(track);
  if ((trend === 'CLIMB' && diff > 0) || (trend === 'DESCEND' && diff < 0)) return 'MOVING_AWAY';
  if (trend === 'CLIMB' || trend === 'DESCEND') return null;
  return 'NOT_AT_LEVEL';
}

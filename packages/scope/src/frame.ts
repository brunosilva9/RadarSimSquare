/**
 * Lo que la pantalla del controlador recibe del motor en cada actualización: pistas y planes, ya
 * calculados por `rdp` y `fdp`.
 *
 * Es la frontera entre las tres verdades y la pantalla: aquí no entra nada de `sim`, porque el
 * controlador ve lo observado y lo autorizado, nunca el estado real (AGENTS.md). Se arma en el Web
 * Worker de la sesión y viaja por `postMessage`, así que es JSON plano. Las cuentas de velocidad
 * usan `Math`: el cuadro es presentación y no vuelve al motor.
 */

import {
  codeMismatch,
  correlationSummary,
  levelDiscrepancy,
  type FdpConfig,
  type FdpState,
  type FlightPlanRecord,
  type LevelDiscrepancy,
  type PlanStatus,
} from '@atcsims-radar/fdp';
import {
  duplicateCodes,
  trackSources,
  verticalTrend,
  type RdpConfig,
  type RdpState,
  type SafetyAlert,
  type SafetyParams,
  type SafetyState,
  type SensorKind,
  type VerticalTrend,
} from '@atcsims-radar/rdp';
import { DT_S, type LevelReference } from '@atcsims-radar/sim';
import type { ClearedHold } from './hold.js';

/**
 * Símbolo del blanco (REQUISITOS.md CU-04). La pista en memoria tiene el suyo: el controlador
 * tiene que ver que la posición ya no viene de un sensor.
 */
export type TargetSymbol = 'PSR' | 'SSR' | 'COMBINED' | 'COASTING';

export interface ScopePoint {
  readonly x: number;
  readonly y: number;
}

export interface ScopeTrack {
  readonly id: number;
  readonly symbol: TargetSymbol;
  /** Posición del último barrido, en NM del plano local. */
  readonly x: number;
  readonly y: number;
  /** Velocidad sobre el suelo medida por el tracker, componentes este y norte. */
  readonly vxKt: number;
  readonly vyKt: number;
  readonly groundSpeedKt: number;
  /** Barridos anteriores, el más viejo primero. */
  readonly history: readonly ScopePoint[];
  readonly code: string | null;
  /** Nivel reportado (modo C), en pies de altitud de presión. */
  readonly modeCFt: number | null;
  readonly trend: VerticalTrend | null;
  readonly flightId: string | null;
  readonly spi: boolean;
  /** Otra pista contesta con el mismo código (CU-03). */
  readonly duplicateCode: boolean;
  /**
   * Una alerta de pérdida de separación viva la involucra (N-13). Sale de `alerts`, para que la
   * etiqueta lo diga con una palabra y no solo con el parpadeo: el rótulo se lee aunque el
   * controlador esté mirando otra parte de la pantalla o no distinga colores.
   */
  readonly stca: boolean;
  readonly planId: string | null;
  /** El código observado no es el asignado en el plan (EO-04). */
  readonly codeMismatch: boolean;
  readonly levelDiscrepancy: LevelDiscrepancy | null;
}

/** Lo que el controlador puede consultar de un plan: datos del FDP, no del sensor. */
export interface ScopePlan {
  readonly id: string;
  readonly callsign: string;
  readonly icaoType: string;
  readonly wake: string | null;
  readonly adep: string;
  readonly ades: string;
  readonly route: readonly string[];
  readonly procedure: string | null;
  readonly status: PlanStatus;
  readonly assignedCode: string;
  readonly requestedLevelFt: number;
  readonly clearedLevelFt: number | null;
  readonly clearedReference: LevelReference;
  readonly clearedIasKt: number | null;
  /** Espera autorizada (N-21), con lo que dictó el controlador; null si no está en espera. */
  readonly clearedHold: ClearedHold | null;
  readonly trackId: number | null;
}

export interface ScopeSensor {
  readonly id: string;
  readonly kind: SensorKind;
  readonly modeS: boolean;
  readonly x: number;
  readonly y: number;
  readonly rangeNm: number;
  readonly enabled: boolean;
}

export interface ScopeFrame {
  readonly step: number;
  /** Segundos de simulación desde el comienzo del ejercicio. */
  readonly timeS: number;
  /** Confirmadas y en memoria, por identificador. Las tentativas todavía no se presentan. */
  readonly tracks: readonly ScopeTrack[];
  /** Por identificador del plan. */
  readonly plans: readonly ScopePlan[];
  readonly sensors: readonly ScopeSensor[];
  /** Pistas sin plan (EO-14). */
  readonly tracksWithoutPlan: readonly number[];
  /** Planes pendientes o activos sin pista. */
  readonly plansWithoutTrack: readonly string[];
  /** Alertas de las redes de seguridad: previstas, activas y resueltas hace poco (N-13). */
  readonly alerts: readonly SafetyAlert[];
  /** Con qué está vigilando el ejercicio: la pantalla lo declara junto a las alertas. */
  readonly safety: SafetyParams;
}

export interface FrameWorld {
  readonly rdp: RdpConfig;
  readonly fdp: FdpConfig;
  readonly safety: SafetyParams;
}

export interface FrameState {
  readonly rdp: RdpState;
  readonly fdp: FdpState;
  readonly safety: SafetyState;
}

function scopePlan(plan: FlightPlanRecord): ScopePlan {
  return {
    id: plan.id,
    callsign: plan.callsign,
    icaoType: plan.icaoType,
    wake: plan.wake,
    adep: plan.adep,
    ades: plan.ades,
    route: [...plan.route],
    procedure: plan.procedure,
    status: plan.status,
    assignedCode: plan.assignedCode,
    requestedLevelFt: plan.requestedLevelFt,
    clearedLevelFt: plan.cleared.levelFt,
    clearedReference: plan.cleared.reference,
    clearedIasKt: plan.cleared.iasKt,
    clearedHold:
      plan.cleared.lateral.mode === 'HOLD'
        ? { fix: plan.cleared.lateral.fix, inboundDeg: plan.cleared.lateral.inboundDeg, turn: plan.cleared.lateral.turn }
        : null,
    trackId: plan.trackId,
  };
}

/** `step` es el próximo paso a simular, como `SimState.step`: el estado describe el instante `step · DT_S`. */
export function buildFrame(world: FrameWorld, state: FrameState, step: number): ScopeFrame {
  const now = step * DT_S;
  const planByTrack = new Map<number, FlightPlanRecord>();
  for (const plan of state.fdp.plans) if (plan.trackId !== null) planByTrack.set(plan.trackId, plan);
  const duplicated = new Set(duplicateCodes(state.rdp.tracks).flatMap((d) => d.trackIds));
  // Pistas con una alerta de separación encendida: las resueltas siguen en la lista del panel unos
  // segundos, pero su etiqueta ya no tiene por qué decir nada.
  const inStca = new Set<number>();
  for (const alert of state.safety.alerts) {
    if (alert.kind === 'STCA' && alert.state !== 'RESOLVED') for (const id of alert.trackIds) inStca.add(id);
  }

  const tracks: ScopeTrack[] = [];
  for (const track of state.rdp.tracks) {
    if (track.status === 'TENTATIVE') continue;
    const sources = trackSources(track, world.rdp.index, now);
    const symbol: TargetSymbol =
      track.status === 'COASTING' ? 'COASTING' : sources.psr && sources.ssr ? 'COMBINED' : sources.psr ? 'PSR' : sources.ssr ? 'SSR' : 'COASTING';
    const plan = planByTrack.get(track.id) ?? null;
    tracks.push({
      id: track.id,
      symbol,
      x: track.x,
      y: track.y,
      vxKt: track.vxKt,
      vyKt: track.vyKt,
      groundSpeedKt: Math.hypot(track.vxKt, track.vyKt),
      history: track.history.map((p) => ({ x: p.x, y: p.y })),
      code: track.code,
      modeCFt: track.modeCFt,
      trend: verticalTrend(track),
      flightId: track.flightId,
      spi: track.spi,
      duplicateCode: duplicated.has(track.id),
      stca: inStca.has(track.id),
      planId: plan?.id ?? null,
      codeMismatch: plan !== null && codeMismatch(plan, track),
      // Con la tolerancia del ejercicio, no con la de fábrica: si el instructor la cambió, la
      // etiqueta tiene que resaltar lo mismo que alerta.
      levelDiscrepancy: plan === null ? null : levelDiscrepancy(world.fdp, plan, track, step, world.safety.level.toleranceFt),
    });
  }

  const summary = correlationSummary(state.fdp, state.rdp);
  const enabled = new Map(state.rdp.sensors.map((s) => [s.id, s.enabled]));
  return {
    step,
    timeS: now,
    tracks,
    plans: state.fdp.plans.map(scopePlan),
    sensors: world.rdp.sensors.map((s) => ({
      id: s.id,
      kind: s.kind,
      modeS: s.modeS,
      x: s.x,
      y: s.y,
      rangeNm: s.rangeNm,
      enabled: enabled.get(s.id) ?? false,
    })),
    tracksWithoutPlan: summary.tracksWithoutPlan.filter((id) => tracks.some((t) => t.id === id)),
    plansWithoutTrack: summary.plansWithoutTrack,
    // Copia: el motor sigue cambiando sus alertas y el cuadro ya está en la pantalla.
    alerts: state.safety.alerts.map((alert) => ({ ...alert })),
    safety: world.safety,
  };
}

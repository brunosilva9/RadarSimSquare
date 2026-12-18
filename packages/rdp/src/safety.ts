/**
 * Redes de seguridad de la vigilancia (N-13, CU-12): STCA y alerta de discrepancia de nivel.
 *
 * Trabajan sobre las pistas del sistema y nunca sobre la posición verdadera (REQUISITOS.md §12-A):
 * la alerta avisa de lo que el radar ve, que es lo que el controlador tiene delante. El nivel
 * autorizado tampoco se lee del FDP: llega como un dato de entrada, igual que el FDP alimenta a las
 * redes de seguridad de un sistema real (PLAN.md §4.6). Así `rdp` sigue sin conocer las otras dos
 * verdades.
 *
 * La geometría usa solo + − × ÷ y `Math.sqrt`, como el resto de `rdp` (skill `motor-determinista`):
 * ninguna función trascendente de `Math`, que puede dar un último bit distinto en cada navegador.
 */

import { MARGINAL_FACTOR, PROVISIONAL_RADAR, PROVISIONAL_VERTICAL_FT } from '@brunosilva9/atcsims-core';
import { compareEvents, compareText, DT_S, type EventKey } from '@atcsims-radar/sim';
import { trackPositionAt, verticalRateFpm, type Track } from './tracker.js';

// ── Parámetros del instructor ──────────────────────────────────────────────────────────────────

/** De dónde salió la mínima horizontal con que se mide el STCA. */
export type MinimumSource =
  /** La provisional de OACI que trae `core` mientras el ATC no entregue la de la dependencia. */
  | 'PROVISIONAL_RADAR'
  /** La de aproximación de la base, cargada por el ATC. */
  | 'APPROACH'
  /** La cambió el instructor para este ejercicio. */
  | 'INSTRUCTOR';

/** Por qué no se usó la mínima de aproximación de la base (N-13 punto 2). */
export type ApproachGap =
  /** El ejercicio todavía no sabe decir si hay SIVIGATS, LVP ni salidas. */
  | 'EXERCISE_OPTIONS'
  /** La fila que corresponde está en minutos: no es una distancia y no se puede medir con ella. */
  | 'IN_MINUTES'
  /** La base no tiene mínimas de la pista en uso. */
  | 'NO_RUNWAY';

export interface StcaParams {
  readonly enabled: boolean;
  /** Anticipación: una pérdida prevista más allá de esto no se avisa, en segundos. */
  readonly lookaheadS: number;
  /** Mínima horizontal, en NM. */
  readonly horizontalNm: number;
  /** Mínima vertical, en ft. */
  readonly verticalFt: number;
  readonly source: MinimumSource;
  /** Por qué no se midió con la de aproximación; null cuando sí se usó esa. */
  readonly approachGap: ApproachGap | null;
}

export interface LevelAlertParams {
  readonly enabled: boolean;
  /** Diferencia con el nivel autorizado desde la que hay discrepancia, en ft. */
  readonly toleranceFt: number;
  /** Segundos que la discrepancia tiene que sostenerse antes de que la alerta se encienda. */
  readonly activationS: number;
}

/** Lo que el instructor configura por ejercicio. Es entrada del motor: viaja en `SessionSetup`. */
export interface SafetyParams {
  readonly stca: StcaParams;
  readonly level: LevelAlertParams;
  /**
   * Histéresis del STCA: una alerta encendida se mantiene hasta que el par supera la mínima por
   * este factor, para que no parpadee en el límite. La alerta de nivel no lo necesita, porque
   * mientras la aeronave vuelve a su nivel el FDP ya no informa discrepancia.
   */
  readonly clearFactor: number;
  /** Segundos que una alerta encendida se sostiene antes de poder resolverse. */
  readonly holdS: number;
}

/**
 * ⚠ VALORES PROVISIONALES ⚠
 *
 * Los umbrales son los de `@brunosilva9/atcsims-core` (OACI Doc 4444, pendiente P-03 con el ATC): 5
 * NM de separación radar dentro del TMA y 1000 ft de separación vertical. La anticipación, la
 * histéresis y el tiempo que la alerta se sostiene no los dio nadie todavía: son órdenes de
 * magnitud de un STCA de área terminal para que la red funcione mientras el ATC los valida (N-13).
 * El ejercicio arranca sin poder usar las mínimas de aproximación de la base y la alerta lo declara.
 */
export const DEFAULT_SAFETY: SafetyParams = {
  stca: {
    enabled: true,
    lookaheadS: 120,
    horizontalNm: PROVISIONAL_RADAR.value,
    verticalFt: PROVISIONAL_VERTICAL_FT,
    source: 'PROVISIONAL_RADAR',
    approachGap: 'EXERCISE_OPTIONS',
  },
  // La misma tolerancia de PANS-ATM que usa el FDP (`LEVEL_TOLERANCE_FT`); `rdp` no puede importar
  // `fdp`, así que una prueba comprueba que los dos valores siguen siendo el mismo.
  level: { enabled: true, toleranceFt: 300, activationS: 20 },
  clearFactor: MARGINAL_FACTOR,
  holdS: 10,
};

/** Segundos que una alerta resuelta sigue en la lista antes de salir de ella. */
export const RESOLVED_KEEP_S = 60;

/**
 * Cada cuántos pasos se miran las pistas. Las pistas solo cambian cuando pasa una antena, cada 4 o
 * 5 segundos: mirarlas cuatro veces por segundo no adelantaría ninguna alerta y cuesta, porque el
 * STCA compara todos los pares (RNF-02). El paso es absoluto, así que todos los puestos miran en los
 * mismos pasos y un rehecho vuelve a mirar en esos.
 */
export const SAFETY_PERIOD_STEPS = Math.round(1 / DT_S);

/** Si en este paso toca mirar: la sesión lo consulta para no preparar la entrada en vano. */
export function safetyDue(step: number): boolean {
  return step % SAFETY_PERIOD_STEPS === 0;
}

/** Nada que mirar: lo que recibe `stepSafety` en los pasos que no son de barrido. */
export const NO_SAFETY_INPUT: SafetyInput = { tracks: [], cleared: [] };

// ── Alertas ────────────────────────────────────────────────────────────────────────────────────

/**
 * - `PREDICTED`: la pérdida todavía no ocurre, pero ocurre dentro de la anticipación.
 * - `ACTIVE`: está ocurriendo.
 * - `RESOLVED`: dejó de ocurrir. Sigue a la vista un rato y queda en los avisos para el debriefing.
 */
export type AlertState = 'PREDICTED' | 'ACTIVE' | 'RESOLVED';

/** Con qué mínima se midió la alerta, para que la pantalla lo pueda decir (N-13 punto 2). */
export interface AlertMinimum {
  readonly horizontalNm: number;
  readonly verticalFt: number;
  readonly source: MinimumSource;
  readonly approachGap: ApproachGap | null;
}

export interface StcaAlert {
  readonly kind: 'STCA';
  /** `stca:12+15`: las dos pistas, la menor primero. Estable mientras la alerta vive. */
  readonly id: string;
  readonly trackIds: readonly [number, number];
  state: AlertState;
  /** Paso en que se encendió. */
  readonly sinceStep: number;
  /** Paso en que la pérdida empezó a ocurrir; null mientras es prevista. */
  activeStep: number | null;
  resolvedStep: number | null;
  /** Segundos hasta la pérdida prevista; 0 cuando ya está perdida. */
  inS: number;
  /** Separación horizontal mínima mientras dura la pérdida, en NM. */
  minSepNm: number;
  /** Separación vertical al comienzo de la pérdida, en ft; null si a alguna le falta el modo C. */
  verticalFt: number | null;
  readonly minimum: AlertMinimum;
}

/**
 * Discrepancia entre el nivel autorizado y el reportado. La clasifica el FDP, que es quien conoce
 * la autorización (`levelDiscrepancy`); aquí solo se nombra, para que la alerta la pueda llevar.
 */
export type LevelAlertKind = 'NOT_AT_LEVEL' | 'MOVING_AWAY';

export interface LevelAlert {
  readonly kind: 'LEVEL';
  /** `level:AC03`: el plan, que es de quien es la autorización. */
  readonly id: string;
  readonly planId: string;
  trackId: number;
  /** Nunca `PREDICTED`: hasta que cumple el tiempo de activación, la discrepancia no es alerta. */
  state: AlertState;
  discrepancy: LevelAlertKind;
  /** Diferencia entre el modo C y el nivel autorizado, en ft; positiva por encima del nivel. */
  diffFt: number;
  readonly sinceStep: number;
  resolvedStep: number | null;
  readonly toleranceFt: number;
}

export type SafetyAlert = StcaAlert | LevelAlert;

/** Una discrepancia vista que todavía no cumple el tiempo de activación. */
export interface PendingLevel {
  readonly id: string;
  readonly sinceStep: number;
}

export interface SafetyState {
  /** Vivas y resueltas hace poco, ordenadas por identificador. */
  alerts: SafetyAlert[];
  pending: PendingLevel[];
  /** Pares de pistas que el instructor dejó fuera del STCA, ordenados: `12+15`. */
  excluded: string[];
}

export function createSafetyState(): SafetyState {
  return { alerts: [], pending: [], excluded: [] };
}

/**
 * Lo que el FDP le da a la alerta de nivel de una pista correlacionada, ya comparado con la
 * autorización: `rdp` no sabe de autorizaciones.
 */
export interface ClearedLevel {
  readonly trackId: number;
  readonly planId: string;
  /** Qué dice la comparación ahora mismo; null si no hay discrepancia. */
  readonly discrepancy: LevelAlertKind | null;
  /** Diferencia entre el modo C y el nivel autorizado, en ft; positiva por encima del nivel. */
  readonly diffFt: number;
}

export interface SafetyInput {
  /** Las pistas que se presentan (confirmadas y en memoria), ordenadas por identificador. */
  readonly tracks: readonly Track[];
  /** Una por plan correlacionado, ordenada por identificador del plan. */
  readonly cleared: readonly ClearedLevel[];
}

export type SafetyNoticeKind = 'STCA_PREDICTED' | 'STCA_ACTIVE' | 'STCA_RESOLVED' | 'LEVEL_ALERT' | 'LEVEL_RESOLVED';

export interface SafetyNotice {
  readonly step: number;
  readonly kind: SafetyNoticeKind;
  /** El identificador de la alerta. */
  readonly subject: string;
}

/**
 * El instructor saca un par de pistas del STCA, o lo vuelve a vigilar: dos aeronaves en formación
 * vuelan juntas a propósito y su alerta sería ruido (N-13 punto 5).
 *
 * Es un evento y no un parámetro del ejercicio porque los identificadores de pista los asigna el
 * tracker durante la corrida: antes de correr no existen.
 */
export interface SafetyExcludeEvent extends EventKey {
  readonly kind: 'SAFETY_EXCLUDE';
  readonly trackIds: readonly [number, number];
  readonly excluded: boolean;
}

export type SafetyEvent = SafetyExcludeEvent;

// ── Geometría ──────────────────────────────────────────────────────────────────────────────────

/** Ventana de tiempo, en segundos desde ahora, dentro de la anticipación. */
interface Window {
  readonly from: number;
  readonly to: number;
}

/** Una pista extrapolada al instante en que se la mira: lo único que la geometría necesita. */
export interface Motion {
  /** En NM del plano local. */
  readonly x: number;
  readonly y: number;
  /** En NM por segundo, como la extrapolación de `trackPositionAt`. */
  readonly vx: number;
  readonly vy: number;
  /** Modo C en ft; null si la pista no lo da. */
  readonly zFt: number | null;
  /** Régimen del modo C en ft por segundo; 0 si todavía no se puede medir. */
  readonly vzFtS: number;
}

export function motionOf(track: Track, now: number): Motion {
  const point = trackPositionAt(track, now);
  return {
    x: point.x,
    y: point.y,
    vx: track.vxKt / 3600,
    vy: track.vyKt / 3600,
    zFt: track.modeCFt,
    vzFtS: (verticalRateFpm(track) ?? 0) / 60,
  };
}

/** Lo que el STCA ve de un par de pistas. */
export interface PairProbe {
  /** Segundos hasta la pérdida de separación; 0 si ya está perdida. */
  readonly inS: number;
  /** Separación horizontal mínima mientras dura la pérdida, en NM. */
  readonly minSepNm: number;
  /** Separación vertical al comienzo de la pérdida, en ft; null si falta un modo C. */
  readonly verticalFt: number | null;
}

/**
 * Pérdida de separación del par, ahora o dentro de la anticipación, por extrapolación en línea
 * recta de la velocidad sobre el suelo y del régimen del modo C de cada pista. Null si no la hay:
 * las dos mínimas, la horizontal y la vertical, tienen que perderse a la vez.
 *
 * Una pista sin modo C (la que solo ve el primario) no permite medir la separación vertical: la
 * condición vertical no se aplica y la alerta lo declara, en lugar de suponer un nivel que nadie
 * informó (AGENTS.md, el motor no inventa datos).
 */
export function probeMotion(one: Motion, other: Motion, lookaheadS: number, horizontalNm: number, verticalFt: number): PairProbe | null {
  const dx = other.x - one.x;
  const dy = other.y - one.y;
  const dvx = other.vx - one.vx;
  const dvy = other.vy - one.vy;
  const horizontal = closerThan(dx, dy, dvx, dvy, horizontalNm, lookaheadS);
  if (horizontal === null) return null;

  const known = one.zFt !== null && other.zFt !== null;
  const dz = known ? (other.zFt as number) - (one.zFt as number) : 0;
  const dvz = other.vzFtS - one.vzFtS;
  const vertical = known ? apart(dz, dvz, verticalFt, lookaheadS) : { from: 0, to: lookaheadS };
  if (vertical === null) return null;

  const from = Math.max(horizontal.from, vertical.from);
  const to = Math.min(horizontal.to, vertical.to);
  if (from > to) return null;

  const a2 = dvx * dvx + dvy * dvy;
  const a1 = 2 * (dx * dvx + dy * dvy);
  // Instante de máxima aproximación, dentro de la ventana de la pérdida.
  const closest = a2 === 0 ? from : clamp(-a1 / (2 * a2), from, to);
  const cx = dx + dvx * closest;
  const cy = dy + dvy * closest;
  return {
    inS: from,
    minSepNm: Math.sqrt(cx * cx + cy * cy),
    verticalFt: known ? Math.abs(dz + dvz * from) : null,
  };
}

/** Lo mismo, a partir de las dos pistas y del instante en que se las mira. */
export function probePair(a: Track, b: Track, now: number, lookaheadS: number, horizontalNm: number, verticalFt: number): PairProbe | null {
  return probeMotion(motionOf(a, now), motionOf(b, now), lookaheadS, horizontalNm, verticalFt);
}

/**
 * Cuándo la distancia horizontal es menor que `limit`: raíces de |d + v·t|² = limit², acotadas a
 * los segundos de anticipación. Null si nunca lo es.
 */
function closerThan(dx: number, dy: number, dvx: number, dvy: number, limit: number, lookaheadS: number): Window | null {
  // Descarte barato antes de la cuadrática: si en un eje no alcanzan a juntarse hasta la mínima, no
  // hay pérdida posible. Con 30 pistas son 435 pares, y la mayoría se descarta aquí (RNF-02).
  if (Math.abs(dx) - Math.abs(dvx) * lookaheadS > limit) return null;
  if (Math.abs(dy) - Math.abs(dvy) * lookaheadS > limit) return null;
  const a2 = dvx * dvx + dvy * dvy;
  const a1 = 2 * (dx * dvx + dy * dvy);
  const a0 = dx * dx + dy * dy - limit * limit;
  if (a2 === 0) return a0 < 0 ? { from: 0, to: lookaheadS } : null;
  const disc = a1 * a1 - 4 * a2 * a0;
  // Tangente (disc = 0) es rozar la mínima sin perderla: no es alerta.
  if (disc <= 0) return null;
  const root = Math.sqrt(disc);
  return intersect((-a1 - root) / (2 * a2), (-a1 + root) / (2 * a2), lookaheadS);
}

/** Cuándo |dz + dvz·t| es menor que `limit`. Null si nunca lo es. */
function apart(dz: number, dvz: number, limit: number, lookaheadS: number): Window | null {
  if (dvz === 0) return Math.abs(dz) < limit ? { from: 0, to: lookaheadS } : null;
  return intersect((limit - dz) / dvz, (-limit - dz) / dvz, lookaheadS);
}

/** La ventana entre dos instantes, en cualquier orden, acotada a [0, anticipación]. */
function intersect(one: number, other: number, lookaheadS: number): Window | null {
  const from = Math.max(0, Math.min(one, other));
  const to = Math.min(lookaheadS, Math.max(one, other));
  return from > to ? null : { from, to };
}

function clamp(value: number, low: number, high: number): number {
  return value < low ? low : value > high ? high : value;
}

/** `12+15`: el par de pistas, la menor primero. */
export function pairKey(one: number, other: number): string {
  return one < other ? `${one}+${other}` : `${other}+${one}`;
}

// ── Paso ───────────────────────────────────────────────────────────────────────────────────────

/**
 * Las redes de seguridad del paso `step`, después de `rdp` y de `fdp`: enciende, actualiza y
 * resuelve las alertas del paso. Cada encendido y cada resolución sale por `notices`; ninguna se
 * guarda en el registro de la corrida, porque al repetirla se vuelven a producir solas.
 */
export function stepSafety(
  params: SafetyParams,
  state: SafetyState,
  input: SafetyInput,
  step: number,
  events: readonly SafetyEvent[] = [],
  notices: SafetyNotice[] | null = null,
): void {
  const ordered = events.length > 1 ? [...events].sort(compareEvents) : events;
  for (const event of ordered) {
    if (event.step !== step) throw new Error(`Evento del paso ${event.step} aplicado en el paso ${step}.`);
    exclude(state, event);
  }
  if (!safetyDue(step)) return;
  // El estado al final del paso `step` describe el instante siguiente, como el envejecimiento de
  // las pistas y el cuadro de la pantalla.
  const now = (step + 1) * DT_S;
  stepStca(params, state, input.tracks, now, step, notices);
  stepLevel(params, state, input.cleared, step, notices);
  state.alerts = state.alerts.filter((alert) => alert.resolvedStep === null || (step - alert.resolvedStep) * DT_S < RESOLVED_KEEP_S);
  state.alerts.sort((one, other) => compareText(one.kind, other.kind) || compareText(one.id, other.id));
}

function exclude(state: SafetyState, event: SafetyExcludeEvent): void {
  const key = pairKey(event.trackIds[0], event.trackIds[1]);
  const kept = state.excluded.filter((pair) => pair !== key);
  if (event.excluded) kept.push(key);
  kept.sort(compareText);
  state.excluded = kept;
  // Una alerta del par excluido se resuelve en el paso siguiente, con el resto.
}

function stepStca(
  params: SafetyParams,
  state: SafetyState,
  tracks: readonly Track[],
  now: number,
  step: number,
  notices: SafetyNotice[] | null,
): void {
  const live = new Map<string, StcaAlert>();
  for (const alert of state.alerts) {
    if (alert.kind === 'STCA' && alert.state !== 'RESOLVED') live.set(alert.id, alert);
  }
  const probes = new Map<string, PairProbe>();
  if (params.stca.enabled) {
    // Cada pista se extrapola una vez, no una por cada par.
    const motions = tracks.map((track) => motionOf(track, now));
    for (let i = 0; i < tracks.length; i++) {
      for (let j = i + 1; j < tracks.length; j++) {
        const one = tracks[i] as Track;
        const other = tracks[j] as Track;
        const key = pairKey(one.id, other.id);
        if (state.excluded.includes(key)) continue;
        // La mínima relajada solo sostiene lo que ya está encendido: encender pide la mínima entera.
        const factor = live.has(`stca:${key}`) ? params.clearFactor : 1;
        const probe = probeMotion(
          motions[i] as Motion,
          motions[j] as Motion,
          params.stca.lookaheadS,
          params.stca.horizontalNm * factor,
          params.stca.verticalFt * factor,
        );
        if (probe !== null) probes.set(key, probe);
      }
    }
  }

  for (const [id, alert] of live) {
    const probe = probes.get(id.slice('stca:'.length));
    if (probe === undefined) {
      if ((step - alert.sinceStep) * DT_S < params.holdS) continue;
      alert.state = 'RESOLVED';
      alert.resolvedStep = step;
      notices?.push({ step, kind: 'STCA_RESOLVED', subject: id });
      continue;
    }
    alert.inS = probe.inS;
    alert.minSepNm = probe.minSepNm;
    alert.verticalFt = probe.verticalFt;
    if (alert.state === 'PREDICTED' && probe.inS === 0) {
      alert.state = 'ACTIVE';
      alert.activeStep = step;
      notices?.push({ step, kind: 'STCA_ACTIVE', subject: id });
    }
  }

  const fresh = [...probes.keys()].filter((key) => !live.has(`stca:${key}`)).sort(compareText);
  for (const key of fresh) {
    const probe = probes.get(key) as PairProbe;
    const id = `stca:${key}`;
    // Si el par vuelve a perder la separación, su alerta resuelta deja el lugar a la nueva: en los
    // avisos quedan las dos.
    state.alerts = state.alerts.filter((alert) => alert.id !== id);
    const [one, other] = key.split('+');
    const active = probe.inS === 0;
    state.alerts.push({
      kind: 'STCA',
      id,
      trackIds: [Number(one), Number(other)],
      state: active ? 'ACTIVE' : 'PREDICTED',
      sinceStep: step,
      activeStep: active ? step : null,
      resolvedStep: null,
      inS: probe.inS,
      minSepNm: probe.minSepNm,
      verticalFt: probe.verticalFt,
      minimum: {
        horizontalNm: params.stca.horizontalNm,
        verticalFt: params.stca.verticalFt,
        source: params.stca.source,
        approachGap: params.stca.approachGap,
      },
    });
    notices?.push({ step, kind: active ? 'STCA_ACTIVE' : 'STCA_PREDICTED', subject: id });
  }
}

function stepLevel(
  params: SafetyParams,
  state: SafetyState,
  cleared: readonly ClearedLevel[],
  step: number,
  notices: SafetyNotice[] | null,
): void {
  const live = new Map<string, LevelAlert>();
  for (const alert of state.alerts) {
    if (alert.kind === 'LEVEL' && alert.state !== 'RESOLVED') live.set(alert.id, alert);
  }
  const seen = new Set<string>();
  if (params.level.enabled) {
    for (const entry of cleared) {
      const id = `level:${entry.planId}`;
      seen.add(id);
      const alert = live.get(id);
      if (entry.discrepancy !== null) {
        if (alert !== undefined) {
          alert.discrepancy = entry.discrepancy;
          alert.diffFt = entry.diffFt;
          alert.trackId = entry.trackId;
          continue;
        }
        const waiting = state.pending.find((p) => p.id === id);
        if (waiting === undefined) {
          state.pending.push({ id, sinceStep: step });
          state.pending.sort((one, other) => compareText(one.id, other.id));
          continue;
        }
        if ((step - waiting.sinceStep) * DT_S < params.level.activationS) continue;
        state.pending = state.pending.filter((p) => p.id !== id);
        state.alerts = state.alerts.filter((a) => a.id !== id);
        state.alerts.push({
          kind: 'LEVEL',
          id,
          planId: entry.planId,
          trackId: entry.trackId,
          state: 'ACTIVE',
          discrepancy: entry.discrepancy,
          diffFt: entry.diffFt,
          sinceStep: step,
          resolvedStep: null,
          toleranceFt: params.level.toleranceFt,
        });
        notices?.push({ step, kind: 'LEVEL_ALERT', subject: id });
        continue;
      }
      state.pending = state.pending.filter((p) => p.id !== id);
      if (alert !== undefined) resolveLevel(alert, params, step, notices);
    }
  }
  // Un plan que ya no está correlacionado, o que terminó, deja de informar: su alerta se resuelve.
  state.pending = state.pending.filter((p) => seen.has(p.id));
  for (const [id, alert] of live) {
    if (!seen.has(id)) resolveLevel(alert, params, step, notices);
  }
}

function resolveLevel(alert: LevelAlert, params: SafetyParams, step: number, notices: SafetyNotice[] | null): void {
  if ((step - alert.sinceStep) * DT_S < params.holdS) return;
  alert.state = 'RESOLVED';
  alert.resolvedStep = step;
  notices?.push({ step, kind: 'LEVEL_RESOLVED', subject: alert.id });
}

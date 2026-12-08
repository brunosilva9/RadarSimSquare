/**
 * Estado y paso del FDP (PLAN.md §4.2, paso 6): eventos de planes, autorizaciones y correlación con
 * las pistas de `rdp`.
 *
 * La correlación automática usa solo lo que el radar ve: el FlightID de modo S o un código de modo
 * A que tenga una sola pista y un solo plan. Un código duplicado no se correlaciona solo (CU-08).
 */

import type { RdpState, Track } from '@atcsims-radar/rdp';
import { compareEvents, compareText, type EventKey, type InstructionEvent } from '@atcsims-radar/sim';
import {
  createPlan,
  freeCode,
  recordInstruction,
  type FlightPlanRecord,
  type PlanChanges,
  type PlanInput,
  type PlanStatus,
  type SsrBlock,
} from './plan.js';

export interface FdpConfig {
  /** QNH del ejercicio: convierte una autorización en altitud a altitud de presión. */
  readonly qnhHpa: number;
  readonly ssrBlocks: readonly SsrBlock[];
}

export interface FdpState {
  /** Ordenados por identificador. */
  plans: FlightPlanRecord[];
}

/** Crea los planes del comienzo del ejercicio. Sin código libre para un plan, el ejercicio no arranca. */
export function createFdpState(config: FdpConfig, inputs: readonly PlanInput[]): FdpState {
  const state: FdpState = { plans: [] };
  const sorted = [...inputs].sort((a, b) => compareText(a.id, b.id));
  // Primero los que traen código, para que la asignación automática no les quite el suyo.
  for (const input of sorted.filter((i) => i.assignedCode !== null)) addPlan(state, input, input.assignedCode as string, 0, 'plan');
  for (const input of sorted.filter((i) => i.assignedCode === null)) {
    const code = freeCode(config.ssrBlocks, usedCodes(state));
    if (code === null) throw new Error(`No queda código SSR libre para el plan ${input.id}.`);
    addPlan(state, input, code, 0, 'plan');
  }
  return state;
}

export interface PlanCreateEvent extends EventKey {
  readonly kind: 'PLAN_CREATE';
  readonly plan: PlanInput;
}

export interface PlanUpdateEvent extends EventKey {
  readonly kind: 'PLAN_UPDATE';
  readonly planId: string;
  readonly changes: PlanChanges;
}

export interface PlanDeleteEvent extends EventKey {
  readonly kind: 'PLAN_DELETE';
  readonly planId: string;
}

/** Transferido o finalizado (CU-07); también la vuelta a activo. */
export interface PlanStatusEvent extends EventKey {
  readonly kind: 'PLAN_STATUS';
  readonly planId: string;
  readonly status: PlanStatus;
}

export interface CorrelateEvent extends EventKey {
  readonly kind: 'CORRELATE';
  readonly planId: string;
  readonly trackId: number;
}

export interface DecorrelateEvent extends EventKey {
  readonly kind: 'DECORRELATE';
  readonly planId: string;
}

export type FdpEvent = PlanCreateEvent | PlanUpdateEvent | PlanDeleteEvent | PlanStatusEvent | CorrelateEvent | DecorrelateEvent;

export type FdpNoticeKind = 'UNKNOWN_PLAN' | 'DUPLICATE_PLAN' | 'NO_FREE_CODE' | 'UNKNOWN_TRACK' | 'TRACK_TAKEN' | 'TRACK_LOST';

export interface FdpNotice {
  readonly step: number;
  readonly kind: FdpNoticeKind;
  /** El plan del aviso. */
  readonly subject: string;
}

/**
 * FDP del paso `step`, después de `rdp`. Recibe sus eventos y las instrucciones del controlador, que
 * se registran como autorizaciones en el plan de la aeronave en el paso en que se dan.
 */
export function stepFdp(
  config: FdpConfig,
  state: FdpState,
  rdp: RdpState,
  step: number,
  events: readonly (FdpEvent | InstructionEvent)[],
  notices: FdpNotice[] | null = null,
): void {
  const ordered = events.length > 1 ? [...events].sort(compareEvents) : events;
  for (const event of ordered) {
    if (event.step !== step) throw new Error(`Evento del paso ${event.step} aplicado en el paso ${step}.`);
    const problem = applyEvent(config, state, rdp, event);
    if (problem !== null) notices?.push({ step, kind: problem, subject: event.kind === 'PLAN_CREATE' ? event.plan.id : planIdOf(event) });
  }
  releaseLostTracks(state, rdp, step, notices);
  correlate(state, rdp, step);
}

export function findPlan(state: FdpState, id: string): FlightPlanRecord | undefined {
  return state.plans.find((p) => p.id === id);
}

/** Plan correlacionado con la pista, si lo hay. */
export function planOfTrack(state: FdpState, trackId: number): FlightPlanRecord | undefined {
  return state.plans.find((p) => p.trackId === trackId);
}

function applyEvent(config: FdpConfig, state: FdpState, rdp: RdpState, event: FdpEvent | InstructionEvent): FdpNoticeKind | null {
  const { step, author } = event;
  if (event.kind === 'PLAN_CREATE') {
    if (findPlan(state, event.plan.id) !== undefined) return 'DUPLICATE_PLAN';
    const code = event.plan.assignedCode ?? freeCode(config.ssrBlocks, usedCodes(state));
    if (code === null) return 'NO_FREE_CODE';
    addPlan(state, event.plan, code, step, author);
    return null;
  }
  const plan = findPlan(state, planIdOf(event));
  if (event.kind === 'INSTRUCTION') {
    // Una instrucción a una aeronave sin plan (EO-14) no tiene dónde quedar en el FDP.
    if (plan !== undefined && plan.status !== 'FINISHED') {
      recordInstruction(plan, step, author, event.instructionId, event.instruction);
    }
    return null;
  }
  if (plan === undefined) return 'UNKNOWN_PLAN';
  switch (event.kind) {
    case 'PLAN_UPDATE': {
      const fields = Object.keys(event.changes).sort();
      Object.assign(plan, event.changes);
      if (event.changes.route !== undefined) plan.route = [...event.changes.route];
      plan.history.push({ step, kind: 'UPDATED', author, fields });
      return null;
    }
    case 'PLAN_DELETE':
      state.plans = state.plans.filter((p) => p !== plan);
      return null;
    case 'PLAN_STATUS':
      plan.status = event.status;
      plan.history.push({ step, kind: 'STATUS', author, status: event.status });
      if (event.status === 'FINISHED' && plan.trackId !== null) unlink(plan, step, author);
      return null;
    case 'CORRELATE': {
      if (!rdp.tracks.some((t) => t.id === event.trackId)) return 'UNKNOWN_TRACK';
      const holder = planOfTrack(state, event.trackId);
      if (holder !== undefined && holder !== plan) return 'TRACK_TAKEN';
      if (plan.trackId !== null && plan.trackId !== event.trackId) unlink(plan, step, author);
      link(plan, event.trackId, step, author, true);
      plan.autoCorrelate = true;
      return null;
    }
    case 'DECORRELATE':
      unlink(plan, step, author);
      // Si no, la correlación automática la volvería a hacer en el mismo paso.
      plan.autoCorrelate = false;
      return null;
  }
}

function planIdOf(event: Exclude<FdpEvent, { kind: 'PLAN_CREATE' }> | InstructionEvent): string {
  return event.kind === 'INSTRUCTION' ? event.aircraftId : event.planId;
}

function addPlan(state: FdpState, input: PlanInput, code: string, step: number, author: string): void {
  state.plans.push(createPlan(input, code, step, author));
  state.plans.sort((a, b) => compareText(a.id, b.id));
}

/** Códigos ya asignados a un plan que no terminó. */
function usedCodes(state: FdpState): Set<string> {
  return new Set(state.plans.filter((p) => p.status !== 'FINISHED').map((p) => p.assignedCode));
}

function link(plan: FlightPlanRecord, trackId: number, step: number, author: string, manual: boolean): void {
  plan.trackId = trackId;
  plan.history.push({ step, kind: 'CORRELATED', author, trackId, manual });
  if (plan.status === 'PENDING') {
    plan.status = 'ACTIVE';
    plan.history.push({ step, kind: 'STATUS', author, status: 'ACTIVE' });
  }
}

function unlink(plan: FlightPlanRecord, step: number, author: string): void {
  plan.history.push({ step, kind: 'DECORRELATED', author, trackId: plan.trackId });
  plan.trackId = null;
}

/** Un plan cuya pista se dio de baja queda sin correlación; el plan sigue activo. */
function releaseLostTracks(state: FdpState, rdp: RdpState, step: number, notices: FdpNotice[] | null): void {
  const alive = new Set(rdp.tracks.map((t) => t.id));
  for (const plan of state.plans) {
    if (plan.trackId === null || alive.has(plan.trackId)) continue;
    unlink(plan, step, 'rdp');
    notices?.push({ step, kind: 'TRACK_LOST', subject: plan.id });
  }
}

function correlate(state: FdpState, rdp: RdpState, step: number): void {
  const tracks = rdp.tracks.filter((t) => t.status !== 'TENTATIVE');
  const taken = new Set(state.plans.flatMap((p) => (p.trackId === null ? [] : [p.trackId])));
  const candidates = state.plans.filter((p) => p.trackId === null && p.autoCorrelate && (p.status === 'PENDING' || p.status === 'ACTIVE'));
  const tracksByCode = countBy(tracks, (t) => t.code);
  const plansByCode = countBy(
    state.plans.filter((p) => p.status !== 'FINISHED'),
    (p) => p.assignedCode,
  );
  for (const plan of candidates) {
    const free = tracks.filter((t) => !taken.has(t.id));
    const callsign = normalize(plan.callsign);
    const byFlightId = free.filter((t) => t.flightId !== null && normalize(t.flightId) === callsign);
    let track: Track | null = byFlightId.length === 1 ? (byFlightId[0] as Track) : null;
    if (track === null && tracksByCode.get(plan.assignedCode) === 1 && plansByCode.get(plan.assignedCode) === 1) {
      const byCode = free.find((t) => t.code === plan.assignedCode);
      // Otro FlightID es otra aeronave, aunque tenga el código de este plan.
      if (byCode !== undefined && (byCode.flightId === null || normalize(byCode.flightId) === callsign)) track = byCode;
    }
    if (track === null) continue;
    link(plan, track.id, step, 'fdp', false);
    taken.add(track.id);
  }
}

function countBy<T>(items: readonly T[], key: (item: T) => string | null): Map<string, number> {
  const counts = new Map<string, number>();
  for (const item of items) {
    const k = key(item);
    if (k !== null) counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  return counts;
}

/** El FlightID de modo S llega en mayúsculas y sin espacios de relleno. */
function normalize(callsign: string): string {
  return callsign.trim().toUpperCase();
}

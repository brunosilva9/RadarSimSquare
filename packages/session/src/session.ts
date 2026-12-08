/**
 * Sesión: avanzar pasos, aplicar eventos en su paso, *snapshots* y rehecho, sobre `sim` y `rdp`.
 *
 * Cada puesto corre su copia del motor. Un evento lleva el paso en que se aplica; si llega cuando
 * ese paso ya se simuló, el puesto vuelve al último estado guardado anterior y rehace hasta el
 * presente (PLAN.md §5.3). El resultado es el mismo que si hubiera llegado a tiempo: es lo que
 * comprueba la prueba de evento tardío.
 */

import { createRdpState, stepRdp, type RdpConfig, type RdpEvent, type RdpNotice, type RdpState } from '@atcsims-radar/rdp';
import {
  compareEvents,
  fnv1a32,
  stepSim,
  stepsFor,
  type SimBase,
  type SimEvent,
  type SimNotice,
  type SimState,
} from '@atcsims-radar/sim';

/** Lo fijo de la sesión: base de navegación y sensores. */
export interface World {
  readonly base: SimBase;
  readonly rdp: RdpConfig;
}

/** Todo lo que cambia, como JSON: un *snapshot* es este objeto serializado. */
export interface SessionState {
  sim: SimState;
  rdp: RdpState;
}

export type SessionEvent = SimEvent | RdpEvent;

export function initialState(world: World, sim: SimState): SessionState {
  return { sim, rdp: createRdpState(world.rdp, sim) };
}

/**
 * Un paso completo, en el orden de PLAN.md §4.2: eventos, piloto y dinámica en `sim`; sensores y
 * tracker en `rdp`. Cada capa recibe solo sus eventos.
 */
export function stepWorld(
  world: World,
  state: SessionState,
  events: readonly SessionEvent[],
  simNotices: SimNotice[] | null = null,
  rdpNotices: RdpNotice[] | null = null,
): void {
  const step = state.sim.step;
  const simEvents: SimEvent[] = [];
  const rdpEvents: RdpEvent[] = [];
  for (const event of events) {
    if (event.kind === 'INSTRUCTION') simEvents.push(event);
    else rdpEvents.push(event);
  }
  stepSim(world.base, state.sim, simEvents, simNotices);
  stepRdp(world.rdp, state.rdp, state.sim, step, rdpEvents, rdpNotices);
}

export interface Checkpoint {
  readonly step: number;
  /** El estado en ese paso, antes de simularlo, como JSON. */
  readonly json: string;
}

export interface Session {
  readonly world: World;
  state: SessionState;
  /** Todos los eventos recibidos, ordenados por paso, autor y secuencia. */
  readonly events: SessionEvent[];
  /** El primero es siempre el estado inicial; el resto, una ventana de los más recientes. */
  readonly checkpoints: Checkpoint[];
  /** Avisos del piloto. En un rehecho se descartan los posteriores al punto de vuelta y se vuelven a producir. */
  readonly notices: SimNotice[];
  /** Avisos de la vigilancia, con la misma regla. */
  readonly rdpNotices: RdpNotice[];
  readonly checkpointEverySteps: number;
  readonly maxCheckpoints: number;
}

export interface SessionOptions {
  /** Cada cuántos pasos se guarda el estado en memoria. Por defecto, 4 s (PLAN.md §5.3). */
  readonly checkpointEverySteps?: number;
  /** Cuántos estados guardados se conservan además del inicial. Por defecto, 2 minutos. */
  readonly maxCheckpoints?: number;
}

export function createSession(world: World, initial: SessionState, options: SessionOptions = {}): Session {
  const state = restore(snapshot(initial));
  return {
    world,
    state,
    events: [],
    checkpoints: [{ step: state.sim.step, json: snapshot(state) }],
    notices: [],
    rdpNotices: [],
    checkpointEverySteps: options.checkpointEverySteps ?? stepsFor(4),
    maxCheckpoints: options.maxCheckpoints ?? 30,
  };
}

/** Simula hasta dejar el estado en `targetStep`. No retrocede. */
export function advanceTo(session: Session, targetStep: number): void {
  let index = firstEventIndex(session.events, session.state.sim.step);
  while (session.state.sim.step < targetStep) {
    const step = session.state.sim.step;
    if (step % session.checkpointEverySteps === 0) saveCheckpoint(session);
    const start = index;
    while (index < session.events.length && (session.events[index] as SessionEvent).step === step) index++;
    stepWorld(session.world, session.state, session.events.slice(start, index), session.notices, session.rdpNotices);
  }
}

export function advanceBy(session: Session, steps: number): void {
  advanceTo(session, session.state.sim.step + steps);
}

/**
 * Registra un evento. Si su paso ya se simuló, rehace desde el último estado guardado anterior.
 * Un evento repetido (mismo autor y secuencia) se ignora: la red puede entregarlo dos veces.
 */
export function addEvent(session: Session, event: SessionEvent): void {
  if (session.events.some((e) => e.author === event.author && e.seq === event.seq)) return;
  const initial = session.checkpoints[0] as Checkpoint;
  if (event.step < initial.step) {
    throw new Error(`Evento del paso ${event.step}, anterior al inicio de la sesión (paso ${initial.step}).`);
  }
  const at = insertionIndex(session.events, event);
  session.events.splice(at, 0, event);
  if (event.step >= session.state.sim.step) return;

  const present = session.state.sim.step;
  let checkpoint = session.checkpoints[0] as Checkpoint;
  for (const cp of session.checkpoints) if (cp.step <= event.step) checkpoint = cp;
  session.state = restore(checkpoint.json);
  dropAfter(session.checkpoints, (cp) => cp.step > checkpoint.step);
  dropAfter(session.notices, (n) => n.step >= checkpoint.step);
  dropAfter(session.rdpNotices, (n) => n.step >= checkpoint.step);
  advanceTo(session, present);
}

/** El estado completo como texto. Restaurarlo da un estado idéntico. */
export function snapshot(state: SessionState): string {
  return JSON.stringify(state);
}

export function restore(json: string): SessionState {
  return JSON.parse(json) as SessionState;
}

/**
 * JSON con las claves ordenadas: dos estados iguales dan el mismo texto aunque sus objetos se
 * hayan armado en otro orden. La conversión de números a texto está fijada por ECMAScript.
 */
export function canonicalJson(value: unknown): string {
  return JSON.stringify(value, (_key, v: unknown) => {
    if (v === null || typeof v !== 'object' || Array.isArray(v)) return v;
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(v).sort()) sorted[key] = (v as Record<string, unknown>)[key];
    return sorted;
  });
}

/** Resumen del estado (FNV-1a del JSON canónico), para comparar puestos y guardar con cada *snapshot*. */
export function stateHash(state: SessionState): string {
  return fnv1a32(canonicalJson(state)).toString(16).padStart(8, '0');
}

function saveCheckpoint(session: Session): void {
  const last = session.checkpoints[session.checkpoints.length - 1] as Checkpoint;
  if (last.step >= session.state.sim.step) return;
  session.checkpoints.push({ step: session.state.sim.step, json: snapshot(session.state) });
  // Se conserva siempre el inicial: un evento muy tardío se rehace desde ahí, más lento pero bien.
  while (session.checkpoints.length > session.maxCheckpoints + 1) session.checkpoints.splice(1, 1);
}

function firstEventIndex(events: readonly SessionEvent[], step: number): number {
  let low = 0;
  let high = events.length;
  while (low < high) {
    const mid = (low + high) >> 1;
    if ((events[mid] as SessionEvent).step < step) low = mid + 1;
    else high = mid;
  }
  return low;
}

function insertionIndex(events: readonly SessionEvent[], event: SessionEvent): number {
  let low = 0;
  let high = events.length;
  while (low < high) {
    const mid = (low + high) >> 1;
    if (compareEvents(events[mid] as SessionEvent, event) <= 0) low = mid + 1;
    else high = mid;
  }
  return low;
}

function dropAfter<T>(list: T[], remove: (item: T) => boolean): void {
  let write = 0;
  for (const item of list) if (!remove(item)) list[write++] = item;
  list.length = write;
}

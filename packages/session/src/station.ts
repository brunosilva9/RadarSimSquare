/**
 * Un puesto de una sesión multipuesto (N-09, PLAN.md §5.3): su copia del motor, el reloj común y
 * los eventos propios y ajenos.
 *
 * Aquí no hay red. Quien usa el puesto publica lo que devuelve `stationSend` y entrega con
 * `stationReceive` lo que llega de los demás: en la aplicación, por Firestore; en las pruebas, por
 * una red simulada con demoras. Como cada evento lleva su paso, el orden en que llegan no importa.
 */

import { changeClock, clockStep, eventStep, EVENT_MARGIN_S, type SessionClock } from './clock.js';
import { ENGINE_VERSION, openSession, resumeSession, type SessionSetup } from './run.js';
import { stepsFor } from '@atcsims-radar/sim';

import { addEvent, advanceTo, rewindTo, type Checkpoint, type Session, type SessionEvent } from './session.js';

export interface StationOptions {
  /** Identifica los eventos del puesto: en la aplicación, el uid de quien lo ocupa. */
  readonly author: string;
  /** La versión del motor con que se abrió la sesión. */
  readonly engineVersion: string;
  readonly clock: SessionClock;
  /** Hora del servidor menos hora local, de `clockOffset`. */
  readonly offsetMs: number;
  readonly marginS?: number;
  /** Para un puesto que llega tarde: el último *snapshot*, como JSON. */
  readonly snapshot?: string;
}

export interface Station {
  readonly author: string;
  readonly session: Session;
  clock: SessionClock;
  offsetMs: number;
  readonly marginS: number;
  /** Secuencia de los eventos propios. */
  seq: number;
  /** Eventos ajenos recibidos (sin los repetidos ni los que ya estaban en el *snapshot*). */
  received: number;
  /**
   * De esos, los que llegaron después de su paso y obligaron a rehacer: con el margen de 1 s, los
   * que tardaron más de un segundo. Es la medida del criterio de latencia de N-09.
   */
  late: number;
}

export type JoinResult =
  | { readonly ok: true; readonly station: Station }
  /** El puesto corre otra versión del motor: no entra y pide recargar. */
  | { readonly ok: false; readonly reason: 'ENGINE_VERSION'; readonly session: string; readonly station: string };

/** Abre el puesto con los eventos ya publicados, y lo deja en el paso que marca el reloj. */
export function joinStation(setup: SessionSetup, options: StationOptions, events: readonly SessionEvent[], localMs: number): JoinResult {
  if (options.engineVersion !== ENGINE_VERSION) {
    return { ok: false, reason: 'ENGINE_VERSION', session: options.engineVersion, station: ENGINE_VERSION };
  }
  const session = options.snapshot === undefined ? openSession(setup) : resumeSession(setup, options.snapshot);
  const start = session.state.sim.step;
  // Lo anterior al snapshot ya está en él.
  for (const event of events) if (event.step >= start) addEvent(session, event);
  const station: Station = {
    author: options.author,
    session,
    clock: options.clock,
    offsetMs: options.offsetMs,
    marginS: options.marginS ?? EVENT_MARGIN_S,
    seq: nextSeq(events, options.author),
    received: 0,
    late: 0,
  };
  stationTick(station, localMs);
  return { ok: true, station };
}

/** El paso que marca el reloj común para esta hora local. */
export function stationTarget(station: Station, localMs: number): number {
  return clockStep(station.clock, localMs + station.offsetMs);
}

/** Simula hasta donde va el reloj común. Devuelve cuántos pasos avanzó. */
export function stationTick(station: Station, localMs: number): number {
  const from = station.session.state.sim.step;
  const target = stationTarget(station, localMs);
  if (target > from) advanceTo(station.session, target);
  return station.session.state.sim.step - from;
}

type WithoutKey<T> = T extends unknown ? Omit<T, 'step' | 'author' | 'seq'> : never;

/** Un evento sin su clave: el puesto le pone el paso, el autor y la secuencia. */
export type OwnEvent = WithoutKey<SessionEvent>;

/**
 * Da un evento: se programa para el paso actual más el margen, se aplica aquí y se devuelve para
 * publicarlo.
 */
export function stationSend(station: Station, event: OwnEvent): SessionEvent {
  const full = { ...event, step: eventStep(station.session.state.sim.step, station.marginS), author: station.author, seq: station.seq++ } as SessionEvent;
  addEvent(station.session, full);
  return full;
}

/**
 * Un evento de otro puesto. El propio, si vuelve por la red, se ignora: ya está. También uno
 * anterior al comienzo del puesto, que ya está en su *snapshot*: la primera lectura de la base los
 * entrega todos.
 */
export function stationReceive(station: Station, event: SessionEvent): void {
  const start = (station.session.checkpoints[0] as Checkpoint).step;
  if (event.step < start) return;
  const known = station.session.events.some((e) => e.author === event.author && e.seq === event.seq);
  if (known) return;
  station.received++;
  if (event.step < station.session.state.sim.step) station.late++;
  addEvent(station.session, event);
}

/**
 * Un reloj nuevo, del documento de la sesión. Si el puesto ya pasó el paso donde el reloj nuevo lo
 * quiere (llegó tarde a una pausa, por ejemplo), vuelve a él: todos muestran lo mismo.
 */
export function stationClock(station: Station, clock: SessionClock, localMs: number): void {
  station.clock = clock;
  const target = stationTarget(station, localMs);
  if (target < station.session.state.sim.step) rewindTo(station.session, target);
  else stationTick(station, localMs);
}

/** El cambio del reloj que pide el anfitrión, en su hora local, con el margen del puesto. */
export function requestClock(station: Station, localMs: number, change: { readonly speed?: number; readonly paused?: boolean }): SessionClock {
  return changeClock(station.clock, localMs + station.offsetMs, change, station.marginS);
}

/**
 * Cuánto atrás del presente queda el *snapshot* que se guarda. Un evento que llegue con más demora
 * que esto, para un paso anterior, lo dejaría distinto de lo que muestran los puestos; con el margen
 * de 1 s, una demora así ya obligó a rehacer en todos.
 */
export const SNAPSHOT_SETTLE_S = 10;

/**
 * El estado guardado más reciente que ya no puede cambiar por un evento tardío, para escribirlo
 * como *snapshot*. Null si todavía no hay uno posterior al comienzo del puesto.
 */
export function stationSnapshot(station: Station, settleS = SNAPSHOT_SETTLE_S): Checkpoint | null {
  const { checkpoints, state } = station.session;
  const limit = state.sim.step - stepsFor(settleS);
  let found: Checkpoint | null = null;
  // El primero es el comienzo del puesto: ya está guardado o es el estado inicial.
  for (const cp of checkpoints.slice(1)) if (cp.step <= limit) found = cp;
  return found;
}

function nextSeq(events: readonly SessionEvent[], author: string): number {
  let seq = 0;
  for (const event of events) if (event.author === author && event.seq >= seq) seq = event.seq + 1;
  return seq;
}

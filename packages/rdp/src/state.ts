/**
 * Estado y paso de la vigilancia (PLAN.md §4.2, pasos 4 y 5).
 *
 * Después de que `sim` avanza un paso, cada sensor encendido barre su sector y el tracker asigna
 * los plots del paso anterior, mirando también los de este (N-11). El estado es JSON, como el de
 * `sim`, y viaja en el mismo *snapshot*: incluye esos plots pendientes, que no se pueden volver a
 * producir porque el barrido ya pasó.
 */

import { compareEvents, compareText, DT_S, type EventKey, type SimState } from '@atcsims-radar/sim';
import { scan, type Plot, type PreviousPosition, type SensorConfig } from './sensor.js';
import {
  ageTracks,
  associateManually,
  dissociate,
  indexSensors,
  trackPlots,
  type ManualProblem,
  type SensorIndex,
  type Track,
} from './tracker.js';

/** Configuración fija de la sesión: los sensores que existen. Cuáles están encendidos es estado. */
export interface RdpConfig {
  /** Ordenados por identificador. */
  readonly sensors: readonly SensorConfig[];
  readonly index: SensorIndex;
}

export function rdpConfig(sensors: readonly SensorConfig[]): RdpConfig {
  const sorted = [...sensors].sort((a, b) => compareText(a.id, b.id));
  for (let i = 1; i < sorted.length; i++) {
    if ((sorted[i] as SensorConfig).id === (sorted[i - 1] as SensorConfig).id) {
      throw new Error(`Sensor repetido: ${(sorted[i] as SensorConfig).id}.`);
    }
  }
  return { sensors: sorted, index: indexSensors(sorted) };
}

export interface SensorStatus {
  readonly id: string;
  enabled: boolean;
}

export interface RdpState {
  /** Uno por sensor de la configuración, en el mismo orden. */
  sensors: SensorStatus[];
  /** Ordenadas por identificador. */
  tracks: Track[];
  nextTrackId: number;
  /**
   * Posiciones de las aeronaves al final del paso anterior. Son de los sensores, que interpolan
   * el instante del cruce de la antena; el tracker no las lee.
   */
  previous: PreviousPosition[];
  /**
   * Plots del último paso, ordenados por tiempo. Se asignan en el paso siguiente, junto con los de
   * ese paso: la pantalla los ve un paso (0,25 s) después de que la antena pasó.
   */
  pending: Plot[];
}

export function createRdpState(config: RdpConfig, sim: SimState): RdpState {
  return {
    sensors: config.sensors.map((s) => ({ id: s.id, enabled: true })),
    tracks: [],
    nextTrackId: 1,
    previous: positionsOf(sim),
    pending: [],
  };
}

/** Falla o recuperación de un sensor, programada por el instructor (EO-05, EO-06). */
export interface SensorSwitchEvent extends EventKey {
  readonly kind: 'SENSOR';
  readonly sensorId: string;
  readonly enabled: boolean;
}

/** Asociación manual de una pista PSR con una SSR (CU-04). */
export interface AssociateEvent extends EventKey {
  readonly kind: 'ASSOCIATE';
  readonly trackIds: readonly [number, number];
}

/** Desasociación manual de una pista combinada (CU-04). */
export interface DissociateEvent extends EventKey {
  readonly kind: 'DISSOCIATE';
  readonly trackId: number;
}

export type RdpEvent = SensorSwitchEvent | AssociateEvent | DissociateEvent;

export type RdpNoticeKind = 'TRACK_DROPPED' | 'UNKNOWN_SENSOR' | ManualProblem;

export interface RdpNotice {
  readonly step: number;
  readonly kind: RdpNoticeKind;
  /** La pista o el sensor del aviso. */
  readonly subject: string;
}

/**
 * Vigilancia del paso `step`, que `sim` acaba de simular: `sim` ya está al final del paso. Devuelve
 * los plots del paso, para la pantalla y las pruebas.
 */
export function stepRdp(
  config: RdpConfig,
  state: RdpState,
  sim: SimState,
  step: number,
  events: readonly RdpEvent[],
  notices: RdpNotice[] | null = null,
): Plot[] {
  if (sim.step !== step + 1) throw new Error(`rdp simula el paso ${step}, pero sim está en el paso ${sim.step}.`);
  const start = step * DT_S;
  const ordered = events.length > 1 ? [...events].sort(compareEvents) : events;
  for (const event of ordered) {
    if (event.step !== step) throw new Error(`Evento del paso ${event.step} aplicado en el paso ${step}.`);
    const problem = applyEvent(config, state, event, start);
    if (problem !== null) notices?.push({ step, kind: problem, subject: subjectOf(event) });
  }

  const plots: Plot[] = [];
  config.sensors.forEach((sensor, i) => {
    if ((state.sensors[i] as SensorStatus).enabled) plots.push(...scan(sensor, sim.seed, step, sim.aircraft, state.previous));
  });
  // Orden de tiempo; a igual instante, por sensor. El orden de origen (aeronave) se conserva
  // porque `sort` es estable.
  plots.sort((a, b) => a.time - b.time || compareText(a.sensorId, b.sensorId));
  const tracker = { tracks: state.tracks, nextTrackId: state.nextTrackId };
  trackPlots(tracker, config.index, state.pending, plots);
  for (const id of ageTracks(tracker, config.index, (step + 1) * DT_S)) {
    notices?.push({ step, kind: 'TRACK_DROPPED', subject: String(id) });
  }
  state.tracks = tracker.tracks;
  state.nextTrackId = tracker.nextTrackId;
  state.previous = positionsOf(sim);
  state.pending = plots;
  return plots;
}

function applyEvent(config: RdpConfig, state: RdpState, event: RdpEvent, now: number): RdpNoticeKind | null {
  const tracker = { tracks: state.tracks, nextTrackId: state.nextTrackId };
  let problem: ManualProblem | null = null;
  switch (event.kind) {
    case 'SENSOR': {
      const status = state.sensors.find((s) => s.id === event.sensorId);
      if (status === undefined) return 'UNKNOWN_SENSOR';
      status.enabled = event.enabled;
      return null;
    }
    case 'ASSOCIATE':
      problem = associateManually(tracker, config.index, event.trackIds[0], event.trackIds[1], now);
      break;
    case 'DISSOCIATE':
      problem = dissociate(tracker, config.index, event.trackId, now);
      break;
  }
  state.tracks = tracker.tracks;
  state.nextTrackId = tracker.nextTrackId;
  return problem;
}

function subjectOf(event: RdpEvent): string {
  switch (event.kind) {
    case 'SENSOR':
      return event.sensorId;
    case 'ASSOCIATE':
      return event.trackIds.join('+');
    case 'DISSOCIATE':
      return String(event.trackId);
  }
}

function positionsOf(sim: SimState): PreviousPosition[] {
  return sim.aircraft.map((ac) => ({ id: ac.id, x: ac.x, y: ac.y, altFt: ac.pressureAltFt }));
}

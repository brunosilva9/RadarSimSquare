/**
 * Registro de una corrida y su repetición (N-08, CU-17).
 *
 * El registro guarda lo que entra al motor (la porción de la base usada, los sensores, la semilla,
 * las aeronaves iniciales con sus planes y los eventos) y no lo que sale: las posiciones se
 * recalculan al repetir (REQUISITOS.md §17 y §20.3). Repetir da el mismo estado final porque el
 * motor es determinista; el resumen del estado lo comprueba.
 */

import type { FdpConfig, PlanInput } from '@atcsims-radar/fdp';
import { DEFAULT_SAFETY, rdpConfig, type SafetyNotice, type SafetyNoticeKind, type SafetyParams, type SensorConfig } from '@atcsims-radar/rdp';
import { addAircraft, createSimState, DT_S, type AircraftSpec, type PilotMode, type SimBase } from '@atcsims-radar/sim';

import {
  addEvent,
  advanceTo,
  createSession,
  initialState,
  restore,
  stateHash,
  type Checkpoint,
  type Session,
  type SessionEvent,
  type SessionOptions,
  type World,
} from './session.js';

/**
 * Versión del motor que va en cada registro. Lleva el resumen de la prueba de referencia
 * (`test/reference.test.ts`): un cambio de comportamiento que mueve ese resumen obliga a cambiarla,
 * y un registro de otra versión puede no repetir igual.
 */
export const ENGINE_VERSION = 'ref-0f78a1fb';

/** Lo que hace falta para abrir una sesión, y para volver a abrirla al repetir. Todo JSON plano. */
export interface SessionSetup {
  readonly base: SimBase;
  readonly sensors: readonly SensorConfig[];
  readonly fdp: FdpConfig;
  readonly seed: number;
  /** Las que están desde el comienzo; las demás entran con eventos `ENTER`. */
  readonly aircraft: readonly AircraftSpec[];
  readonly plans: readonly PlanInput[];
  /** Sin el campo, piloto automático (modo individual). */
  readonly pilotMode?: PilotMode;
  /**
   * Parámetros de las redes de seguridad, elegidos por el instructor (N-13 punto 5). Sin el campo,
   * los de fábrica: un registro anterior a las alertas se repite con ellos.
   */
  readonly safety?: SafetyParams;
}

export function worldOf(setup: SessionSetup): World {
  return { base: setup.base, rdp: rdpConfig(setup.sensors), fdp: setup.fdp, safety: setup.safety ?? DEFAULT_SAFETY };
}

export function openSession(setup: SessionSetup, options: SessionOptions = {}): Session {
  const world = worldOf(setup);
  const sim = createSimState(setup.seed, setup.pilotMode ?? 'AUTO');
  for (const spec of setup.aircraft) addAircraft(world.base, sim, spec);
  return createSession(world, initialState(world, sim, setup.plans), options);
}

/** Abre la sesión desde un *snapshot*: así entra un puesto que llega tarde (PLAN.md §5.3). */
export function resumeSession(setup: SessionSetup, snapshotJson: string, options: SessionOptions = {}): Session {
  return createSession(worldOf(setup), restore(snapshotJson), options);
}

/** El registro de una corrida, listo para guardar como JSON. */
export interface RunLog {
  readonly engineVersion: string;
  readonly setup: SessionSetup;
  /** Todos los eventos, también los que iban a ocurrir después del cierre. */
  readonly events: readonly SessionEvent[];
  /** El paso en que se cerró: el estado final es el de ese paso, antes de simularlo. */
  readonly finalStep: number;
  readonly finalHash: string;
}

export function runLog(setup: SessionSetup, session: Session): RunLog {
  return {
    engineVersion: ENGINE_VERSION,
    setup,
    events: [...session.events],
    finalStep: session.state.sim.step,
    finalHash: stateHash(session.state),
  };
}

/**
 * Lo calculado al cerrar. Las alertas no están en el registro: se cuentan de los avisos de la
 * sesión, que se vuelven a producir al repetirla (N-13 punto 6). Las transferencias se suman cuando
 * existan en el motor; hasta entonces no se informan.
 */
export interface RunSummary {
  /** Segundos simulados desde el comienzo. */
  readonly durationS: number;
  /** Aeronaves que llegaron a estar en el ejercicio. */
  readonly aircraft: number;
  /** Instrucciones del controlador ya aplicadas, una por cada orden de una transmisión. */
  readonly instructions: number;
  readonly readbacks: number;
  /** Instrucciones que el piloto no pudo cumplir. */
  readonly unable: number;
  /** Pistas que el tracker dejó de seguir. */
  readonly tracksDropped: number;
  /** Alertas de STCA que se encendieron: un par que vuelve a perder la separación cuenta de nuevo. */
  readonly stcaAlerts: number;
  /** Alertas de discrepancia de nivel que se encendieron. */
  readonly levelAlerts: number;
}

/**
 * Cuántas alertas se encendieron: un aviso enciende la alerta de su asunto si no estaba encendida,
 * y el paso de prevista a activa es la misma alerta, no otra.
 */
function alertsLit(notices: readonly SafetyNotice[], kinds: readonly SafetyNoticeKind[], resolved: SafetyNoticeKind): number {
  const lit = new Set<string>();
  let count = 0;
  for (const notice of notices) {
    if (notice.kind === resolved) lit.delete(notice.subject);
    else if (kinds.includes(notice.kind) && !lit.has(notice.subject)) {
      lit.add(notice.subject);
      count++;
    }
  }
  return count;
}

export function runSummary(session: Session): RunSummary {
  const initialStep = (session.checkpoints[0] as Checkpoint).step;
  const finalStep = session.state.sim.step;
  let instructions = 0;
  for (const event of session.events) if (event.kind === 'INSTRUCTION' && event.step < finalStep) instructions++;
  let readbacks = 0;
  let unable = 0;
  for (const notice of session.notices.sim) {
    if (notice.kind === 'READBACK') readbacks++;
    else if (notice.kind === 'UNABLE') unable++;
  }
  return {
    durationS: (finalStep - initialStep) * DT_S,
    aircraft: session.state.sim.aircraft.length,
    instructions,
    readbacks,
    unable,
    tracksDropped: session.notices.rdp.filter((n) => n.kind === 'TRACK_DROPPED').length,
    stcaAlerts: alertsLit(session.notices.safety, ['STCA_PREDICTED', 'STCA_ACTIVE'], 'STCA_RESOLVED'),
    levelAlerts: alertsLit(session.notices.safety, ['LEVEL_ALERT'], 'LEVEL_RESOLVED'),
  };
}

export interface ReplayResult {
  readonly session: Session;
  readonly hash: string;
  /** El estado repetido es el mismo que se cerró (criterio 12 de REQUISITOS.md §10). */
  readonly matches: boolean;
  /** El registro es de esta versión del motor. Si no lo es, que no coincida no es un error. */
  readonly sameEngine: boolean;
}

/** Repite la corrida desde el comienzo hasta su cierre. */
export function replay(log: RunLog): ReplayResult {
  const session = openSession(log.setup);
  // Con todos los eventos antes de simular, ninguno llega tarde y no hay rehechos.
  for (const event of log.events) addEvent(session, event);
  advanceTo(session, log.finalStep);
  const hash = stateHash(session.state);
  return { session, hash, matches: hash === log.finalHash, sameEngine: log.engineVersion === ENGINE_VERSION };
}

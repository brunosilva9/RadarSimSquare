/**
 * Mensajes entre la pantalla y el Web Worker que corre la sesión (PLAN.md §4.9, N-05).
 *
 * La pantalla manda la definición del ejercicio y recibe cuadros del scope: nunca el estado real
 * de las aeronaves (AGENTS.md, tres verdades separadas). Todo es JSON plano, para `postMessage`.
 */

import type { FdpConfig, PlanInput } from '@atcsims-radar/fdp';
import type { SensorConfig } from '@atcsims-radar/rdp';
import type { ScopeFrame } from '@atcsims-radar/scope';
import type { AircraftSpec, EnterEvent, InstructionProblem, RadarInstruction, SimBase } from '@atcsims-radar/sim';

export interface StartMessage {
  readonly type: 'START';
  readonly base: SimBase;
  readonly sensors: readonly SensorConfig[];
  readonly fdp: FdpConfig;
  readonly seed: number;
  /** Las que están desde el comienzo. */
  readonly aircraft: readonly AircraftSpec[];
  /** Las que entran después, cada una en su paso (N-08). */
  readonly entries: readonly EnterEvent[];
  readonly plans: readonly PlanInput[];
}

/** Cuántos segundos simulados por segundo real (N-08). Cambia cuántos pasos se simulan, no su tamaño. */
export const SPEEDS = [1, 2, 4] as const;
export type Speed = (typeof SPEEDS)[number];

/**
 * Una transmisión del controlador (N-07): el indicativo que dijo y lo que ordenó, con el rumbo ya
 * en verdadero. La recibe el piloto que tenga ese indicativo: la radio es parte del mundo
 * simulado, no de la pantalla, que no conoce los identificadores del simulador.
 */
export interface TransmitMessage {
  readonly type: 'TRANSMIT';
  readonly transmissionId: string;
  readonly callsign: string;
  readonly instructions: readonly RadarInstruction[];
}

export type ToWorker =
  | StartMessage
  | { readonly type: 'PAUSE'; readonly paused: boolean }
  | { readonly type: 'SPEED'; readonly speed: Speed }
  | TransmitMessage;

/** Lo que el piloto contestó a una instrucción de la transmisión. */
export interface PilotAnswer {
  readonly accepted: boolean;
  readonly problem: InstructionProblem | null;
}

/** La colación, cuando el piloto contestó todas las instrucciones de la transmisión, en su orden. */
export interface ReplyMessage {
  readonly type: 'REPLY';
  readonly transmissionId: string;
  readonly step: number;
  readonly answers: readonly PilotAnswer[];
}

export type FromWorker =
  | { readonly type: 'FRAME'; readonly frame: ScopeFrame; readonly paused: boolean; readonly speed: Speed }
  | ReplyMessage
  /** Ninguna aeronave tiene ese indicativo: nadie contesta. */
  | { readonly type: 'NO_REPLY'; readonly transmissionId: string }
  | { readonly type: 'ERROR'; readonly message: string };

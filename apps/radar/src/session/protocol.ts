/**
 * Mensajes entre la pantalla y el Web Worker que corre la sesión (PLAN.md §4.9, N-05).
 *
 * La pantalla manda la definición del ejercicio y recibe cuadros del scope: nunca el estado real
 * de las aeronaves (AGENTS.md, tres verdades separadas). Todo es JSON plano, para `postMessage`.
 */

import type { ScopeFrame } from '@atcsims-radar/scope';
import type { RunLog, RunSummary, SessionSetup } from '@atcsims-radar/session';
import type { EnterEvent, HoldNote, InstructionProblem, RadarInstruction } from '@atcsims-radar/sim';

export interface StartMessage {
  readonly type: 'START';
  /** Lo que va al registro tal cual: base, sensores, semilla, aeronaves iniciales y planes. */
  readonly setup: SessionSetup;
  /** Las que entran después, cada una en su paso (N-08). */
  readonly entries: readonly EnterEvent[];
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
  | TransmitMessage
  /** Termina el ejercicio: el motor se detiene y devuelve el registro (N-08). */
  | { readonly type: 'CLOSE' };

/** Lo que el piloto contestó a una instrucción de la transmisión. */
export interface PilotAnswer {
  readonly accepted: boolean;
  readonly problem: InstructionProblem | null;
  /** En una espera: de dónde saca su forma y si el nivel queda fuera de ella (N-21). */
  readonly hold?: HoldNote;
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
  | NoReply
  | ClosedMessage
  | { readonly type: 'ERROR'; readonly message: string };

/** Ninguna aeronave tiene ese indicativo: nadie contesta. */
export interface NoReply {
  readonly type: 'NO_REPLY';
  readonly transmissionId: string;
}

/**
 * El ejercicio terminado. El registro ya se repitió desde el comienzo dentro del worker, para que
 * quien lo guarda sepa que repite igual (criterio 12).
 */
export interface ClosedMessage {
  readonly type: 'CLOSED';
  readonly log: RunLog;
  readonly summary: RunSummary;
  readonly replay: ReplayCheck;
}

export interface ReplayCheck {
  readonly matches: boolean;
  readonly hash: string;
}

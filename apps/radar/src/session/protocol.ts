/**
 * Mensajes entre la pantalla y el Web Worker que corre la sesión (PLAN.md §4.9, N-05).
 *
 * La pantalla manda la definición del ejercicio y recibe cuadros del scope: nunca el estado real
 * de las aeronaves (AGENTS.md, tres verdades separadas). Todo es JSON plano, para `postMessage`.
 */

import type { FdpConfig, PlanInput } from '@atcsims-radar/fdp';
import type { SensorConfig } from '@atcsims-radar/rdp';
import type { ScopeFrame } from '@atcsims-radar/scope';
import type { AircraftSpec, SimBase } from '@atcsims-radar/sim';

export interface StartMessage {
  readonly type: 'START';
  readonly base: SimBase;
  readonly sensors: readonly SensorConfig[];
  readonly fdp: FdpConfig;
  readonly seed: number;
  readonly aircraft: readonly AircraftSpec[];
  readonly plans: readonly PlanInput[];
}

export type ToWorker = StartMessage | { readonly type: 'PAUSE'; readonly paused: boolean };

export type FromWorker =
  | { readonly type: 'FRAME'; readonly frame: ScopeFrame; readonly paused: boolean }
  | { readonly type: 'ERROR'; readonly message: string };

/**
 * Mensajes entre la pantalla y el Web Worker de un puesto de la multipuesto (N-09).
 *
 * El worker corre el motor del puesto (`session/station`) y no sabe de Firestore: la pantalla le
 * entrega lo que llega de la base (eventos y reloj) y publica lo que el worker le devuelve (los
 * eventos propios, el reloj que pide el anfitrión y los *snapshots*). Así el motor sigue fuera del
 * hilo de la pantalla y Firebase fuera del worker.
 */

import type { ScopeFrame } from '@atcsims-radar/scope';
import type { OwnEvent, SessionClock, SessionEvent, SessionSetup, SessionState } from '@atcsims-radar/session';

import type { StationRole } from '../multi/documents.js';
import type { PilotAircraft } from './pilotView.js';
import type { ClosedMessage, NoReply, ReplyMessage, TransmitMessage } from './protocol.js';

export interface JoinMessage {
  readonly type: 'JOIN';
  readonly setup: SessionSetup;
  /** Las entradas de la preparación y los eventos ya publicados. */
  readonly events: readonly SessionEvent[];
  readonly clock: SessionClock;
  /** Hora del servidor menos hora local, medida por la pantalla. */
  readonly offsetMs: number;
  /** El uid de quien ocupa el puesto. */
  readonly author: string;
  readonly role: StationRole;
  readonly engineVersion: string;
  /** Para un puesto que llega tarde: el último *snapshot*, como JSON. */
  readonly snapshot?: string;
}

export type ToStation =
  | JoinMessage
  /** Eventos que llegaron de la base, propios incluidos. */
  | { readonly type: 'EVENTS'; readonly events: readonly SessionEvent[] }
  /** El reloj del documento de la sesión. */
  | { readonly type: 'CLOCK'; readonly clock: SessionClock }
  /** El controlador transmite: cada instrucción sale como evento propio. */
  | TransmitMessage
  /** El pseudopiloto contesta, actúa por su cuenta o cambia el código. */
  | { readonly type: 'PILOT'; readonly event: OwnEvent }
  /** El anfitrión pausa, reanuda o cambia la velocidad. */
  | { readonly type: 'REQUEST_CLOCK'; readonly change: { readonly paused?: boolean; readonly speed?: number } }
  /** El anfitrión pide el estado para guardarlo como *snapshot*. */
  | { readonly type: 'SNAPSHOT' }
  /** El anfitrión cierra: llega el registro, como en el modo individual. */
  | { readonly type: 'CLOSE' };

/** Eventos ajenos recibidos y cuántos llegaron después de su paso (más de 1 s): la latencia de N-09. */
export interface NetworkStats {
  readonly received: number;
  readonly late: number;
}

export type FromStation =
  | { readonly type: 'FRAME'; readonly frame: ScopeFrame; readonly paused: boolean; readonly speed: number; readonly network: NetworkStats }
  /** Solo para el pseudopiloto y el instructor: las aeronaves reales y lo que espera respuesta. */
  | { readonly type: 'PILOT_FRAME'; readonly step: number; readonly aircraft: readonly PilotAircraft[] }
  /** Un evento propio, ya aplicado aquí, para publicar. */
  | { readonly type: 'OUT'; readonly event: SessionEvent }
  /** El reloj que pidió el anfitrión, ya aplicado aquí, para escribir en la sesión. */
  | { readonly type: 'CLOCK_OUT'; readonly clock: SessionClock }
  | { readonly type: 'SNAPSHOT_OUT'; readonly state: SessionState }
  | ReplyMessage
  | NoReply
  | ClosedMessage
  /** El puesto corre otra versión del motor que la sesión: no entra y pide recargar. */
  | { readonly type: 'REJECTED'; readonly session: string; readonly station: string }
  | { readonly type: 'ERROR'; readonly message: string };

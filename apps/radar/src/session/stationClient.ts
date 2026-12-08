/**
 * Un puesto de la multipuesto visto desde la pantalla (N-09): arranca su Web Worker y le pasa lo
 * que llega de la base. Publicar lo que el worker devuelve (`OUT`, `CLOCK_OUT`, `SNAPSHOT_OUT`) es
 * tarea de quien lo usa, que es quien tiene Firestore.
 */

import type { OwnEvent, SessionClock, SessionEvent } from '@atcsims-radar/session';

import type { TransmitMessage } from './protocol.js';
import type { FromStation, JoinMessage, ToStation } from './stationProtocol.js';

export interface StationClient {
  receive(events: readonly SessionEvent[]): void;
  setClock(clock: SessionClock): void;
  transmit(message: Omit<TransmitMessage, 'type'>): void;
  pilot(event: OwnEvent): void;
  requestClock(change: { readonly paused?: boolean; readonly speed?: number }): void;
  snapshot(): void;
  close(): void;
  stop(): void;
}

export function startStation(join: Omit<JoinMessage, 'type'>, onMessage: (message: FromStation) => void): StationClient {
  const worker = new Worker(new URL('./stationWorker.ts', import.meta.url), { type: 'module' });
  const send = (message: ToStation) => worker.postMessage(message);
  worker.onmessage = (event: MessageEvent<FromStation>) => onMessage(event.data);
  worker.onerror = (event) => onMessage({ type: 'ERROR', message: event.message || 'El motor se detuvo.' });
  send({ type: 'JOIN', ...join });
  return {
    receive: (events) => send({ type: 'EVENTS', events }),
    setClock: (clock) => send({ type: 'CLOCK', clock }),
    transmit: (message) => send({ type: 'TRANSMIT', ...message }),
    pilot: (event) => send({ type: 'PILOT', event }),
    requestClock: (change) => send({ type: 'REQUEST_CLOCK', change }),
    snapshot: () => send({ type: 'SNAPSHOT' }),
    close: () => send({ type: 'CLOSE' }),
    stop: () => worker.terminate(),
  };
}

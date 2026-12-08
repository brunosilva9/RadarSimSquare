/**
 * La sesión vista desde la pantalla: arranca el Web Worker, le manda el ejercicio y entrega los
 * cuadros del scope a quien los dibuja.
 */

import type { FromWorker, Speed, StartMessage, ToWorker, TransmitMessage } from './protocol.js';

export interface SessionClient {
  setPaused(paused: boolean): void;
  setSpeed(speed: Speed): void;
  transmit(message: Omit<TransmitMessage, 'type'>): void;
  /** Termina el ejercicio: llega un mensaje `CLOSED` con el registro. */
  close(): void;
  stop(): void;
}

export interface SessionHandlers {
  readonly onMessage: (message: FromWorker) => void;
}

export function startSession(start: Omit<StartMessage, 'type'>, handlers: SessionHandlers): SessionClient {
  const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  const send = (message: ToWorker) => worker.postMessage(message);
  worker.onmessage = (event: MessageEvent<FromWorker>) => handlers.onMessage(event.data);
  worker.onerror = (event) => {
    handlers.onMessage({ type: 'ERROR', message: event.message || 'El motor se detuvo.' });
  };
  send({ type: 'START', ...start });
  return {
    setPaused: (paused) => send({ type: 'PAUSE', paused }),
    setSpeed: (speed) => send({ type: 'SPEED', speed }),
    transmit: (message) => send({ type: 'TRANSMIT', ...message }),
    close: () => send({ type: 'CLOSE' }),
    stop: () => worker.terminate(),
  };
}

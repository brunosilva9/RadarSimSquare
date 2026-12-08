/**
 * Web Worker de la sesión: corre el motor fuera del hilo de la pantalla, para que el zoom y el
 * arrastre no esperen a la simulación (RNF-03).
 *
 * El reloj del equipo solo decide cuántos pasos simular, nunca el resultado: el motor avanza en
 * pasos fijos de `DT_S` y da lo mismo aunque el navegador atrase el temporizador. Si se atrasa,
 * se pone al día simulando sin mandar cuadros intermedios.
 */

import { buildFrame } from '@atcsims-radar/scope';
import { addEvent, advanceTo, openSession, replay, runLog, runSummary, type Session, type SessionSetup } from '@atcsims-radar/session';
import { DT_S } from '@atcsims-radar/sim';

import type { FromWorker, Speed, StartMessage, ToWorker } from './protocol.js';
import { collectReplies, createRadio, transmit, type RadioState } from './radio.js';

/** Cada cuánto se simula y se manda un cuadro, en ms reales. Un barrido dura 4 s o 5 s. */
const TICK_MS = 250;

interface WorkerScope {
  postMessage(message: FromWorker): void;
  onmessage: ((event: MessageEvent<ToWorker>) => void) | null;
}

// La aplicación compila con la biblioteca DOM; en un worker, `self` es su ámbito global.
const scope = self as unknown as WorkerScope;

let session: Session | null = null;
let setup: SessionSetup | null = null;
/** Cerrado, el motor ya no avanza ni recibe instrucciones. */
let closed = false;
let radio: RadioState = createRadio();
let paused = false;
let speed: Speed = 1;
/** Paso y hora real a partir de los cuales se cuenta el avance. Se rehacen al pausar, al reanudar y al cambiar la velocidad. */
let anchorStep = 0;
let anchorMs = 0;
let timer: ReturnType<typeof setInterval> | null = null;

function post(message: FromWorker): void {
  scope.postMessage(message);
}

function sendFrame(): void {
  if (session === null) return;
  const frame = buildFrame(session.world, session.state, session.state.sim.step);
  post({ type: 'FRAME', frame, paused, speed });
}

function tick(): void {
  if (session === null || paused || closed) return;
  const target = anchorStep + Math.floor(((performance.now() - anchorMs) / 1000 / DT_S) * speed);
  if (target <= session.state.sim.step) return;
  try {
    advanceTo(session, target);
  } catch (err) {
    stop();
    post({ type: 'ERROR', message: err instanceof Error ? err.message : String(err) });
    return;
  }
  for (const reply of collectReplies(session, radio)) post(reply);
  sendFrame();
}

function reanchor(): void {
  if (session === null) return;
  anchorStep = session.state.sim.step;
  anchorMs = performance.now();
  sendFrame();
}

function stop(): void {
  if (timer !== null) clearInterval(timer);
  timer = null;
}

function start(message: StartMessage): void {
  stop();
  setup = message.setup;
  session = openSession(setup);
  for (const entry of message.entries) addEvent(session, entry);
  radio = createRadio();
  closed = false;
  paused = false;
  speed = 1;
  anchorStep = session.state.sim.step;
  anchorMs = performance.now();
  sendFrame();
  timer = setInterval(tick, TICK_MS);
}

/**
 * Termina donde está: lo simulado hasta ahora es el ejercicio. Antes de entregar el registro lo
 * repite desde el comienzo, como lo hará quien lo abra después.
 */
function close(): void {
  if (session === null || setup === null || closed) return;
  tick();
  stop();
  closed = true;
  const log = runLog(setup, session);
  const check = replay(log);
  post({ type: 'CLOSED', log, summary: runSummary(session), replay: { matches: check.matches, hash: check.hash } });
}

scope.onmessage = (event) => {
  const message = event.data;
  try {
    if (message.type === 'START') start(message);
    else if (message.type === 'CLOSE') close();
    else if (closed) return;
    else if (message.type === 'TRANSMIT') {
      if (session !== null && !transmit(session, radio, message)) post({ type: 'NO_REPLY', transmissionId: message.transmissionId });
    } else if (message.type === 'PAUSE' && session !== null && message.paused !== paused) {
      paused = message.paused;
      reanchor();
    } else if (message.type === 'SPEED' && session !== null && message.speed !== speed) {
      // Lo simulado hasta ahora queda; desde aquí se cuenta con la velocidad nueva.
      tick();
      speed = message.speed;
      reanchor();
    }
  } catch (err) {
    stop();
    post({ type: 'ERROR', message: err instanceof Error ? err.message : String(err) });
  }
};

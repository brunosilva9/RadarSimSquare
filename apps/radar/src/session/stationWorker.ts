/**
 * Web Worker de un puesto de la multipuesto (N-09): el motor del puesto, al ritmo del reloj común.
 *
 * Como en el modo individual, el reloj del equipo solo decide hasta qué paso simular. Aquí ese
 * paso sale del reloj de la sesión y de la hora del servidor estimada (`session/clock`), así que
 * todos los puestos van por el mismo paso. Los eventos ajenos llegan con `EVENTS` y los propios
 * salen con `OUT`; el worker no sabe de Firestore.
 */

import { buildFrame } from '@atcsims-radar/scope';
import {
  joinStation,
  replay,
  requestClock,
  restore,
  runLog,
  runSummary,
  stationClock,
  stationReceive,
  stationSend,
  stationSnapshot,
  stationTick,
  type SessionSetup,
  type Station,
} from '@atcsims-radar/session';

import type { StationRole } from '../multi/documents.js';
import { pilotView } from './pilotView.js';
import { collectReplies, createRadio, transmit, type RadioState } from './radio.js';
import type { FromStation, JoinMessage, ToStation } from './stationProtocol.js';

/** Cada cuánto se simula y se manda un cuadro, en ms reales. */
const TICK_MS = 250;

interface WorkerScope {
  postMessage(message: FromStation): void;
  onmessage: ((event: MessageEvent<ToStation>) => void) | null;
}

const scope = self as unknown as WorkerScope;

let station: Station | null = null;
let setup: SessionSetup | null = null;
let role: StationRole = 'alumno';
let radio: RadioState = createRadio();
let closed = false;
/** Paso del último *snapshot* entregado: en pausa sería el mismo, y las reglas no dejan reescribirlo. */
let lastSnapshotStep: number | null = null;
let timer: ReturnType<typeof setInterval> | null = null;

function post(message: FromStation): void {
  scope.postMessage(message);
}

function sendFrames(): void {
  if (station === null) return;
  const { session, clock } = station;
  post({
    type: 'FRAME',
    frame: buildFrame(session.world, session.state, session.state.sim.step),
    paused: clock.paused,
    speed: clock.speed,
    network: { received: station.received, late: station.late },
  });
  // El pseudopiloto es el piloto; el instructor ve todo. El controlador, nunca.
  if (role !== 'alumno') post({ type: 'PILOT_FRAME', step: session.state.sim.step, aircraft: pilotView(session.state.sim, session.world.base) });
}

function afterChange(): void {
  if (station === null) return;
  for (const reply of collectReplies(station.session, radio)) post(reply);
  sendFrames();
}

function tick(): void {
  if (station === null || closed) return;
  if (stationTick(station, Date.now()) > 0) afterChange();
}

function stop(): void {
  if (timer !== null) clearInterval(timer);
  timer = null;
}

function join(message: JoinMessage): void {
  stop();
  const result = joinStation(
    message.setup,
    {
      author: message.author,
      engineVersion: message.engineVersion,
      clock: message.clock,
      offsetMs: message.offsetMs,
      ...(message.snapshot === undefined ? {} : { snapshot: message.snapshot }),
    },
    message.events,
    Date.now(),
  );
  if (!result.ok) {
    post({ type: 'REJECTED', session: result.session, station: result.station });
    return;
  }
  station = result.station;
  setup = message.setup;
  role = message.role;
  radio = createRadio();
  closed = false;
  lastSnapshotStep = null;
  sendFrames();
  timer = setInterval(tick, TICK_MS);
}

/** Lo da el anfitrión: el registro de la sesión, repetido desde el comienzo, como en el modo individual. */
function close(): void {
  if (station === null || setup === null || closed) return;
  tick();
  stop();
  closed = true;
  const log = runLog(setup, station.session);
  const check = replay(log);
  post({ type: 'CLOSED', log, summary: runSummary(station.session), replay: { matches: check.matches, hash: check.hash } });
}

function handle(message: ToStation): void {
  if (message.type === 'JOIN') {
    join(message);
    return;
  }
  if (station === null || closed) return;
  const current = station;
  switch (message.type) {
    case 'EVENTS':
      for (const event of message.events) stationReceive(current, event);
      afterChange();
      return;
    case 'CLOCK':
      stationClock(current, message.clock, Date.now());
      afterChange();
      return;
    case 'TRANSMIT':
      // Al paso de ahora, para que el margen se cuente desde el presente.
      stationTick(current, Date.now());
      if (!transmit(current.session, radio, message, (event) => post({ type: 'OUT', event: stationSend(current, event) }))) {
        post({ type: 'NO_REPLY', transmissionId: message.transmissionId });
      }
      return;
    case 'PILOT':
      stationTick(current, Date.now());
      post({ type: 'OUT', event: stationSend(current, message.event) });
      afterChange();
      return;
    case 'REQUEST_CLOCK': {
      const clock = requestClock(current, Date.now(), message.change);
      stationClock(current, clock, Date.now());
      post({ type: 'CLOCK_OUT', clock });
      afterChange();
      return;
    }
    case 'SNAPSHOT': {
      // Uno asentado, que un evento tardío ya no puede cambiar; si todavía no hay, nada que guardar.
      const saved = stationSnapshot(current);
      if (saved === null || saved.step === lastSnapshotStep) return;
      lastSnapshotStep = saved.step;
      post({ type: 'SNAPSHOT_OUT', state: restore(saved.json) });
      return;
    }
    case 'CLOSE':
      close();
      return;
  }
}

scope.onmessage = (event) => {
  try {
    handle(event.data);
  } catch (err) {
    stop();
    post({ type: 'ERROR', message: err instanceof Error ? err.message : String(err) });
  }
};

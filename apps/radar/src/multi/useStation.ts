/**
 * Un puesto de la multipuesto conectado a Firestore (N-09, PLAN.md §5.3). Se suma a la sesión, mide
 * el desfase del reloj, arranca el motor en su worker desde el último *snapshot* y los eventos
 * posteriores, y hace de puente: lo que llega de la base va al worker, y lo que el worker devuelve
 * (eventos propios, cambios del reloj, *snapshots*) se escribe. Lo usan las tres pantallas.
 */

import { useEffect, useRef, useState } from 'react';
import type { Firestore } from 'firebase/firestore';

import type { ScopeFrame } from '@atcsims-radar/scope';
import { ENGINE_VERSION } from '@atcsims-radar/session';
import { DT_S } from '@atcsims-radar/sim';

import type { PilotAircraft } from '../session/pilotView.js';
import type { ClosedMessage, ReplyMessage } from '../session/protocol.js';
import { startStation, type StationClient } from '../session/stationClient.js';
import type { SessionDoc, StationRole, WorldPayload } from './documents.js';
import {
  joinRadarSession,
  latestSnapshot,
  measureOffset,
  MultiFailure,
  publishEvent,
  readEvents,
  updateClock,
  watchEvents,
  watchSession,
  writeSnapshot,
  type MultiProblem,
} from './firestore.js';

/** Cada cuánto el anfitrión guarda un *snapshot* para los que llegan tarde (PLAN.md §5.2). */
export const SNAPSHOT_EVERY_MS = 60_000;

export type StationProblem = MultiProblem | 'PERMISSION_DENIED' | 'OFFLINE' | 'GENERIC';

export type StationStatus =
  | { readonly kind: 'JOINING' }
  | { readonly kind: 'RUNNING' }
  /** Este equipo corre otra versión del motor que la sesión: no entra y pide recargar. */
  | { readonly kind: 'REJECTED'; readonly session: string; readonly station: string }
  | { readonly kind: 'FAILED'; readonly problem: StationProblem }
  | { readonly kind: 'ENGINE_STOPPED'; readonly detail: string };

export interface StationView {
  readonly frame: ScopeFrame;
  readonly paused: boolean;
  readonly speed: number;
}

export interface StationHandlers {
  readonly onReply?: (message: ReplyMessage) => void;
  readonly onNoReply?: (transmissionId: string) => void;
  readonly onClosed?: (message: ClosedMessage) => void;
}

export interface Station {
  readonly status: StationStatus;
  readonly session: SessionDoc | null;
  readonly world: WorldPayload | null;
  readonly view: StationView | null;
  /** Solo pseudopiloto e instructor: las aeronaves reales y lo que espera respuesta. */
  readonly pilot: readonly PilotAircraft[];
  /** La última escritura que falló: el puesto sigue, pero los demás no recibieron algo. */
  readonly writeProblem: StationProblem | null;
  readonly client: StationClient | null;
}

export function stationProblemOf(err: unknown): StationProblem {
  if (err instanceof MultiFailure) return err.problem;
  const code = typeof err === 'object' && err !== null && 'code' in err ? (err as { code: unknown }).code : null;
  if (code === 'permission-denied') return 'PERMISSION_DENIED';
  if (code === 'unavailable') return 'OFFLINE';
  return 'GENERIC';
}

export function useStation(db: Firestore, sessionId: string | null, uid: string, role: StationRole, handlers: StationHandlers): Station {
  const [status, setStatus] = useState<StationStatus>({ kind: 'JOINING' });
  const [session, setSession] = useState<SessionDoc | null>(null);
  const [world, setWorld] = useState<WorldPayload | null>(null);
  const [view, setView] = useState<StationView | null>(null);
  const [pilot, setPilot] = useState<readonly PilotAircraft[]>([]);
  const [writeProblem, setWriteProblem] = useState<StationProblem | null>(null);
  const [client, setClient] = useState<StationClient | null>(null);
  // El worker contesta desde un efecto: siempre con los manejadores del último render.
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;

  useEffect(() => {
    if (sessionId === null) return;
    let cancelled = false;
    const cleanups: (() => void)[] = [];
    setStatus({ kind: 'JOINING' });
    setSession(null);
    setWorld(null);
    setView(null);
    setPilot([]);
    setWriteProblem(null);
    setClient(null);

    const fail = (err: unknown) => {
      if (!cancelled) setStatus({ kind: 'FAILED', problem: stationProblemOf(err) });
    };
    const write = (pending: Promise<void>) => {
      pending.then(
        () => !cancelled && setWriteProblem(null),
        (err: unknown) => !cancelled && setWriteProblem(stationProblemOf(err)),
      );
    };

    const open = async () => {
      const joined = await joinRadarSession(db, sessionId, uid, role, Date.now());
      if (cancelled) return;
      // Otra duración del paso es otro motor, aunque la versión diga lo mismo.
      if (joined.session.dtMs !== DT_S * 1000) {
        setStatus({ kind: 'REJECTED', session: joined.session.engineVersion, station: ENGINE_VERSION });
        return;
      }
      const offsetMs = await measureOffset(db, sessionId, uid);
      const saved = await latestSnapshot(db, sessionId);
      const events = await readEvents(db, sessionId, saved?.step ?? 0);
      if (cancelled) return;
      setSession(joined.session);
      setWorld(joined.world);

      const started = startStation(
        {
          setup: joined.world.setup,
          events: [...joined.world.entries, ...events],
          clock: joined.session.clock,
          offsetMs,
          author: uid,
          role,
          engineVersion: joined.session.engineVersion,
          ...(saved === null ? {} : { snapshot: saved.json }),
        },
        (message) => {
          if (cancelled) return;
          switch (message.type) {
            case 'FRAME':
              setView({ frame: message.frame, paused: message.paused, speed: message.speed });
              setStatus((s) => (s.kind === 'JOINING' ? { kind: 'RUNNING' } : s));
              return;
            case 'PILOT_FRAME':
              setPilot(message.aircraft);
              return;
            case 'OUT':
              write(publishEvent(db, sessionId, message.event, role, Date.now()));
              return;
            case 'CLOCK_OUT':
              write(updateClock(db, sessionId, message.clock, Date.now()));
              return;
            case 'SNAPSHOT_OUT':
              write(writeSnapshot(db, sessionId, message.state, Date.now()));
              return;
            case 'REPLY':
              handlersRef.current.onReply?.(message);
              return;
            case 'NO_REPLY':
              handlersRef.current.onNoReply?.(message.transmissionId);
              return;
            case 'CLOSED':
              handlersRef.current.onClosed?.(message);
              return;
            case 'REJECTED':
              setStatus({ kind: 'REJECTED', session: message.session, station: message.station });
              return;
            case 'ERROR':
              setStatus({ kind: 'ENGINE_STOPPED', detail: message.message });
              return;
          }
        },
      );
      cleanups.push(() => started.stop());
      setClient(started);
      // Los propios también vuelven: el puesto los ignora.
      cleanups.push(watchEvents(db, sessionId, (added) => started.receive(added), fail));
      cleanups.push(
        watchSession(
          db,
          sessionId,
          (doc) => {
            setSession(doc);
            started.setClock(doc.clock);
          },
          fail,
        ),
      );
      if (role === 'instructor') {
        const timer = setInterval(() => started.snapshot(), SNAPSHOT_EVERY_MS);
        cleanups.push(() => clearInterval(timer));
      }
    };
    open().catch(fail);

    return () => {
      cancelled = true;
      for (const cleanup of cleanups) cleanup();
    };
  }, [db, sessionId, uid, role]);

  return { status, session, world, view, pilot, writeProblem, client };
}

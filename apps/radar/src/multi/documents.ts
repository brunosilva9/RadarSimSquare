/**
 * Los documentos de una sesión multipuesto en Firestore (N-09, PLAN.md §5.1).
 *
 * Solo viajan eventos, el reloj y *snapshots* ocasionales: las posiciones las calcula cada puesto
 * (REQUISITOS.md §20.3). Aquí está la forma de cada documento y su conversión, sin Firebase, para
 * probarla en Node; la lectura y la escritura están en `firestore.ts`.
 */

import type { Language } from '@atcsims-radar/comms';
import type { SessionClock, SessionEvent, SessionSetup } from '@atcsims-radar/session';
import type { EnterEvent } from '@atcsims-radar/sim';

import type { ExerciseDefinition, ExerciseSource } from '../world/definition.js';

export const SESSIONS_COLLECTION = 'radarSessions';

/** El puesto de cada participante. El anfitrión es el instructor. */
export type StationRole = 'instructor' | 'alumno' | 'pseudopiloto';

/** `radarSessions/{id}`. Lo escribe el anfitrión; cada participante, solo para sumarse. */
export interface SessionDoc {
  readonly hostUid: string;
  readonly participants: Readonly<Record<string, StationRole>>;
  readonly engineVersion: string;
  /** Duración del paso en ms: la verifica el puesto junto con la versión del motor. */
  readonly dtMs: number;
  readonly clock: SessionClock;
  readonly status: 'OPEN' | 'CLOSED';
  readonly createdAt: number;
  readonly updatedAt: number;
}

/** Lo que va comprimido en `world/base`: todo lo que el puesto necesita para abrir su motor. */
export interface WorldPayload {
  readonly setup: SessionSetup;
  /** Las aeronaves que entran a su hora. Son de la preparación, no de nadie: no viajan como eventos. */
  readonly entries: readonly EnterEvent[];
  /** De dónde salió el ejercicio, su hora y su fraseología: para el reloj, la radio y el registro. */
  readonly exercise: {
    readonly source: ExerciseSource;
    readonly startTime: ExerciseDefinition['startTime'];
    readonly language: Language;
  };
}

/** La base de la sesión a partir de la preparación del instructor. */
export function worldPayload(setup: SessionSetup, definition: ExerciseDefinition): WorldPayload {
  return {
    setup,
    entries: definition.entries,
    exercise: { source: definition.source, startTime: definition.startTime, language: definition.language },
  };
}

/**
 * La definición del ejercicio, rehecha desde la base de la sesión: la usa el registro al cerrar,
 * aunque el instructor haya recargado la página. Sin los vuelos sin ubicar ni sus supuestos, que
 * solo se muestran en la preparación.
 */
export function definitionOf(world: WorldPayload): ExerciseDefinition {
  return {
    source: world.exercise.source,
    startTime: world.exercise.startTime,
    seed: world.setup.seed,
    aircraft: world.setup.aircraft,
    entries: world.entries,
    plans: world.setup.plans,
    traffic: null,
    language: world.exercise.language,
  };
}

/** `events/{id}`. Cada participante escribe solo los suyos, y nadie los cambia. */
export interface EventDoc {
  readonly step: number;
  readonly seq: number;
  readonly kind: SessionEvent['kind'];
  /** El resto del evento. */
  readonly payload: Readonly<Record<string, unknown>>;
  readonly authorUid: string;
  readonly role: StationRole;
  readonly updatedAt: number;
}

/**
 * Paso, autor y secuencia: único por evento, y ordena los documentos por paso. Si la red entrega
 * dos veces la misma escritura, cae en el mismo documento.
 */
export function eventDocId(event: SessionEvent): string {
  return `${String(event.step).padStart(9, '0')}-${event.author}-${event.seq}`;
}

export function toEventDoc(event: SessionEvent, role: StationRole, nowMs: number): EventDoc {
  const { step, seq, kind, author, ...rest } = event;
  // Firestore rechaza `undefined`; un viaje por JSON lo saca, y el evento ya es JSON puro.
  const payload = JSON.parse(JSON.stringify(rest)) as Record<string, unknown>;
  return { step, seq, kind, payload, authorUid: author, role, updatedAt: nowMs };
}

export function fromEventDoc(doc: EventDoc): SessionEvent {
  return { ...doc.payload, kind: doc.kind, step: doc.step, seq: doc.seq, author: doc.authorUid } as SessionEvent;
}

/** `snapshots/{paso}`: el id ordena por paso, para leer el último sin índice. */
export function snapshotDocId(step: number): string {
  return String(step).padStart(9, '0');
}

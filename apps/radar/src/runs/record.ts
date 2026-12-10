/**
 * El registro de un ejercicio terminado (N-08): el archivo que se descarga y el documento de
 * `radarRuns` (PLAN.md §5.1 y anexo B).
 *
 * Los dos llevan lo mismo: de dónde salió el tránsito, el resumen y el registro del motor (la base
 * usada, los sensores, la semilla, las aeronaves iniciales, los planes y los eventos). Ninguna
 * posición calculada: se recalculan al repetir (REQUISITOS.md §20.3). En la base el registro va
 * comprimido, para no acercarse al límite de 1 MiB por documento ni sumar un índice por cada
 * campo de la base usada.
 */

import type { Configuration, GeneratorRequest, UtcMinutes } from '@brunosilva9/atcsims-core';

import type { Language } from '@atcsims-radar/comms';
import type { RunLog, RunSummary } from '@atcsims-radar/session';

import { gzipJson } from '../lib/gzip.js';
import type { ReplayCheck } from '../session/protocol.js';
import type { AtcsimsOrigin, ExerciseDefinition, ExerciseSource } from '../world/definition.js';

export const RUNS_COLLECTION = 'radarRuns';
export const RUN_SCHEMA = 1;
/** Firestore admite hasta 1 MiB por documento: el registro comprimido deja margen para el resto. */
export const MAX_LOG_BYTES = 900_000;

/**
 * De dónde salió el tránsito. Del generador basta la petición: con su semilla da el mismo tránsito.
 * De ATCsimS (N-12), el id de la receta o el `Scenario` del enlace o del archivo.
 */
export type RunScenario =
  | {
      readonly kind: 'GENERATED';
      readonly configuration: Configuration;
      readonly runway: string | null;
      readonly request: GeneratorRequest;
    }
  | {
      readonly kind: 'ATCSIMS';
      readonly origin: AtcsimsOrigin;
      readonly name: string;
      readonly configuration: Configuration;
      readonly runway: string;
    }
  | { readonly kind: 'DEMO'; readonly count: number };

/** Lo que devuelve el motor al terminar, junto con el ejercicio que se corrió. */
export interface ClosedRun {
  readonly definition: ExerciseDefinition;
  readonly log: RunLog;
  readonly summary: RunSummary;
  readonly replay: ReplayCheck;
  /** Idioma de la radio al cerrar, que es el del HUD (D-10): el de las frases del registro. */
  readonly language: Language;
  /** Solo en la multipuesto (N-09): los uid de los controladores, que podrán leer el registro. */
  readonly students?: readonly string[];
}

export type RunMode = 'INDIVIDUAL' | 'MULTI';

/** El archivo descargable: JSON legible, con todo lo necesario para repetir. */
export interface RunFile {
  readonly schema: number;
  readonly mode: RunMode;
  readonly scenario: RunScenario;
  /** Hora UTC del comienzo, en minutos; null en la demostración. */
  readonly startTime: UtcMinutes | null;
  readonly language: Language;
  readonly summary: RunSummary;
  /** Si el registro repitió igual al cerrar (criterio 12). */
  readonly replayMatches: boolean;
  /** Los controladores de una sesión multipuesto; en el modo individual, nadie más que quien cierra. */
  readonly students?: readonly string[];
  readonly log: RunLog;
}

/** El documento de `radarRuns`: el archivo, con el registro comprimido y los campos de las reglas. */
export interface RunDocument extends Omit<RunFile, 'log' | 'students'> {
  readonly engineVersion: string;
  readonly finalStep: number;
  readonly finalHash: string;
  /** Las reglas exigen que sea quien escribe. */
  readonly closedBy: string;
  /** Quiénes pueden leerlo además de los instructores. */
  readonly studentUids: readonly string[];
  /** `RunLog` como JSON en gzip. */
  readonly log: Uint8Array;
  /** Tamaño del JSON sin comprimir, en bytes. */
  readonly logBytes: number;
  readonly createdAt: number;
  readonly updatedAt: number;
}

/** Por qué no se pudo guardar: la pantalla dice qué hacer en cada caso. */
export type SaveRunError = 'TOO_LARGE' | 'PERMISSION_DENIED' | 'OFFLINE' | 'GENERIC';

export class SaveRunFailure extends Error {
  readonly reason: SaveRunError;
  constructor(reason: SaveRunError) {
    super(reason);
    this.reason = reason;
  }
}

export function saveRunErrorOf(err: unknown): SaveRunError {
  if (err instanceof SaveRunFailure) return err.reason;
  const code = err instanceof Object && 'code' in err ? String(err.code) : '';
  if (code === 'permission-denied') return 'PERMISSION_DENIED';
  if (code === 'unavailable') return 'OFFLINE';
  return 'GENERIC';
}

export function runScenario(source: ExerciseSource): RunScenario {
  if (source.kind === 'DEMO') return { kind: 'DEMO', count: source.count };
  if (source.kind === 'ATCSIMS') {
    const { origin, name, configuration, runway } = source;
    return { kind: 'ATCSIMS', origin, name, configuration, runway };
  }
  return { kind: 'GENERATED', configuration: source.configuration, runway: source.runway, request: source.request };
}

export function runFile(run: ClosedRun): RunFile {
  return {
    schema: RUN_SCHEMA,
    mode: run.students === undefined ? 'INDIVIDUAL' : 'MULTI',
    scenario: runScenario(run.definition.source),
    startTime: run.definition.startTime,
    language: run.language,
    summary: run.summary,
    replayMatches: run.replay.matches,
    ...(run.students === undefined ? {} : { students: run.students }),
    log: run.log,
  };
}

/** El nombre corto del ejercicio en el archivo: la semilla, la receta o el escenario de ATCsimS. */
function scenarioTag(scenario: RunScenario): string {
  if (scenario.kind === 'DEMO') return 'demo';
  const text =
    scenario.kind === 'GENERATED' ? scenario.request.seed : scenario.origin.kind === 'BANK' ? scenario.origin.recipeId : scenario.origin.scenario.id;
  return text.replace(/[^A-Za-z0-9_-]+/g, '_').slice(0, 40) || (scenario.kind === 'GENERATED' ? 'semilla' : 'atcsims');
}

/** `radar-AAAAMMDD-HHMM-semilla.json`, con la hora local de quien descarga. */
export function runFileName(file: RunFile, now: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const date = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}`;
  return `radar-${date}-${scenarioTag(file.scenario)}.json`;
}

export async function runDocument(file: RunFile, uid: string, nowMs: number): Promise<RunDocument> {
  // Los controladores van en `studentUids`, el campo que miran las reglas.
  const { log, students, ...rest } = file;
  const packed = await gzipJson(log);
  return {
    ...rest,
    engineVersion: log.engineVersion,
    finalStep: log.finalStep,
    finalHash: log.finalHash,
    closedBy: uid,
    studentUids: students ?? [uid],
    log: packed.data,
    logBytes: packed.size,
    createdAt: nowMs,
    updatedAt: nowMs,
  };
}

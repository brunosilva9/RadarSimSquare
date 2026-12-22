/**
 * Plan de vuelo electrónico (CU-07, PLAN.md §4.7).
 *
 * Guarda lo autorizado: el plan presentado y cada autorización del controlador, en el momento en
 * que la da. No sabe dónde está la aeronave; eso lo dice la pista correlacionada.
 */

import type { Flight } from '@brunosilva9/atcsims-core';
import { compareText, type LevelReference, type RadarInstruction, type TurnDirection } from '@atcsims-radar/sim';

/** Casilla 8 del FPL: I (IFR), V (VFR), Y (IFR y después VFR), Z (VFR y después IFR). */
export type FlightRules = 'I' | 'V' | 'Y' | 'Z';

export type PlanStatus = 'PENDING' | 'ACTIVE' | 'TRANSFERRED' | 'FINISHED';

/** Lo que el instructor o el generador entregan para crear un plan. */
export interface PlanInput {
  /** El mismo identificador que la aeronave del ejercicio: el plan y la aeronave nacen del mismo vuelo. */
  readonly id: string;
  readonly callsign: string;
  readonly icaoType: string;
  readonly wake: string | null;
  readonly rules: FlightRules;
  readonly adep: string;
  readonly ades: string;
  /** Fixes de la ruta, en orden. */
  readonly route: readonly string[];
  readonly procedure: string | null;
  readonly requestedLevelFt: number;
  readonly tasKt: number | null;
  /** Null = se toma uno libre de los bloques SSR. */
  readonly assignedCode: string | null;
  /** Nivel autorizado al entrar al sector; null si el plan no lo trae. */
  readonly clearedLevelFt: number | null;
}

export type ClearedLateral =
  | { readonly mode: 'OWN_NAVIGATION' }
  | { readonly mode: 'HEADING'; readonly headingDeg: number; readonly turn: TurnDirection | null }
  | { readonly mode: 'TURN_BY'; readonly degrees: number; readonly turn: TurnDirection }
  | { readonly mode: 'DIRECT'; readonly fix: string }
  /**
   * Espera sobre un fix (N-21), con lo que dictó el controlador: el acercamiento en verdadero y el
   * viraje, o null si los dejó a lo publicado o a lo estándar.
   */
  | { readonly mode: 'HOLD'; readonly fix: string; readonly inboundDeg: number | null; readonly turn: TurnDirection | null };

/** Lo autorizado hoy. Cada cambio queda además en el historial. */
export interface Cleared {
  levelFt: number | null;
  reference: LevelReference;
  /** Paso en que se autorizó el nivel vigente; null si viene del plan. */
  levelStep: number | null;
  lateral: ClearedLateral;
  iasKt: number | null;
}

/** Una línea del historial del plan: autorización, cambio de estado o correlación. */
export type PlanEntry =
  | { readonly step: number; readonly kind: 'CREATED'; readonly author: string }
  | { readonly step: number; readonly kind: 'INSTRUCTION'; readonly author: string; readonly instructionId: string; readonly instruction: RadarInstruction }
  | { readonly step: number; readonly kind: 'STATUS'; readonly author: string; readonly status: PlanStatus }
  | { readonly step: number; readonly kind: 'UPDATED'; readonly author: string; readonly fields: readonly string[] }
  | { readonly step: number; readonly kind: 'CORRELATED'; readonly author: string; readonly trackId: number; readonly manual: boolean }
  | { readonly step: number; readonly kind: 'DECORRELATED'; readonly author: string; readonly trackId: number | null };

export interface FlightPlanRecord {
  readonly id: string;
  callsign: string;
  icaoType: string;
  wake: string | null;
  rules: FlightRules;
  adep: string;
  ades: string;
  route: string[];
  procedure: string | null;
  requestedLevelFt: number;
  tasKt: number | null;
  assignedCode: string;
  status: PlanStatus;
  cleared: Cleared;
  /** Pista correlacionada; null si no la hay. */
  trackId: number | null;
  /** Correlación automática permitida. El controlador la apaga al desasociar el plan a mano. */
  autoCorrelate: boolean;
  history: PlanEntry[];
}

/** Campos del plan que el controlador o el instructor pueden cambiar. */
export type PlanChanges = Partial<
  Pick<PlanInput, 'callsign' | 'icaoType' | 'wake' | 'rules' | 'adep' | 'ades' | 'route' | 'procedure' | 'requestedLevelFt' | 'tasKt'>
>;

/** Un bloque de la colección `ssrBlocks`. */
export interface SsrBlock {
  readonly base: string;
  readonly codes: readonly string[];
}

/** Primer código libre, recorriendo los bloques por su base y cada bloque en su orden. */
export function freeCode(blocks: readonly SsrBlock[], used: ReadonlySet<string>): string | null {
  const sorted = [...blocks].sort((a, b) => compareText(a.base, b.base));
  for (const block of sorted) for (const code of block.codes) if (!used.has(code)) return code;
  return null;
}

export function createPlan(input: PlanInput, assignedCode: string, step: number, author: string): FlightPlanRecord {
  return {
    id: input.id,
    callsign: input.callsign,
    icaoType: input.icaoType,
    wake: input.wake,
    rules: input.rules,
    adep: input.adep,
    ades: input.ades,
    route: [...input.route],
    procedure: input.procedure,
    requestedLevelFt: input.requestedLevelFt,
    tasKt: input.tasKt,
    assignedCode,
    status: 'PENDING',
    cleared: {
      levelFt: input.clearedLevelFt,
      reference: 'FL',
      levelStep: null,
      lateral: { mode: 'OWN_NAVIGATION' },
      iasKt: null,
    },
    trackId: null,
    autoCorrelate: true,
    history: [{ step, kind: 'CREATED', author }],
  };
}

/**
 * Plan desde un vuelo de ATCsimS. El nivel autorizado de entrada es el del primer fix del vuelo,
 * el que el instructor puso en el ejercicio; si no lo trae, queda sin nivel autorizado. Las reglas
 * de vuelo son IFR: los ejercicios de ATCsimS son de tránsito IFR en el TMA.
 */
export function planFromFlight(flight: Flight, wake: string | null): PlanInput {
  return {
    id: flight.id,
    callsign: flight.callsign,
    icaoType: flight.icaoType,
    wake,
    rules: 'I',
    adep: flight.adep,
    ades: flight.ades,
    route: flight.legs.map((leg) => leg.fix),
    procedure: flight.procedureIdent,
    requestedLevelFt: flight.cruiseLevelFt,
    tasKt: flight.tasKt > 0 ? flight.tasKt : null,
    assignedCode: /^[0-7]{4}$/.test(flight.ssr) ? flight.ssr : null,
    clearedLevelFt: flight.legs[0]?.levelFt ?? null,
  };
}

/** Registra una instrucción del controlador como autorización. */
export function recordInstruction(
  plan: FlightPlanRecord,
  step: number,
  author: string,
  instructionId: string,
  instruction: RadarInstruction,
): void {
  plan.history.push({ step, kind: 'INSTRUCTION', author, instructionId, instruction });
  const cleared = plan.cleared;
  switch (instruction.kind) {
    case 'LEVEL_CHANGE':
      cleared.levelFt = instruction.altitudeFt;
      cleared.reference = instruction.reference;
      cleared.levelStep = step;
      break;
    case 'HEADING':
      cleared.lateral = { mode: 'HEADING', headingDeg: instruction.headingDeg, turn: instruction.turn };
      break;
    case 'TURN_BY':
      cleared.lateral = { mode: 'TURN_BY', degrees: instruction.degrees, turn: instruction.turn };
      break;
    case 'DIRECT':
      cleared.lateral = { mode: 'DIRECT', fix: instruction.fix };
      break;
    case 'RESUME_OWN_NAVIGATION':
      cleared.lateral = { mode: 'OWN_NAVIGATION' };
      break;
    case 'HOLD':
      cleared.lateral = { mode: 'HOLD', fix: instruction.fix, inboundDeg: instruction.inboundDeg, turn: instruction.turn };
      break;
    case 'SPEED_RESTRICTION':
      cleared.iasKt = instruction.iasKt;
      break;
    case 'SQUAWK':
      plan.assignedCode = instruction.code;
      break;
    case 'IDENT':
    case 'CONTACT':
      // Quedan en el historial; no cambian lo autorizado.
      break;
  }
}

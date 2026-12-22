/**
 * Piloto automático (PLAN.md §4.5, CU-10).
 *
 * Toda instrucción del controlador pasa por el piloto: es lo que separa el nivel autorizado
 * (`fdp`) del que la aeronave tiene seleccionado y del que tiene de verdad. El piloto colaciona
 * tras una demora y ejecuta tras otra, sacadas del flujo PRNG de la aeronave. Como todos los
 * puestos calculan lo mismo, la ejecución no viaja por la red: solo la instrucción.
 *
 * Con pseudopiloto (N-09) la instrucción espera su respuesta: la acata o no con un evento propio,
 * que viaja como los demás, y la aeronave colaciona y ejecuta en ese paso.
 */

import type { AircraftState, AwaitingInstruction, PendingInstruction } from './aircraft.js';
import { pressureAltitudeFt } from './altitude.js';
import { declare } from './assumptions.js';
import { findFix, findHold, stepsFor, type SimBase } from './base.js';
import { normalizeDeg } from './detmath.js';
import { startHold } from './dynamics.js';
import { levelOutsideHold, type HoldNote } from './hold.js';
import { validateInstruction, type InstructionProblem, type RadarInstruction } from './instructions.js';
import { uniformBetween } from './prng.js';
import { EXECUTION_DELAY_S, READBACK_DELAY_S } from './provisional.js';

/**
 * Duración del IDENT: el transpondedor emite el pulso SPI durante 18 ± 1 s (OACI, Anexo 10,
 * volumen IV).
 */
export const IDENT_DURATION_S = 18;

export type NoticeKind =
  /** El piloto colacionó la instrucción. */
  | 'READBACK'
  /** El piloto respondió que no puede cumplirla; se descarta. */
  | 'UNABLE'
  /** La aeronave empezó la maniobra. */
  | 'EXECUTED'
  /** La instrucción iba a una aeronave que no existe. */
  | 'UNKNOWN_AIRCRAFT';

/**
 * Lo que el motor avisa en un paso, para las comunicaciones y la interfaz. No es parte del estado:
 * se deduce de él, así que un rehecho vuelve a producir los mismos avisos.
 */
export interface SimNotice {
  readonly step: number;
  readonly aircraftId: string;
  /** Null cuando el aviso no viene de una instrucción, como un evento del pseudopiloto. */
  readonly instructionId: string | null;
  readonly kind: NoticeKind;
  readonly problem: InstructionProblem | null;
  /** En la colación de una espera: de dónde saca su forma y si el nivel queda fuera de ella (N-21). */
  readonly hold?: HoldNote;
}

export function receiveInstruction(
  base: SimBase,
  ac: AircraftState,
  step: number,
  instructionId: string,
  instruction: RadarInstruction,
): void {
  const problem = validateInstruction(instruction) ?? problemWithState(base, ac, instruction);
  // Las dos demoras se sacan siempre, también si la instrucción es imposible: así el flujo de la
  // aeronave avanza igual sea cual sea el contenido de la instrucción.
  const readbackStep = step + stepsFor(uniformBetween(ac.pilot, READBACK_DELAY_S.min, READBACK_DELAY_S.max));
  const executeStep = readbackStep + stepsFor(uniformBetween(ac.pilot, EXECUTION_DELAY_S.min, EXECUTION_DELAY_S.max));
  ac.pilot.pending.push({
    instructionId,
    instruction,
    receivedStep: step,
    readbackStep,
    executeStep,
    problem,
    readbackDone: false,
  });
}

/** Con pseudopiloto: la instrucción espera su respuesta, sin demoras propias ni sorteos. */
export function awaitPilot(ac: AircraftState, step: number, instructionId: string, instruction: RadarInstruction): void {
  (ac.pilot.awaiting ??= []).push({ instructionId, instruction, receivedStep: step });
}

/**
 * El pseudopiloto contesta una instrucción que espera. Acatada, se colaciona y se ejecuta en este
 * paso (si es imposible, se colaciona como tal); no acatada, la aeronave sigue igual. Una respuesta
 * a algo que ya no espera, porque se contestó antes, no hace nada.
 */
export function answerInstruction(
  base: SimBase,
  ac: AircraftState,
  step: number,
  instructionId: string,
  accept: boolean,
  notices: SimNotice[] | null,
): void {
  const awaiting = ac.pilot.awaiting ?? [];
  const index = awaiting.findIndex((a) => a.instructionId === instructionId);
  if (index < 0) return;
  const item = awaiting.splice(index, 1)[0] as AwaitingInstruction;
  if (!accept) {
    notices?.push({ step, aircraftId: ac.id, instructionId, kind: 'UNABLE', problem: 'REFUSED' });
    return;
  }
  const problem = validateInstruction(item.instruction) ?? problemWithState(base, ac, item.instruction);
  // `runPilot` corre después de los eventos del paso: colaciona y ejecuta ahora.
  ac.pilot.pending.push({
    instructionId,
    instruction: item.instruction,
    receivedStep: item.receivedStep,
    readbackStep: step,
    executeStep: step,
    problem,
    readbackDone: false,
  });
}

/**
 * El pseudopiloto mueve la aeronave por su cuenta (CU-15): un incumplimiento o una contingencia.
 * No se colaciona porque nadie la pidió; el aviso no lleva instrucción.
 */
export function pilotAction(base: SimBase, ac: AircraftState, step: number, instruction: RadarInstruction, notices: SimNotice[] | null): void {
  const problem = validateInstruction(instruction) ?? problemWithState(base, ac, instruction);
  if (problem === null) execute(base, ac, instruction, step);
  notices?.push({ step, aircraftId: ac.id, instructionId: null, kind: problem === null ? 'EXECUTED' : 'UNABLE', problem });
}

function problemWithState(base: SimBase, ac: AircraftState, instruction: RadarInstruction): InstructionProblem | null {
  switch (instruction.kind) {
    case 'DIRECT':
    case 'HOLD':
      return findFix(base, instruction.fix) === undefined ? 'UNKNOWN_FIX' : null;
    case 'RESUME_OWN_NAVIGATION':
      return ac.routeIndex < ac.route.length ? null : 'NO_ROUTE_TO_RESUME';
    default:
      return null;
  }
}

/** Colaciona y ejecuta lo que corresponde en este paso, en el orden en que llegaron las instrucciones. */
export function runPilot(base: SimBase, ac: AircraftState, step: number, notices: SimNotice[] | null): void {
  if (ac.pilot.pending.length === 0) return;
  const remaining: PendingInstruction[] = [];
  for (const pending of ac.pilot.pending) {
    if (!pending.readbackDone && step >= pending.readbackStep) {
      pending.readbackDone = true;
      const readback = notice(step, ac, pending, pending.problem === null ? 'READBACK' : 'UNABLE');
      const instruction = pending.instruction;
      notices?.push(readback.kind === 'READBACK' && instruction.kind === 'HOLD' ? { ...readback, hold: holdNote(base, ac, instruction) } : readback);
      if (pending.problem !== null) continue;
    }
    if (pending.readbackDone && step >= pending.executeStep) {
      execute(base, ac, pending.instruction, step);
      notices?.push(notice(step, ac, pending, 'EXECUTED'));
      continue;
    }
    remaining.push(pending);
  }
  ac.pilot.pending = remaining;
}

function notice(step: number, ac: AircraftState, pending: PendingInstruction, kind: NoticeKind): SimNotice {
  return { step, aircraftId: ac.id, instructionId: pending.instructionId, kind, problem: pending.problem };
}

function execute(base: SimBase, ac: AircraftState, instruction: RadarInstruction, step: number): void {
  switch (instruction.kind) {
    case 'HEADING':
      ac.lateral = { mode: 'HEADING', headingDeg: normalizeDeg(instruction.headingDeg), turn: instruction.turn };
      return;
    case 'TURN_BY': {
      const signed = instruction.turn === 'LEFT' ? -instruction.degrees : instruction.degrees;
      ac.lateral = { mode: 'HEADING', headingDeg: normalizeDeg(ac.headingDeg + signed), turn: instruction.turn };
      return;
    }
    case 'LEVEL_CHANGE':
      if (instruction.reference === 'FL') {
        ac.targetAltFt = instruction.altitudeFt;
      } else {
        ac.targetAltFt = pressureAltitudeFt(instruction.altitudeFt, base.qnhHpa);
        declare(ac.assumptions, 'ALTITUDE_FROM_QNH_LINEAR');
      }
      return;
    case 'SPEED_RESTRICTION':
      ac.speed = instruction.iasKt === null ? { mode: 'PROFILE' } : { mode: 'ASSIGNED', iasKt: instruction.iasKt };
      return;
    case 'DIRECT': {
      // Un fix de la ruta todavía no sobrevolado: directo a él y sigue la ruta desde ahí.
      const index = ac.route.indexOf(instruction.fix, ac.routeIndex);
      if (index >= 0) {
        ac.routeIndex = index;
        ac.lateral = { mode: 'ROUTE' };
      } else {
        ac.lateral = { mode: 'DIRECT', fix: instruction.fix };
      }
      return;
    }
    case 'RESUME_OWN_NAVIGATION':
      ac.lateral = { mode: 'ROUTE' };
      return;
    case 'HOLD': {
      const hold = startHold(base, ac, instruction);
      ac.lateral = hold;
      if (hold.source === 'STANDARD') declare(ac.assumptions, 'STANDARD_HOLD', instruction.fix);
      return;
    }
    case 'SQUAWK':
      ac.transponder.code = instruction.code;
      return;
    case 'IDENT':
      ac.transponder.identUntilStep = step + stepsFor(IDENT_DURATION_S);
      return;
    case 'CONTACT':
      // El modelo de vuelo no cambia: la frecuencia no es parte del estado en la etapa 1.
      return;
  }
}

/**
 * Lo que el piloto sabe de una espera al colacionarla: si la va a volar como la dictaron, como está
 * publicada o como la estándar, y si el nivel al que va queda fuera de los niveles publicados de la
 * espera. Avisa y cumple: la decisión es del controlador (N-21).
 */
export function holdNote(base: SimBase, ac: AircraftState, instruction: Extract<RadarInstruction, { kind: 'HOLD' }>): HoldNote {
  const published = findHold(base, instruction.fix);
  const source = instruction.inboundDeg !== null ? 'INSTRUCTED' : published?.inboundDeg != null ? 'PUBLISHED' : 'STANDARD';
  return { source, levelOutside: levelOutsideHold(published, clearedLevelFt(base, ac), base.transitionAltitudeFt, base.qnhHpa) };
}

/**
 * El nivel al que el piloto sabe que va, en altitud de presión: el de la última autorización de
 * nivel que tiene pendiente o, sin ninguna, el que tiene seleccionado.
 */
export function clearedLevelFt(base: SimBase, ac: AircraftState): number {
  for (let i = ac.pilot.pending.length - 1; i >= 0; i--) {
    const pending = ac.pilot.pending[i] as PendingInstruction;
    const instruction = pending.instruction;
    if (pending.problem !== null || instruction.kind !== 'LEVEL_CHANGE') continue;
    return instruction.reference === 'FL' ? instruction.altitudeFt : pressureAltitudeFt(instruction.altitudeFt, base.qnhHpa);
  }
  return ac.targetAltFt;
}

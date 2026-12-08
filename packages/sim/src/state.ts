/**
 * Estado del motor y el paso de simulación (PLAN.md §4.2).
 *
 * `stepSim` avanza un paso en el orden fijo del plan: eventos de ese paso, piloto, dinámica. Los
 * sensores, el tracker y el FDP se suman en N-04 y N-06, en `session`. El estado completo es JSON:
 * un *snapshot* es `JSON.stringify(state)`.
 */

import { createAircraft, type AircraftSpec, type AircraftState } from './aircraft.js';
import type { SimBase } from './base.js';
import { stepAircraft } from './dynamics.js';
import { compareText } from './geo.js';
import type { RadarInstruction } from './instructions.js';
import { receiveInstruction, runPilot, type SimNotice } from './pilot.js';

export interface SimState {
  /** Pasos ya simulados. El paso que se simula a continuación es este número. */
  step: number;
  /** Semilla del ejercicio, entera. De ella salen todos los flujos PRNG. */
  readonly seed: number;
  /** Ordenadas por identificador: el orden de proceso no depende de cuándo llegó cada una. */
  aircraft: AircraftState[];
}

export function createSimState(seed: number): SimState {
  if (!Number.isInteger(seed)) throw new Error(`La semilla debe ser un entero: ${seed}.`);
  return { step: 0, seed, aircraft: [] };
}

export function addAircraft(base: SimBase, state: SimState, spec: AircraftSpec): AircraftState {
  if (state.aircraft.some((a) => a.id === spec.id)) throw new Error(`Aeronave repetida: ${spec.id}.`);
  const aircraft = createAircraft(base, state.seed, spec);
  state.aircraft.push(aircraft);
  state.aircraft.sort((a, b) => compareText(a.id, b.id));
  return aircraft;
}

/** Instrucción del controlador, programada para un paso. */
export interface InstructionEvent {
  readonly kind: 'INSTRUCTION';
  /** Paso en que se aplica. Se aplica en ese paso, no cuando llega. */
  readonly step: number;
  /** Uid de quien la dio; junto con `seq` ordena los eventos de un mismo paso. */
  readonly author: string;
  readonly seq: number;
  readonly aircraftId: string;
  readonly instructionId: string;
  readonly instruction: RadarInstruction;
}

/**
 * Acción del pseudopiloto sin instrucción: cambia el código del transpondedor por su cuenta
 * (N-06). El FDP no se entera hasta que el radar muestra el código nuevo.
 */
export interface PilotSquawkEvent {
  readonly kind: 'PILOT_SQUAWK';
  readonly step: number;
  readonly author: string;
  readonly seq: number;
  readonly aircraftId: string;
  readonly code: string;
}

/**
 * Una aeronave del ejercicio aparece en ese paso (N-08): el tránsito entra a su hora y no todo al
 * comienzo. Es un evento como los demás, así que la repetición y los otros puestos la ven entrar
 * en el mismo paso.
 */
export interface EnterEvent {
  readonly kind: 'ENTER';
  readonly step: number;
  readonly author: string;
  readonly seq: number;
  /** El de `spec`: ordena y filtra los eventos igual que los de una aeronave que ya está. */
  readonly aircraftId: string;
  readonly spec: AircraftSpec;
}

/** Eventos que entiende el motor. Crece con el pseudopiloto y el instructor (N-08, N-09). */
export type SimEvent = InstructionEvent | PilotSquawkEvent | EnterEvent;

/** Lo que todo evento de la sesión lleva para ordenarse, sea de `sim`, de `rdp` o de `fdp`. */
export interface EventKey {
  readonly step: number;
  readonly author: string;
  readonly seq: number;
}

/** Orden total de los eventos: paso, autor y secuencia (PLAN.md §4.2). */
export function compareEvents(a: EventKey, b: EventKey): number {
  return a.step - b.step || compareText(a.author, b.author) || a.seq - b.seq;
}

/**
 * Simula el paso `state.step` con los eventos de ese paso y deja `state.step` en el siguiente.
 * `notices`, si se pasa, recibe lo que el piloto colacionó o ejecutó.
 */
export function stepSim(
  base: SimBase,
  state: SimState,
  events: readonly SimEvent[],
  notices: SimNotice[] | null = null,
): void {
  const step = state.step;
  const ordered = events.length > 1 ? [...events].sort(compareEvents) : events;
  for (const event of ordered) {
    if (event.step !== step) throw new Error(`Evento del paso ${event.step} aplicado en el paso ${step}.`);
  }
  // Primero las que entran: una instrucción del mismo paso ya las encuentra, sea cual sea el
  // autor de cada evento.
  for (const event of ordered) {
    if (event.kind !== 'ENTER') continue;
    if (event.spec.id !== event.aircraftId) throw new Error(`Entrada de ${event.spec.id} con el identificador ${event.aircraftId}.`);
    addAircraft(base, state, event.spec);
  }
  for (const event of ordered) {
    if (event.kind === 'ENTER') continue;
    const ac = state.aircraft.find((a) => a.id === event.aircraftId);
    if (ac === undefined) {
      notices?.push({
        step,
        aircraftId: event.aircraftId,
        instructionId: event.kind === 'INSTRUCTION' ? event.instructionId : null,
        kind: 'UNKNOWN_AIRCRAFT',
        problem: null,
      });
      continue;
    }
    if (event.kind === 'PILOT_SQUAWK') {
      if (/^[0-7]{4}$/.test(event.code)) ac.transponder.code = event.code;
      continue;
    }
    receiveInstruction(base, ac, step, event.instructionId, event.instruction);
  }
  for (const ac of state.aircraft) {
    runPilot(base, ac, step, notices);
    stepAircraft(base, ac, step);
  }
  state.step = step + 1;
}

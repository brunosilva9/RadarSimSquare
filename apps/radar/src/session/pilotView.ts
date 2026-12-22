/**
 * Lo que ve el pseudopiloto de cada aeronave (N-09, CU-15).
 *
 * El pseudopiloto es el piloto: conoce el rumbo, el nivel y la velocidad reales de sus aeronaves y
 * las instrucciones que esperan su respuesta. Esta vista sale del estado real (`sim`) y por eso no
 * llega nunca a la pantalla del controlador, que solo ve lo observado y lo autorizado (AGENTS.md,
 * tres verdades separadas).
 */

import { clearedLevelFt, findHold, levelOutsideHold, type AircraftState, type RadarInstruction, type SimBase, type SimState } from '@atcsims-radar/sim';

export interface PilotInstruction {
  readonly instructionId: string;
  readonly instruction: RadarInstruction;
  /** Paso en que el controlador la dio. */
  readonly receivedStep: number;
  /**
   * En una espera: los niveles publicados, si el nivel al que va la aeronave queda fuera de ellos
   * (N-21). El pseudopiloto lo ve antes de contestar, para avisarlo como lo haría el piloto.
   */
  readonly holdLevelOutside: HoldLevelOutside | null;
}

export interface HoldLevelOutside {
  readonly lowerFt: number | null;
  readonly upperFt: number | null;
  /** Para escribir los límites como el controlador: pies hasta la transición, nivel de vuelo encima. */
  readonly transitionAltitudeFt: number;
}

export interface PilotAircraft {
  readonly id: string;
  readonly callsign: string;
  readonly icaoType: string;
  /** Rumbo verdadero, redondeado al grado. */
  readonly headingDeg: number;
  /** Altitud de presión y la seleccionada, redondeadas a 100 ft. */
  readonly altitudeFt: number;
  readonly targetAltFt: number;
  readonly tasKt: number;
  readonly squawk: string;
  readonly awaiting: readonly PilotInstruction[];
}

const round100 = (ft: number) => Math.round(ft / 100) * 100;

function holdLevelOutside(base: SimBase, ac: AircraftState, instruction: RadarInstruction): HoldLevelOutside | null {
  if (instruction.kind !== 'HOLD') return null;
  const outside = levelOutsideHold(findHold(base, instruction.fix), clearedLevelFt(base, ac), base.transitionAltitudeFt, base.qnhHpa);
  return outside === null ? null : { ...outside, transitionAltitudeFt: base.transitionAltitudeFt };
}

export function pilotView(sim: SimState, base: SimBase): PilotAircraft[] {
  return sim.aircraft.map((ac) => ({
    id: ac.id,
    callsign: ac.callsign,
    icaoType: ac.icaoType,
    headingDeg: Math.round(ac.headingDeg) % 360,
    altitudeFt: round100(ac.pressureAltFt),
    targetAltFt: round100(ac.targetAltFt),
    tasKt: Math.round(ac.tasKt),
    squawk: ac.transponder.code,
    awaiting: (ac.pilot.awaiting ?? []).map((a) => ({
      instructionId: a.instructionId,
      instruction: a.instruction,
      receivedStep: a.receivedStep,
      holdLevelOutside: holdLevelOutside(base, ac, a.instruction),
    })),
  }));
}

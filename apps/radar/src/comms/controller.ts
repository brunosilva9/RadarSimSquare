/**
 * Del lado del controlador (N-07): de la línea de órdenes a la transmisión que va al piloto.
 *
 * Todo sale de lo que ve el controlador en el cuadro del scope: el indicativo del plan
 * correlacionado, el modo C de la pista y lo autorizado. Nada de la verdad del simulador.
 */

import {
  parseCommand,
  type CommandError,
  type PhraseContext,
  type SpokenInstruction,
} from '@atcsims-radar/comms';
import type { ScopeFrame } from '@atcsims-radar/scope';
import type { RadarInstruction } from '@atcsims-radar/sim';

/**
 * Una línea del registro de comunicaciones. `SYSTEM` es un aviso de la frecuencia («no puede
 * cumplir», «no contesta») y `ALERT` una red de seguridad: se distinguen porque la alerta se busca
 * después, en el repaso del ejercicio, y no se puede perder entre los avisos.
 */
export interface CommsEntry {
  readonly id: string;
  readonly timeS: number;
  readonly from: 'CONTROLLER' | 'PILOT' | 'SYSTEM' | 'ALERT';
  readonly text: string;
}

/** Una transmisión lista para salir. */
export interface Prepared {
  readonly callsign: string;
  /** Como la dijo el controlador, rumbos en magnético: para la frase. */
  readonly spoken: readonly SpokenInstruction[];
  /** Como la ejecuta el piloto, rumbos en verdadero: para el simulador. */
  readonly instructions: readonly RadarInstruction[];
}

export type PrepareOutcome =
  | { readonly ok: true; readonly prepared: Prepared }
  | { readonly ok: false; readonly errors: readonly CommandError[]; readonly noTarget: boolean };

export interface PrepareInput {
  readonly line: string;
  readonly frame: ScopeFrame | null;
  /** Pista seleccionada: recibe las órdenes de una línea sin indicativo. */
  readonly selected: number | null;
  /** Variación magnética, positiva al este; null si la base no la tiene. */
  readonly variationDeg: number | null;
}

/** Arma la transmisión, o dice por qué no: una línea con errores no sale a medias. */
export function prepare(input: PrepareInput): PrepareOutcome {
  const parsed = parseCommand(input.line, { knownCallsigns: knownCallsigns(input.frame) });
  const callsign = parsed.callsign ?? (input.selected === null ? null : callsignOfTrack(input.frame, input.selected));
  if (parsed.errors.length > 0 || callsign === null) {
    return { ok: false, errors: parsed.errors, noTarget: callsign === null };
  }
  const context = contextFor(input.frame, callsign);
  return {
    ok: true,
    prepared: {
      callsign,
      spoken: parsed.instructions.map((instruction) => ({ instruction, context })),
      instructions: parsed.instructions.map((instruction) => toSimulator(instruction, input.variationDeg)),
    },
  };
}

/** Indicativo de una pista: el de su plan o, sin plan, el FlightID de modo S. */
export function callsignOfTrack(frame: ScopeFrame | null, trackId: number): string | null {
  if (frame === null) return null;
  const plan = frame.plans.find((p) => p.trackId === trackId);
  if (plan !== undefined) return plan.callsign;
  return frame.tracks.find((t) => t.id === trackId)?.flightId ?? null;
}

/** Cómo se nombra una pista en pantalla y en el registro: su indicativo o, sin ninguno, `T12`. */
export function trackName(frame: ScopeFrame | null, trackId: number): string {
  return callsignOfTrack(frame, trackId) ?? `T${trackId}`;
}

function knownCallsigns(frame: ScopeFrame | null): string[] {
  if (frame === null) return [];
  const flightIds = frame.tracks.map((t) => t.flightId).filter((id): id is string => id !== null);
  return [...frame.plans.map((p) => p.callsign), ...flightIds];
}

/**
 * Lo que la frase necesita: el modo C de la pista (o, sin él, el nivel autorizado) para decir
 * «ascienda» o «descienda», y la IAS autorizada, si la hay, para «aumente» o «reduzca».
 */
export function contextFor(frame: ScopeFrame | null, callsign: string): PhraseContext {
  const upper = callsign.toUpperCase();
  const plan = frame?.plans.find((p) => p.callsign.toUpperCase() === upper) ?? null;
  const track =
    frame?.tracks.find((t) => (plan !== null && plan.trackId === t.id) || t.flightId?.toUpperCase() === upper) ?? null;
  return {
    referenceLevelFt: track?.modeCFt ?? plan?.clearedLevelFt ?? null,
    currentIasKt: plan?.clearedIasKt ?? null,
  };
}

/**
 * El controlador da rumbos magnéticos y el simulador vuela verdaderos: verdadero = magnético +
 * variación (este positiva). Igual el acercamiento de una espera. Sin variación en la base, el
 * rumbo se toma como verdadero y la pantalla lo avisa.
 */
export function toSimulator(instruction: RadarInstruction, variationDeg: number | null): RadarInstruction {
  if (variationDeg === null) return instruction;
  if (instruction.kind === 'HEADING') return { ...instruction, headingDeg: toTrue(instruction.headingDeg, variationDeg) };
  if (instruction.kind === 'HOLD' && instruction.inboundDeg !== null) {
    return { ...instruction, inboundDeg: toTrue(instruction.inboundDeg, variationDeg) };
  }
  return instruction;
}

function toTrue(magneticDeg: number, variationDeg: number): number {
  const raw = (magneticDeg + variationDeg) % 360;
  return raw <= 0 ? raw + 360 : raw;
}

/**
 * Reloj común de una sesión multipuesto (N-09, PLAN.md §5.3).
 *
 * Ningún puesto manda la hora: el reloj es un ancla (un paso y la hora del servidor en que le
 * tocaba) más la velocidad, y cada puesto calcula el paso que corresponde a la hora del servidor
 * que estima. El reloj del equipo solo decide cuántos pasos simular, nunca su resultado, así que
 * las horas entran aquí como parámetros: el paquete sigue sin leer el reloj del sistema.
 */

import { DT_S, stepsFor } from '@atcsims-radar/sim';

/** Lo que dura un paso en ms reales a velocidad ×1. */
const STEP_MS = DT_S * 1000;

/** Margen provisional con que se programa un evento o un cambio del reloj, en s (PLAN.md §5.3). */
export const EVENT_MARGIN_S = 1;

export interface SessionClock {
  /** El paso que corresponde a `refServerMs`. */
  readonly refStep: number;
  /** Hora del servidor del paso de referencia, en ms desde la época. */
  readonly refServerMs: number;
  /** Segundos simulados por segundo real. */
  readonly speed: number;
  readonly paused: boolean;
}

export function startClock(step: number, serverMs: number, speed = 1): SessionClock {
  return { refStep: step, refServerMs: serverMs, speed, paused: false };
}

/**
 * El paso que corresponde a una hora del servidor. Antes del ancla se extrapola hacia atrás con la
 * misma velocidad: un puesto que recibe un cambio del reloj antes de que rija llega al ancla igual.
 */
export function clockStep(clock: SessionClock, serverMs: number): number {
  if (clock.paused) return clock.refStep;
  const steps = Math.floor(((serverMs - clock.refServerMs) * clock.speed) / STEP_MS);
  return Math.max(0, clock.refStep + steps);
}

/**
 * Pausar, reanudar o cambiar la velocidad. El cambio rige un margen después, para que llegue a
 * todos los puestos antes: todos se detienen en el mismo paso, y lo ya simulado no cambia.
 */
export function changeClock(
  clock: SessionClock,
  serverMs: number,
  change: { readonly speed?: number; readonly paused?: boolean },
  marginS: number = EVENT_MARGIN_S,
): SessionClock {
  const at = serverMs + marginS * 1000;
  return { refStep: clockStep(clock, at), refServerMs: at, speed: change.speed ?? clock.speed, paused: change.paused ?? clock.paused };
}

/** Una medición del desfase: cuándo se pidió la hora y cuándo llegó (reloj local), y la del servidor. */
export interface ClockSample {
  readonly sentMs: number;
  readonly serverMs: number;
  readonly receivedMs: number;
}

/**
 * Desfase del reloj local (hora del servidor − hora local), de la medición con menos demora: la
 * que menos se puede equivocar, porque el error es a lo sumo la mitad de esa demora. Null sin
 * mediciones.
 */
export function clockOffset(samples: readonly ClockSample[]): number | null {
  let best: ClockSample | null = null;
  for (const sample of samples) {
    if (best === null || sample.receivedMs - sample.sentMs < best.receivedMs - best.sentMs) best = sample;
  }
  return best === null ? null : best.serverMs - (best.sentMs + best.receivedMs) / 2;
}

/** El paso de un evento que se da ahora: el actual más el margen, para que llegue a tiempo a los demás. */
export function eventStep(currentStep: number, marginS: number = EVENT_MARGIN_S): number {
  return currentStep + stepsFor(marginS);
}

/**
 * Espera sobre un fix (N-21): de dónde sale su forma, qué entrada corresponde y a qué velocidad se
 * vuela. El guiado paso a paso está en `dynamics.ts`.
 *
 * La forma sale, por orden, de lo que dictó el controlador, de la espera publicada del fix
 * (`holdings` de ATCsimS, su N-27) y, si no hay ninguna de las dos, de la estándar de OACI
 * (PANS-OPS, Doc 8168): virajes a la derecha, acercamiento por la derrota con que la aeronave llega
 * al fix, alejamiento de 1 min hasta 14000 ft y de 1,5 min por encima, y la velocidad máxima de
 * espera de la tabla OACI. La estándar es un supuesto y se declara (RNF-10).
 *
 * Todo es JSON y determinista: las cuentas usan `detmath`.
 */

import { pressureAltitudeFt } from './altitude.js';
import { angleDiffDeg, normalizeDeg } from './detmath.js';
import type { TurnDirection } from './instructions.js';

/** Espera publicada, ya llevada al plano: el acercamiento en verdadero. */
export interface PlaneHold {
  readonly fix: string;
  /** Null = la base no tiene la forma de esta espera: se vuela la estándar. */
  readonly inboundDeg: number | null;
  readonly turn: TurnDirection | null;
  readonly legMinutes: number | null;
  /** Espera publicada por distancia: el alejamiento termina a esta distancia del fix. */
  readonly legNm: number | null;
  readonly maxIasKt: number | null;
  /** Niveles publicados, en pies; null = sin límite publicado. Hasta la altitud de transición son altitudes. */
  readonly lowerFt: number | null;
  readonly upperFt: number | null;
}

/**
 * Una espera como la guarda ATCsimS en `holdings`. Los campos de la forma son los de su N-27 y
 * todavía no están en el tipo de `core`: se leen sin confiar en que vengan.
 */
export interface HoldInput {
  readonly fix: string;
  readonly lowerLevelFt: number | null;
  readonly upperLevelFt: number | null;
  /** Rumbo magnético de acercamiento, de 1 a 360. */
  readonly inboundCourseDeg?: number | null;
  /** `'L'` o `'R'`. */
  readonly turn?: string | null;
  readonly legMinutes?: number | null;
  readonly legNm?: number | null;
  readonly maxIasKt?: number | null;
}

/** De dónde salió el acercamiento: lo dictó el controlador, estaba publicado o es el estándar. */
export type HoldSource = 'INSTRUCTED' | 'PUBLISHED' | 'STANDARD';

/** Entrada OACI, según el sector del rumbo con que la aeronave llega al fix. */
export type HoldEntry = 'DIRECT' | 'PARALLEL' | 'OFFSET';

export type HoldPhase =
  /** Hacia el fix, por su ruta o directo. */
  | 'TO_FIX'
  /** Viraje sobre el fix hacia el alejamiento. */
  | 'OUTBOUND_TURN'
  | 'OUTBOUND'
  /** Viraje hacia el acercamiento. */
  | 'INBOUND_TURN'
  /** Sobre la derrota de acercamiento, hasta el fix. */
  | 'INBOUND'
  /** Entrada paralela: alejamiento por el lado de afuera de la espera. */
  | 'PARALLEL_OUTBOUND'
  /** Entrada paralela: viraje hacia el lado de la espera y de vuelta al fix. */
  | 'PARALLEL_RETURN'
  /** Entrada desplazada: 30° del alejamiento, del lado de la espera. */
  | 'OFFSET_OUTBOUND';

/** La espera que vuela una aeronave: el modo lateral `HOLD`. */
export interface HoldTarget {
  readonly mode: 'HOLD';
  readonly fix: string;
  /** Acercamiento verdadero. */
  readonly inboundDeg: number;
  readonly turn: TurnDirection;
  readonly source: HoldSource;
  /** Tiempo de alejamiento publicado; null = el estándar según el nivel. */
  readonly legSeconds: number | null;
  readonly legNm: number | null;
  /** Velocidad máxima publicada; null = la de la tabla OACI. */
  readonly maxIasKt: number | null;
  /** Índice del fix en la ruta si la aeronave llega a él por su ruta; null = va directo. */
  readonly routeIndex: number | null;
  /** Null hasta la primera pasada por el fix. */
  readonly entry: HoldEntry | null;
  readonly phase: HoldPhase;
  /** Segundos en el tramo de alejamiento que está volando. */
  readonly elapsedS: number;
  /** Distancia al fix en el último paso: decide cuándo reducir y dónde termina un alejamiento por distancia. */
  readonly distanceNm: number;
}

/**
 * Velocidad máxima de espera de OACI (PANS-OPS, Doc 8168, vol. I): 230 kt hasta 14000 ft, 240 kt
 * hasta 20000 ft y 265 kt por encima. Sobre 34000 ft la tabla pasa a Mach 0,83, que este motor no
 * modela: en el TMA no se espera a ese nivel.
 */
export function holdingSpeedKt(pressureAltFt: number): number {
  if (pressureAltFt <= 14000) return 230;
  if (pressureAltFt <= 20000) return 240;
  return 265;
}

/** Alejamiento estándar de OACI: 1 min hasta 14000 ft y 1,5 min por encima. */
export function standardLegSeconds(pressureAltFt: number): number {
  return pressureAltFt <= 14000 ? 60 : 90;
}

/** Margen de los sectores de entrada (PANS-OPS permite 5° a cada lado del límite). */
export const OFFSET_SECTOR_DEG = 70;
export const PARALLEL_SECTOR_DEG = 110;

/**
 * El sector OACI del rumbo de llegada al fix. Con el alejamiento como referencia y medido hacia el
 * lado de la espera: hasta 70° es la desplazada; hasta 110° hacia el otro lado, la paralela; el
 * resto, la directa.
 */
export function entryFor(headingDeg: number, inboundDeg: number, turn: TurnDirection): HoldEntry {
  const outbound = normalizeDeg(inboundDeg + 180);
  const side = turn === 'RIGHT' ? 1 : -1;
  const relative = side * angleDiffDeg(headingDeg, outbound);
  if (relative >= 0 && relative <= OFFSET_SECTOR_DEG) return 'OFFSET';
  if (relative < 0 && relative >= -PARALLEL_SECTOR_DEG) return 'PARALLEL';
  return 'DIRECT';
}

/** Pasa la espera publicada de ATCsimS al plano: rumbo verdadero y sentido del viraje. */
export function planeHold(input: HoldInput, variationDeg: number | null): PlaneHold {
  const course = input.inboundCourseDeg;
  const valid = typeof course === 'number' && Number.isFinite(course) && course > 0 && course <= 360;
  const turn = input.turn === 'L' ? 'LEFT' : input.turn === 'R' ? 'RIGHT' : null;
  const positive = (v: number | null | undefined) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null);
  return {
    fix: input.fix,
    // Sin variación en la base, el rumbo publicado se toma como verdadero, igual que el que da el
    // controlador: la pantalla ya avisa que trabaja sin variación.
    inboundDeg: valid ? normalizeDeg(course + (variationDeg ?? 0)) : null,
    turn,
    legMinutes: positive(input.legMinutes),
    legNm: positive(input.legNm),
    maxIasKt: positive(input.maxIasKt),
    lowerFt: input.lowerLevelFt,
    upperFt: input.upperLevelFt,
  };
}

/** Lo que el piloto dice de la espera al colacionarla. */
export interface HoldNote {
  readonly source: HoldSource;
  /** Los niveles publicados de la espera, si el nivel autorizado queda fuera de ellos; si no, null. */
  readonly levelOutside: { readonly lowerFt: number | null; readonly upperFt: number | null } | null;
}

/** Margen para decir que un nivel está fuera de la espera: el redondeo de una autorización. */
const LEVEL_MARGIN_FT = 100;

/**
 * Si el nivel autorizado (altitud de presión) queda fuera de los niveles publicados de la espera.
 * Hasta la altitud de transición los límites son altitudes y se llevan a presión con el QNH.
 */
export function levelOutsideHold(
  hold: PlaneHold | undefined,
  clearedPressureFt: number,
  transitionAltitudeFt: number,
  qnhHpa: number,
): HoldNote['levelOutside'] {
  if (hold === undefined || (hold.lowerFt === null && hold.upperFt === null)) return null;
  const toPressure = (ft: number) => (ft <= transitionAltitudeFt ? pressureAltitudeFt(ft, qnhHpa) : ft);
  const below = hold.lowerFt !== null && clearedPressureFt < toPressure(hold.lowerFt) - LEVEL_MARGIN_FT;
  const above = hold.upperFt !== null && clearedPressureFt > toPressure(hold.upperFt) + LEVEL_MARGIN_FT;
  return below || above ? { lowerFt: hold.lowerFt, upperFt: hold.upperFt } : null;
}

/**
 * Medición de rumbo y distancia (BRL, REQUISITOS.md CU-01).
 *
 * El norte del plano local es el verdadero en el centro y se aparta alrededor de 1° a 100 NM
 * (PLAN.md §4.4), irrelevante para instrucción. El rumbo magnético necesita la variación de la
 * base; sin ella, la medición se da en verdadero y lo dice: no se supone una variación.
 */

import type { ScopePoint } from './frame.js';

export type BearingReference = 'MAGNETIC' | 'TRUE';

export interface Measurement {
  readonly distanceNm: number;
  /** En [0, 360). */
  readonly bearingDeg: number;
  readonly reference: BearingReference;
}

const normalize = (deg: number) => ((deg % 360) + 360) % 360;

/** `variationDeg`: positiva al este, como en la base; null si la base no la tiene. */
export function measure(from: ScopePoint, to: ScopePoint, variationDeg: number | null): Measurement {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const trueDeg = normalize((Math.atan2(dx, dy) * 180) / Math.PI);
  return {
    distanceNm: Math.hypot(dx, dy),
    // Variación este: el norte magnético queda al este del verdadero y el rumbo magnético es menor.
    bearingDeg: variationDeg === null ? trueDeg : normalize(trueDeg - variationDeg),
    reference: variationDeg === null ? 'TRUE' : 'MAGNETIC',
  };
}

/** Tres cifras, como se dice un rumbo: 5° → «005», 359,6° → «360». */
export function formatBearing(deg: number): string {
  const rounded = Math.round(normalize(deg));
  return String(rounded === 0 ? 360 : rounded).padStart(3, '0');
}

/** Una décima bajo 10 NM, donde importa; enteros más lejos. */
export function formatDistance(nm: number): string {
  return nm < 10 ? nm.toFixed(1) : String(Math.round(nm));
}

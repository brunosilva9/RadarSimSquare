/**
 * Altitud de presión y altitud QNH (PLAN.md §4.5).
 *
 * La verdad del motor es la altitud de presión: la que marca un altímetro calado en 1013,25 hPa.
 * Bajo la altitud de transición, una autorización en altitud se convierte con el QNH del ejercicio
 * con unos 27 ft por hPa. Es una aproximación lineal, válida en las altitudes del TMA, y quien la
 * usa la declara (`ALTITUDE_FROM_QNH_LINEAR`).
 */

export const STANDARD_PRESSURE_HPA = 1013.25;
export const FT_PER_HPA = 27;

/** Con QNH bajo, la altitud de presión es mayor que la altitud: el altímetro estándar marca de más. */
export function pressureAltitudeFt(altitudeFt: number, qnhHpa: number): number {
  return altitudeFt + (STANDARD_PRESSURE_HPA - qnhHpa) * FT_PER_HPA;
}

export function altitudeFromPressureFt(pressureAltFt: number, qnhHpa: number): number {
  return pressureAltFt - (STANDARD_PRESSURE_HPA - qnhHpa) * FT_PER_HPA;
}

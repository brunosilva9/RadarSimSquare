/**
 * Pulso del blanco con IDENT (SPI) y parpadeo de las alertas.
 *
 * Mientras el piloto tiene IDENT activado, el blanco se enciende en rojo una fracción de segundo y
 * vuelve a su color, una vez por período. Es un pulso y no un parpadeo: sube y baja con una curva
 * suave en lugar de saltar entre encendido y apagado, para que no se confunda con el rojo
 * parpadeante de una alerta (STCA, MSAW). Decisión del usuario del 2026-12-10 (D-09).
 */

export const IDENT_PULSE_PERIOD_MS = 1000;
/** Encendido, brillo sostenido y apagado; el resto del período el blanco tiene su color. */
const RISE_MS = 100;
const HOLD_MS = 150;
const FALL_MS = 400;

/** Intensidad del rojo en el instante `timeMs`, de 0 (color del blanco) a 1 (rojo pleno). */
export function identPulse(timeMs: number, periodMs: number = IDENT_PULSE_PERIOD_MS): number {
  const t = ((timeMs % periodMs) + periodMs) % periodMs;
  if (t < RISE_MS) return Math.sin((Math.PI / 2) * (t / RISE_MS));
  if (t < RISE_MS + HOLD_MS) return 1;
  if (t < RISE_MS + HOLD_MS + FALL_MS) return 0.5 * (1 + Math.cos((Math.PI * (t - RISE_MS - HOLD_MS)) / FALL_MS));
  return 0;
}

/** Período del parpadeo de las alertas: medio segundo encendido y medio apagado. */
export const ALERT_BLINK_PERIOD_MS = 1000;

/**
 * Parpadeo de una alerta (STCA, discrepancia de nivel) en el instante `timeMs`: 1 encendido y 0
 * apagado, sin curva. Es el rojo parpadeante que el pulso del IDENT evita a propósito (D-09): el
 * controlador tiene que poder distinguir de un vistazo una cosa de la otra.
 */
export function alertBlink(timeMs: number, periodMs: number = ALERT_BLINK_PERIOD_MS): number {
  const t = ((timeMs % periodMs) + periodMs) % periodMs;
  return t < periodMs / 2 ? 1 : 0;
}

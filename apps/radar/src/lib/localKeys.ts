/**
 * Claves de localStorage del radar.
 *
 * El radar se publica en el mismo origen que ATCsimS (brunosilva9.github.io), así que comparten
 * localStorage. El prefijo `radar.` evita pisar una clave de ATCsimS o leer una suya por error.
 * La sesión de Firebase Auth sí se comparte a propósito: es la misma cuenta.
 */
export function localKey(name: string): string {
  return `radar.${name}`;
}

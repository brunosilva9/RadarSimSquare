/**
 * ⚠ VALORES PROVISIONALES ⚠
 *
 * Ninguno de estos números viene del ATC ni de la base de ATCsimS: son supuestos razonables para
 * que el motor funcione mientras no haya datos reales (RNF-11). Cada uno dice de dónde salió. Se
 * reemplazan cuando el ATC entregue los valores de la dependencia; no se usan fuera de `sim`.
 */

import type { AircraftCategory } from '@brunosilva9/atcsims-core';

export const PROVISIONAL_SOURCE = 'Provisional del radar: pendiente de validar con el ATC';

/**
 * Aceleración y desaceleración horizontal, en nudos por segundo. Orden de magnitud de un avión
 * de cada categoría en área terminal; la tabla de performance de ATCsimS no la trae.
 */
export const ACCELERATION_KT_PER_S: Readonly<Record<AircraftCategory, number>> = {
  jet: 1.5,
  turbohelice: 1,
  piston: 0.7,
};

/**
 * Aceleración vertical, en pies por segundo al cuadrado (unos 0,1 g). Decide cuánto tarda la
 * aeronave en tomar su régimen y desde qué distancia empieza a nivelar.
 */
export const VERTICAL_ACCELERATION_FT_PER_S2 = 3;

/** Demora del piloto automático entre recibir una instrucción y colacionarla, en segundos. */
export const READBACK_DELAY_S = { min: 2, max: 5 } as const;

/** Demora entre la colación y el comienzo de la maniobra, en segundos. */
export const EXECUTION_DELAY_S = { min: 1, max: 4 } as const;

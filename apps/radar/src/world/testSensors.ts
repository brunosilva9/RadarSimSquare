/**
 * Sensores de prueba, para ver la presentación mientras la base no tenga la posición de las
 * antenas (ATCsimS N-13, backlog N-02).
 *
 * No son las antenas reales y no lo pretenden: están en el centro del plano y sus valores son
 * supuestos. Solo se usan si el controlador lo pide en pantalla, y mientras se usan la pantalla lo
 * dice. Cuando la base tenga antenas, se usan las de la base y esta opción desaparece.
 */

import { PSR_DEFAULTS, SSR_DEFAULTS, type SensorConfig } from '@atcsims-radar/rdp';

/** Elevación supuesta de la antena: define el horizonte radar. */
export const TEST_SENSOR_ELEVATION_FT = 2000;
export const TEST_PSR_RANGE_NM = 60;
export const TEST_MSSR_RANGE_NM = 200;
export const TEST_SENSOR_RPM = 15;

export function testSensors(): SensorConfig[] {
  const site = { x: 0, y: 0, elevationFt: TEST_SENSOR_ELEVATION_FT, rpm: TEST_SENSOR_RPM };
  return [
    { id: 'prueba-psr', kind: 'PSR', modeS: false, rangeNm: TEST_PSR_RANGE_NM, params: PSR_DEFAULTS, ...site },
    { id: 'prueba-mssr', kind: 'SSR', modeS: true, rangeNm: TEST_MSSR_RANGE_NM, params: SSR_DEFAULTS, ...site },
  ];
}

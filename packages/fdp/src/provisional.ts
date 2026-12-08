/**
 * ⚠ VALORES PROVISIONALES ⚠
 *
 * Los usa el FDP mientras el ATC no entregue los de la dependencia (RNF-11). Cada uno dice de dónde
 * salió. No se usan fuera de `fdp`.
 */

export const PROVISIONAL_SOURCE = 'Provisional del radar: pendiente de validar con el ATC';

/**
 * Diferencia entre el modo C y el nivel autorizado desde la que hay discrepancia, en pies. Es la
 * tolerancia de PANS-ATM (Doc 4444, 8.5.5.1) fuera del espacio RVSM: ±90 m (300 ft). Falta que el
 * ATC confirme la que usa la dependencia.
 */
export const LEVEL_TOLERANCE_FT = 300;

/**
 * Segundos después de una autorización de nivel en que no se avisa discrepancia: el piloto colaciona
 * y empieza a cambiar de nivel en unos segundos, y el modo C tarda un par de barridos en mostrarlo.
 */
export const CLEARANCE_GRACE_S = 30;

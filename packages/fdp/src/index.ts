/**
 * Planes de vuelo, autorizaciones, estados y correlación con las pistas de `rdp`.
 *
 * Guarda lo autorizado, que no siempre coincide con lo que la aeronave hace (`sim`) ni con lo que
 * el radar muestra (`rdp`): esa diferencia es la que el controlador tiene que detectar
 * (PLAN.md §4.7). Determinista.
 */
export * from './provisional.js';
export * from './plan.js';
export * from './state.js';
export * from './views.js';

/**
 * Vigilancia: sensores PSR y SSR, plots, seguimiento de pistas, redes de seguridad y avisos.
 *
 * Es lo que el controlador ve. Lee la verdad de `sim` solo para generar plots; el tracker y todo lo
 * que sigue trabajan con plots, como un RDP real (PLAN.md §4.6). Determinista.
 */
export * from './provisional.js';
export * from './safety.js';
export * from './sensor.js';
export * from './tracker.js';
export * from './state.js';

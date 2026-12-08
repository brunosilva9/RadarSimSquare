/**
 * Motor de vuelo y modelo de piloto: el estado real de cada aeronave.
 *
 * Es la única de las tres verdades que sabe dónde está de verdad cada avión, y por eso nadie más
 * que `rdp` la lee (a través de una vista mínima, para generar plots). Determinista: sin
 * `Math.random`, sin reloj del equipo y sin las funciones trascendentes de `Math`, que pueden
 * diferir en el último bit entre navegadores (skill `motor-determinista`, PLAN.md §4.3).
 *
 * El modelo de vuelo llega en N-03.
 */
export {};

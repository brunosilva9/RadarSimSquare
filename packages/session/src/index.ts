/**
 * Une `sim`, `rdp` y `fdp` en una sesión: reloj de pasos, registro de eventos, snapshots, rehecho
 * y repetición.
 *
 * Las posiciones no viajan por la red: cada puesto corre su copia del motor con los mismos
 * eventos y llega al mismo estado (REQUISITOS.md §20). Corre en un Web Worker del navegador y
 * también en Node, para las pruebas. Determinista.
 *
 * Corre `sim` (N-03), `rdp` (N-04) y `fdp` (N-06). El registro y la repetición llegaron con N-08;
 * el reloj común y el puesto de la multipuesto, con N-09.
 */

export * from './clock.js';
export * from './run.js';
export * from './session.js';
export * from './station.js';

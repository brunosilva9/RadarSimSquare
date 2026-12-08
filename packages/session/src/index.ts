/**
 * Une `sim`, `rdp` y `fdp` en una sesión: reloj de pasos, registro de eventos, snapshots, rehecho
 * y repetición.
 *
 * Las posiciones no viajan por la red: cada puesto corre su copia del motor con los mismos
 * eventos y llega al mismo estado (REQUISITOS.md §20). Corre en un Web Worker del navegador y
 * también en Node, para las pruebas. Determinista.
 *
 * Hoy corre `sim` (N-03) y `rdp` (N-04); `fdp` se suma en N-06 y la multipuesto en N-09.
 */

export * from './session.js';

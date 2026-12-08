/**
 * Une `sim`, `rdp` y `fdp` en una sesión: reloj de pasos, registro de eventos, snapshots, rehecho
 * y repetición.
 *
 * Las posiciones no viajan por la red: cada puesto corre su copia del motor con los mismos
 * eventos y llega al mismo estado (REQUISITOS.md §20). Corre en un Web Worker del navegador y
 * también en Node, para las pruebas. Determinista.
 *
 * La versión mínima llega en N-03; la multipuesto, en N-09.
 */
export {};

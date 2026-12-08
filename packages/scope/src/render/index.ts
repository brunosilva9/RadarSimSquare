/**
 * Dibujo del scope con PixiJS. Se importa aparte de la entrada pura (`@atcsims-radar/scope`) para
 * que las pruebas y el Web Worker no carguen PixiJS, y para que la aplicación lo traiga bajo
 * demanda con `import()`.
 */

export * from './scope.js';

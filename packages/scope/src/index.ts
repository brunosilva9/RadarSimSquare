/**
 * Presentación radar: lo que se dibuja y cómo se interactúa con ello.
 *
 * Recibe modelos de vista ya calculados por `rdp` y `fdp`, y no contiene lógica de dominio ni lee
 * el estado real del motor (skill `interfaz-radar`, PLAN.md §4.9). Esta entrada es pura y se prueba
 * sin navegador; el dibujo con PixiJS está en `@atcsims-radar/scope/render`, que la aplicación
 * carga bajo demanda.
 */

export * from './frame.js';
export * from './hold.js';
export * from './label.js';
export * from './layout.js';
export * from './measure.js';
export * from './measureTool.js';
export * from './options.js';
export * from './palette.js';
export * from './presentation.js';
export * from './pulse.js';
export * from './videomap.js';
export * from './view.js';

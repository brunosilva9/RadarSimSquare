/**
 * Vista del scope: qué parte del plano se ve y a qué escala.
 *
 * El plano local está en NM con el norte hacia arriba (y crece al norte); la pantalla en píxeles
 * CSS con y hacia abajo. Todo lo que dibuja el scope pasa por `toScreen`, y toda interacción del
 * puntero por `toWorld`.
 */

export interface Viewport {
  /** Punto del plano en el centro de la pantalla, en NM. */
  readonly centerX: number;
  readonly centerY: number;
  readonly nmPerPx: number;
  readonly widthPx: number;
  readonly heightPx: number;
}

export interface ScreenPoint {
  readonly sx: number;
  readonly sy: number;
}

/**
 * Escalas de la posición: el alcance es el radio que cabe en el lado corto de la pantalla.
 * La más corta sirve para la final; la más larga, para ver la cobertura de un radar en ruta.
 */
export const RANGE_PRESETS_NM = [5, 10, 20, 30, 40, 60, 80, 120, 160, 250] as const;

const MIN_RANGE_NM: number = RANGE_PRESETS_NM[0];
const MAX_RANGE_NM: number = RANGE_PRESETS_NM[RANGE_PRESETS_NM.length - 1] as number;

export function toScreen(view: Viewport, x: number, y: number): ScreenPoint {
  return {
    sx: view.widthPx / 2 + (x - view.centerX) / view.nmPerPx,
    sy: view.heightPx / 2 - (y - view.centerY) / view.nmPerPx,
  };
}

export function toWorld(view: Viewport, sx: number, sy: number): { readonly x: number; readonly y: number } {
  return {
    x: view.centerX + (sx - view.widthPx / 2) * view.nmPerPx,
    y: view.centerY - (sy - view.heightPx / 2) * view.nmPerPx,
  };
}

const shortSide = (view: Pick<Viewport, 'widthPx' | 'heightPx'>) => Math.max(1, Math.min(view.widthPx, view.heightPx));

/** Radio visible en NM, en el lado corto. */
export function rangeOf(view: Viewport): number {
  return (shortSide(view) / 2) * view.nmPerPx;
}

function clampNmPerPx(view: Pick<Viewport, 'widthPx' | 'heightPx'>, nmPerPx: number): number {
  const half = shortSide(view) / 2;
  return Math.min(MAX_RANGE_NM / half, Math.max(MIN_RANGE_NM / half, nmPerPx));
}

export function createViewport(widthPx: number, heightPx: number, rangeNm: number, centerX = 0, centerY = 0): Viewport {
  const size = { widthPx, heightPx };
  return { centerX, centerY, widthPx, heightPx, nmPerPx: clampNmPerPx(size, rangeNm / (shortSide(size) / 2)) };
}

/** Cambia el tamaño de la pantalla conservando el centro y el alcance. */
export function resize(view: Viewport, widthPx: number, heightPx: number): Viewport {
  return createViewport(widthPx, heightPx, rangeOf(view), view.centerX, view.centerY);
}

export function withRange(view: Viewport, rangeNm: number): Viewport {
  return createViewport(view.widthPx, view.heightPx, rangeNm, view.centerX, view.centerY);
}

/**
 * Acerca (`factor` > 1) o aleja alrededor de un punto de la pantalla, que queda bajo el puntero:
 * es lo que espera quien hace zoom con la rueda sobre un blanco.
 */
export function zoomAt(view: Viewport, factor: number, sx: number, sy: number): Viewport {
  const anchor = toWorld(view, sx, sy);
  const nmPerPx = clampNmPerPx(view, view.nmPerPx / factor);
  return {
    ...view,
    nmPerPx,
    centerX: anchor.x - (sx - view.widthPx / 2) * nmPerPx,
    centerY: anchor.y + (sy - view.heightPx / 2) * nmPerPx,
  };
}

/** Desplaza el plano con el puntero: arrastrar a la derecha muestra lo que está al oeste. */
export function panBy(view: Viewport, dxPx: number, dyPx: number): Viewport {
  return { ...view, centerX: view.centerX - dxPx * view.nmPerPx, centerY: view.centerY + dyPx * view.nmPerPx };
}

/** La escala predefinida siguiente (`direction` 1, más alcance) o anterior (−1). */
export function nextRange(view: Viewport, direction: 1 | -1): number {
  const current = rangeOf(view);
  // Un margen evita quedarse en la misma escala por redondeo.
  if (direction > 0) return RANGE_PRESETS_NM.find((r) => r > current * 1.001) ?? MAX_RANGE_NM;
  return [...RANGE_PRESETS_NM].reverse().find((r) => r < current * 0.999) ?? MIN_RANGE_NM;
}

/** Espaciado de los anillos de distancia para el alcance visible: entre 3 y 8 anillos. */
export function ringSpacingNm(view: Viewport): number {
  const range = rangeOf(view);
  for (const step of [1, 2, 5, 10, 20, 25, 50]) if (range / step <= 8) return step;
  return 100;
}

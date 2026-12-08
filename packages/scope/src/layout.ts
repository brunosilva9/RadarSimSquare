/**
 * Geometría de pantalla del scope: cajas de etiqueta, línea guía, rótulos que no se enciman y
 * qué hay bajo el puntero.
 *
 * Está separada del dibujo para probarla sin PixiJS: el dibujo y la interacción usan las mismas
 * cajas, así que lo que se ve es lo que se puede agarrar.
 */

import { lineText, type LabelField, type LabelLine } from './label.js';

export interface Box {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/** Medidas de la fuente de datos: es monoespaciada, así que un ancho de carácter basta. */
export interface TextMetrics {
  readonly charWidth: number;
  readonly lineHeight: number;
}

/** Desplazamiento de la etiqueta respecto del blanco, en píxeles. Lo cambia el controlador al arrastrarla. */
export interface LabelOffset {
  readonly dx: number;
  readonly dy: number;
}

/** Arriba a la derecha del blanco: no tapa el símbolo ni el vector, que suele apuntar a otro lado. */
export const DEFAULT_LABEL_OFFSET: LabelOffset = { dx: 14, dy: -14 };

/** Margen alrededor del texto de la etiqueta, para el recuadro y para agarrarla. */
export const LABEL_PADDING = 2;

/** Radio en que un clic cuenta como sobre el blanco, en píxeles. */
export const TARGET_HIT_RADIUS = 8;

/**
 * Caja de la etiqueta: su esquina inferior izquierda queda en el punto desplazado, de modo que el
 * desplazamiento por defecto la deja por encima del blanco.
 */
export function labelBox(sx: number, sy: number, offset: LabelOffset, lines: readonly LabelLine[], metrics: TextMetrics): Box {
  const chars = Math.max(0, ...lines.map((l) => lineText(l).length));
  const w = chars * metrics.charWidth + 2 * LABEL_PADDING;
  const h = lines.length * metrics.lineHeight + 2 * LABEL_PADDING;
  return { x: sx + offset.dx, y: sy + offset.dy - h, w, h };
}

/** Caja de una celda de la etiqueta: el campo que el controlador toca para dar una instrucción. */
export interface CellBox {
  readonly field: LabelField;
  readonly box: Box;
}

/**
 * Cajas de las celdas, con la misma cuenta de columnas que el dibujo: cada celda empieza un carácter
 * después de la anterior. El espacio entre celdas no es de ninguna.
 */
export function labelCellBoxes(box: Box, lines: readonly LabelLine[], metrics: TextMetrics): CellBox[] {
  const cells: CellBox[] = [];
  lines.forEach((line, row) => {
    let column = 0;
    for (const cell of line) {
      cells.push({
        field: cell.field,
        box: {
          x: box.x + LABEL_PADDING + column * metrics.charWidth,
          y: box.y + LABEL_PADDING + row * metrics.lineHeight,
          w: cell.text.length * metrics.charWidth,
          h: metrics.lineHeight,
        },
      });
      column += cell.text.length + 1;
    }
  });
  return cells;
}

/**
 * Extremo de la línea guía en el borde de la caja: el punto de la caja más cercano al blanco.
 * Null si el blanco está dentro de la caja o tan cerca que la línea no se vería.
 */
export function leaderEnd(sx: number, sy: number, box: Box, minLengthPx = 4): { readonly x: number; readonly y: number } | null {
  const x = Math.min(Math.max(sx, box.x), box.x + box.w);
  const y = Math.min(Math.max(sy, box.y), box.y + box.h);
  return Math.hypot(x - sx, y - sy) < minLengthPx ? null : { x, y };
}

function overlaps(a: Box, b: Box): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

/**
 * Rótulos que caben sin encimarse, en orden de prioridad: el primero siempre entra. Con una grilla
 * de celdas del tamaño típico de un rótulo, cada caja se compara solo con sus vecinas, así que
 * alcanza para cientos de fixes en cada cuadro de un zoom.
 */
export function placeWithoutOverlap(boxes: readonly Box[], cellPx = 64): boolean[] {
  const grid = new Map<string, Box[]>();
  const cellsOf = (b: Box) => {
    const keys: string[] = [];
    for (let i = Math.floor(b.x / cellPx); i <= Math.floor((b.x + b.w) / cellPx); i++) {
      for (let j = Math.floor(b.y / cellPx); j <= Math.floor((b.y + b.h) / cellPx); j++) keys.push(`${i}:${j}`);
    }
    return keys;
  };
  return boxes.map((box) => {
    const keys = cellsOf(box);
    if (keys.some((k) => grid.get(k)?.some((other) => overlaps(box, other)))) return false;
    for (const k of keys) {
      const list = grid.get(k);
      if (list === undefined) grid.set(k, [box]);
      else list.push(box);
    }
    return true;
  });
}

export interface TrackLayout {
  readonly trackId: number;
  readonly sx: number;
  readonly sy: number;
  readonly label: Box;
  readonly cells: readonly CellBox[];
}

/** En la etiqueta, el campo bajo el puntero y su caja; null en el margen o entre celdas. */
export type Hit =
  | { readonly kind: 'LABEL'; readonly trackId: number; readonly cell: CellBox | null }
  | { readonly kind: 'TARGET'; readonly trackId: number };

const inside = (box: Box, x: number, y: number) => x >= box.x && x <= box.x + box.w && y >= box.y && y <= box.y + box.h;

/**
 * Qué hay bajo el puntero. Las etiquetas primero y la última dibujada antes, porque es la que se ve
 * encima; después el blanco más cercano dentro del radio.
 */
export function hitTest(layouts: readonly TrackLayout[], x: number, y: number): Hit | null {
  for (let i = layouts.length - 1; i >= 0; i--) {
    const layout = layouts[i] as TrackLayout;
    if (inside(layout.label, x, y)) {
      const cell = layout.cells.find((c) => inside(c.box, x, y)) ?? null;
      return { kind: 'LABEL', trackId: layout.trackId, cell };
    }
  }
  let best: Hit | null = null;
  let bestDistance = TARGET_HIT_RADIUS;
  for (const layout of layouts) {
    const d = Math.hypot(layout.sx - x, layout.sy - y);
    if (d <= bestDistance) {
      best = { kind: 'TARGET', trackId: layout.trackId };
      bestDistance = d;
    }
  }
  return best;
}

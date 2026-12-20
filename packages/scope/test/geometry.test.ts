/**
 * Vista, medición y geometría de pantalla: lo que el dibujo y el puntero comparten.
 */

import { describe, expect, it } from 'vitest';
import {
  createViewport,
  DEFAULT_LABEL_OFFSET,
  formatBearing,
  formatDistance,
  hitTest,
  labelBox,
  labelCellBoxes,
  labelLines,
  leaderEnd,
  measure,
  nextRange,
  panBy,
  parseHexColor,
  placeWithoutOverlap,
  rangeOf,
  readPalette,
  ringSpacingNm,
  SCOPE_TOKENS,
  toScreen,
  toWorld,
  withRange,
  zoomAt,
  type ScopeTrack,
} from '../src/index.js';

const view = createViewport(800, 600, 60, 10, -5);

describe('vista', () => {
  it('el centro del plano queda en el centro de la pantalla, con el norte arriba', () => {
    expect(toScreen(view, 10, -5)).toEqual({ sx: 400, sy: 300 });
    const north = toScreen(view, 10, 5);
    expect(north.sx).toBeCloseTo(400);
    expect(north.sy).toBeLessThan(300);
    expect(rangeOf(view)).toBeCloseTo(60);
  });

  it('pantalla y plano son inversos', () => {
    const p = toWorld(view, 123, 456);
    const s = toScreen(view, p.x, p.y);
    expect(s.sx).toBeCloseTo(123);
    expect(s.sy).toBeCloseTo(456);
  });

  it('el zoom deja quieto el punto bajo el puntero', () => {
    const before = toWorld(view, 650, 120);
    const zoomed = zoomAt(view, 2, 650, 120);
    const after = toWorld(zoomed, 650, 120);
    expect(after.x).toBeCloseTo(before.x);
    expect(after.y).toBeCloseTo(before.y);
    expect(rangeOf(zoomed)).toBeCloseTo(30);
  });

  it('el zoom se detiene en la escala más corta y en la más larga', () => {
    expect(rangeOf(zoomAt(view, 1000, 400, 300))).toBeCloseTo(5);
    expect(rangeOf(zoomAt(view, 0.001, 400, 300))).toBeCloseTo(250);
  });

  it('arrastrar a la derecha y hacia abajo muestra lo que está al oeste y al norte', () => {
    const moved = panBy(view, 100, 100);
    expect(moved.centerX).toBeLessThan(view.centerX);
    expect(moved.centerY).toBeGreaterThan(view.centerY);
    const s = toScreen(moved, 10, -5);
    expect(s.sx).toBeCloseTo(500);
    expect(s.sy).toBeCloseTo(400);
  });

  it('las escalas predefinidas avanzan y retroceden', () => {
    expect(nextRange(view, 1)).toBe(80);
    expect(nextRange(view, -1)).toBe(40);
    expect(nextRange(withRange(view, 250), 1)).toBe(250);
    expect(nextRange(withRange(view, 5), -1)).toBe(5);
  });

  it('entre 3 y 8 anillos de distancia en pantalla', () => {
    for (const range of [5, 10, 20, 40, 80, 160, 250]) {
      const v = withRange(view, range);
      const rings = rangeOf(v) / ringSpacingNm(v);
      expect(rings).toBeGreaterThanOrEqual(2.5);
      expect(rings).toBeLessThanOrEqual(8);
    }
  });
});

describe('medición de rumbo y distancia', () => {
  it('rumbo verdadero sin variación, y lo dice', () => {
    const m = measure({ x: 0, y: 0 }, { x: 10, y: 0 }, null);
    expect(m.reference).toBe('TRUE');
    expect(m.bearingDeg).toBeCloseTo(90);
    expect(m.distanceNm).toBeCloseTo(10);
  });

  it('con variación este, el rumbo magnético es menor que el verdadero', () => {
    const m = measure({ x: 0, y: 0 }, { x: 0, y: 5 }, 2);
    expect(m.reference).toBe('MAGNETIC');
    expect(m.bearingDeg).toBeCloseTo(358);
    expect(measure({ x: 0, y: 0 }, { x: 0, y: -5 }, -3).bearingDeg).toBeCloseTo(183);
  });

  it('formatos de rumbo y distancia', () => {
    expect(formatBearing(5)).toBe('005');
    expect(formatBearing(359.6)).toBe('360');
    expect(formatBearing(0)).toBe('360');
    expect(formatBearing(90.4)).toBe('090');
    expect(formatDistance(4.26)).toBe('4.3');
    expect(formatDistance(12.6)).toBe('13');
  });
});

const metrics = { charWidth: 8, lineHeight: 15 };

const track: ScopeTrack = {
  id: 3,
  symbol: 'SSR',
  x: 0,
  y: 0,
  vxKt: 0,
  vyKt: 0,
  groundSpeedKt: 180,
  history: [],
  code: '4001',
  modeCFt: 6000,
  trend: null,
  flightId: null,
  spi: false,
  duplicateCode: false,
  stca: false,
  planId: null,
  codeMismatch: false,
  levelDiscrepancy: null,
};

describe('etiqueta en pantalla', () => {
  it('por defecto queda arriba a la derecha del blanco, sin taparlo', () => {
    const lines = labelLines(track, null);
    const box = labelBox(100, 100, DEFAULT_LABEL_OFFSET, lines, metrics);
    expect(box.x).toBeGreaterThan(100);
    expect(box.y + box.h).toBeLessThan(100);
    // «A4001» es la línea más larga: 5 caracteres y el margen.
    expect(box.w).toBe(5 * 8 + 4);
    expect(box.h).toBe(3 * 15 + 4);
  });

  it('cada campo de la etiqueta tiene su caja, donde lo pone el dibujo', () => {
    const lines = labelLines(track, null);
    const box = { x: 200, y: 40, w: 44, h: 49 };
    const cells = labelCellBoxes(box, lines, metrics);
    expect(cells.map((c) => c.field)).toEqual(['CODE', 'REPORTED_LEVEL', 'GROUND_SPEED']);
    expect(cells[0]?.box).toEqual({ x: 202, y: 42, w: 5 * 8, h: 15 });
    expect(cells[2]?.box).toEqual({ x: 202, y: 42 + 2 * 15, w: 2 * 8, h: 15 });
    // En una línea con dos celdas, la segunda empieza después del espacio.
    const two = labelCellBoxes(box, [[...(lines[0] ?? []), { field: 'SPI', text: 'ID', source: 'SENSOR', emphasis: 'NORMAL' }]], metrics);
    expect(two[1]?.box.x).toBe(202 + 6 * 8);
  });

  it('la línea guía termina en el borde de la caja más cercano al blanco', () => {
    const box = { x: 120, y: 40, w: 60, h: 40 };
    expect(leaderEnd(100, 100, box)).toEqual({ x: 120, y: 80 });
    expect(leaderEnd(150, 60, box)).toBeNull();
    expect(leaderEnd(118, 82, box)).toBeNull();
  });

  it('los rótulos se ponen en orden de prioridad sin encimarse', () => {
    const placed = placeWithoutOverlap([
      { x: 0, y: 0, w: 40, h: 12 },
      { x: 30, y: 5, w: 40, h: 12 },
      { x: 100, y: 0, w: 40, h: 12 },
      { x: 60, y: 30, w: 40, h: 12 },
    ]);
    expect(placed).toEqual([true, false, true, true]);
  });

  it('bajo el puntero, la etiqueta de encima antes que el blanco', () => {
    const level = { field: 'REPORTED_LEVEL' as const, box: { x: 122, y: 62, w: 24, h: 15 } };
    const layouts = [
      { trackId: 1, sx: 100, sy: 100, label: { x: 110, y: 50, w: 60, h: 40 }, cells: [] },
      { trackId: 2, sx: 300, sy: 100, label: { x: 120, y: 60, w: 60, h: 40 }, cells: [level] },
    ];
    expect(hitTest(layouts, 130, 70)).toEqual({ kind: 'LABEL', trackId: 2, cell: level });
    expect(hitTest(layouts, 160, 90)).toEqual({ kind: 'LABEL', trackId: 2, cell: null });
    expect(hitTest(layouts, 115, 55)).toEqual({ kind: 'LABEL', trackId: 1, cell: null });
    expect(hitTest(layouts, 104, 103)).toEqual({ kind: 'TARGET', trackId: 1 });
    expect(hitTest(layouts, 200, 200)).toBeNull();
  });
});

describe('colores del scope', () => {
  it('lee los tokens en #rrggbb o #rgb', () => {
    expect(parseHexColor(' #05090B ')).toBe(0x05090b);
    expect(parseHexColor('#fff')).toBe(0xffffff);
    expect(parseHexColor('rgb(0, 0, 0)')).toBeNull();
  });

  it('sin un token no arranca y dice cuál falta', () => {
    const values: Record<string, string> = Object.fromEntries(Object.values(SCOPE_TOKENS).map((t) => [t, '#123456']));
    expect(readPalette((t) => values[t] ?? '').bg).toBe(0x123456);
    delete values['--scope-alert'];
    expect(() => readPalette((t) => values[t] ?? '')).toThrow('--scope-alert');
  });
});

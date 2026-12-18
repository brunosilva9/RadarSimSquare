/**
 * Ajustes de presentación del scope (N-18): el cálculo de color, el saneamiento de lo que vuelve de
 * `localStorage` y que los rótulos del mapa sigan sin encimarse con el texto en su tamaño mayor.
 */

import { describe, expect, it } from 'vitest';

import { placeWithoutOverlap, type Box } from '../src/layout.js';
import { DEFAULT_SCOPE_OPTIONS, parseScopeOptions } from '../src/options.js';
import type { ScopePalette } from '../src/palette.js';
import {
  applyPresentation,
  DEFAULT_SCOPE_PRESENTATION,
  mapFontPx,
  parseScopePresentation,
  parseScopeTheme,
  PRESENTATION_RANGES,
  shade,
} from '../src/presentation.js';

/** Un tema oscuro cualquiera: lo que importa es la relación entre el fondo y la tinta. */
const dark: ScopePalette = {
  bg: 0x000000,
  rangeRing: 0x202020,
  map: 0x404040,
  mapLabel: 0x606060,
  target: 0xc0c0c0,
  history: 0x808080,
  label: 0xa0a0a0,
  labelFdp: 0x8080c0,
  selected: 0xffe066,
  warn: 0xf2b134,
  alert: 0xff4d3a,
  ident: 0xff4d3a,
  transfer: 0xc3a6ff,
  inkMax: 0xffffff,
};

describe('mezcla de color', () => {
  it('con el factor de fábrica el color no se toca', () => {
    expect(shade(0x336699, 1, dark.bg, dark.inkMax)).toBe(0x336699);
    expect(applyPresentation(dark, DEFAULT_SCOPE_PRESENTATION)).toEqual(dark);
  });

  it('por debajo de 1 se acerca al fondo y por encima a la tinta máxima', () => {
    expect(shade(0x808080, 0.5, 0x000000, 0xffffff)).toBe(0x404040);
    expect(shade(0x808080, 0, 0x000000, 0xffffff)).toBe(0x000000);
    expect(shade(0x808080, 1.5, 0x000000, 0xffffff)).toBe(0xc0c0c0);
    expect(shade(0x808080, 2, 0x000000, 0xffffff)).toBe(0xffffff);
  });

  it('en el tema claro el mismo factor oscurece, porque su tinta máxima es el negro', () => {
    const light = { ...dark, bg: 0xffffff, inkMax: 0x000000 };
    expect(shade(0x808080, 1.5, light.bg, light.inkMax)).toBe(0x404040);
    expect(shade(0x808080, 0.5, light.bg, light.inkMax)).toBe(0xc0c0c0);
  });

  it('la iluminación es del mapa y el contraste de los blancos y las etiquetas', () => {
    const brighter = applyPresentation(dark, { ...DEFAULT_SCOPE_PRESENTATION, mapBrightness: 1.5 });
    expect(brighter.map).not.toBe(dark.map);
    expect(brighter.mapLabel).not.toBe(dark.mapLabel);
    expect(brighter.rangeRing).not.toBe(dark.rangeRing);
    expect(brighter.target).toBe(dark.target);
    expect(brighter.label).toBe(dark.label);

    const contrasted = applyPresentation(dark, { ...DEFAULT_SCOPE_PRESENTATION, contrast: 1.4 });
    expect(contrasted.target).not.toBe(dark.target);
    expect(contrasted.history).not.toBe(dark.history);
    expect(contrasted.label).not.toBe(dark.label);
    expect(contrasted.labelFdp).not.toBe(dark.labelFdp);
    expect(contrasted.map).toBe(dark.map);
  });

  it('los colores con significado no se atenúan: una alerta no se puede apagar', () => {
    const faded = applyPresentation(dark, { mapBrightness: 0.4, contrast: 0.7, strokeWidth: 1, labelFontPx: 11 });
    expect(faded.alert).toBe(dark.alert);
    expect(faded.ident).toBe(dark.ident);
    expect(faded.warn).toBe(dark.warn);
    expect(faded.selected).toBe(dark.selected);
    expect(faded.transfer).toBe(dark.transfer);
    expect(faded.bg).toBe(dark.bg);
  });
});

describe('ajustes guardados', () => {
  it('lo que no se entiende vuelve a los valores de fábrica', () => {
    expect(parseScopePresentation(null)).toEqual(DEFAULT_SCOPE_PRESENTATION);
    expect(parseScopePresentation('oscuro')).toEqual(DEFAULT_SCOPE_PRESENTATION);
    expect(parseScopePresentation({ contrast: 'mucho', labelFontPx: null })).toEqual(DEFAULT_SCOPE_PRESENTATION);
    expect(parseScopePresentation({ labelFontPx: Number.NaN })).toEqual(DEFAULT_SCOPE_PRESENTATION);
  });

  it('un valor fuera de rango se recorta y uno a medio paso se ajusta al paso', () => {
    expect(parseScopePresentation({ labelFontPx: 40 }).labelFontPx).toBe(PRESENTATION_RANGES.labelFontPx.max);
    expect(parseScopePresentation({ labelFontPx: 2 }).labelFontPx).toBe(PRESENTATION_RANGES.labelFontPx.min);
    expect(parseScopePresentation({ labelFontPx: 14 }).labelFontPx).toBe(15);
    expect(parseScopePresentation({ strokeWidth: 1.7 }).strokeWidth).toBe(1.5);
    expect(parseScopePresentation({ contrast: 1.23 }).contrast).toBe(1.2);
    expect(parseScopePresentation({ mapBrightness: 0.9 }).mapBrightness).toBe(1);
  });

  it('un campo malo no arrastra a los demás', () => {
    expect(parseScopePresentation({ labelFontPx: 17, contrast: 'no' })).toEqual({
      ...DEFAULT_SCOPE_PRESENTATION,
      labelFontPx: 17,
    });
  });

  it('el tema solo puede ser uno de los dos', () => {
    expect(parseScopeTheme('light')).toBe('light');
    expect(parseScopeTheme('dark')).toBe('dark');
    expect(parseScopeTheme('proyector')).toBe('dark');
    expect(parseScopeTheme(null)).toBe('dark');
  });

  it('las opciones guardadas se sanean capa por capa', () => {
    expect(parseScopeOptions(undefined)).toEqual(DEFAULT_SCOPE_OPTIONS);
    const stored = parseScopeOptions({
      layers: { RINGS: false, FIXES: 'sí', INVENTADA: true },
      historyLength: 3,
      vectorMinutes: 7,
      label: { code: 'ALWAYS', aircraftType: 'no' },
    });
    expect(stored.layers.RINGS).toBe(false);
    // Un valor que no es booleano no apaga la capa: queda la de fábrica.
    expect(stored.layers.FIXES).toBe(true);
    expect(stored.historyLength).toBe(3);
    // 7 minutos no es una de las opciones del vector.
    expect(stored.vectorMinutes).toBe(DEFAULT_SCOPE_OPTIONS.vectorMinutes);
    expect(stored.label).toEqual({ code: 'ALWAYS', aircraftType: false });
    expect(Object.keys(stored.layers)).not.toContain('INVENTADA');
  });
});

describe('tamaño del texto', () => {
  it('los rótulos del mapa guardan la proporción de los valores de fábrica', () => {
    expect(mapFontPx(13)).toBe(11);
    expect(mapFontPx(19)).toBe(16);
    expect(mapFontPx(11)).toBe(9);
  });

  /**
   * El tamaño entra en el alto y el ancho de cada rótulo, y con eso en el descarte de los que se
   * encimarían: con el texto en su tamaño mayor se colocan menos, pero ninguno queda sobre otro.
   */
  it('con el texto en su tamaño mayor los rótulos colocados no se encinan', () => {
    const px = mapFontPx(PRESENTATION_RANGES.labelFontPx.max);
    const charWidth = px * 0.6;
    const lineHeight = Math.ceil(px * 1.2);
    // Una grilla apretada de fixes de cinco letras: a este tamaño muchos se pisarían.
    const boxes: Box[] = [];
    for (let i = 0; i < 20; i++) {
      for (let j = 0; j < 12; j++) {
        boxes.push({ x: i * 22, y: j * 12, w: 5 * charWidth, h: lineHeight });
      }
    }
    const placed = placeWithoutOverlap(boxes);
    const kept = boxes.filter((_, i) => placed[i]);
    expect(kept.length).toBeGreaterThan(0);
    expect(kept.length).toBeLessThan(boxes.length);
    for (let i = 0; i < kept.length; i++) {
      for (let j = i + 1; j < kept.length; j++) {
        const a = kept[i] as Box;
        const b = kept[j] as Box;
        const overlap = a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
        expect(overlap, `${i} sobre ${j}`).toBe(false);
      }
    }
  });
});

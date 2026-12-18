/**
 * Contraste de los tokens del scope en sus dos temas (N-18, skill `interfaz-radar`).
 *
 * El tema claro existe para proyectar en una sala iluminada: si su texto no se lee, no sirve de
 * nada. Se mide con la fórmula de WCAG 2.1 (luminancia relativa) sobre `--scope-bg` del mismo tema,
 * igual que se exige en el chrome: 4.5:1 para texto y 3:1 para lo que informa con una forma. Las
 * líneas del mapa de video quedan tenues a propósito —compiten con los blancos— y solo se les pide
 * que se distingan del fondo.
 *
 * Se lee el CSS como texto, sin navegador: lo que se comprueba son los valores escritos, que es
 * donde se decide el contraste.
 */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const css = readFileSync(fileURLToPath(new URL('../src/styles/tokens.css', import.meta.url)), 'utf8');

/** Los tokens `--scope-*` declarados en un selector, por nombre corto (`bg`, `label`…). */
function scopeTokens(selector: string): Record<string, string> {
  const start = css.indexOf(`${selector} {`);
  if (start < 0) throw new Error(`No está el selector ${selector} en tokens.css.`);
  const end = css.indexOf('}', start);
  const tokens: Record<string, string> = {};
  for (const match of css.slice(start, end).matchAll(/--scope-([a-z-]+):\s*(#[0-9a-fA-F]{3,6})\s*;/g)) {
    tokens[match[1] as string] = (match[2] as string).toLowerCase();
  }
  return tokens;
}

const themes = {
  // El oscuro es el de fábrica: sus tokens son los de `:root`, sin atributo.
  dark: scopeTokens(':root'),
  light: scopeTokens(":root[data-scope-theme='light']"),
};

function channel(value: number): number {
  const srgb = value / 255;
  return srgb <= 0.03928 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
}

function luminance(hex: string): number {
  const full = hex.length === 4 ? `#${hex[1]}${hex[1]}${hex[2]}${hex[2]}${hex[3]}${hex[3]}` : hex;
  const value = Number.parseInt(full.slice(1), 16);
  return 0.2126 * channel((value >> 16) & 0xff) + 0.7152 * channel((value >> 8) & 0xff) + 0.0722 * channel(value & 0xff);
}

function contrast(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** Texto: indicativos, niveles y rótulos. 4.5:1, como en el chrome. */
const TEXT = ['map-label', 'label', 'label-fdp', 'selected', 'warn', 'alert', 'ident', 'transfer'];
/** Informan con una forma (el símbolo del blanco y su estela): 3:1 (WCAG 1.4.11). */
const GRAPHIC = ['target', 'history'];
/** Tenues a propósito: el mapa de video no compite con los blancos. */
const FAINT = ['map', 'range-ring'];

describe('tokens del scope', () => {
  it('los dos temas declaran exactamente los mismos tokens', () => {
    expect(Object.keys(themes.light).sort()).toEqual(Object.keys(themes.dark).sort());
  });

  for (const [name, tokens] of Object.entries(themes)) {
    describe(`tema ${name}`, () => {
      const bg = tokens.bg as string;

      it('tiene fondo, tinta máxima y panel', () => {
        expect(bg).toMatch(/^#[0-9a-f]{6}$/);
        expect(tokens['ink-max']).toMatch(/^#[0-9a-f]{6}$/);
        expect(tokens.panel).toMatch(/^#[0-9a-f]{6}$/);
      });

      it.each(TEXT)('%s supera 4.5:1 sobre el fondo', (token) => {
        expect(contrast(tokens[token] as string, bg)).toBeGreaterThanOrEqual(4.5);
      });

      it.each(GRAPHIC)('%s supera 3:1 sobre el fondo', (token) => {
        expect(contrast(tokens[token] as string, bg)).toBeGreaterThanOrEqual(3);
      });

      it.each(FAINT)('%s se distingue del fondo sin competir con el texto', (token) => {
        const ratio = contrast(tokens[token] as string, bg);
        expect(ratio).toBeGreaterThanOrEqual(1.2);
        expect(ratio).toBeLessThan(4.5);
      });

      /** Los menús de la etiqueta (`LabelMenu.module.css`) se dibujan con tokens del scope. */
      it.each(['label', 'map-label', 'target'])('%s se lee sobre el panel de los menús del scope', (token) => {
        expect(contrast(tokens[token] as string, tokens.panel as string)).toBeGreaterThanOrEqual(4.5);
      });

      /** El extremo al que lleva el ajuste de contraste: si no es extremo, el ajuste no hace nada. */
      it('la tinta máxima es el extremo del tema', () => {
        expect(contrast(tokens['ink-max'] as string, bg)).toBeGreaterThanOrEqual(10);
      });
    });
  }
});

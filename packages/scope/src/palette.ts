/**
 * Colores del scope, leídos de los tokens CSS al iniciar (skill `interfaz-radar`).
 *
 * PixiJS no lee CSS: se le pasan números. Ningún color se escribe en el código del dibujo; si falta
 * un token, el scope no arranca y dice cuál, en lugar de inventar uno.
 */

export const SCOPE_TOKENS = {
  bg: '--scope-bg',
  rangeRing: '--scope-range-ring',
  map: '--scope-map',
  mapLabel: '--scope-map-label',
  target: '--scope-target',
  history: '--scope-history',
  label: '--scope-label',
  labelFdp: '--scope-label-fdp',
  selected: '--scope-selected',
  warn: '--scope-warn',
  alert: '--scope-alert',
  ident: '--scope-ident',
  transfer: '--scope-transfer',
  /**
   * Tinta de máximo contraste del tema: blanco en el oscuro, negro en el claro. No se dibuja con
   * ella; es el extremo hacia el que lleva el ajuste de contraste (N-18, `presentation.ts`).
   */
  inkMax: '--scope-ink-max',
} as const;

export type ScopePalette = { readonly [K in keyof typeof SCOPE_TOKENS]: number };

/** `#rgb` o `#rrggbb`; null para cualquier otra cosa. */
export function parseHexColor(value: string): number | null {
  const text = value.trim().toLowerCase();
  const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/.exec(text);
  if (short) return Number.parseInt(`${short[1]}${short[1]}${short[2]}${short[2]}${short[3]}${short[3]}`, 16);
  const long = /^#([0-9a-f]{6})$/.exec(text);
  return long ? Number.parseInt(long[1] as string, 16) : null;
}

/**
 * `read` devuelve el valor de una propiedad CSS, como
 * `getComputedStyle(document.documentElement).getPropertyValue`.
 */
export function readPalette(read: (property: string) => string): ScopePalette {
  const palette: Partial<Record<keyof typeof SCOPE_TOKENS, number>> = {};
  const missing: string[] = [];
  for (const [key, token] of Object.entries(SCOPE_TOKENS) as [keyof typeof SCOPE_TOKENS, string][]) {
    const color = parseHexColor(read(token));
    if (color === null) missing.push(token);
    else palette[key] = color;
  }
  if (missing.length > 0) throw new Error(`Faltan tokens de color del scope o no son #rrggbb: ${missing.join(', ')}.`);
  return palette as ScopePalette;
}

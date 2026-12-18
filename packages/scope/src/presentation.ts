/**
 * Cómo se dibuja la presentación, frente a `options.ts`, que dice qué se dibuja (N-18).
 *
 * La sala de instrucción proyecta el scope en un ambiente iluminado, donde el tema oscuro no se lee:
 * por eso el scope tiene tema claro además del oscuro, y el controlador ajusta la iluminación del
 * mapa de video, el contraste de blancos y etiquetas, el ancho de los trazos y el tamaño del texto.
 * Es estado de la interfaz: no viaja a la sesión ni cambia lo que calcula el motor.
 *
 * Los dos ajustes de color son el mismo cálculo sobre un token distinto: un factor que mueve el
 * color entre el fondo (menos contraste) y la tinta máxima del tema (más contraste). No se hace con
 * opacidad porque la opacidad se detiene en 1: no hay forma de pedir «más» que el token. Los colores
 * con significado —alerta, advertencia, IDENT, selección y transferencia— no se tocan: una alerta no
 * se atenúa.
 */

import type { ScopePalette } from './palette.js';

export const SCOPE_THEMES = ['dark', 'light'] as const;
export type ScopeTheme = (typeof SCOPE_THEMES)[number];

/** El tema de fábrica: una posición radar es oscura mientras nadie pida lo contrario. */
export const DEFAULT_SCOPE_THEME: ScopeTheme = 'dark';

export interface ScopePresentation {
  /** Iluminación del mapa de video: anillos, derrotas, pistas y rótulos del mapa. */
  readonly mapBrightness: number;
  /** Contraste de blancos, estelas y texto de las etiquetas contra el fondo. */
  readonly contrast: number;
  /** Multiplica el ancho de cada trazo; con 1 las líneas finas son de un píxel exacto. */
  readonly strokeWidth: number;
  /** Tamaño del texto de la etiqueta, en píxeles. Los rótulos del mapa van en proporción. */
  readonly labelFontPx: number;
}

export const DEFAULT_SCOPE_PRESENTATION: ScopePresentation = {
  mapBrightness: 1,
  contrast: 1,
  strokeWidth: 1,
  labelFontPx: 13,
};

/** Rango y paso de cada ajuste. El valor de fábrica siempre cae en el paso. */
export const PRESENTATION_RANGES = {
  mapBrightness: { min: 0.4, max: 1.6, step: 0.2 },
  contrast: { min: 0.7, max: 1.4, step: 0.1 },
  strokeWidth: { min: 1, max: 3, step: 0.5 },
  labelFontPx: { min: 11, max: 19, step: 2 },
} as const satisfies Readonly<Record<keyof ScopePresentation, { min: number; max: number; step: number }>>;

export type PresentationSetting = keyof ScopePresentation;

export const PRESENTATION_SETTINGS = ['mapBrightness', 'contrast', 'strokeWidth', 'labelFontPx'] as const satisfies readonly PresentationSetting[];

/**
 * Tamaño de los rótulos del mapa: la misma proporción que tenían los valores de fábrica (11 sobre
 * 13), para que el mapa no compita con las etiquetas por más que crezcan las dos.
 */
export function mapFontPx(labelFontPx: number): number {
  return Math.max(9, Math.round((labelFontPx * 11) / 13));
}

/** Al paso más cercano dentro del rango; lo que no es un número finito vuelve al de fábrica. */
function snap(value: unknown, setting: PresentationSetting): number {
  const { min, max, step } = PRESENTATION_RANGES[setting];
  if (typeof value !== 'number' || !Number.isFinite(value)) return DEFAULT_SCOPE_PRESENTATION[setting];
  const steps = Math.round((Math.min(max, Math.max(min, value)) - min) / step);
  // Se redondea el resultado: min y step son decimales y la suma arrastra el error binario.
  return Math.round((min + steps * step) * 1000) / 1000;
}

/**
 * Lo guardado en `localStorage`, que puede venir de una versión anterior o estar manipulado, llevado
 * a un valor válido. Nunca falla: un campo que no se entiende vuelve al de fábrica.
 */
export function parseScopePresentation(raw: unknown): ScopePresentation {
  if (typeof raw !== 'object' || raw === null) return DEFAULT_SCOPE_PRESENTATION;
  const value = raw as Partial<Record<PresentationSetting, unknown>>;
  return {
    mapBrightness: snap(value.mapBrightness, 'mapBrightness'),
    contrast: snap(value.contrast, 'contrast'),
    strokeWidth: snap(value.strokeWidth, 'strokeWidth'),
    labelFontPx: snap(value.labelFontPx, 'labelFontPx'),
  };
}

export function parseScopeTheme(raw: unknown): ScopeTheme {
  return SCOPE_THEMES.find((theme) => theme === raw) ?? DEFAULT_SCOPE_THEME;
}

/** Mezcla en sRGB: `k` 0 deja `a`, 1 deja `b`. */
function mix(a: number, b: number, k: number): number {
  const channel = (shift: number) => {
    const from = (a >> shift) & 0xff;
    const to = (b >> shift) & 0xff;
    return Math.round(from + (to - from) * k) << shift;
  };
  return channel(16) | channel(8) | channel(0);
}

/**
 * El color con el factor aplicado: por debajo de 1 se acerca al fondo, por encima a la tinta máxima
 * del tema (blanco en el oscuro, negro en el claro). Con 1 es el token tal cual.
 */
export function shade(color: number, factor: number, bg: number, inkMax: number): number {
  if (factor === 1) return color;
  if (factor < 1) return mix(bg, color, Math.max(0, factor));
  return mix(color, inkMax, Math.min(1, factor - 1));
}

/**
 * La paleta con la que dibuja el scope: los tokens del tema con la iluminación y el contraste
 * elegidos. El dibujo no vuelve a pensar en los ajustes, solo usa estos colores.
 */
export function applyPresentation(palette: ScopePalette, presentation: ScopePresentation): ScopePalette {
  const { bg, inkMax } = palette;
  const map = (color: number) => shade(color, presentation.mapBrightness, bg, inkMax);
  const ink = (color: number) => shade(color, presentation.contrast, bg, inkMax);
  return {
    ...palette,
    rangeRing: map(palette.rangeRing),
    map: map(palette.map),
    mapLabel: map(palette.mapLabel),
    target: ink(palette.target),
    history: ink(palette.history),
    label: ink(palette.label),
    labelFdp: ink(palette.labelFdp),
  };
}

/**
 * Lo que el controlador configura en su presentación (REQUISITOS.md CU-01, CU-05 y CU-06).
 * Es estado de la interfaz: no viaja a la sesión ni cambia lo que calcula el motor.
 */

import { DEFAULT_LABEL_OPTIONS, type LabelOptions } from './label.js';
import { MAP_LAYERS, type MapLayer } from './videomap.js';

export interface ScopeOptions {
  readonly layers: Readonly<Record<MapLayer, boolean>>;
  /** Posiciones de historia, de 0 a 5 (CU-05). */
  readonly historyLength: number;
  /** Largo del vector de velocidad en minutos; 0 lo oculta. */
  readonly vectorMinutes: number;
  readonly label: LabelOptions;
}

export const HISTORY_CHOICES = [0, 1, 2, 3, 4, 5] as const;
export const VECTOR_CHOICES = [0, 1, 2, 3, 5] as const;

export const DEFAULT_SCOPE_OPTIONS: ScopeOptions = {
  layers: { RINGS: true, FIXES: true, FIX_NAMES: true, SID: false, STAR: true, RUNWAYS: true, AREAS: true, SENSORS: true },
  historyLength: 5,
  vectorMinutes: 1,
  label: DEFAULT_LABEL_OPTIONS,
};

/**
 * Lo guardado en `localStorage`, que puede venir de una versión anterior o estar manipulado, llevado
 * a opciones válidas (N-18). Nunca falla: lo que no se entiende vuelve al valor de fábrica, campo
 * por campo, para no perder el resto por un solo dato malo.
 */
export function parseScopeOptions(raw: unknown): ScopeOptions {
  if (typeof raw !== 'object' || raw === null) return DEFAULT_SCOPE_OPTIONS;
  const value = raw as { layers?: unknown; historyLength?: unknown; vectorMinutes?: unknown; label?: unknown };
  const stored = typeof value.layers === 'object' && value.layers !== null ? (value.layers as Partial<Record<MapLayer, unknown>>) : {};
  const layers = {} as Record<MapLayer, boolean>;
  for (const layer of MAP_LAYERS) {
    layers[layer] = typeof stored[layer] === 'boolean' ? (stored[layer] as boolean) : DEFAULT_SCOPE_OPTIONS.layers[layer];
  }
  const label = typeof value.label === 'object' && value.label !== null ? (value.label as Partial<Record<keyof LabelOptions, unknown>>) : {};
  return {
    layers,
    historyLength: HISTORY_CHOICES.find((n) => n === value.historyLength) ?? DEFAULT_SCOPE_OPTIONS.historyLength,
    vectorMinutes: VECTOR_CHOICES.find((n) => n === value.vectorMinutes) ?? DEFAULT_SCOPE_OPTIONS.vectorMinutes,
    label: {
      code: label.code === 'ALWAYS' || label.code === 'WHEN_NEEDED' ? label.code : DEFAULT_LABEL_OPTIONS.code,
      aircraftType: typeof label.aircraftType === 'boolean' ? label.aircraftType : DEFAULT_LABEL_OPTIONS.aircraftType,
    },
  };
}

/**
 * Lo que el controlador configura en su presentación (REQUISITOS.md CU-01, CU-05 y CU-06).
 * Es estado de la interfaz: no viaja a la sesión ni cambia lo que calcula el motor.
 */

import { DEFAULT_LABEL_OPTIONS, type LabelOptions } from './label.js';
import type { MapLayer } from './videomap.js';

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

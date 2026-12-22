/**
 * Mapa de video: lo fijo que se dibuja debajo de los blancos (D-05, provisional: solo mapa de
 * video, sin fondo cartográfico).
 *
 * Llega ya proyectado al plano local. Lo arma la aplicación con la base de ATCsimS y solo con lo
 * que tiene coordenadas: un fix sin posición no aparece, y la pantalla «Datos» dice cuál falta.
 */

import type { ScopePoint } from './frame.js';
import type { MapHold } from './hold.js';

export interface MapFix extends ScopePoint {
  readonly ident: string;
}

export interface MapProcedure {
  readonly ident: string;
  readonly kind: 'SID' | 'STAR';
  /** Solo los fixes con posición, en orden. Un tramo con un fix sin posición se salta. */
  readonly points: readonly ScopePoint[];
}

export interface MapRunway {
  readonly ident: string;
  readonly from: ScopePoint;
  readonly to: ScopePoint;
}

export interface MapArea {
  readonly name: string;
  readonly points: readonly ScopePoint[];
}

export interface VideoMap {
  /** Centro de los anillos de distancia: el aeródromo o, sin él, el centro del plano. */
  readonly center: ScopePoint;
  readonly fixes: readonly MapFix[];
  readonly procedures: readonly MapProcedure[];
  readonly runways: readonly MapRunway[];
  readonly areas: readonly MapArea[];
  /** Esperas publicadas (N-21): con ellas el scope dibuja el circuito de una espera autorizada. */
  readonly holds: readonly MapHold[];
}

export const MAP_LAYERS = ['RINGS', 'FIXES', 'FIX_NAMES', 'SID', 'STAR', 'RUNWAYS', 'AREAS', 'SENSORS'] as const;
export type MapLayer = (typeof MAP_LAYERS)[number];

export const EMPTY_VIDEO_MAP: VideoMap = { center: { x: 0, y: 0 }, fixes: [], procedures: [], runways: [], areas: [], holds: [] };

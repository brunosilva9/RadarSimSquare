/**
 * Plano local del motor (PLAN.md §4.4).
 *
 * Todo el motor trabaja en millas náuticas sobre un plano (x este, y norte) con proyección
 * azimutal equidistante centrada en el punto de referencia de SCEL. Conserva distancias y rumbos
 * desde el centro; entre dos puntos a 100 NM del centro el error de distancia es del orden de 0,1 %
 * y el norte del plano se aparta del norte verdadero alrededor de 1°, irrelevante para instrucción.
 * La conversión usa `detmath`: también es parte del estado y tiene que dar lo mismo en cada puesto.
 */

import { atan2, atan2Deg, cosDeg, normalizeDeg, sinDeg } from './detmath.js';

/** El mismo radio que `distanceNm` de `core`, para que las distancias coincidan con ATCsimS. */
export const EARTH_RADIUS_NM = 3440.065;

export interface GeoPoint {
  readonly lat: number;
  readonly lon: number;
}

export interface PlanePoint {
  readonly x: number;
  readonly y: number;
}

/** De dónde salió el centro del plano. Sin SCEL en la base, el promedio de los fixes, declarado. */
export type OriginSource = 'AERODROME' | 'FIX_AVERAGE';

export interface PlaneOrigin extends GeoPoint {
  readonly source: OriginSource;
  readonly sinLat: number;
  readonly cosLat: number;
}

export function planeOrigin(point: GeoPoint, source: OriginSource): PlaneOrigin {
  return { lat: point.lat, lon: point.lon, source, sinLat: sinDeg(point.lat), cosLat: cosDeg(point.lat) };
}

/**
 * Centro del plano: el aeródromo si tiene coordenadas; si no, el promedio de los fixes. Los fixes
 * se suman ordenados por identificador, porque el orden de una suma cambia el último bit.
 */
export function chooseOrigin(
  aerodrome: GeoPoint | null,
  fixes: readonly (GeoPoint & { readonly ident: string })[],
): PlaneOrigin | null {
  if (aerodrome !== null) return planeOrigin(aerodrome, 'AERODROME');
  if (fixes.length === 0) return null;
  const sorted = [...fixes].sort((a, b) => compareText(a.ident, b.ident));
  let lat = 0;
  let lon = 0;
  for (const fix of sorted) {
    lat += fix.lat;
    lon += fix.lon;
  }
  return planeOrigin({ lat: lat / sorted.length, lon: lon / sorted.length }, 'FIX_AVERAGE');
}

/** Proyección azimutal equidistante. Bien condicionada también cerca del centro (k → 1). */
export function toPlane(origin: PlaneOrigin, point: GeoPoint): PlanePoint {
  const dLon = ((((point.lon - origin.lon) % 360) + 540) % 360) - 180;
  const sinLat = sinDeg(point.lat);
  const cosLat = cosDeg(point.lat);
  const cosDLon = cosDeg(dLon);
  const east = cosLat * sinDeg(dLon);
  const north = origin.cosLat * sinLat - origin.sinLat * cosLat * cosDLon;
  const cosC = origin.sinLat * sinLat + origin.cosLat * cosLat * cosDLon;
  const sinC = Math.sqrt(east * east + north * north);
  if (sinC === 0) return { x: 0, y: 0 };
  const k = atan2(sinC, cosC) / sinC;
  return { x: EARTH_RADIUS_NM * k * east, y: EARTH_RADIUS_NM * k * north };
}

export function planeDistanceNm(from: PlanePoint, to: PlanePoint): number {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  return Math.sqrt(dx * dx + dy * dy);
}

/** Rumbo del plano de `from` a `to`, en [0, 360), medido desde el norte en sentido horario. */
export function planeBearingDeg(from: PlanePoint, to: PlanePoint): number {
  return normalizeDeg(atan2Deg(to.x - from.x, to.y - from.y));
}

/**
 * Orden de texto por unidades UTF-16, independiente del idioma del equipo. `localeCompare` podría
 * ordenar distinto en dos puestos con distinta configuración regional.
 */
export function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

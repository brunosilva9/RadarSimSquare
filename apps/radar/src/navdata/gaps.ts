/**
 * Lo que le falta a la base para que el radar funcione, en el orden de REQUISITOS.md §21.
 *
 * El radar no inventa datos: un fix sin coordenadas no se dibuja, una antena sin posición no
 * genera blancos. Esta función dice qué falta y con qué registro, para que la pantalla «Datos» lo
 * muestre y el ATC lo cargue en ATCsimS. Es pura: recibe la base ya leída y no toca Firestore.
 *
 * Los números cambian a medida que ATCsimS carga datos, así que no se escriben en ningún sitio:
 * se cuentan cada vez.
 */

import { dmeDefinitionOf, type Configuration, type Fix } from '@brunosilva9/atcsims-core';

import type { LatLon, NavBase } from './types.js';

export type GapKey =
  | 'antennas'
  | 'aerodrome'
  | 'fixes'
  | 'impossibleCoordinates'
  | 'thresholds'
  | 'magneticVariation'
  | 'tmaPolygon'
  | 'telephony';

export type GapReason =
  | 'noPosition'
  | 'noElevation'
  | 'dmeWithoutDefinition'
  | 'dmeNotPlaced'
  | 'altitudePoint'
  | 'noType'
  | 'positiveLatitude'
  | 'longitudeEqualsLatitude'
  | 'outsideRegion'
  | 'noThreshold'
  | 'noVariation'
  | 'collectionMissing'
  | 'collectionEmpty'
  | 'recordMissing'
  | 'noTmaPolygon'
  | 'noTelephony';

export type RecordKind = 'fix' | 'radar' | 'aerodrome' | 'runway';

export interface GapRecord {
  /** Nombre con que el ATC encuentra el registro en `/admin`: ident, equipo, pista, prefijo. */
  readonly id: string;
  readonly reason: GapReason;
  /** Solo en coordenadas imposibles, que mezclan fixes, radares, aeródromos y pistas. */
  readonly kind?: RecordKind;
  /** Las coordenadas erróneas, para que se vea el error sin abrir el registro. */
  readonly coordinates?: LatLon;
  /** Solo en fixes: configuraciones cuyos procedimientos lo usan, ordenadas. */
  readonly configurations?: readonly Configuration[];
}

export interface Gap {
  readonly key: GapKey;
  /** Fila de la tabla de REQUISITOS.md §21. */
  readonly priority: number;
  /** Ítem del backlog de ATCsimS donde se carga el dato. */
  readonly atcsimsItem: string;
  /** Cuántos registros se revisaron. */
  readonly checked: number;
  /** Lo que falta. Puede incluir registros informativos (ver `isBlocking`). */
  readonly records: readonly GapRecord[];
}

export interface ProcedureFixSummary {
  readonly configuration: Configuration;
  readonly total: number;
  readonly withoutCoordinates: number;
}

export interface GapReport {
  readonly gaps: readonly Gap[];
  readonly procedureFixes: readonly ProcedureFixSummary[];
  /** Procedimientos sin configuración válida: no se sabe con qué pistas se usan y no se cuentan. */
  readonly unconfiguredProcedures: readonly string[];
}

/**
 * Un punto de altitud (4000FT en DONTI5B) no es una posición: el viraje ocurre al alcanzar la
 * altitud. Se lista entre los fixes sin coordenadas para que la cuenta coincida con la base, pero
 * no es un faltante.
 */
export function isBlocking(record: GapRecord): boolean {
  return record.reason !== 'altitudePoint';
}

export function missingCount(gap: Gap): number {
  return gap.records.filter(isBlocking).length;
}

/**
 * Caja de plausibilidad: Chile continental e insular (Rapa Nui está en −109°) y los fixes de
 * aerovías que cruzan a Argentina (≈ −69°), con margen. No es una validación geográfica fina:
 * atrapa los errores de signo y de columna, que son los que aparecieron (DEP y TEGEB2 con latitud
 * positiva, TOY con la longitud igual a la latitud).
 */
export const PLAUSIBLE_REGION = { minLat: -60, maxLat: -15, minLon: -115, maxLon: -60 } as const;

const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

function positionOf(lat: unknown, lon: unknown): LatLon | null {
  return isNumber(lat) && isNumber(lon) ? { lat, lon } : null;
}

/** Motivo más específico por el que una coordenada es imposible, o null si es plausible. */
export function impossibleReason({ lat, lon }: LatLon): GapReason | null {
  if (lat > 0) return 'positiveLatitude';
  if (lat === lon) return 'longitudeEqualsLatitude';
  const r = PLAUSIBLE_REGION;
  if (lat < r.minLat || lat > r.maxLat || lon < r.minLon || lon > r.maxLon) return 'outsideRegion';
  return null;
}

const byId = (a: GapRecord, b: GapRecord) => a.id.localeCompare(b.id, 'es');

/**
 * El aeródromo del TMA. Es fijo y no sale de `tma.aerodrome`: el 2026-12-08 ese campo decía
 * «TMA SANTIAGO» (ATCsimS N-03). El documento de `tma` también se llama `scel`.
 */
export const HOME_AERODROME = 'SCEL';

/**
 * Firestore no garantiza el tipo: NEBEG7A tenía `configuration: null` el 2026-12-08. Un
 * procedimiento sin configuración no se asigna a ninguna; tampoco se deduce de la pista, porque
 * el radar no completa datos por su cuenta.
 */
const isConfiguration = (value: unknown): value is Configuration => value === 'SUR' || value === 'NORTE';

function fixReason(fix: Fix): GapReason {
  // El tipo puede faltar en Firestore aunque el dominio lo declare obligatorio (D43AMB, EL449).
  const type: string | undefined = fix.type;
  if (!type) return 'noType';
  if (type === 'ALTITUDE_POINT') return 'altitudePoint';
  // Con radioayuda, radial y distancia, el /admin de ATCsimS calcula la posición al guardar
  // (ATCsimS N-13); si no la tiene, a la radioayuda le faltaba la coordenada o la declinación.
  if (type === 'DME_FIX') return dmeDefinitionOf(fix) === null ? 'dmeWithoutDefinition' : 'dmeNotPlaced';
  return 'noPosition';
}

function configurationsByFix(base: NavBase): Map<string, Configuration[]> {
  const result = new Map<string, Configuration[]>();
  for (const procedure of base.procedures) {
    if (!isConfiguration(procedure.configuration)) continue;
    for (const leg of procedure.legs) {
      const list = result.get(leg.fix) ?? [];
      if (!list.includes(procedure.configuration)) list.push(procedure.configuration);
      result.set(leg.fix, list);
    }
  }
  for (const list of result.values()) list.sort();
  return result;
}

function antennasGap(base: NavBase): Gap {
  const records: GapRecord[] = [];
  if (base.radars.length === 0) records.push({ id: 'radars', reason: 'collectionEmpty' });
  for (const radar of base.radars) {
    if (!positionOf(radar.lat, radar.lon)) records.push({ id: radar.equipment, reason: 'noPosition' });
    else if (!isNumber(radar.elevationFt)) records.push({ id: radar.equipment, reason: 'noElevation' });
  }
  return { key: 'antennas', priority: 1, atcsimsItem: 'N-13', checked: base.radars.length, records: records.sort(byId) };
}

function aerodromeGap(base: NavBase): Gap {
  const icao = HOME_AERODROME;
  const aerodrome = base.aerodromes.find((a) => a.icao === icao);
  const records: GapRecord[] = [];
  if (!aerodrome) records.push({ id: icao, reason: 'recordMissing' });
  else if (!positionOf(aerodrome.lat, aerodrome.lon)) records.push({ id: icao, reason: 'noPosition' });
  else if (!isNumber(aerodrome.elevationFt)) records.push({ id: icao, reason: 'noElevation' });
  return { key: 'aerodrome', priority: 2, atcsimsItem: 'N-13', checked: 1, records };
}

function fixesGap(base: NavBase, usage: Map<string, Configuration[]>): Gap {
  const records = base.fixes
    .filter((fix) => !positionOf(fix.lat, fix.lon))
    .map((fix): GapRecord => {
      const configurations = usage.get(fix.ident);
      return configurations
        ? { id: fix.ident, reason: fixReason(fix), configurations }
        : { id: fix.ident, reason: fixReason(fix) };
    });
  return { key: 'fixes', priority: 3, atcsimsItem: 'N-13', checked: base.fixes.length, records: records.sort(byId) };
}

function impossibleCoordinatesGap(base: NavBase): Gap {
  const candidates: { id: string; kind: RecordKind; position: LatLon | null }[] = [
    ...base.fixes.map((f) => ({ id: f.ident, kind: 'fix' as const, position: positionOf(f.lat, f.lon) })),
    ...base.radars.map((r) => ({ id: r.equipment, kind: 'radar' as const, position: positionOf(r.lat, r.lon) })),
    ...base.aerodromes.map((a) => ({ id: a.icao, kind: 'aerodrome' as const, position: positionOf(a.lat, a.lon) })),
    ...base.runways.map((r) => ({
      id: `${r.aerodrome} ${r.ident}`,
      kind: 'runway' as const,
      position: positionOf(r.thresholdLat, r.thresholdLon),
    })),
  ];
  const records: GapRecord[] = [];
  let checked = 0;
  for (const { id, kind, position } of candidates) {
    if (!position) continue;
    checked++;
    const reason = impossibleReason(position);
    if (reason) records.push({ id, kind, reason, coordinates: position });
  }
  return { key: 'impossibleCoordinates', priority: 4, atcsimsItem: 'N-03', checked, records: records.sort(byId) };
}

function thresholdsGap(base: NavBase): Gap {
  const icao = HOME_AERODROME;
  const runways = base.runways.filter((r) => r.aerodrome === icao);
  const records: GapRecord[] = [];
  if (runways.length === 0) records.push({ id: icao, reason: 'collectionEmpty' });
  for (const runway of runways) {
    if (!positionOf(runway.thresholdLat, runway.thresholdLon)) records.push({ id: runway.ident, reason: 'noThreshold' });
    else if (!isNumber(runway.thresholdElevationFt)) records.push({ id: runway.ident, reason: 'noElevation' });
  }
  return { key: 'thresholds', priority: 6, atcsimsItem: 'N-13', checked: runways.length, records: records.sort(byId) };
}

function magneticVariationGap(base: NavBase): Gap {
  const icao = HOME_AERODROME;
  const aerodrome = base.aerodromes.find((a) => a.icao === icao);
  const known = isNumber(aerodrome?.magneticVariationDeg);
  const records: GapRecord[] = known ? [] : [{ id: icao, reason: 'noVariation' }];
  return { key: 'magneticVariation', priority: 7, atcsimsItem: 'N-13', checked: 1, records };
}

function tmaPolygonGap(base: NavBase): Gap {
  const name = base.tma?.name ?? 'TMA';
  let records: GapRecord[];
  if (base.airspaces === null) records = [{ id: name, reason: 'collectionMissing' }];
  else {
    const tma = base.airspaces.find((a) => a.type === 'TMA' && (a.polygon?.length ?? 0) >= 3);
    records = tma ? [] : [{ id: name, reason: 'noTmaPolygon' }];
  }
  return { key: 'tmaPolygon', priority: 8, atcsimsItem: 'N-05', checked: 1, records };
}

function telephonyGap(base: NavBase): Gap {
  const records = base.operators
    .filter((o) => !(typeof o.telephony === 'string' && o.telephony.trim() !== ''))
    .map((o): GapRecord => ({ id: o.icaoPrefix, reason: 'noTelephony' }));
  return { key: 'telephony', priority: 11, atcsimsItem: 'N-15', checked: base.operators.length, records: records.sort(byId) };
}

function procedureFixSummary(base: NavBase, usage: Map<string, Configuration[]>): ProcedureFixSummary[] {
  const positioned = new Set(base.fixes.filter((f) => positionOf(f.lat, f.lon)).map((f) => f.ident));
  const configurations = [...new Set(base.procedures.map((p) => p.configuration))].filter(isConfiguration).sort();
  return configurations.map((configuration) => {
    const used = [...usage].filter(([, list]) => list.includes(configuration)).map(([ident]) => ident);
    return {
      configuration,
      total: used.length,
      withoutCoordinates: used.filter((ident) => !positioned.has(ident)).length,
    };
  });
}

export function findGaps(base: NavBase): GapReport {
  const usage = configurationsByFix(base);
  return {
    gaps: [
      antennasGap(base),
      aerodromeGap(base),
      fixesGap(base, usage),
      impossibleCoordinatesGap(base),
      thresholdsGap(base),
      magneticVariationGap(base),
      tmaPolygonGap(base),
      telephonyGap(base),
    ],
    procedureFixes: procedureFixSummary(base, usage),
    unconfiguredProcedures: base.procedures
      .filter((p) => !isConfiguration(p.configuration))
      .map((p) => p.ident)
      .sort(),
  };
}

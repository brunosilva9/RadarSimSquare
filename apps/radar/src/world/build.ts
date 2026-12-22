/**
 * El mundo de la simulación a partir de la base de ATCsimS (PLAN.md §4.10): plano local, base del
 * motor, sensores y mapa de video.
 *
 * Solo entra lo que tiene datos: un fix con coordenadas imposibles se ignora con el mismo criterio
 * de la pantalla «Datos», una antena sin posición no crea sensor y una pista sin umbral no se
 * dibuja. Lo que falta se devuelve para que la pantalla lo diga.
 */

import type { SeparationMinimum } from '@brunosilva9/atcsims-core';

import type { FdpConfig } from '@atcsims-radar/fdp';
import { sensorFromRadar, type SensorConfig, type SensorProblem } from '@atcsims-radar/rdp';
import type { MapArea, MapProcedure, MapRunway, ScopePoint, VideoMap } from '@atcsims-radar/scope';
import {
  buildSimBase,
  chooseOrigin,
  findFix,
  planeOrigin,
  toPlane,
  type GeoPoint,
  type PlaneOrigin,
  type SimBase,
} from '@atcsims-radar/sim';

import { HOME_AERODROME, impossibleReason } from '../navdata/gaps.js';
import type { NavBase } from '../navdata/types.js';

/**
 * QNH del ejercicio hasta que N-08 lo tome del escenario: el estándar, y la pantalla lo dice. Con
 * él, una autorización en altitud y el modo C están en la misma escala.
 */
export const DEFAULT_QNH_HPA = 1013;

export interface SensorIssue {
  readonly id: string;
  readonly equipment: string;
  readonly problems: readonly SensorProblem[];
}

export interface RadarWorld {
  readonly origin: PlaneOrigin;
  readonly base: SimBase;
  /** Los sensores que la base permite crear. Puede estar vacío: la pantalla lo avisa. */
  readonly sensors: readonly SensorConfig[];
  readonly sensorIssues: readonly SensorIssue[];
  readonly videoMap: VideoMap;
  /** Positiva al este; null: la base no la tiene y los rumbos son verdaderos. */
  readonly variationDeg: number | null;
  readonly fdp: FdpConfig;
  /** Las mínimas de separación que cargó el ATC: con ellas se arma el STCA del ejercicio (N-13). */
  readonly separation: readonly SeparationMinimum[];
}

export type WorldProblem = 'NO_ORIGIN' | 'NO_TMA' | 'NO_PERFORMANCE' | 'ENGINE';

export type WorldOutcome =
  | { readonly world: RadarWorld; readonly problem: null; readonly detail: null }
  | { readonly world: null; readonly problem: WorldProblem; readonly detail: string | null };

const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

/** Coordenadas presentes y plausibles; si no, null. */
export function plausible(lat: unknown, lon: unknown): GeoPoint | null {
  if (!isNumber(lat) || !isNumber(lon)) return null;
  return impossibleReason({ lat, lon }) === null ? { lat, lon } : null;
}

/** 17L → 35R, 09 → 27, 17C → 35C. Null si el identificador no es de pista. */
export function reciprocalRunway(ident: string): string | null {
  const match = /^(\d{2})([LCR]?)$/.exec(ident);
  if (match === null) return null;
  const number = Number(match[1]);
  if (number < 1 || number > 36) return null;
  const opposite = ((number + 17) % 36) + 1;
  const side = { L: 'R', R: 'L', C: 'C', '': '' }[match[2] as 'L' | 'R' | 'C' | ''];
  return `${String(opposite).padStart(2, '0')}${side}`;
}

export function buildVideoMap(nav: NavBase, base: SimBase): VideoMap {
  const origin = base.origin;
  const project = (p: GeoPoint): ScopePoint => toPlane(origin, p);

  const procedures: MapProcedure[] = [];
  const used = new Set<string>();
  for (const procedure of nav.procedures) {
    if (procedure.type !== 'STAR' && procedure.type !== 'SID') continue;
    const points: ScopePoint[] = [];
    for (const leg of procedure.legs) {
      const fix = findFix(base, leg.fix);
      if (fix === undefined) continue;
      points.push({ x: fix.x, y: fix.y });
      used.add(fix.ident);
    }
    if (points.length >= 2) procedures.push({ ident: procedure.ident, kind: procedure.type, points });
  }
  procedures.sort((a, b) => (a.ident < b.ident ? -1 : a.ident > b.ident ? 1 : 0));

  // Los rótulos de los fixes de procedimientos tienen prioridad cuando no caben todos.
  const fixes = [...base.fixes].sort((a, b) => Number(used.has(b.ident)) - Number(used.has(a.ident)));

  // Cada documento de `runways` es un sentido: la pista va del umbral de un sentido al del opuesto.
  const runways: MapRunway[] = [];
  const thresholds = new Map<string, ScopePoint>();
  for (const runway of nav.runways) {
    if (runway.aerodrome !== HOME_AERODROME) continue;
    const point = plausible(runway.thresholdLat, runway.thresholdLon);
    if (point !== null) thresholds.set(runway.ident, project(point));
  }
  for (const [ident, from] of [...thresholds].sort(([a], [b]) => (a < b ? -1 : 1))) {
    const opposite = reciprocalRunway(ident);
    const to = opposite === null ? undefined : thresholds.get(opposite);
    if (to !== undefined && opposite !== null && ident < opposite) runways.push({ ident: `${ident}/${opposite}`, from, to });
  }

  const areas: MapArea[] = [];
  for (const airspace of nav.airspaces ?? []) {
    const points = (airspace.polygon ?? []).map((p) => plausible(p.lat, p.lon));
    if (points.length >= 3 && points.every((p) => p !== null)) {
      areas.push({ name: airspace.name, points: points.map((p) => project(p as GeoPoint)) });
    }
  }

  const holds = (base.holds ?? []).map((h) => ({
    fix: h.fix,
    inboundDeg: h.inboundDeg,
    turn: h.turn,
    legMinutes: h.legMinutes,
    legNm: h.legNm,
    maxIasKt: h.maxIasKt,
  }));

  return { center: { x: 0, y: 0 }, fixes, procedures, runways, areas, holds };
}

export function buildWorld(nav: NavBase): WorldOutcome {
  if (nav.tma === null) return { world: null, problem: 'NO_TMA', detail: null };

  const fixes = nav.fixes.map((f) => ({ ident: f.ident, ...(plausible(f.lat, f.lon) ?? { lat: null, lon: null }) }));
  const scel = nav.aerodromes.find((a) => a.icao === HOME_AERODROME);
  const reference = plausible(scel?.lat, scel?.lon);
  const origin =
    reference !== null
      ? planeOrigin(reference, 'AERODROME')
      : chooseOrigin(
          null,
          fixes.filter((f): f is { ident: string; lat: number; lon: number } => f.lat !== null && f.lon !== null),
        );
  if (origin === null) return { world: null, problem: 'NO_ORIGIN', detail: null };

  // ATCsimS N-13 la guarda en el aeródromo, como la publica el AIP en AD 2.2.
  const variation = scel?.magneticVariationDeg ?? null;
  const variationDeg = isNumber(variation) ? variation : null;

  let base: SimBase;
  try {
    base = buildSimBase({
      origin,
      fixes,
      performance: nav.performance,
      categoryPerformance: nav.categoryPerformance,
      aircraftTypes: nav.aircraftTypes,
      qnhHpa: DEFAULT_QNH_HPA,
      transitionAltitudeFt: nav.tma.transitionAltitudeFt,
      // La forma de las esperas es de ATCsimS N-27: llega como campos opcionales que su tipo todavía
      // no trae, y `planeHold` los lee sin confiar en que vengan.
      holds: nav.holdings,
      variationDeg,
    });
  } catch (err) {
    return { world: null, problem: 'ENGINE', detail: err instanceof Error ? err.message : String(err) };
  }
  // Sin la tabla de jet no vuela nadie: los tipos de las otras categorías la usan cuando la suya falta.
  if (base.tables.jet.length === 0) return { world: null, problem: 'NO_PERFORMANCE', detail: null };

  const sensors: SensorConfig[] = [];
  const sensorIssues: SensorIssue[] = [];
  for (const radar of nav.radars) {
    const position = plausible(radar.lat, radar.lon);
    const outcome = sensorFromRadar({
      id: radar.id,
      type: radar.type,
      rangeNm: radar.rangeNm,
      rpm: radar.rpm ?? radar.rpn ?? null,
      position: position === null ? null : toPlane(origin, position),
      elevationFt: isNumber(radar.elevationFt) ? radar.elevationFt : null,
    });
    if (outcome.sensor !== null) sensors.push(outcome.sensor);
    else sensorIssues.push({ id: radar.id, equipment: radar.equipment, problems: outcome.problems });
  }

  return {
    world: {
      origin,
      base,
      sensors,
      sensorIssues,
      videoMap: buildVideoMap(nav, base),
      variationDeg,
      fdp: { qnhHpa: DEFAULT_QNH_HPA, ssrBlocks: nav.ssrBlocks },
      separation: nav.separation,
    },
    problem: null,
    detail: null,
  };
}

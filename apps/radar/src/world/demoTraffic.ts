/**
 * Tránsito de demostración para revisar la presentación (N-05), hasta que N-08 traiga el
 * generador de ATCsimS y los escenarios.
 *
 * Llegadas por las STAR que tienen fixes con posición, con los tipos y operadores de la base. Para
 * que el ATC pueda revisar cada caso de la etiqueta y de los símbolos (CU-04, CU-06), algunas
 * aeronaves son a propósito distintas: con el transpondedor apagado (solo primario), sin plan
 * (código 7000) o con un código distinto del asignado. Es determinista: la misma semilla da el
 * mismo tránsito.
 */

import { freeCode, type PlanInput } from '@atcsims-radar/fdp';
import {
  cosDeg,
  planeBearingDeg,
  sinDeg,
  streamSeed,
  uniformBetween,
  type AircraftSpec,
  type PlanePoint,
  type RngHolder,
} from '@atcsims-radar/sim';

import type { NavBase } from '../navdata/types.js';
import type { RadarWorld } from './build.js';

export const DEMO_COUNTS = [12, 20, 30] as const;
export const DEMO_SEED = 20261208;

/** Destino de las llegadas y aeródromo desconocido de origen (designador OACI para «sin código»). */
const DESTINATION = 'SCEL';
const UNKNOWN_AERODROME = 'ZZZZ';
/** Tipos preferidos si existen en la base; si no, los que haya. */
const PREFERRED_TYPES = ['A320', 'B738', 'A321', 'B789', 'E190', 'AT76'];

export type DemoRole = 'NORMAL' | 'PRIMARY_ONLY' | 'NO_PLAN' | 'WRONG_CODE';

/** El papel de cada aeronave en la demostración: uno de cada diez de cada caso especial. */
export function demoRole(index: number): DemoRole {
  switch (index % 10) {
    case 3:
      return 'PRIMARY_ONLY';
    case 6:
      return 'NO_PLAN';
    case 8:
      return 'WRONG_CODE';
    default:
      return 'NORMAL';
  }
}

export interface DemoTraffic {
  readonly aircraft: readonly AircraftSpec[];
  readonly plans: readonly PlanInput[];
}

export type DemoProblem = 'NO_SSR_CODES' | 'NO_AIRCRAFT_TYPES';

export type DemoOutcome = { readonly traffic: DemoTraffic; readonly problem: null } | { readonly traffic: null; readonly problem: DemoProblem };

interface RoutePoint extends PlanePoint {
  readonly ident: string;
}

/** Recorridos de las STAR con al menos dos fixes con posición, por identificador. */
function starRoutes(nav: NavBase, world: RadarWorld): RoutePoint[][] {
  const byIdent = new Map(world.base.fixes.map((f) => [f.ident, f]));
  return nav.procedures
    .filter((p) => p.type === 'STAR')
    .sort((a, b) => (a.ident < b.ident ? -1 : a.ident > b.ident ? 1 : 0))
    .map((p) => p.legs.flatMap((leg) => byIdent.get(leg.fix) ?? []))
    .filter((route) => route.length >= 2);
}

/** Punto a la fracción `t` del recorrido y los fixes que quedan por delante. */
function along(route: readonly RoutePoint[], t: number): { point: PlanePoint; ahead: RoutePoint[] } {
  const lengths = route.slice(1).map((p, i) => Math.hypot(p.x - (route[i] as RoutePoint).x, p.y - (route[i] as RoutePoint).y));
  let remaining = t * lengths.reduce((a, b) => a + b, 0);
  for (let i = 0; i < lengths.length; i++) {
    const length = lengths[i] as number;
    const from = route[i] as RoutePoint;
    const to = route[i + 1] as RoutePoint;
    if (remaining <= length && length > 0) {
      const f = remaining / length;
      return { point: { x: from.x + f * (to.x - from.x), y: from.y + f * (to.y - from.y) }, ahead: route.slice(i + 1) };
    }
    remaining -= length;
  }
  const last = route[route.length - 1] as RoutePoint;
  return { point: last, ahead: [last] };
}

/**
 * Separación lateral mínima entre dos aeronaves al empezar. Una posición de aproximación no recibe
 * el tránsito encimado, y dos blancos a menos de 1 NM confunden al tracker (backlog N-11).
 */
export const DEMO_SPACING_NM = 5;
/** Intentos sobre las STAR antes de pasar a la corona alrededor del centro. */
const ROUTE_ATTEMPTS = 30;

interface Placement {
  readonly position: PlanePoint;
  readonly route: string[];
  readonly headingDeg: number;
}

function spaced(point: PlanePoint, placed: readonly PlanePoint[]): boolean {
  return placed.every((p) => Math.hypot(p.x - point.x, p.y - point.y) >= DEMO_SPACING_NM);
}

/**
 * Un punto de una STAR, a distancia de las ya ubicadas. Si las STAR no dan lugar (o no hay), en
 * una corona alrededor del centro con rumbo al centro, que siempre lo tiene.
 */
function place(routes: readonly RoutePoint[][], placed: readonly PlanePoint[], index: number, rng: RngHolder): Placement {
  for (let attempt = 0; attempt < ROUTE_ATTEMPTS && routes.length > 0; attempt++) {
    const route = routes[(index + attempt) % routes.length] as RoutePoint[];
    const { point, ahead } = along(route, uniformBetween(rng, 0, 0.7));
    if (spaced(point, placed)) {
      return { position: point, route: ahead.map((p) => p.ident), headingDeg: planeBearingDeg(point, ahead[0] as RoutePoint) };
    }
  }
  for (let radius = 25; ; radius += DEMO_SPACING_NM) {
    for (let k = 0; k < 72; k++) {
      const angle = (index * 47 + k * 5) % 360;
      const point = { x: radius * sinDeg(angle), y: radius * cosDeg(angle) };
      if (spaced(point, placed)) return { position: point, route: [], headingDeg: (angle + 180) % 360 };
    }
  }
}

export function demoTraffic(nav: NavBase, world: RadarWorld, count: number, seed: number = DEMO_SEED): DemoOutcome {
  const available = new Set(world.base.aircraftTypes.map((t) => t.icao));
  const preferred = PREFERRED_TYPES.filter((t) => available.has(t));
  const types = preferred.length > 0 ? preferred : [...available].sort();
  if (types.length === 0) return { traffic: null, problem: 'NO_AIRCRAFT_TYPES' };

  const operators = nav.operators.map((o) => o.icaoPrefix).filter((p) => /^[A-Z]{3}$/.test(p)).sort();
  const routes = starRoutes(nav, world);
  const rng: RngHolder = { rng: streamSeed(seed, 'demo') };
  const used = new Set<string>();
  const positions: PlanePoint[] = [];
  const aircraft: AircraftSpec[] = [];
  const plans: PlanInput[] = [];

  for (let i = 0; i < count; i++) {
    const role = demoRole(i);
    const id = `D${String(i + 1).padStart(2, '0')}`;
    const prefix = operators.length > 0 ? (operators[i % operators.length] as string) : 'DEM';
    const callsign = `${prefix}${Math.floor(uniformBetween(rng, 100, 999))}`;
    const icaoType = types[i % types.length] as string;

    const { position, route, headingDeg } = place(routes, positions, i, rng);
    positions.push(position);

    const altitude = role === 'NO_PLAN' ? 4500 : 8000 + (i % 8) * 2000;
    let squawk = '7000';
    if (role !== 'NO_PLAN') {
      const code = freeCode(world.fdp.ssrBlocks, used);
      if (code === null) return { traffic: null, problem: 'NO_SSR_CODES' };
      used.add(code);
      squawk = code;
    }
    const modeS = i % 2 === 0 && role !== 'PRIMARY_ONLY';
    aircraft.push({
      id,
      callsign,
      icaoType,
      planTasKt: null,
      position,
      pressureAltFt: altitude,
      headingDeg,
      route,
      // El piloto pone otro código: la etiqueta tiene que mostrar los dos (EO-04).
      squawk: role === 'WRONG_CODE' ? '2000' : squawk,
      transponderOn: role !== 'PRIMARY_ONLY',
      modeSAddress: modeS ? (0xe80000 + i).toString(16).toUpperCase() : null,
      flightId: modeS ? callsign : null,
    });
    if (role === 'NO_PLAN') continue;
    plans.push({
      id,
      callsign,
      icaoType,
      wake: null,
      rules: 'I',
      adep: UNKNOWN_AERODROME,
      ades: DESTINATION,
      route,
      procedure: null,
      requestedLevelFt: altitude,
      tasKt: null,
      assignedCode: squawk,
      clearedLevelFt: altitude,
    });
  }
  return { traffic: { aircraft, plans }, problem: null };
}

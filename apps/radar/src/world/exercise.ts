/**
 * El tránsito de un ejercicio en el motor (N-08): cada vuelo de ATCsimS, generado con
 * `generateTraffic` o guardado en un escenario, se convierte en la aeronave que entra al
 * simulador a su hora y en su plan de vuelo.
 *
 * Se respeta lo que el vuelo significa en ATCsimS: una llegada cruza el primer fix de su STAR a la
 * hora de entrada; una salida sube hasta su nivel de crucero. El nivel de una llegada es el de
 * crucero y no el del perfil de ATCsimS (N-16): el ejercicio de fichas pregunta a qué nivel cruza
 * cada fix, pero en una posición radar el descenso lo autoriza el controlador. Lo que no se puede
 * ubicar se lista con el motivo y lo que se supone se declara junto al vuelo: no se rellena un
 * hueco de la base en silencio.
 */

import type { Flight, FlightKind, GeneratedFlight, UtcMinutes } from '@brunosilva9/atcsims-core';

import type { PlanInput } from '@atcsims-radar/fdp';
import {
  findAircraftType,
  findFix,
  planeBearingDeg,
  pressureAltitudeFt,
  stepsFor,
  toPlane,
  type AircraftSpec,
  type EnterEvent,
  type PlanePoint,
} from '@atcsims-radar/sim';

import type { NavBase } from '../navdata/types.js';
import { plausible, type RadarWorld } from './build.js';

/** Un vuelo del ejercicio, venga del generador o de un escenario. */
export interface ExerciseFlight {
  readonly id: string;
  readonly callsign: string;
  readonly ssr: string;
  readonly icaoType: string;
  readonly tasKt: number | null;
  readonly adep: string;
  readonly ades: string;
  readonly kind: FlightKind;
  readonly procedureIdent: string | null;
  /** Fixes de la ruta; null = los del procedimiento. Un escenario los trae ya calculados. */
  readonly route: readonly string[] | null;
  readonly entryTime: UtcMinutes;
  /** El nivel de crucero: al que entra una llegada o un sobrevuelo, y al que sube una salida. */
  readonly levelFt: number;
  /**
   * Llegada o sobrevuelo de un escenario cuyo perfil de ATCsimS cruzaba el primer fix a otro nivel
   * que el de crucero (N-16). No se vuela: se declara junto al vuelo.
   */
  readonly profileEntry: { readonly fix: string; readonly levelFt: number } | null;
}

/** Los vuelos del generador no traen identificador: se numeran en el orden en que salieron. */
export function fromGenerated(flights: readonly GeneratedFlight[]): ExerciseFlight[] {
  return flights.map((g, i) => ({
    id: `F${String(i + 1).padStart(2, '0')}`,
    callsign: g.callsign,
    ssr: g.ssr,
    icaoType: g.icaoType,
    tasKt: g.tasKt,
    adep: g.adep,
    ades: g.ades,
    kind: g.kind,
    procedureIdent: g.procedureIdent,
    route: null,
    entryTime: g.entryTime,
    levelFt: g.levelFl * 100,
    profileEntry: null,
  }));
}

/** Los de un escenario ya calculado en ATCsimS: la ruta sale de sus tramos y el nivel, del crucero. */
export function fromScenario(flights: readonly Flight[]): ExerciseFlight[] {
  return flights.map((f) => {
    const first = f.legs[0];
    const profileEntry =
      f.kind !== 'DEPARTURE' && first !== undefined && first.levelFt !== null && first.levelFt !== f.cruiseLevelFt
        ? { fix: first.fix, levelFt: first.levelFt }
        : null;
    return {
    id: f.id,
    callsign: f.callsign,
    ssr: f.ssr,
    icaoType: f.icaoType,
    tasKt: f.tasKt,
    adep: f.adep,
    ades: f.ades,
    kind: f.kind,
    procedureIdent: f.procedureIdent,
    route: f.legs.length > 0 ? f.legs.map((l) => l.fix) : null,
    entryTime: f.entryTime,
    levelFt: f.cruiseLevelFt,
    profileEntry,
    };
  });
}

/** Por qué un vuelo no entra al ejercicio. `detail` dice el dato que falta. */
export type PlacementProblem =
  /** El procedimiento no está en la base. */
  | 'UNKNOWN_PROCEDURE'
  /** Sin procedimiento ni ruta. */
  | 'NO_ROUTE'
  /** Ningún fix de la ruta tiene coordenadas. */
  | 'NO_FIX_WITH_POSITION'
  /** El aeródromo de salida no tiene coordenadas. */
  | 'NO_DEPARTURE_POSITION'
  /** Entra antes del comienzo del ejercicio: no se sabe dónde estaría al empezar. */
  | 'BEFORE_START'
  /** El generador se quedó sin códigos SSR y le dio 0000. */
  | 'NO_SSR_CODE';

/** Lo que se supuso para ubicar un vuelo. Se muestra junto a él. */
export type PlacementAssumption =
  /** El primer fix no tiene coordenadas: entra por el primero que sí, a la hora del primero. `detail`: «ALFA→BRAVO». */
  | 'ENTRY_FIX_WITHOUT_POSITION'
  /** Sin umbrales ni despegue en la etapa 1: la salida aparece en el punto del aeródromo. */
  | 'DEPARTS_FROM_AERODROME_POINT'
  /** Sin elevación del aeródromo: arranca en el nivel más bajo de la tabla, como ATCsimS. `detail`: los pies. */
  | 'DEPARTURE_START_ALTITUDE'
  /** Sin restricciones de SID en la etapa 1: sube hasta su nivel de crucero sin que se lo instruyan. */
  | 'CLIMBS_TO_REQUESTED_LEVEL'
  /** La ruta tiene un solo fix con coordenadas: después de él mantiene el rumbo hacia el centro del plano. */
  | 'HEADING_TO_CENTER'
  /**
   * Entra a su nivel de crucero aunque el perfil de ATCsimS cruzaba el primer fix a otro nivel: el
   * descenso lo autoriza el controlador (N-16). `detail`: el fix y ese nivel, «VTN 10000 ft».
   */
  | 'ENTERS_AT_CRUISE_LEVEL';

export interface FlightAssumption {
  readonly code: PlacementAssumption;
  readonly detail: string | null;
}

export interface PlacedFlight {
  readonly flight: ExerciseFlight;
  /** Paso en que aparece, contado desde el comienzo del ejercicio. */
  readonly entryStep: number;
  readonly spec: AircraftSpec;
  readonly plan: PlanInput;
  readonly assumptions: readonly FlightAssumption[];
}

export interface UnplacedFlight {
  readonly flight: ExerciseFlight;
  readonly problem: PlacementProblem;
  readonly detail: string | null;
}

export interface ExerciseTraffic {
  /** Ordenados por hora de entrada y, a la misma hora, por identificador. */
  readonly placed: readonly PlacedFlight[];
  readonly unplaced: readonly UnplacedFlight[];
}

/** Autor de los eventos del ejercicio en el registro: no es ningún puesto. */
export const EXERCISE_AUTHOR = 'exercise';

const CENTER: PlanePoint = { x: 0, y: 0 };

/** Como lo lee el controlador: pies hasta la altitud de transición, nivel de vuelo encima. */
function levelText(levelFt: number, transitionAltitudeFt: number | null): string {
  return transitionAltitudeFt !== null && levelFt > transitionAltitudeFt ? `FL${String(Math.round(levelFt / 100)).padStart(3, '0')}` : `${levelFt} ft`;
}

type Outcome =
  | { readonly ok: true; readonly placed: PlacedFlight }
  | { readonly ok: false; readonly problem: PlacementProblem; readonly detail: string | null };

function routeOf(nav: NavBase, flight: ExerciseFlight): { route: readonly string[] } | { problem: PlacementProblem; detail: string | null } {
  if (flight.route !== null && flight.route.length > 0) return { route: flight.route };
  if (flight.procedureIdent === null) return { problem: 'NO_ROUTE', detail: null };
  const procedure = nav.procedures.find((p) => p.ident === flight.procedureIdent);
  if (procedure === undefined) return { problem: 'UNKNOWN_PROCEDURE', detail: flight.procedureIdent };
  // En el orden guardado, como calcula ATCsimS: 12 procedimientos de Firestore tienen un tramo
  // sin `seq`, y ordenar por él ponía ese tramo (el fix de salida) primero (ATCsimS N-03).
  const route = procedure.legs.map((l) => l.fix);
  return route.length > 0 ? { route } : { problem: 'NO_ROUTE', detail: flight.procedureIdent };
}

function place(nav: NavBase, world: RadarWorld, flight: ExerciseFlight, startTime: UtcMinutes): Outcome {
  if (flight.entryTime < startTime) return { ok: false, problem: 'BEFORE_START', detail: null };
  if (flight.ssr === '0000') return { ok: false, problem: 'NO_SSR_CODE', detail: null };
  const found = routeOf(nav, flight);
  if ('problem' in found) return { ok: false, ...found };
  const route = found.route;
  const positioned = route.flatMap((ident, index) => {
    const fix = findFix(world.base, ident);
    return fix === undefined ? [] : [{ index, fix }];
  });
  const first = positioned[0];
  if (first === undefined) return { ok: false, problem: 'NO_FIX_WITH_POSITION', detail: route.join(' ') };

  const assumptions: FlightAssumption[] = [];
  let position: PlanePoint;
  let pressureAltFt: number;
  let headingDeg: number;
  let simRoute: readonly string[];
  let targetAltFt: number | null = null;

  if (flight.kind === 'DEPARTURE') {
    const aerodrome = nav.aerodromes.find((a) => a.icao === flight.adep);
    const point = plausible(aerodrome?.lat, aerodrome?.lon);
    if (point === null) return { ok: false, problem: 'NO_DEPARTURE_POSITION', detail: flight.adep };
    position = toPlane(world.origin, point);
    assumptions.push({ code: 'DEPARTS_FROM_AERODROME_POINT', detail: flight.adep });
    const elevation = aerodrome?.elevationFt;
    if (typeof elevation === 'number' && Number.isFinite(elevation)) {
      pressureAltFt = pressureAltitudeFt(elevation, world.base.qnhHpa);
    } else {
      const lowest = world.base.tables.jet[world.base.tables.jet.length - 1];
      pressureAltFt = lowest?.altFt ?? 0;
      assumptions.push({ code: 'DEPARTURE_START_ALTITUDE', detail: String(pressureAltFt) });
    }
    targetAltFt = flight.levelFt;
    assumptions.push({ code: 'CLIMBS_TO_REQUESTED_LEVEL', detail: null });
    headingDeg = planeBearingDeg(position, first.fix);
    simRoute = route;
  } else {
    if (first.index > 0) {
      assumptions.push({ code: 'ENTRY_FIX_WITHOUT_POSITION', detail: `${route[0] as string}→${first.fix.ident}` });
    }
    position = first.fix;
    pressureAltFt = flight.levelFt;
    if (flight.profileEntry !== null) {
      const { fix, levelFt } = flight.profileEntry;
      assumptions.push({ code: 'ENTERS_AT_CRUISE_LEVEL', detail: `${fix} ${levelText(levelFt, nav.tma?.transitionAltitudeFt ?? null)}` });
    }
    const next = positioned[1];
    if (next === undefined) {
      assumptions.push({ code: 'HEADING_TO_CENTER', detail: null });
      headingDeg = planeBearingDeg(first.fix, CENTER);
    } else headingDeg = planeBearingDeg(first.fix, next.fix);
    // Desde el fix de entrada: el que ya cruzó no queda por delante.
    simRoute = route.slice(first.index + 1);
  }

  const spec: AircraftSpec = {
    id: flight.id,
    callsign: flight.callsign,
    icaoType: flight.icaoType,
    planTasKt: flight.tasKt,
    position,
    pressureAltFt,
    headingDeg,
    route: simRoute,
    squawk: flight.ssr,
    transponderOn: true,
    // Los catálogos de ATCsimS no traen dirección de modo S: responden en modo A y C.
    modeSAddress: null,
    flightId: null,
    ...(targetAltFt === null ? {} : { targetAltFt }),
  };
  const plan: PlanInput = {
    id: flight.id,
    callsign: flight.callsign,
    icaoType: flight.icaoType,
    wake: findAircraftType(world.base, flight.icaoType)?.wake ?? null,
    rules: 'I',
    adep: flight.adep,
    ades: flight.ades,
    route,
    procedure: flight.procedureIdent,
    requestedLevelFt: flight.levelFt,
    tasKt: flight.tasKt,
    assignedCode: flight.ssr,
    clearedLevelFt: flight.levelFt,
  };
  const entryStep = stepsFor((flight.entryTime - startTime) * 60);
  return { ok: true, placed: { flight, entryStep, spec, plan, assumptions } };
}

export function placeFlights(nav: NavBase, world: RadarWorld, flights: readonly ExerciseFlight[], startTime: UtcMinutes): ExerciseTraffic {
  const placed: PlacedFlight[] = [];
  const unplaced: UnplacedFlight[] = [];
  const ids = new Set<string>();
  for (const flight of flights) {
    if (ids.has(flight.id)) throw new Error(`Vuelo repetido en el ejercicio: ${flight.id}.`);
    ids.add(flight.id);
    const outcome = place(nav, world, flight, startTime);
    if (outcome.ok) placed.push(outcome.placed);
    else unplaced.push({ flight, problem: outcome.problem, detail: outcome.detail });
  }
  placed.sort((a, b) => a.entryStep - b.entryStep || (a.flight.id < b.flight.id ? -1 : a.flight.id > b.flight.id ? 1 : 0));
  return { placed, unplaced };
}

/** Cada vuelo entra con un evento en su paso: el registro del ejercicio lo trae completo. */
export function entryEvents(traffic: ExerciseTraffic): EnterEvent[] {
  return traffic.placed.map((p, seq) => ({
    kind: 'ENTER',
    step: p.entryStep,
    author: EXERCISE_AUTHOR,
    seq,
    aircraftId: p.spec.id,
    spec: p.spec,
  }));
}

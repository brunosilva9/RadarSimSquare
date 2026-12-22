/**
 * Estado de una aeronave y su creación (PLAN.md §4.5).
 *
 * Es la verdad del escenario: dónde está, qué rumbo, nivel y velocidad tiene y hacia dónde va. El
 * estado es JSON puro (sin clases, sin `undefined`, sin `Map`), para que un *snapshot* sea
 * `JSON.stringify` y restaurarlo sea `JSON.parse`. Los campos ausentes son `null`: un `undefined`
 * desaparece al serializar y la comparación de estados dejaría de ser exacta.
 */

import { aircraftSpeedCap, type AircraftCategory } from '@brunosilva9/atcsims-core';
import { declare, type Assumption } from './assumptions.js';
import { findAircraftType, findFix, type SimBase } from './base.js';
import { normalizeDeg } from './detmath.js';
import type { PlanePoint } from './geo.js';
import type { HoldTarget } from './hold.js';
import type { InstructionProblem, RadarInstruction, TurnDirection } from './instructions.js';
import { bandAt } from './performance.js';
import { streamSeed } from './prng.js';

/** Tabla con que vuela: la de su categoría, o la de jet si la suya está incompleta. */
export type TableKey = 'jet' | 'turbohelice' | 'piston';

export type LateralTarget =
  | { readonly mode: 'HEADING'; readonly headingDeg: number; readonly turn: TurnDirection | null }
  /** Directo a un fix que no está en la ruta; al pasarlo mantiene el rumbo. */
  | { readonly mode: 'DIRECT'; readonly fix: string }
  /** Sigue la ruta hacia `route[routeIndex]`. */
  | { readonly mode: 'ROUTE' }
  /** Espera sobre un fix (N-21). */
  | HoldTarget;

export type SpeedTarget = { readonly mode: 'PROFILE' } | { readonly mode: 'ASSIGNED'; readonly iasKt: number };

export interface Transponder {
  /** Apagado, en standby o sin transpondedor: no contesta al SSR y la aeronave es solo un eco primario. */
  on: boolean;
  /** Código de modo A, cuatro dígitos octales. */
  code: string;
  modeC: boolean;
  /** Dirección de 24 bits en hexadecimal; null = sin modo S. */
  readonly modeSAddress: string | null;
  readonly flightId: string | null;
  /** IDENT activo hasta este paso (exclusive); null = sin IDENT. */
  identUntilStep: number | null;
}

/** Instrucción recibida que el piloto todavía no termina de procesar. */
export interface PendingInstruction {
  readonly instructionId: string;
  readonly instruction: RadarInstruction;
  readonly receivedStep: number;
  readonly readbackStep: number;
  readonly executeStep: number;
  /** El problema que impide ejecutarla, si lo hay: se colaciona como imposible y se descarta. */
  readonly problem: InstructionProblem | null;
  readbackDone: boolean;
}

/** Una instrucción que espera la respuesta del pseudopiloto (N-09). */
export interface AwaitingInstruction {
  readonly instructionId: string;
  readonly instruction: RadarInstruction;
  readonly receivedStep: number;
}

export interface PilotState {
  /** Flujo PRNG propio de la aeronave: sus demoras no dependen de las demás. */
  rng: number;
  pending: PendingInstruction[];
  /** Solo con pseudopiloto: lo que el controlador dio y el pseudopiloto todavía no contestó. */
  awaiting?: AwaitingInstruction[];
}

export interface AircraftState {
  readonly id: string;
  readonly callsign: string;
  readonly icaoType: string;
  /** Categoría del tipo, para la aceleración; jet si el tipo no está clasificado o no existe. */
  readonly category: AircraftCategory;
  readonly table: TableKey;
  /** Tope de GS: la menor entre la TAS del plan y la velocidad máxima del tipo. null = sin tope. */
  readonly speedCapKt: number | null;
  /** NM en el plano local. */
  x: number;
  y: number;
  /** Altitud de presión (ISA): la que mide el altímetro con 1013,25 hPa. */
  pressureAltFt: number;
  /** Rumbo verdadero respecto del norte del plano, en [0, 360). */
  headingDeg: number;
  /** TAS en nudos; sin viento, igual a la GS. */
  tasKt: number;
  verticalFpm: number;
  lateral: LateralTarget;
  /** Fixes con coordenadas, en orden. */
  readonly route: readonly string[];
  routeIndex: number;
  /** Altitud de presión que la aeronave tiene seleccionada; puede no ser la autorizada. */
  targetAltFt: number;
  speed: SpeedTarget;
  transponder: Transponder;
  pilot: PilotState;
  assumptions: Assumption[];
}

export interface AircraftSpec {
  readonly id: string;
  readonly callsign: string;
  readonly icaoType: string;
  /** TAS del plan de vuelo. Junto con la velocidad máxima del tipo fija el tope (N-06 de ATCsimS). */
  readonly planTasKt: number | null;
  readonly position: PlanePoint | { readonly fix: string };
  readonly pressureAltFt: number;
  readonly headingDeg: number;
  /** Ruta fix a fix. Vacía = mantiene el rumbo inicial. */
  readonly route: readonly string[];
  readonly squawk: string;
  /** False para una aeronave sin transpondedor o con el transpondedor apagado. */
  readonly transponderOn: boolean;
  readonly modeSAddress: string | null;
  readonly flightId: string | null;
  /**
   * Altitud de presión hacia la que va sin que se lo instruyan: la de crucero de una salida, que
   * sube por su SID (N-08). Ausente = mantiene la inicial hasta que el controlador diga otra.
   */
  readonly targetAltFt?: number;
}

export function createAircraft(base: SimBase, seed: number, spec: AircraftSpec): AircraftState {
  const assumptions: Assumption[] = [];
  const type = findAircraftType(base, spec.icaoType);
  if (type === undefined) declare(assumptions, 'UNKNOWN_TYPE', spec.icaoType);

  const category: AircraftCategory = type?.category ?? 'jet';
  let table: TableKey = 'jet';
  if (category !== 'jet') {
    if (base.tables[category] !== null) table = category;
    else declare(assumptions, 'CATEGORY_TABLE_INCOMPLETE', category);
  }

  const cap = aircraftSpeedCap(spec.planTasKt, type);
  if (cap === undefined) declare(assumptions, 'NO_SPEED_CAP');

  const route: string[] = [];
  for (const ident of spec.route) {
    if (findFix(base, ident) !== undefined) route.push(ident);
    else declare(assumptions, 'FIX_WITHOUT_COORDINATES', ident);
  }

  const position = 'fix' in spec.position ? findFix(base, spec.position.fix) : spec.position;
  if (position === undefined) {
    throw new Error(`La aeronave ${spec.id} parte de un fix sin coordenadas o inexistente.`);
  }

  const headingDeg = normalizeDeg(spec.headingDeg);
  const profileGs = bandAt(tableBands(base, table), spec.pressureAltFt).gsKt;
  return {
    id: spec.id,
    callsign: spec.callsign,
    icaoType: spec.icaoType,
    category,
    table,
    speedCapKt: cap?.kt ?? null,
    x: position.x,
    y: position.y,
    pressureAltFt: spec.pressureAltFt,
    headingDeg,
    tasKt: cap !== undefined && profileGs > cap.kt ? cap.kt : profileGs,
    verticalFpm: 0,
    lateral: route.length > 0 ? { mode: 'ROUTE' } : { mode: 'HEADING', headingDeg, turn: null },
    route,
    routeIndex: 0,
    targetAltFt: spec.targetAltFt ?? spec.pressureAltFt,
    speed: { mode: 'PROFILE' },
    transponder: {
      on: spec.transponderOn,
      code: spec.squawk,
      modeC: true,
      modeSAddress: spec.modeSAddress,
      flightId: spec.flightId,
      identUntilStep: null,
    },
    pilot: { rng: streamSeed(seed, 'pilot', spec.id), pending: [] },
    assumptions,
  };
}

export function tableBands(base: SimBase, table: TableKey) {
  const bands = table === 'jet' ? base.tables.jet : base.tables[table];
  // createAircraft solo elige una tabla de categoría si existe; null aquí sería un estado corrupto.
  if (bands === null) throw new Error(`La tabla ${table} no está en la base.`);
  return bands;
}

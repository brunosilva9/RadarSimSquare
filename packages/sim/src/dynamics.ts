/**
 * Modelo de vuelo: cómo avanza una aeronave hacia sus objetivos en un paso (PLAN.md §4.5).
 *
 * Nada cambia de golpe. El rumbo gira con el régimen de viraje, la altitud sigue el régimen de la
 * tabla y nivela de a poco, y la velocidad acelera con un valor provisional. Todo con `detmath`.
 */

import { tableBands, type AircraftState } from './aircraft.js';
import { declare } from './assumptions.js';
import { DT_S, findFix, type PlaneFix, type SimBase } from './base.js';
import { angleDiffDeg, cosDeg, normalizeDeg, sinDeg, tanDeg, toRadians } from './detmath.js';
import { planeBearingDeg, planeDistanceNm } from './geo.js';
import type { TurnDirection } from './instructions.js';
import { bandAt } from './performance.js';
import { ACCELERATION_KT_PER_S, VERTICAL_ACCELERATION_FT_PER_S2 } from './provisional.js';

const TAN_25 = tanDeg(25);

/**
 * Régimen de viraje en °/s: el menor entre 3°/s y el de 25° de alabeo, el criterio de PANS-OPS
 * (Doc 8168). `1091 · tan(alabeo) / TAS` es la fórmula del régimen de viraje coordinado con la TAS
 * en nudos. A 250 kt da unos 2,0°/s; bajo unos 170 kt, 3°/s.
 */
export function turnRateDegPerS(tasKt: number): number {
  if (tasKt <= 0) return 3;
  const rate = (1091 * TAN_25) / tasKt;
  return rate < 3 ? rate : 3;
}

/** Radio de viraje en NM: velocidad (NM/s) sobre velocidad angular (rad/s). */
export function turnRadiusNm(tasKt: number): number {
  return tasKt / (3600 * toRadians(turnRateDegPerS(tasKt)));
}

/** A menos de esta distancia un fix se da por sobrevolado. */
const CAPTURE_NM = 0.2;
/** Un fix que quedó atrás (a más de 90° del rumbo) y a menos de esta distancia también se da por pasado: evita orbitarlo. */
const BEHIND_NM = 2;
/** Tope del ángulo con que se calcula la anticipación de un viraje sobre un fix. */
const MAX_ANTICIPATED_TURN_DEG = 120;

/** GS objetivo: la del perfil en su nivel, o la IAS asignada convertida con la razón GS/IAS de ese nivel (D-07), limitada por el tope. */
export function targetGroundSpeedKt(base: SimBase, ac: AircraftState): number {
  const band = bandAt(tableBands(base, ac.table), ac.pressureAltFt);
  let gs: number;
  if (ac.speed.mode === 'PROFILE') {
    gs = band.gsKt;
  } else if (band.iasKt !== null && band.iasKt > 0) {
    gs = (ac.speed.iasKt * band.gsKt) / band.iasKt;
  } else {
    gs = ac.speed.iasKt;
    declare(ac.assumptions, 'ASSIGNED_SPEED_AS_GROUND_SPEED');
  }
  return ac.speedCapKt !== null && gs > ac.speedCapKt ? ac.speedCapKt : gs;
}

/** Avanza una aeronave un paso. `step` es el paso que se está simulando. */
export function stepAircraft(base: SimBase, ac: AircraftState, step: number): void {
  if (ac.transponder.identUntilStep !== null && step >= ac.transponder.identUntilStep) {
    ac.transponder.identUntilStep = null;
  }
  const { desired, turn } = lateralGuidance(base, ac);
  turnToward(ac, desired, turn);
  accelerate(base, ac);
  climbOrDescend(base, ac);
  const distance = (ac.tasKt / 3600) * DT_S;
  ac.x += distance * sinDeg(ac.headingDeg);
  ac.y += distance * cosDeg(ac.headingDeg);
}

interface Guidance {
  readonly desired: number;
  readonly turn: TurnDirection | null;
}

function lateralGuidance(base: SimBase, ac: AircraftState): Guidance {
  const lateral = ac.lateral;
  switch (lateral.mode) {
    case 'HEADING':
      return { desired: lateral.headingDeg, turn: lateral.turn };
    case 'DIRECT': {
      const fix = findFix(base, lateral.fix);
      if (fix === undefined || passed(ac, fix, 0)) return holdCurrentHeading(ac);
      return { desired: planeBearingDeg(ac, fix), turn: null };
    }
    case 'ROUTE': {
      while (ac.routeIndex < ac.route.length) {
        const fix = routeFix(base, ac, ac.routeIndex);
        if (!passed(ac, fix, anticipation(base, ac, fix))) {
          return { desired: planeBearingDeg(ac, fix), turn: null };
        }
        ac.routeIndex++;
      }
      return holdCurrentHeading(ac);
    }
  }
}

function holdCurrentHeading(ac: AircraftState): Guidance {
  ac.lateral = { mode: 'HEADING', headingDeg: ac.headingDeg, turn: null };
  return { desired: ac.headingDeg, turn: null };
}

function routeFix(base: SimBase, ac: AircraftState, index: number): PlaneFix {
  const fix = findFix(base, ac.route[index] as string);
  // createAircraft deja en la ruta solo fixes que existen en la base.
  if (fix === undefined) throw new Error(`Fix ${ac.route[index]} de la ruta de ${ac.id} no está en la base.`);
  return fix;
}

/** Distancia antes del fix a la que empieza el viraje hacia el tramo siguiente (fly-by). */
function anticipation(base: SimBase, ac: AircraftState, fix: PlaneFix): number {
  const nextIndex = ac.routeIndex + 1;
  if (nextIndex >= ac.route.length) return 0;
  const next = routeFix(base, ac, nextIndex);
  const inbound = planeBearingDeg(ac, fix);
  const outbound = planeBearingDeg(fix, next);
  const angle = Math.min(Math.abs(angleDiffDeg(outbound, inbound)), MAX_ANTICIPATED_TURN_DEG);
  return turnRadiusNm(ac.tasKt) * tanDeg(angle / 2);
}

function passed(ac: AircraftState, fix: PlaneFix, lead: number): boolean {
  const distance = planeDistanceNm(ac, fix);
  if (distance <= (lead > CAPTURE_NM ? lead : CAPTURE_NM)) return true;
  return distance < BEHIND_NM && Math.abs(angleDiffDeg(planeBearingDeg(ac, fix), ac.headingDeg)) > 90;
}

function turnToward(ac: AircraftState, desired: number, turn: TurnDirection | null): void {
  let diff = angleDiffDeg(desired, ac.headingDeg);
  if (diff !== 0) {
    if (turn === 'LEFT' && diff > 0) diff -= 360;
    else if (turn === 'RIGHT' && diff < 0) diff += 360;
  }
  const maxStep = turnRateDegPerS(ac.tasKt) * DT_S;
  if (Math.abs(diff) <= maxStep) {
    ac.headingDeg = normalizeDeg(desired);
    // Alcanzado el rumbo, el sentido indicado deja de valer: una corrección mínima posterior no
    // puede convertirse en un giro de 360°.
    if (ac.lateral.mode === 'HEADING' && ac.lateral.turn !== null) {
      ac.lateral = { mode: 'HEADING', headingDeg: ac.lateral.headingDeg, turn: null };
    }
  } else {
    ac.headingDeg = normalizeDeg(ac.headingDeg + (diff > 0 ? maxStep : -maxStep));
  }
}

function accelerate(base: SimBase, ac: AircraftState): void {
  const target = targetGroundSpeedKt(base, ac);
  const maxChange = ACCELERATION_KT_PER_S[ac.category] * DT_S;
  const diff = target - ac.tasKt;
  ac.tasKt = Math.abs(diff) <= maxChange ? target : ac.tasKt + (diff > 0 ? maxChange : -maxChange);
}

/**
 * Ascenso o descenso con el régimen de la tabla en su nivel. La velocidad vertical cambia con una
 * aceleración provisional, y cerca del nivel se limita a √(2·a·distancia): así frena justo a tiempo
 * y no se pasa. El último paso se ajusta al nivel exacto.
 */
function climbOrDescend(base: SimBase, ac: AircraftState): void {
  const remaining = ac.targetAltFt - ac.pressureAltFt;
  const currentFtPerS = ac.verticalFpm / 60;
  if (remaining === 0 && currentFtPerS === 0) return;

  let desiredFtPerS = 0;
  if (remaining !== 0) {
    const climbing = remaining > 0;
    if (climbing && ac.table === 'jet') declare(ac.assumptions, 'CLIMB_USES_DESCENT_RATE');
    if (!climbing && ac.table !== 'jet') declare(ac.assumptions, 'DESCENT_USES_CLIMB_RATE');
    const rateFtPerS = bandAt(tableBands(base, ac.table), ac.pressureAltFt).verticalFpm / 60;
    const brakingFtPerS = Math.sqrt(2 * VERTICAL_ACCELERATION_FT_PER_S2 * Math.abs(remaining));
    const magnitude = rateFtPerS < brakingFtPerS ? rateFtPerS : brakingFtPerS;
    desiredFtPerS = climbing ? magnitude : -magnitude;
  }

  const maxChange = VERTICAL_ACCELERATION_FT_PER_S2 * DT_S;
  const diff = desiredFtPerS - currentFtPerS;
  const nextFtPerS = Math.abs(diff) <= maxChange ? desiredFtPerS : currentFtPerS + (diff > 0 ? maxChange : -maxChange);
  const change = nextFtPerS * DT_S;

  const reaches = remaining !== 0 && (remaining > 0 ? change >= remaining : change <= remaining);
  if (reaches || (remaining === 0 && Math.abs(nextFtPerS) <= maxChange)) {
    ac.pressureAltFt = ac.targetAltFt;
    ac.verticalFpm = 0;
    return;
  }
  ac.pressureAltFt += change;
  ac.verticalFpm = nextFtPerS * 60;
}

/**
 * Modelo de vuelo: cómo avanza una aeronave hacia sus objetivos en un paso (PLAN.md §4.5).
 *
 * Nada cambia de golpe. El rumbo gira con el régimen de viraje, la altitud sigue el régimen de la
 * tabla y nivela de a poco, y la velocidad acelera con un valor provisional. Todo con `detmath`.
 */

import { tableBands, type AircraftState } from './aircraft.js';
import { declare } from './assumptions.js';
import { DT_S, findFix, findHold, type PlaneFix, type SimBase } from './base.js';
import { angleDiffDeg, cosDeg, normalizeDeg, sinDeg, tanDeg, toRadians } from './detmath.js';
import { planeBearingDeg, planeDistanceNm } from './geo.js';
import { entryFor, holdingSpeedKt, standardLegSeconds, type HoldTarget } from './hold.js';
import type { RadarInstruction, TurnDirection } from './instructions.js';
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

/**
 * GS objetivo: la del perfil en su nivel, o la IAS asignada convertida con la razón GS/IAS de ese
 * nivel (D-07), limitada por el tope. En espera, la IAS no pasa de la máxima de la espera (N-21).
 */
export function targetGroundSpeedKt(base: SimBase, ac: AircraftState): number {
  const band = bandAt(tableBands(base, ac.table), ac.pressureAltFt);
  let ias: number | null = ac.speed.mode === 'ASSIGNED' ? ac.speed.iasKt : null;
  const holdIas = holdingIasKt(ac);
  if (holdIas !== null) {
    const current = ias ?? (band.iasKt !== null && band.iasKt > 0 ? band.iasKt : null);
    if (current === null || current > holdIas) ias = holdIas;
  }
  let gs: number;
  if (ias === null) {
    gs = band.gsKt;
  } else if (band.iasKt !== null && band.iasKt > 0) {
    gs = (ias * band.gsKt) / band.iasKt;
  } else {
    gs = ias;
    declare(ac.assumptions, 'ASSIGNED_SPEED_AS_GROUND_SPEED');
  }
  return ac.speedCapKt !== null && gs > ac.speedCapKt ? ac.speedCapKt : gs;
}

/** Minutos antes del fix en que la aeronave empieza a reducir a la velocidad de espera (PANS-OPS). */
const HOLD_SPEED_LEAD_MIN = 3;

/**
 * IAS máxima de la espera, cuando ya rige: desde 3 min antes de llegar al fix y mientras espera. La
 * publicada o, sin ella, la de la tabla OACI para su nivel. Null fuera de una espera.
 */
export function holdingIasKt(ac: AircraftState): number | null {
  const lateral = ac.lateral;
  if (lateral.mode !== 'HOLD') return null;
  if (lateral.phase === 'TO_FIX' && lateral.entry === null && lateral.distanceNm > (ac.tasKt * HOLD_SPEED_LEAD_MIN) / 60) return null;
  return lateral.maxIasKt ?? holdingSpeedKt(ac.pressureAltFt);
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
    case 'HOLD':
      return holdGuidance(base, ac, lateral);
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

// ── Espera (N-21) ───────────────────────────────────────────────────────────────────────────────

/** A menos de esta distancia del fix, la aeronave está encima y su rumbo es la derrota de llegada. */
const OVER_FIX_NM = 1;
/** Ganancia del regreso a la derrota de acercamiento: grados de corrección por milla de desvío. */
const INTERCEPT_DEG_PER_NM = 20;
/** Ángulo máximo de corrección hacia la derrota de acercamiento. */
const MAX_INTERCEPT_DEG = 30;
/** Desvío a partir del cual, ya pasado el través del fix, vuelve directo al fix en vez de seguir la derrota. */
const INBOUND_LOST_NM = 2;
/** Grados que separa la entrada desplazada del alejamiento, del lado de la espera. */
const OFFSET_ENTRY_DEG = 30;

/**
 * La espera que el piloto empieza a volar al ejecutar la instrucción. Va al fix por su ruta si lo
 * tiene por delante y la venía siguiendo; si no, directo. Sin acercamiento dictado ni publicado,
 * el estándar es la derrota con que llega: el tramo de la ruta hacia el fix o, si va directo, la
 * marcación al fix desde donde está.
 */
export function startHold(base: SimBase, ac: AircraftState, instruction: Extract<RadarInstruction, { kind: 'HOLD' }>): HoldTarget {
  const fix = findFix(base, instruction.fix);
  // El piloto rechaza antes una espera sobre un fix desconocido.
  if (fix === undefined) throw new Error(`Espera sobre ${instruction.fix}, que no está en la base.`);
  const published = findHold(base, instruction.fix);
  const index = ac.lateral.mode === 'ROUTE' ? ac.route.indexOf(instruction.fix, ac.routeIndex) : -1;
  const routeIndex = index >= 0 ? index : null;

  let inboundDeg = instruction.inboundDeg ?? published?.inboundDeg ?? null;
  const source = instruction.inboundDeg !== null ? 'INSTRUCTED' : inboundDeg !== null ? 'PUBLISHED' : 'STANDARD';
  if (inboundDeg === null) {
    if (routeIndex !== null && routeIndex > 0) inboundDeg = planeBearingDeg(routeFix(base, ac, routeIndex - 1), fix);
    else if (planeDistanceNm(ac, fix) > OVER_FIX_NM) inboundDeg = planeBearingDeg(ac, fix);
    else inboundDeg = ac.headingDeg;
  }
  return {
    mode: 'HOLD',
    fix: instruction.fix,
    inboundDeg: normalizeDeg(inboundDeg),
    turn: instruction.turn ?? published?.turn ?? 'RIGHT',
    source,
    legSeconds: published?.legMinutes != null ? published.legMinutes * 60 : null,
    legNm: published?.legNm ?? null,
    maxIasKt: published?.maxIasKt ?? null,
    routeIndex,
    entry: null,
    phase: 'TO_FIX',
    elapsedS: 0,
    distanceNm: planeDistanceNm(ac, fix),
  };
}

/**
 * Guiado de la espera. Cada fase dice el rumbo y el sentido del viraje; al cumplirse su condición
 * pasa a la siguiente en el mismo paso. Los tramos de alejamiento se miden en tiempo de simulación.
 */
function holdGuidance(base: SimBase, ac: AircraftState, start: HoldTarget): Guidance {
  const fix = findFix(base, start.fix);
  if (fix === undefined) return holdCurrentHeading(ac);
  const side: TurnDirection = start.turn;
  const away: TurnDirection = side === 'RIGHT' ? 'LEFT' : 'RIGHT';
  const outbound = normalizeDeg(start.inboundDeg + 180);
  let hold: HoldTarget = { ...start, distanceNm: planeDistanceNm(ac, fix) };
  const set = (patch: Partial<HoldTarget>) => {
    hold = { ...hold, ...patch };
  };
  const done = (guidance: Guidance): Guidance => {
    ac.lateral = hold;
    return guidance;
  };
  const legDone = () =>
    hold.legNm !== null ? hold.distanceNm >= hold.legNm : hold.elapsedS >= (hold.legSeconds ?? standardLegSeconds(ac.pressureAltFt));

  // Como mucho una vuelta por cada fase: alcanza para encadenar las que terminan en este paso.
  for (let i = 0; i < 8; i++) {
    switch (hold.phase) {
      case 'TO_FIX': {
        while (hold.routeIndex !== null && ac.routeIndex < hold.routeIndex) {
          const next = routeFix(base, ac, ac.routeIndex);
          if (!passed(ac, next, anticipation(base, ac, next))) return done({ desired: planeBearingDeg(ac, next), turn: null });
          ac.routeIndex++;
        }
        if (!passed(ac, fix, 0)) return done({ desired: planeBearingDeg(ac, fix), turn: null });
        crossFix();
        break;
      }
      case 'OUTBOUND_TURN':
        if (Math.abs(angleDiffDeg(outbound, ac.headingDeg)) < 0.5) {
          set({ phase: 'OUTBOUND', elapsedS: 0 });
          break;
        }
        return done({ desired: outbound, turn: side });
      case 'OUTBOUND':
      case 'PARALLEL_OUTBOUND':
      case 'OFFSET_OUTBOUND': {
        set({ elapsedS: hold.elapsedS + DT_S });
        if (legDone()) {
          set({ phase: hold.phase === 'PARALLEL_OUTBOUND' ? 'PARALLEL_RETURN' : 'INBOUND_TURN', elapsedS: 0 });
          break;
        }
        const offset = hold.phase === 'OFFSET_OUTBOUND' ? (side === 'RIGHT' ? -OFFSET_ENTRY_DEG : OFFSET_ENTRY_DEG) : 0;
        return done({ desired: normalizeDeg(outbound + offset), turn: null });
      }
      case 'INBOUND_TURN': {
        const desired = interceptHeading(ac, fix, hold.inboundDeg);
        if (turnLeft(ac.headingDeg, desired, side) < 1) {
          set({ phase: 'INBOUND' });
          break;
        }
        return done({ desired, turn: side });
      }
      case 'INBOUND': {
        const { along, cross } = trackOffsets(ac, fix, hold.inboundDeg);
        if (passed(ac, fix, 0) || (along >= 0 && Math.abs(cross) < INBOUND_LOST_NM)) {
          crossFix();
          break;
        }
        // Pasó el través lejos de la derrota: vuelve directo al fix.
        if (along >= 0) {
          set({ phase: 'TO_FIX' });
          break;
        }
        return done({ desired: interceptHeading(ac, fix, hold.inboundDeg), turn: null });
      }
      case 'PARALLEL_RETURN': {
        // Vira hacia el lado de la espera hasta apuntar al fix, y sigue directo (PANS-OPS).
        const desired = planeBearingDeg(ac, fix);
        if (turnLeft(ac.headingDeg, desired, away) < 5) {
          set({ phase: 'TO_FIX' });
          break;
        }
        return done({ desired, turn: away });
      }
    }
  }
  return done({ desired: ac.headingDeg, turn: null });

  /** Sobre el fix: la primera vez elige la entrada; después, viraje al alejamiento. */
  function crossFix(): void {
    if (hold.routeIndex !== null && ac.routeIndex <= hold.routeIndex) ac.routeIndex = hold.routeIndex + 1;
    if (hold.entry !== null) {
      set({ phase: 'OUTBOUND_TURN', elapsedS: 0 });
      return;
    }
    const entry = entryFor(ac.headingDeg, hold.inboundDeg, side);
    set({ entry, phase: entry === 'DIRECT' ? 'OUTBOUND_TURN' : entry === 'PARALLEL' ? 'PARALLEL_OUTBOUND' : 'OFFSET_OUTBOUND', elapsedS: 0 });
  }
}

/** Grados que faltan para llegar a `desired` virando hacia `turn`; casi 360 si ya lo pasó. */
function turnLeft(heading: number, desired: number, turn: TurnDirection): number {
  const diff = normalizeDeg(desired - heading);
  const remaining = turn === 'RIGHT' ? diff : normalizeDeg(360 - diff);
  // Pasarse por poco no es tener que dar la vuelta entera: se da por alcanzado.
  return remaining > 300 ? 0 : remaining;
}

/** Posición respecto de la derrota de acercamiento: `along` > 0 pasado el fix; `cross` > 0 a la derecha. */
function trackOffsets(ac: AircraftState, fix: PlaneFix, inboundDeg: number): { along: number; cross: number } {
  const ux = sinDeg(inboundDeg);
  const uy = cosDeg(inboundDeg);
  const dx = ac.x - fix.x;
  const dy = ac.y - fix.y;
  return { along: dx * ux + dy * uy, cross: dx * uy - dy * ux };
}

/** Rumbo para volver a la derrota de acercamiento: proporcional al desvío, hasta 30°. */
function interceptHeading(ac: AircraftState, fix: PlaneFix, inboundDeg: number): number {
  const { cross } = trackOffsets(ac, fix, inboundDeg);
  const correction = Math.max(-MAX_INTERCEPT_DEG, Math.min(MAX_INTERCEPT_DEG, cross * INTERCEPT_DEG_PER_NM));
  return normalizeDeg(inboundDeg - correction);
}

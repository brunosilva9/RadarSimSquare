/**
 * El circuito de una espera autorizada, para dibujarlo en el scope (N-21).
 *
 * Sale de lo que sabe el controlador, no del simulador: la espera que registró el FDP (fix,
 * acercamiento y viraje dictados), la espera publicada del mapa y la ruta del plan. Sin
 * acercamiento dictado ni publicado, el estándar es la derrota de la ruta hacia el fix, que es la
 * misma que toma el piloto cuando llega a él por su ruta. Si el fix no está en la ruta y nadie dictó
 * el acercamiento, el controlador no lo conoce y el circuito no se dibuja.
 *
 * Es presentación: usa `Math` y aproxima la GS con la IAS de la espera. El tamaño real lo da el
 * blanco; el dibujo dice dónde está la espera y hacia qué lado.
 */

import type { ScopePoint } from './frame.js';
import type { VideoMap } from './videomap.js';

export type HoldTurn = 'LEFT' | 'RIGHT';

/** La espera que el FDP tiene autorizada a un plan. El acercamiento, en verdadero. */
export interface ClearedHold {
  readonly fix: string;
  readonly inboundDeg: number | null;
  readonly turn: HoldTurn | null;
}

/** Espera publicada, ya en el plano. */
export interface MapHold {
  readonly fix: string;
  /** Acercamiento verdadero; null si la base no tiene la forma. */
  readonly inboundDeg: number | null;
  readonly turn: HoldTurn | null;
  readonly legMinutes: number | null;
  readonly legNm: number | null;
  readonly maxIasKt: number | null;
}

const RAD = Math.PI / 180;
/** Puntos por cada viraje de 180°. */
const TURN_POINTS = 12;

/** Velocidad máxima de espera de OACI (PANS-OPS), la misma que vuela el piloto. */
function holdingSpeedKt(levelFt: number): number {
  if (levelFt <= 14000) return 230;
  if (levelFt <= 20000) return 240;
  return 265;
}

/** Radio de viraje con 3°/s o 25° de alabeo, el menor (Doc 8168), en NM. */
function turnRadiusNm(speedKt: number): number {
  const rate = Math.min(3, (1091 * Math.tan(25 * RAD)) / speedKt);
  return speedKt / (3600 * rate * RAD);
}

/**
 * Los puntos del circuito, cerrado, en NM del plano: desde el fix, el viraje hacia el alejamiento,
 * el tramo de alejamiento, el viraje de vuelta y el acercamiento hasta el fix. Null si falta el fix
 * en el mapa o no se sabe el acercamiento.
 */
export function holdPattern(
  hold: ClearedHold,
  route: readonly string[],
  levelFt: number | null,
  map: Pick<VideoMap, 'fixes' | 'holds'>,
): ScopePoint[] | null {
  const position = new Map(map.fixes.map((f) => [f.ident, f]));
  const fix = position.get(hold.fix);
  if (fix === undefined) return null;
  const published = map.holds.find((h) => h.fix === hold.fix);
  let inbound = hold.inboundDeg ?? published?.inboundDeg ?? null;
  if (inbound === null) {
    const index = route.indexOf(hold.fix);
    // La derrota de la ruta hacia el fix: desde el anterior que tiene posición.
    for (let i = index - 1; i >= 0 && inbound === null; i--) {
      const previous = position.get(route[i] as string);
      if (previous !== undefined) inbound = (Math.atan2(fix.x - previous.x, fix.y - previous.y) / RAD + 360) % 360;
    }
  }
  if (inbound === null) return null;

  const side = (hold.turn ?? published?.turn ?? 'RIGHT') === 'RIGHT' ? 1 : -1;
  const level = levelFt ?? 14000;
  const speed = published?.maxIasKt ?? holdingSpeedKt(level);
  const legNm = published?.legNm ?? (speed * (published?.legMinutes ?? (level <= 14000 ? 1 : 1.5))) / 60;
  const r = turnRadiusNm(speed);
  const u = { x: Math.sin(inbound * RAD), y: Math.cos(inbound * RAD) };
  // Hacia el lado de la espera: la derecha del acercamiento si los virajes son a la derecha.
  const h = { x: side * u.y, y: -side * u.x };

  const points: ScopePoint[] = [];
  const turn = (center: ScopePoint, fromDeg: number) => {
    for (let k = 0; k <= TURN_POINTS; k++) {
      const heading = (fromDeg + (side * 180 * k) / TURN_POINTS) * RAD;
      points.push({ x: center.x - side * r * Math.cos(heading), y: center.y + side * r * Math.sin(heading) });
    }
  };
  const first = { x: fix.x + r * h.x, y: fix.y + r * h.y };
  turn(first, inbound);
  turn({ x: first.x - legNm * u.x, y: first.y - legNm * u.y }, inbound + 180);
  points.push({ x: fix.x, y: fix.y });
  return points;
}

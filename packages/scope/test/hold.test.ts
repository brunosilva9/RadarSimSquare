/**
 * El circuito de la espera en el scope (N-21): sale de lo que sabe el controlador y cae del lado
 * de los virajes.
 */

import { describe, expect, it } from 'vitest';
import { holdPattern, type MapHold, type ScopePoint } from '../src/index.js';

// ALFA al oeste de BRAVO: la ruta llega a BRAVO con derrota 090.
const fixes = [
  { ident: 'ALFA', x: 0, y: 0 },
  { ident: 'BRAVO', x: 10, y: 0 },
  { ident: 'CHARLY', x: 10, y: 10 },
];
const published: MapHold = { fix: 'CHARLY', inboundDeg: 180, turn: 'LEFT', legMinutes: null, legNm: 4, maxIasKt: null };
const map = { fixes, holds: [published] };

const close = (a: ScopePoint, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y) < 1e-9;

describe('circuito de la espera', () => {
  it('sin acercamiento dictado ni publicado, toma la derrota de la ruta y vira a la derecha', () => {
    const points = holdPattern({ fix: 'BRAVO', inboundDeg: null, turn: null }, ['ALFA', 'BRAVO'], 10_000, map);
    if (points === null) throw new Error('sin circuito');
    // Cerrado: sale del fix y vuelve a él.
    expect(close(points[0] as ScopePoint, fixes[1] as ScopePoint)).toBe(true);
    expect(close(points[points.length - 1] as ScopePoint, fixes[1] as ScopePoint)).toBe(true);
    // Acercamiento 090 con virajes a la derecha: todo el circuito al sur del fix. El viraje sobre
    // el fix lo pasa en un radio de viraje (1,7 NM a 230 kt), no más.
    for (const p of points) {
      expect(p.y).toBeLessThanOrEqual(1e-9);
      expect(p.x).toBeLessThanOrEqual(10 + 2);
    }
    // 230 kt bajo 14000 ft: un minuto de alejamiento (3,8 NM) más el radio de viraje.
    const reach = 10 - Math.min(...points.map((p) => p.x));
    expect(reach).toBeGreaterThan(3.8);
    expect(reach).toBeLessThan(6);
  });

  it('a la izquierda, el circuito cae al otro lado', () => {
    const points = holdPattern({ fix: 'BRAVO', inboundDeg: null, turn: 'LEFT' }, ['ALFA', 'BRAVO'], 10_000, map);
    if (points === null) throw new Error('sin circuito');
    for (const p of points) expect(p.y).toBeGreaterThanOrEqual(-1e-9);
  });

  it('sin acercamiento dictado usa la espera publicada; el dictado manda sobre ella', () => {
    const own = holdPattern({ fix: 'CHARLY', inboundDeg: null, turn: null }, [], 10_000, map);
    if (own === null) throw new Error('sin circuito');
    // Acercamiento 180, virajes a la izquierda: al este del fix y hacia el norte, con 4 NM de alejamiento.
    for (const p of own) {
      expect(p.x).toBeGreaterThanOrEqual(10 - 1e-9);
      expect(p.y).toBeGreaterThanOrEqual(10 - 2);
    }
    const reach = Math.max(...own.map((p) => p.y)) - 10;
    expect(reach).toBeGreaterThan(4);
    expect(reach).toBeLessThan(6);

    const dictated = holdPattern({ fix: 'CHARLY', inboundDeg: 270, turn: 'RIGHT' }, [], 10_000, map);
    if (dictated === null) throw new Error('sin circuito');
    // Acercamiento 270 con virajes a la derecha: al norte del fix y hacia el este.
    for (const p of dictated) {
      expect(p.y).toBeGreaterThanOrEqual(10 - 1e-9);
      expect(p.x).toBeGreaterThanOrEqual(10 - 2);
    }
    expect(Math.max(...dictated.map((p) => p.x)) - 10).toBeGreaterThan(4);
  });

  it('sobre 14000 ft el alejamiento es de minuto y medio', () => {
    const low = holdPattern({ fix: 'BRAVO', inboundDeg: 90, turn: 'RIGHT' }, [], 10_000, map);
    const high = holdPattern({ fix: 'BRAVO', inboundDeg: 90, turn: 'RIGHT' }, [], 16_000, map);
    if (low === null || high === null) throw new Error('sin circuito');
    const reach = (points: ScopePoint[]) => 10 - Math.min(...points.map((p) => p.x));
    // 240 kt durante 1,5 min son 6 NM, contra 3,8 NM abajo.
    expect(reach(high) - reach(low)).toBeGreaterThan(2);
  });

  it('sin el fix en el mapa o sin forma de saber el acercamiento, no hay circuito', () => {
    expect(holdPattern({ fix: 'ZULU', inboundDeg: 90, turn: null }, [], 10_000, map)).toBeNull();
    // BRAVO no está en la ruta, no tiene espera publicada y nadie dictó el acercamiento.
    expect(holdPattern({ fix: 'BRAVO', inboundDeg: null, turn: null }, ['CHARLY'], 10_000, map)).toBeNull();
  });
});

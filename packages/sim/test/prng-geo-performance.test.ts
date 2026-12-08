import {
  distanceNm,
  groundSpeedAt,
  levelFor,
  profileTable,
  categoryProfile,
  verticalRateAt,
  type CategoryPerformanceLevel,
} from '@brunosilva9/atcsims-core';
import { describe, expect, it } from 'vitest';
import {
  bandAt,
  bandsOf,
  categoryBands,
  chooseOrigin,
  gaussian,
  nextUint32,
  planeBearingDeg,
  streamSeed,
  toPlane,
  uniform,
} from '../src/index.js';
import { CATEGORY_PERFORMANCE, ORIGIN, PERFORMANCE } from './fixtures.js';

describe('PRNG', () => {
  it('la misma semilla y la misma clave dan la misma secuencia', () => {
    const a = { rng: streamSeed(42, 'pilot', 'LAN123') };
    const b = { rng: streamSeed(42, 'pilot', 'LAN123') };
    const seqA = Array.from({ length: 100 }, () => nextUint32(a));
    const seqB = Array.from({ length: 100 }, () => nextUint32(b));
    expect(seqA).toEqual(seqB);
  });

  it('claves o semillas distintas dan flujos distintos', () => {
    const first = (seed: number, ...key: string[]) => nextUint32({ rng: streamSeed(seed, ...key) });
    expect(first(42, 'pilot', 'LAN123')).not.toBe(first(42, 'pilot', 'LAN124'));
    expect(first(42, 'pilot', 'LAN123')).not.toBe(first(43, 'pilot', 'LAN123'));
    // La separación de partes evita que 'ab'+'c' y 'a'+'bc' den el mismo flujo.
    expect(first(42, 'ab', 'c')).not.toBe(first(42, 'a', 'bc'));
  });

  it('uniforme en [0, 1) y normal con media 0 y desvío 1', () => {
    const holder = { rng: streamSeed(7, 'test') };
    let sum = 0;
    let squares = 0;
    const n = 20000;
    for (let i = 0; i < n; i++) {
      const u = uniform(holder);
      expect(u).toBeGreaterThanOrEqual(0);
      expect(u).toBeLessThan(1);
      const g = gaussian(holder);
      sum += g;
      squares += g * g;
    }
    expect(Math.abs(sum / n)).toBeLessThan(0.03);
    expect(Math.abs(Math.sqrt(squares / n) - 1)).toBeLessThan(0.03);
  });

  it('rechaza una semilla no entera', () => {
    expect(() => streamSeed(1.5, 'x')).toThrow();
  });
});

describe('plano local', () => {
  it('la distancia desde el centro coincide con distanceNm de core hasta 150 NM', () => {
    for (let bearing = 0; bearing < 360; bearing += 15) {
      for (const deg of [0.1, 0.8, 1.6, 2.5]) {
        const point = {
          lat: ORIGIN.lat + deg * Math.cos((bearing * Math.PI) / 180),
          lon: ORIGIN.lon + deg * Math.sin((bearing * Math.PI) / 180),
        };
        const { x, y } = toPlane(ORIGIN, point);
        const expected = distanceNm(ORIGIN, point) as number;
        expect(Math.abs(Math.sqrt(x * x + y * y) - expected)).toBeLessThan(1e-6);
      }
    }
  });

  it('desde el centro, el rumbo del plano es el rumbo ortodrómico inicial', () => {
    const rad = (d: number) => (d * Math.PI) / 180;
    // Rumbo inicial de la ortodrómica: un punto a la misma latitud no queda a 90°, porque la
    // ortodrómica se curva hacia el polo (en el hemisferio sur, un poco más de 90°).
    const initialBearing = (p: { lat: number; lon: number }) => {
      const dLon = rad(p.lon - ORIGIN.lon);
      const y = Math.sin(dLon) * Math.cos(rad(p.lat));
      const x = Math.cos(rad(ORIGIN.lat)) * Math.sin(rad(p.lat)) - Math.sin(rad(ORIGIN.lat)) * Math.cos(rad(p.lat)) * Math.cos(dLon);
      return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
    };
    for (const p of [
      { lat: ORIGIN.lat + 0.5, lon: ORIGIN.lon },
      { lat: ORIGIN.lat, lon: ORIGIN.lon + 0.5 },
      { lat: ORIGIN.lat - 1.2, lon: ORIGIN.lon - 0.7 },
    ]) {
      expect(planeBearingDeg({ x: 0, y: 0 }, toPlane(ORIGIN, p))).toBeCloseTo(initialBearing(p), 9);
    }
    expect(toPlane(ORIGIN, ORIGIN)).toEqual({ x: 0, y: 0 });
  });

  it('prefiere el aeródromo; sin él, promedia los fixes sin depender de su orden', () => {
    const fixes = [
      { ident: 'C', lat: -33.1, lon: -70.1 },
      { ident: 'A', lat: -33.7, lon: -70.9 },
      { ident: 'B', lat: -33.3, lon: -70.4 },
    ];
    expect(chooseOrigin({ lat: -33.39, lon: -70.79 }, fixes)?.source).toBe('AERODROME');
    const average = chooseOrigin(null, fixes);
    const shuffled = chooseOrigin(null, [fixes[1]!, fixes[2]!, fixes[0]!]);
    expect(average?.source).toBe('FIX_AVERAGE');
    expect(shuffled).toEqual(average);
    expect(chooseOrigin(null, [])).toBeNull();
  });
});

describe('bandas de performance', () => {
  // Las bandas existen solo por rendimiento: tienen que dar exactamente lo mismo que core.
  const tables = [
    ['jet', PERFORMANCE],
    ['turbohélice', profileTable(categoryProfile('turbohelice', CATEGORY_PERFORMANCE)!)],
    ['pistón', profileTable(categoryProfile('piston', CATEGORY_PERFORMANCE)!)],
  ] as const;

  for (const [name, table] of tables) {
    it(`la tabla de ${name} da lo mismo que core en todas las altitudes`, () => {
      const bands = bandsOf(table);
      for (let alt = 0; alt <= 30000; alt += 25) {
        const band = bandAt(bands, alt);
        expect(band.gsKt).toBe(groundSpeedAt(table, alt));
        expect(band.verticalFpm).toBe(verticalRateAt(table, alt));
        expect(band.iasKt).toBe(levelFor(table, alt).iasKt);
      }
    });
  }

  it('una tabla de categoría incompleta no se usa', () => {
    const incomplete: CategoryPerformanceLevel[] = CATEGORY_PERFORMANCE.map((l) =>
      l.category === 'piston' && l.altFt === 8000 ? { ...l, gsKt: null } : l,
    );
    expect(categoryBands('piston', incomplete)).toBeNull();
    expect(categoryBands('turbohelice', incomplete)).not.toBeNull();
  });
});

/**
 * El mundo de la simulación a partir de la base: qué entra, qué queda fuera y por qué, y el
 * tránsito de demostración de N-05.
 */

import { describe, expect, it } from 'vitest';

import { AIRCRAFT_TYPES, CATEGORY_PERFORMANCE, PERFORMANCE } from '../../../packages/sim/test/fixtures.js';
import type { NavBase, SsrBlock } from '../src/navdata/types.js';
import { buildWorld, reciprocalRunway, type RadarWorld } from '../src/world/build.js';
import { DEMO_SPACING_NM, demoRole, demoTraffic } from '../src/world/demoTraffic.js';
import { testSensors } from '../src/world/testSensors.js';
import { base, fix, procedure, radar, runway } from './fixtures.js';

const SCEL = { lat: -33.393, lon: -70.786 };
/** Cuatro bloques de 8 códigos: alcanzan para el tránsito de 30 (menos el que vuela sin plan). */
const SSR_BLOCKS: readonly SsrBlock[] = ['5100', '5110', '5120', '5130'].map((b) => ({
  base: b,
  series: '51',
  codes: Array.from({ length: 8 }, (_, i) => `${b.slice(0, 3)}${i}`),
}));

/** La base de prueba con lo que el motor necesita para volar. */
function flyable(overrides: Partial<NavBase> = {}): NavBase {
  return base({
    performance: PERFORMANCE,
    categoryPerformance: CATEGORY_PERFORMANCE,
    aircraftTypes: AIRCRAFT_TYPES,
    ssrBlocks: SSR_BLOCKS,
    ...overrides,
  });
}

function worldOf(nav: NavBase): RadarWorld {
  const outcome = buildWorld(nav);
  if (outcome.world === null) throw new Error(`Sin mundo: ${outcome.problem}`);
  return outcome.world;
}

/** Tres fixes con posición y una STAR que los recorre, más SCEL con coordenadas. */
function withStar(): NavBase {
  return flyable({
    fixes: [fix('ALFA', 'WAYPOINT', -33.0, -70.3), fix('BRAVO', 'WAYPOINT', -33.2, -70.6), fix('CHARLY', 'WAYPOINT', -33.35, -70.75)],
    procedures: [procedure('ALFA1A', 'SUR', ['ALFA', 'BRAVO', 'CHARLY'])],
    aerodromes: [{ icao: 'SCEL', name: 'Santiago', ...SCEL }],
  });
}

describe('mundo a partir de la base', () => {
  it('con la base de hoy no crea sensores, y dice por qué', () => {
    const world = worldOf(flyable());
    expect(world.sensors).toEqual([]);
    expect(world.sensorIssues).toHaveLength(3);
    for (const issue of world.sensorIssues) expect(issue.problems).toEqual(expect.arrayContaining(['NO_POSITION', 'NO_ELEVATION']));
  });

  it('sin SCEL con coordenadas, el centro del plano es el promedio de los fixes, declarado', () => {
    expect(worldOf(flyable()).origin.source).toBe('FIX_AVERAGE');
    expect(worldOf(withStar()).origin.source).toBe('AERODROME');
  });

  it('el mapa de video deja fuera los fixes sin coordenadas y los de coordenadas imposibles', () => {
    const idents = worldOf(flyable()).videoMap.fixes.map((f) => f.ident);
    // DEP tiene latitud positiva y TOY la longitud igual a la latitud: se ignoran, como en «Datos».
    expect(idents).toEqual(['AMB']);
  });

  it('dibuja los procedimientos con los fixes que tienen posición', () => {
    const map = worldOf(withStar()).videoMap;
    expect(map.procedures.map((p) => [p.ident, p.kind, p.points.length])).toEqual([['ALFA1A', 'STAR', 3]]);
    // Un procedimiento con un solo fix ubicado no es una línea.
    expect(worldOf(flyable()).videoMap.procedures).toEqual([]);
  });

  it('con antenas en la base crea sus sensores en el plano', () => {
    const world = worldOf(
      flyable({
        aerodromes: [{ icao: 'SCEL', name: 'Santiago', ...SCEL }],
        radars: [
          radar('PSR Cerro Colorado', { type: 'PSR', rangeNm: 80, ...SCEL, elevationFt: 2500 }),
          radar('MSSR Cerro Colorado', { ...SCEL, elevationFt: 2500 }),
          radar('MSSR Yerbas Buenas', { lat: -35.7, lon: -71.6 }),
        ],
      }),
    );
    expect(world.sensors.map((s) => [s.id, s.kind, s.modeS])).toEqual([
      ['psr cerro colorado', 'PSR', false],
      ['mssr cerro colorado', 'SSR', true],
    ]);
    expect(world.sensors[0]?.x).toBeCloseTo(0);
    expect(world.sensors[0]?.y).toBeCloseTo(0);
    expect(world.sensorIssues).toEqual([{ id: 'mssr yerbas buenas', equipment: 'MSSR Yerbas Buenas', problems: ['NO_ELEVATION'] }]);
  });

  it('una pista va del umbral de un sentido al del opuesto; sin los dos, no se dibuja', () => {
    const nav = flyable({
      aerodromes: [{ icao: 'SCEL', name: 'Santiago', ...SCEL }],
      runways: [
        runway('17L', { thresholdLat: -33.37, thresholdLon: -70.79 }),
        runway('35R', { thresholdLat: -33.42, thresholdLon: -70.78 }),
        runway('17R', { thresholdLat: -33.37, thresholdLon: -70.8 }),
        runway('35L'),
      ],
    });
    expect(worldOf(nav).videoMap.runways.map((r) => r.ident)).toEqual(['17L/35R']);
  });

  it('pista opuesta', () => {
    expect(reciprocalRunway('17L')).toBe('35R');
    expect(reciprocalRunway('35R')).toBe('17L');
    expect(reciprocalRunway('09')).toBe('27');
    expect(reciprocalRunway('18')).toBe('36');
    expect(reciprocalRunway('36C')).toBe('18C');
    expect(reciprocalRunway('XX')).toBeNull();
  });

  it('variación magnética de la base; sin ella, null', () => {
    expect(worldOf(flyable()).variationDeg).toBeNull();
    const aerodromes = flyable().aerodromes.map((a) => (a.icao === 'SCEL' ? { ...a, magneticVariationDeg: 1.5 } : a));
    expect(worldOf(flyable({ aerodromes })).variationDeg).toBe(1.5);
  });

  it('sin el documento del TMA no hay mundo: falta la altitud de transición', () => {
    expect(buildWorld(flyable({ tma: null })).problem).toBe('NO_TMA');
  });

  it('sin la tabla de performance no hay mundo: no volaría ninguna aeronave', () => {
    expect(buildWorld(base()).problem).toBe('NO_PERFORMANCE');
  });

  it('un error de la base que el motor rechaza llega con su detalle', () => {
    const outcome = buildWorld(flyable({ fixes: [fix('AMB', 'VOR', -33.0, -70.8), fix('AMB', 'VOR', -33.1, -70.9)] }));
    expect(outcome.problem).toBe('ENGINE');
    expect(outcome.detail).toContain('AMB');
  });
});

describe('tránsito de demostración', () => {
  const nav = withStar();
  const world = worldOf(nav);

  it('es determinista', () => {
    expect(demoTraffic(nav, world, 12)).toEqual(demoTraffic(nav, world, 12));
  });

  it('recorre la STAR con los casos especiales a propósito', () => {
    const { traffic } = demoTraffic(nav, world, 12);
    if (traffic === null) throw new Error('sin tránsito');
    expect(traffic.aircraft).toHaveLength(12);
    // Los que no caben separados en la STAR van en la corona, sin ruta.
    for (const ac of traffic.aircraft) expect(['ALFA', 'BRAVO', 'CHARLY']).toEqual(expect.arrayContaining([...ac.route]));
    expect(traffic.aircraft.some((ac) => ac.route.length > 0)).toBe(true);

    const role = (i: number) => demoRole(i);
    const plans = new Map(traffic.plans.map((p) => [p.id, p]));
    traffic.aircraft.forEach((ac, i) => {
      const plan = plans.get(ac.id);
      switch (role(i)) {
        case 'PRIMARY_ONLY':
          expect(ac.transponderOn).toBe(false);
          expect(ac.modeSAddress).toBeNull();
          break;
        case 'NO_PLAN':
          expect(plan).toBeUndefined();
          expect(ac.squawk).toBe('7000');
          break;
        case 'WRONG_CODE':
          expect(ac.squawk).not.toBe(plan?.assignedCode);
          break;
        default:
          expect(ac.squawk).toBe(plan?.assignedCode);
      }
    });
    const codes = traffic.plans.map((p) => p.assignedCode);
    expect(new Set(codes).size).toBe(codes.length);
  });

  it('las aeronaves empiezan separadas, también con 30', () => {
    for (const count of [12, 30]) {
      const { traffic } = demoTraffic(nav, world, count);
      const points = traffic?.aircraft.map((a) => a.position as { x: number; y: number }) ?? [];
      expect(points).toHaveLength(count);
      points.forEach((p, i) =>
        points.slice(i + 1).forEach((q) => expect(Math.hypot(p.x - q.x, p.y - q.y)).toBeGreaterThanOrEqual(DEMO_SPACING_NM - 1e-9)),
      );
    }
  });

  it('sin códigos SSR libres no arma el tránsito', () => {
    const noCodes = withStar();
    const w = worldOf({ ...noCodes, ssrBlocks: [] });
    expect(demoTraffic(noCodes, w, 12).problem).toBe('NO_SSR_CODES');
  });
});

describe('sensores de prueba', () => {
  it('un PSR y un MSSR en el centro del plano', () => {
    expect(testSensors().map((s) => [s.kind, s.modeS, s.x, s.y])).toEqual([
      ['PSR', false, 0, 0],
      ['SSR', true, 0, 0],
    ]);
  });
});

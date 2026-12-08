import { DT_S, stepsFor } from '@atcsims-radar/sim';
import { describe, expect, it } from 'vitest';
import { createRdpState, rdpConfig, scan, sensorFromRadar, sweepPerStepDeg, type Plot, type SensorConfig } from '../src/index.js';
import { scenario, testBase } from '../../sim/test/fixtures.js';
import { farMssr, harness, IDEAL, mssr, psr, runFor, spec } from './harness.js';

/** Una aeronave al este del sensor que se aleja hacia el norte. */
const NORTHBOUND = spec({ id: 'A1', position: { x: 20, y: 0 }, headingDeg: 0, pressureAltFt: 10000, squawk: '4123' });

function azimuthFrom(sensor: SensorConfig, plot: Plot): number {
  const deg = (Math.atan2(plot.x - sensor.x, plot.y - sensor.y) * 180) / Math.PI;
  return (deg + 360) % 360;
}

describe('sensores desde la colección radars', () => {
  it('sin posición, elevación o rpm el sensor no se crea y se dice por qué', () => {
    const outcome = sensorFromRadar({ id: 'psr-cc', type: 'PSR', rangeNm: 80, rpm: 15, position: null, elevationFt: null });
    expect(outcome.sensor).toBeNull();
    expect(outcome.problems).toEqual(['NO_POSITION', 'NO_ELEVATION']);
    expect(sensorFromRadar({ id: 'x', type: 'ADS-B', rangeNm: 80, rpm: 15, position: { x: 0, y: 0 }, elevationFt: 0 }).problems).toEqual([
      'UNKNOWN_TYPE',
    ]);
  });

  it('un MSSR es SSR con modo S; un PSR usa los valores de detección del PSR', () => {
    const m = sensorFromRadar({ id: 'm', type: 'MSSR', rangeNm: 250, rpm: 12, position: { x: 1, y: 2 }, elevationFt: 900 }).sensor;
    expect(m?.kind).toBe('SSR');
    expect(m?.modeS).toBe(true);
    expect(sweepPerStepDeg(m as SensorConfig)).toBe(18);
    const p = sensorFromRadar({ id: 'p', type: 'PSR', rangeNm: 80, rpm: 15, position: { x: 1, y: 2 }, elevationFt: 900 }).sensor;
    expect(p?.params.falsePlotsPerScan).toBeGreaterThan(0);
    expect(sweepPerStepDeg(p as SensorConfig)).toBe(22.5);
  });
});

describe('barrido', () => {
  it('con 15 rpm detecta cada blanco cada 4 s; con 12 rpm, cada 5 s', () => {
    const h = harness([psr(IDEAL), farMssr(IDEAL)], [NORTHBOUND]);
    runFor(h, 120);
    for (const [id, period] of [
      ['psr-test', 4],
      ['mssr-far', 5],
    ] as const) {
      const times = h.plots.filter((p) => p.sensorId === id).map((p) => p.time);
      expect(times.length).toBeGreaterThanOrEqual(120 / period - 1);
      for (let i = 1; i < times.length; i++) expect((times[i] as number) - (times[i - 1] as number)).toBeCloseTo(period, 1);
    }
  });

  it('el plot está donde estaba la aeronave cuando la antena pasó por su azimut', () => {
    const sensor = psr(IDEAL);
    const h = harness([sensor], [NORTHBOUND]);
    let previous = { x: h.sim.aircraft[0]?.x as number, y: h.sim.aircraft[0]?.y as number };
    runFor(h, 60, [], (state) => {
      const ac = state.sim.aircraft[0];
      if (ac === undefined) return;
      const step = state.sim.step - 1;
      for (const plot of state.plots.filter((p) => p.time > step * DT_S && p.time <= (step + 1) * DT_S)) {
        // La antena en el instante del plot apunta a él.
        const antenna = ((plot.time / DT_S) * sweepPerStepDeg(sensor)) % 360;
        expect(Math.abs(azimuthFrom(sensor, plot) - antenna)).toBeLessThan(0.01);
        // Y el plot está sobre el tramo que la aeronave recorrió en el paso.
        const f = plot.time / DT_S - step;
        expect(Math.hypot(plot.x - (previous.x + f * (ac.x - previous.x)), plot.y - (previous.y + f * (ac.y - previous.y)))).toBeLessThan(1e-6);
      }
      previous = { x: ac.x, y: ac.y };
    });
    expect(h.plots.length).toBe(15);
  });

  it('el plot SSR trae código, modo C de 100 en 100 ft y modo S solo si el sensor es MSSR', () => {
    const plain = mssr(IDEAL, { id: 'ssr-plain', modeS: false });
    const h = harness(
      [mssr(IDEAL), plain],
      [spec({ id: 'A1', position: { x: 20, y: 0 }, pressureAltFt: 10049, squawk: '4123', modeSAddress: 'E80001', flightId: 'LAN123' })],
    );
    runFor(h, 8);
    const ms = h.plots.find((p) => p.sensorId === 'mssr-test') as Plot;
    const ssr = h.plots.find((p) => p.sensorId === 'ssr-plain') as Plot;
    expect(ms).toMatchObject({ code: '4123', modeCFt: 10000, modeSAddress: 'E80001', flightId: 'LAN123', spi: false });
    expect(ssr).toMatchObject({ code: '4123', modeCFt: 10000, modeSAddress: null, flightId: null });
  });

  it('el SPI acompaña al IDENT del piloto', () => {
    const h = harness([mssr(IDEAL)], [NORTHBOUND]);
    const ac = h.sim.aircraft[0];
    if (ac !== undefined) ac.transponder.identUntilStep = stepsFor(10);
    runFor(h, 20);
    const spi = h.plots.map((p) => p.spi);
    expect(spi.slice(0, 2)).toEqual([true, true]);
    expect(spi.slice(3)).not.toContain(true);
  });
});

describe('cobertura', () => {
  function plotsOf(sensor: SensorConfig, x: number, y: number, altFt: number): number {
    const h = harness([sensor], [spec({ id: 'A1', position: { x, y }, pressureAltFt: altFt, headingDeg: 90 })]);
    runFor(h, 20);
    return h.plots.length;
  }

  it('fuera de alcance no hay plots; dentro, sí', () => {
    expect(plotsOf(psr(IDEAL), 70, 6, 20000)).toBeGreaterThan(0);
    expect(plotsOf(psr(IDEAL), 85, 6, 20000)).toBe(0);
  });

  it('bajo el horizonte radar no hay plots', () => {
    const low = psr(IDEAL, { elevationFt: 0 });
    // Horizonte: 1,23 × √1000 ≈ 38,9 NM.
    expect(plotsOf(low, 30, 6, 1000)).toBeGreaterThan(0);
    expect(plotsOf(low, 45, 6, 1000)).toBe(0);
  });

  it('en el cono de silencio y bajo el alcance mínimo del PSR no hay plots', () => {
    // Pasa sobre la antena a 20000 ft: a menos de 1 NM, más de 70° de elevación.
    expect(plotsOf(psr(IDEAL), -3, 6, 20000)).toBe(0);
    // A 3 NM y alejándose a 8000 ft: menos de 17°.
    expect(plotsOf(psr(IDEAL), 1, 6, 8000)).toBeGreaterThan(0);
    expect(plotsOf(psr({ ...IDEAL, minRangeNm: 5, coneOfSilenceDeg: 89 }), 1, 6, 8000)).toBe(0);
  });
});

describe('detección y ruido', () => {
  it('la probabilidad de detección y el error siguen los parámetros del sensor', () => {
    const sensor = psr({ pdNear: 0.5, pdFar: 0.5, falsePlotsPerScan: 0, rangeSigmaNm: 0.05, azimuthSigmaDeg: 0.2 });
    const h = harness([sensor], [spec({ id: 'A1', position: { x: 28, y: 6 }, headingDeg: 0, pressureAltFt: 10000 })]);
    runFor(h, 800);
    // 200 vueltas con la mitad de probabilidad.
    expect(h.plots.length).toBeGreaterThan(80);
    expect(h.plots.length).toBeLessThan(120);
  });

  it('el PSR da ecos falsos por vuelta y el SSR no', () => {
    const h = harness([psr(), mssr()], []);
    runFor(h, 400);
    const falsePsr = h.plots.filter((p) => p.sensorId === 'psr-test').length;
    // 4 por vuelta en 100 vueltas.
    expect(falsePsr).toBeGreaterThan(320);
    expect(falsePsr).toBeLessThan(480);
    expect(h.plots.filter((p) => p.sensorId === 'mssr-test')).toHaveLength(0);
  });

  it('independencia de flujos: agregar una aeronave no cambia los plots de las demás', () => {
    const base = testBase();
    const sensors = [psr(), mssr()];
    const twelve = scenario(base, 12);
    const thirteen = scenario(base, 13);
    // Las doce primeras de `thirteen` están en otro lugar del círculo: se toman las de `twelve` y
    // se les suma una aeronave más.
    const extra = thirteen.aircraft.find((a) => a.id === 'AC12');
    if (extra === undefined) throw new Error('falta AC12');
    const withExtra = { ...twelve, aircraft: [...twelve.aircraft, extra] };
    const config = rdpConfig(sensors);
    const prevA = createRdpState(config, twelve).previous;
    const prevB = createRdpState(config, withExtra).previous;
    let extraPlots = 0;
    for (let step = 0; step < 64; step++) {
      for (const sensor of sensors) {
        const a = scan(sensor, twelve.seed, step, twelve.aircraft, prevA);
        const b = scan(sensor, twelve.seed, step, withExtra.aircraft, prevB);
        for (const plot of a) expect(b).toContainEqual(plot);
        extraPlots += b.length - a.length;
      }
    }
    expect(extraPlots).toBeGreaterThan(0);
    expect(extraPlots).toBeLessThanOrEqual(8);
  });
});

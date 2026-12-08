/**
 * Banco de pruebas de la vigilancia: una sesión reducida que corre `sim` y `rdp` paso a paso.
 *
 * Los sensores de prueba no son los de Santiago, cuya posición todavía no está en la base (N-02):
 * existen solo aquí, con la geometría que cada prueba necesita.
 */

import {
  addAircraft,
  createSimState,
  stepSim,
  stepsFor,
  type AircraftSpec,
  type SimBase,
  type SimEvent,
  type SimState,
} from '@atcsims-radar/sim';
import { spec, testBase } from '../../sim/test/fixtures.js';
import {
  createRdpState,
  PSR_DEFAULTS,
  rdpConfig,
  SSR_DEFAULTS,
  stepRdp,
  type DetectionParams,
  type Plot,
  type RdpConfig,
  type RdpEvent,
  type RdpNotice,
  type RdpState,
  type SensorConfig,
} from '../src/index.js';

/** Sin ruido, sin pérdidas y sin ecos falsos: para comprobar la geometría exacta. */
export const IDEAL: Partial<DetectionParams> = {
  pdNear: 1,
  pdFar: 1,
  rangeSigmaNm: 0,
  azimuthSigmaDeg: 0,
  falsePlotsPerScan: 0,
};

/** PSR y MSSR en el mismo sitio, al norte del origen, como los de Cerro Colorado. */
export function psr(params: Partial<DetectionParams> = {}, overrides: Partial<SensorConfig> = {}): SensorConfig {
  return {
    id: 'psr-test',
    kind: 'PSR',
    modeS: false,
    x: -2,
    y: 6,
    elevationFt: 2500,
    rangeNm: 80,
    rpm: 15,
    params: { ...PSR_DEFAULTS, ...params },
    ...overrides,
  };
}

export function mssr(params: Partial<DetectionParams> = {}, overrides: Partial<SensorConfig> = {}): SensorConfig {
  return {
    id: 'mssr-test',
    kind: 'SSR',
    modeS: true,
    x: -2,
    y: 6,
    elevationFt: 2500,
    rangeNm: 250,
    rpm: 15,
    params: { ...SSR_DEFAULTS, ...params },
    ...overrides,
  };
}

/** Un segundo MSSR en otro sitio y a 12 rpm, como el de Yerbas Buenas. */
export function farMssr(params: Partial<DetectionParams> = {}): SensorConfig {
  return mssr(params, { id: 'mssr-far', x: 30, y: -25, elevationFt: 1500, rpm: 12 });
}

export interface Harness {
  readonly base: SimBase;
  readonly config: RdpConfig;
  readonly sim: SimState;
  readonly rdp: RdpState;
  readonly notices: RdpNotice[];
  readonly plots: Plot[];
}

export function harness(sensors: readonly SensorConfig[], aircraft: readonly AircraftSpec[], seed = 7): Harness {
  const base = testBase();
  const sim = createSimState(seed);
  for (const a of aircraft) addAircraft(base, sim, a);
  const config = rdpConfig(sensors);
  return { base, config, sim, rdp: createRdpState(config, sim), notices: [], plots: [] };
}

/** Corre `seconds` segundos. `each` se llama al final de cada paso. */
export function runFor(
  h: Harness,
  seconds: number,
  events: readonly (SimEvent | RdpEvent)[] = [],
  each: ((h: Harness) => void) | null = null,
): void {
  const end = h.sim.step + stepsFor(seconds);
  while (h.sim.step < end) {
    const step = h.sim.step;
    const now = events.filter((e) => e.step === step);
    stepSim(h.base, h.sim, now.filter((e): e is SimEvent => e.kind === 'INSTRUCTION'));
    const plots = stepRdp(
      h.config,
      h.rdp,
      h.sim,
      step,
      now.filter((e): e is RdpEvent => e.kind !== 'INSTRUCTION'),
      h.notices,
    );
    h.plots.push(...plots);
    each?.(h);
  }
}

export function confirmed(h: Harness) {
  return h.rdp.tracks.filter((t) => t.status !== 'TENTATIVE');
}

export { spec };

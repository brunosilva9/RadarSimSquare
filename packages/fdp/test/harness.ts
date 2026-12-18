/**
 * Banco de pruebas del FDP: el de `rdp` más un estado de planes y las redes de seguridad, paso a
 * paso, en el mismo orden que la sesión.
 */

import {
  createSafetyState,
  DEFAULT_SAFETY,
  stepRdp,
  stepSafety,
  type RdpEvent,
  type SafetyEvent,
  type SafetyNotice,
  type SafetyParams,
  type SafetyState,
} from '@atcsims-radar/rdp';
import { stepSim, stepsFor, type AircraftSpec, type InstructionEvent, type SimEvent, type SimState } from '@atcsims-radar/sim';
import { harness as rdpHarness, type Harness as RdpHarness } from '../../rdp/test/harness.js';
import {
  clearedLevels,
  createFdpState,
  stepFdp,
  type FdpConfig,
  type FdpEvent,
  type FdpNotice,
  type FdpState,
  type PlanInput,
  type SsrBlock,
} from '../src/index.js';
import type { SensorConfig } from '@atcsims-radar/rdp';

/** Dos bloques sintéticos con la forma de `ssrBlocks`. */
export const SSR_BLOCKS: readonly SsrBlock[] = [
  { base: '5110', codes: ['5110', '5111', '5112', '5113', '5114', '5115', '5116', '5117'] },
  { base: '5100', codes: ['5100', '5101', '5102', '5103', '5104', '5105', '5106', '5107'] },
];

/** Plan de la aeronave de la prueba, con su código y su nivel actual como nivel autorizado. */
export function planFor(spec: AircraftSpec, overrides: Partial<PlanInput> = {}): PlanInput {
  return {
    id: spec.id,
    callsign: spec.callsign,
    icaoType: spec.icaoType,
    wake: 'M',
    rules: 'I',
    adep: 'SCEL',
    ades: 'SCFA',
    route: [...spec.route],
    procedure: null,
    requestedLevelFt: spec.pressureAltFt,
    tasKt: spec.planTasKt,
    assignedCode: spec.squawk,
    clearedLevelFt: spec.pressureAltFt,
    ...overrides,
  };
}

export interface Harness extends RdpHarness {
  readonly fdpConfig: FdpConfig;
  readonly fdp: FdpState;
  readonly fdpNotices: FdpNotice[];
  readonly safetyParams: SafetyParams;
  readonly safety: SafetyState;
  readonly safetyNotices: SafetyNotice[];
}

export function harness(
  sensors: readonly SensorConfig[],
  aircraft: readonly AircraftSpec[],
  plans: readonly PlanInput[],
  safetyParams: SafetyParams = DEFAULT_SAFETY,
): Harness {
  const h = rdpHarness(sensors, aircraft);
  const fdpConfig: FdpConfig = { qnhHpa: h.base.qnhHpa, ssrBlocks: SSR_BLOCKS };
  return { ...h, fdpConfig, fdp: createFdpState(fdpConfig, plans), fdpNotices: [], safetyParams, safety: createSafetyState(), safetyNotices: [] };
}

export type AnyEvent = SimEvent | RdpEvent | FdpEvent | SafetyEvent;

export function runFor(h: Harness, seconds: number, events: readonly AnyEvent[] = []): void {
  const end = h.sim.step + stepsFor(seconds);
  while (h.sim.step < end) {
    const step = h.sim.step;
    const now = events.filter((e) => e.step === step);
    const sim = now.filter((e): e is SimEvent => e.kind === 'INSTRUCTION' || e.kind === 'PILOT_SQUAWK');
    const rdp = now.filter((e): e is RdpEvent => e.kind === 'SENSOR' || e.kind === 'ASSOCIATE' || e.kind === 'DISSOCIATE');
    const safety = now.filter((e): e is SafetyEvent => e.kind === 'SAFETY_EXCLUDE');
    const fdp = now.filter(
      (e): e is FdpEvent | InstructionEvent => !rdp.includes(e as RdpEvent) && !safety.includes(e as SafetyEvent) && e.kind !== 'PILOT_SQUAWK',
    );
    stepSim(h.base, h.sim, sim);
    h.plots.push(...stepRdp(h.config, h.rdp, h.sim, step, rdp, h.notices));
    stepFdp(h.fdpConfig, h.fdp, h.rdp, step, fdp, h.fdpNotices);
    stepSafety(
      h.safetyParams,
      h.safety,
      {
        tracks: h.rdp.tracks.filter((t) => t.status !== 'TENTATIVE'),
        cleared: clearedLevels(h.fdpConfig, h.fdp, h.rdp, step, h.safetyParams.level.toleranceFt),
      },
      step,
      safety,
      h.safetyNotices,
    );
  }
}

export function seconds(s: number): number {
  return stepsFor(s);
}

/**
 * Planes del escenario de referencia: uno por aeronave salvo la última, que vuela sin plan
 * (EO-14), y uno más sin aeronave. El nivel autorizado es el de la aeronave al empezar.
 */
export function scenarioPlans(sim: SimState): PlanInput[] {
  const plans = sim.aircraft.slice(0, -1).map(
    (ac): PlanInput => ({
      id: ac.id,
      callsign: ac.callsign,
      icaoType: ac.icaoType,
      wake: 'M',
      rules: 'I',
      adep: 'SCEL',
      ades: 'SCFA',
      route: [...ac.route],
      procedure: null,
      requestedLevelFt: ac.pressureAltFt,
      tasKt: null,
      assignedCode: ac.transponder.code,
      clearedLevelFt: ac.pressureAltFt,
    }),
  );
  plans.push({ ...(plans[0] as PlanInput), id: 'ZZ99', callsign: 'ZZ99', assignedCode: null });
  return plans;
}

/**
 * El cuadro del scope a partir de `rdp` y `fdp`: el símbolo de cada blanco (criterio de
 * aceptación de CU-04), la correlación y que no se cuele nada del estado real.
 */

import { describe, expect, it } from 'vitest';
import { harness, planFor, runFor, seconds } from '../../fdp/test/harness.js';
import { IDEAL, mssr, psr, spec } from '../../rdp/test/harness.js';
import type { StcaAlert } from '@atcsims-radar/rdp';
import { buildFrame, type ScopeFrame } from '../src/index.js';

/** PSR de 80 NM y MSSR de 250 NM en el mismo sitio, sin ruido. */
const sensors = [psr(IDEAL), mssr(IDEAL)];

const combined = spec({ id: 'LAN1', position: { x: 10, y: 10 }, squawk: '5110', modeSAddress: 'E80001', flightId: 'LAN1' });
const primaryOnly = spec({ id: 'SKY2', position: { x: -20, y: -10 }, squawk: '5111', transponderOn: false });
/** A 115 NM del sitio: fuera del PSR, dentro del MSSR y sobre el horizonte. */
const secondaryOnly = spec({ id: 'ARG3', position: { x: 0, y: 120 }, squawk: '5112', pressureAltFt: 20000 });
const withoutPlan = spec({ id: 'VFR4', position: { x: 30, y: -30 }, squawk: '7000', pressureAltFt: 4500 });

function run(events: Parameters<typeof runFor>[2] = []) {
  const h = harness(sensors, [combined, primaryOnly, secondaryOnly, withoutPlan], [planFor(combined), planFor(primaryOnly), planFor(secondaryOnly)]);
  runFor(h, 20, events);
  const frame = buildFrame({ rdp: h.config, fdp: h.fdpConfig, safety: h.safetyParams }, { rdp: h.rdp, fdp: h.fdp, safety: h.safety }, h.sim.step);
  return { h, frame };
}

const trackOf = (frame: ScopeFrame, planId: string | null, code: string | null = null) =>
  frame.tracks.find((t) => (planId === null ? t.code === code : t.planId === planId));

describe('cuadro del scope', () => {
  it('PSR solo, SSR solo y combinada tienen cada una su símbolo (CU-04)', () => {
    const { frame } = run();
    expect(trackOf(frame, 'LAN1')?.symbol).toBe('COMBINED');
    expect(trackOf(frame, 'ARG3')?.symbol).toBe('SSR');
    expect(frame.tracks.filter((t) => t.symbol === 'PSR')).toHaveLength(1);
  });

  it('cada pista lleva su plan, y las que no tienen plan aparecen como tales', () => {
    const { frame } = run();
    expect(frame.tracks).toHaveLength(4);
    const vfr = trackOf(frame, null, '7000');
    expect(vfr?.planId).toBeNull();
    // Un blanco solo primario no trae código ni modo S: no se correlaciona solo y su plan queda sin pista.
    const primary = frame.tracks.find((t) => t.symbol === 'PSR');
    expect(primary?.planId).toBeNull();
    expect([...frame.tracksWithoutPlan].sort()).toEqual([vfr?.id, primary?.id].sort());
    expect(frame.plansWithoutTrack).toEqual(['SKY2']);
    expect(frame.plans.map((p) => p.callsign)).toEqual(['ARG3', 'LAN1', 'SKY2']);
    expect(trackOf(frame, 'LAN1')?.flightId).toBe('LAN1');
  });

  it('una pista sin plots de ningún sensor pasa al símbolo de memoria', () => {
    const off = (sensorId: string) => ({ kind: 'SENSOR' as const, step: seconds(10), author: 'instructor', seq: 0, sensorId, enabled: false });
    const { frame } = run([off('psr-test'), { ...off('mssr-test'), seq: 1 }]);
    expect(frame.tracks.length).toBeGreaterThan(0);
    expect(frame.tracks.every((t) => t.symbol === 'COASTING')).toBe(true);
    expect(frame.sensors.map((s) => s.enabled)).toEqual([false, false]);
  });

  it('es JSON plano y no trae nada del estado real de las aeronaves', () => {
    const { frame } = run();
    expect(JSON.parse(JSON.stringify(frame))).toEqual(frame);
    const keys = new Set<string>();
    const walk = (value: unknown) => {
      if (Array.isArray(value)) value.forEach(walk);
      else if (value !== null && typeof value === 'object') {
        for (const [k, v] of Object.entries(value)) {
          keys.add(k);
          walk(v);
        }
      }
    };
    walk(frame);
    for (const forbidden of ['aircraft', 'pressureAltFt', 'headingDeg', 'tasKt', 'transponder', 'pilot']) {
      expect(keys.has(forbidden)).toBe(false);
    }
  });

  it('marca con STCA a las dos pistas de una alerta viva, y a ninguna cuando se resolvió (N-13)', () => {
    const { h } = run();
    const [one, other] = h.rdp.tracks.map((t) => t.id);
    const alert: StcaAlert = {
      kind: 'STCA',
      id: `stca:${one}+${other}`,
      trackIds: [one as number, other as number],
      state: 'PREDICTED',
      sinceStep: h.sim.step,
      activeStep: null,
      resolvedStep: null,
      inS: 60,
      minSepNm: 3.2,
      verticalFt: 0,
      minimum: { horizontalNm: 5, verticalFt: 1000, source: 'PROVISIONAL_RADAR', approachGap: 'EXERCISE_OPTIONS' },
    };
    h.safety.alerts.push(alert);
    const world = { rdp: h.config, fdp: h.fdpConfig, safety: h.safetyParams };
    const marked = (frame: ScopeFrame) => frame.tracks.filter((t) => t.stca).map((t) => t.id);

    expect(marked(buildFrame(world, { rdp: h.rdp, fdp: h.fdp, safety: h.safety }, h.sim.step))).toEqual([one, other]);

    // Resuelta: sigue en la lista del panel unos segundos, pero la etiqueta ya no dice nada.
    alert.state = 'RESOLVED';
    expect(marked(buildFrame(world, { rdp: h.rdp, fdp: h.fdp, safety: h.safety }, h.sim.step))).toEqual([]);
  });

  it('la velocidad sobre el suelo sale del tracker', () => {
    const { frame } = run();
    const lan = trackOf(frame, 'LAN1');
    expect(lan?.groundSpeedKt).toBeGreaterThan(150);
    expect(lan?.history.length).toBeGreaterThan(0);
  });
});

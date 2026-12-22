/**
 * Las alertas en el registro de comunicaciones (N-13 punto 6): cuándo se escribe una línea y qué
 * dice. Sin React: las dos funciones son puras sobre el cuadro de la pantalla.
 */

import { afterEach, describe, expect, it } from 'vitest';

import { DEFAULT_SAFETY, type AlertState, type LevelAlert, type SafetyAlert, type StcaAlert } from '@atcsims-radar/rdp';
import type { ScopeFrame } from '@atcsims-radar/scope';

import { alertChanges, alertLogText } from '../src/comms/alertLog.js';
import { i18n } from '../src/i18n/index.js';

const stca = (overrides: Partial<StcaAlert> = {}): StcaAlert => ({
  kind: 'STCA',
  id: 'stca:1+2',
  trackIds: [1, 2],
  state: 'PREDICTED',
  sinceStep: 100,
  activeStep: null,
  resolvedStep: null,
  inS: 42,
  minSepNm: 2.14,
  verticalFt: 300,
  minimum: { horizontalNm: 5, verticalFt: 1000, source: 'PROVISIONAL_RADAR', approachGap: 'EXERCISE_OPTIONS' },
  ...overrides,
});

const level = (overrides: Partial<LevelAlert> = {}): LevelAlert => ({
  kind: 'LEVEL',
  id: 'level:F1',
  planId: 'F1',
  trackId: 1,
  state: 'ACTIVE',
  discrepancy: 'NOT_AT_LEVEL',
  diffFt: -420,
  sinceStep: 120,
  resolvedStep: null,
  toleranceFt: 300,
  ...overrides,
});

const plan = (id: string, callsign: string, trackId: number): ScopeFrame['plans'][number] => ({
  id,
  callsign,
  icaoType: 'A320',
  wake: 'M',
  adep: 'SAEZ',
  ades: 'SCEL',
  route: [],
  procedure: null,
  status: 'ACTIVE',
  assignedCode: '5110',
  requestedLevelFt: 35_000,
  clearedLevelFt: 9000,
  clearedReference: 'FL',
  clearedIasKt: null,
  clearedHold: null,
  trackId,
});

/** Dos planes correlacionados y una tercera pista sin plan, que se nombra con su número. */
const frame: ScopeFrame = {
  step: 400,
  timeS: 100,
  tracks: [],
  plans: [plan('F1', 'LAN123', 1), plan('F2', 'SKU456', 2)],
  sensors: [],
  tracksWithoutPlan: [3],
  plansWithoutTrack: [],
  alerts: [],
  safety: DEFAULT_SAFETY,
};

const text = (alert: SafetyAlert, state: AlertState = alert.state) => alertLogText({ alert, state }, frame, i18n.t);

describe('alertas en el registro de comunicaciones', () => {
  afterEach(async () => {
    await i18n.changeLanguage('es');
  });

  it('una alerta nueva se anota una sola vez mientras no cambia de estado', () => {
    const known = new Map<string, AlertState>();
    const alert = stca();
    expect(alertChanges(known, [alert])).toHaveLength(1);
    expect(alertChanges(known, [alert])).toHaveLength(0);
    expect(alertChanges(known, [alert])).toHaveLength(0);
  });

  it('pasar de prevista a activa y resolverse son dos líneas más: ahí está lo que se revisa después', () => {
    const known = new Map<string, AlertState>();
    const alert = stca();
    alertChanges(known, [alert]);
    alert.state = 'ACTIVE';
    expect(alertChanges(known, [alert]).map((c) => c.state)).toEqual(['ACTIVE']);
    alert.state = 'RESOLVED';
    expect(alertChanges(known, [alert]).map((c) => c.state)).toEqual(['RESOLVED']);
    expect(alertChanges(known, [alert])).toHaveLength(0);
  });

  it('una alerta que desaparece sin resolverse se olvida, y si vuelve se anota de nuevo', () => {
    const known = new Map<string, AlertState>();
    const alert = stca();
    alertChanges(known, [alert]);
    // La pista se perdió: la alerta sale de la lista sin pasar por resuelta.
    expect(alertChanges(known, [])).toHaveLength(0);
    expect(known.size).toBe(0);
    expect(alertChanges(known, [alert])).toHaveLength(1);
  });

  it('el STCA previsto dice la pareja, en cuánto y a cuánto quedarían', () => {
    expect(text(stca())).toBe('STCA previsto: LAN123 / SKU456, en 42 s a 2.1 NM.');
  });

  it('el STCA en curso dice la separación que hay, y el resuelto que se acabó', () => {
    expect(text(stca({ state: 'ACTIVE', inS: 0, minSepNm: 3.4 }))).toBe('STCA: LAN123 / SKU456, separadas 3.4 NM.');
    expect(text(stca({ state: 'RESOLVED' }))).toBe('STCA resuelto: LAN123 / SKU456.');
  });

  it('una pista sin plan se nombra con su número, como en la etiqueta', () => {
    expect(text(stca({ trackIds: [1, 3] }))).toBe('STCA previsto: LAN123 / T3, en 42 s a 2.1 NM.');
  });

  it('la alerta de nivel distingue quedarse fuera del nivel de alejarse de él', () => {
    expect(text(level())).toBe('Alerta de nivel: LAN123, 420 ft fuera del nivel autorizado.');
    expect(text(level({ discrepancy: 'MOVING_AWAY', diffFt: 1200 }))).toBe(
      'Alerta de nivel: LAN123 se aleja del nivel autorizado, 1200 ft.',
    );
    expect(text(level({ state: 'RESOLVED' }))).toBe('Nivel normalizado: LAN123.');
  });

  it('en inglés sale en inglés: el registro sigue al idioma del puesto', async () => {
    await i18n.changeLanguage('en');
    expect(text(stca({ state: 'ACTIVE', minSepNm: 3.4 }))).toBe('STCA: LAN123 / SKU456, 3.4 NM apart.');
    expect(text(level({ state: 'RESOLVED' }))).toBe('Level regained: LAN123.');
  });
});

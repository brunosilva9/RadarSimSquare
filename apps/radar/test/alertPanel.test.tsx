/**
 * Panel de alertas (N-13 punto 3) y elección de la mínima del ejercicio (punto 2): qué dice cada
 * alerta, qué declara el panel al pie y por qué el STCA no mide con la mínima de aproximación.
 */

import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it } from 'vitest';

import type { SeparationMinimum } from '@brunosilva9/atcsims-core';
import { DEFAULT_SAFETY, type SafetyAlert } from '@atcsims-radar/rdp';
import type { ScopeFrame } from '@atcsims-radar/scope';

import { AlertPanel } from '../src/components/AlertPanel.js';
import { i18n } from '../src/i18n/index.js';
import { exerciseSafety, stcaMinimum, withHorizontalNm } from '../src/world/safety.js';

const stca: SafetyAlert = {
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
};

const level: SafetyAlert = {
  kind: 'LEVEL',
  id: 'level:F1',
  planId: 'F1',
  trackId: 1,
  state: 'ACTIVE',
  discrepancy: 'MOVING_AWAY',
  diffFt: -1200,
  sinceStep: 120,
  resolvedStep: null,
  toleranceFt: 300,
};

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

function frameWith(alerts: readonly SafetyAlert[], safety = DEFAULT_SAFETY): ScopeFrame {
  return {
    step: 400,
    timeS: 100,
    tracks: [],
    plans: [plan('F1', 'LAN123', 1), plan('F2', 'SKU456', 2)],
    sensors: [],
    tracksWithoutPlan: [],
    plansWithoutTrack: [],
    alerts,
    safety,
  };
}

const textOf = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

function render(alerts: readonly SafetyAlert[], safety = DEFAULT_SAFETY): string {
  return textOf(
    renderToStaticMarkup(
      <AlertPanel frame={frameWith(alerts, safety)} selected={null} onSelect={() => undefined} soundOn onSound={() => undefined} />,
    ),
  );
}

/** Las doce mínimas de la base, en su forma: seis en minutos y seis en millas. */
const separation: readonly SeparationMinimum[] = [
  { runway: '35R', sivigats: false, withDepartures: false, lvp: false, value: 10, unit: 'MIN' },
  { runway: '35R', sivigats: false, withDepartures: true, lvp: false, value: 12, unit: 'MIN' },
  { runway: '35R', sivigats: true, withDepartures: false, lvp: false, value: 5, unit: 'NM' },
  { runway: '35R', sivigats: true, withDepartures: true, lvp: false, value: 9, unit: 'NM' },
  { runway: '17L', sivigats: true, withDepartures: false, lvp: true, value: 15, unit: 'NM' },
];

describe('panel de alertas', () => {
  afterEach(async () => {
    await i18n.changeLanguage('es');
  });

  it('una pérdida prevista dice en cuántos segundos y a cuánto quedarían', () => {
    const text = render([stca]);
    expect(text).toContain('Pérdida de separación');
    expect(text).toContain('prevista');
    expect(text).toContain('En 42 s: 2.1 NM, 300 ft de por medio.');
    // Los dos indicativos, para elegir cada pista desde la alerta.
    expect(text).toContain('LAN123');
    expect(text).toContain('SKU456');
  });

  it('una pérdida en curso dice la separación actual, y sin modo C de una lo declara', () => {
    expect(render([{ ...stca, state: 'ACTIVE', inS: 0, minSepNm: 3.02 }])).toContain('Separadas 3.0 NM, 300 ft de por medio.');
    expect(render([{ ...stca, state: 'ACTIVE', inS: 0, verticalFt: null }])).toContain('sin nivel de una de las dos');
  });

  it('la alerta de nivel dice el sentido y cuánto', () => {
    const text = render([level]);
    expect(text).toContain('Discrepancia de nivel');
    expect(text).toContain('Se aleja del nivel autorizado.');
    expect(text).toContain('1200 ft por debajo.');
    expect(render([{ ...level, discrepancy: 'NOT_AT_LEVEL', diffFt: 900 }])).toContain('900 ft por encima.');
  });

  it('sin alertas lo dice, y resueltas quedan a la vista', () => {
    expect(render([])).toContain('Sin alertas.');
    expect(render([{ ...stca, state: 'RESOLVED', resolvedStep: 200 }])).toContain('Volvieron a estar separadas.');
  });

  it('declara con qué mínima está midiendo y por qué no es la de aproximación', () => {
    const text = render([]);
    expect(text).toContain('Se mide con 5 NM y 1000 ft, 120 s de anticipación.');
    expect(text).toContain('provisional de OACI');
    expect(text).toContain('el radar todavía no lee del ejercicio si hay SIVIGATS, LVP y salidas');

    // Con la mínima puesta por el instructor no hay nada que declarar de la de aproximación.
    const propia = textOf(render([], withHorizontalNm(DEFAULT_SAFETY, 3)));
    expect(propia).toContain('Se mide con 3 NM');
    expect(propia).not.toContain('provisional de OACI');
    expect(propia).not.toContain('SIVIGATS');
  });

  it('apagado el STCA, el panel lo dice', () => {
    const apagado = { ...DEFAULT_SAFETY, stca: { ...DEFAULT_SAFETY.stca, enabled: false } };
    expect(render([], apagado)).toContain('El STCA está apagado en este ejercicio.');
  });

  it('no deja claves sin traducir, en español ni en inglés', async () => {
    for (const language of ['es', 'en']) {
      await i18n.changeLanguage(language);
      const html = [render([stca, level]), render([]), render([], { ...DEFAULT_SAFETY, stca: { ...DEFAULT_SAFETY.stca, enabled: false } })].join(' ');
      expect(html, language).not.toMatch(/\balerts\.[a-zA-Z]/);
    }
  });
});

describe('mínima del ejercicio', () => {
  it('mientras el ejercicio no sepa decir SIVIGATS, LVP ni salidas, mide con la separación radar', () => {
    expect(stcaMinimum(separation, '35R', null)).toEqual({
      horizontalNm: DEFAULT_SAFETY.stca.horizontalNm,
      source: 'PROVISIONAL_RADAR',
      approachGap: 'EXERCISE_OPTIONS',
    });
    expect(exerciseSafety(separation, '35R').stca.horizontalNm).toBe(DEFAULT_SAFETY.stca.horizontalNm);
  });

  it('una mínima en minutos no se usa como distancia, y la alerta lo declara', () => {
    const options = { sivigats: false, lvp: false, withDepartures: false };
    expect(stcaMinimum(separation, '35R', options)).toEqual({
      horizontalNm: DEFAULT_SAFETY.stca.horizontalNm,
      source: 'PROVISIONAL_RADAR',
      approachGap: 'IN_MINUTES',
    });
    expect(render([], exerciseSafety(separation, '35R', options))).toContain('está en minutos');
  });

  it('con SIVIGATS, la fila en millas de la pista sí se usa', () => {
    expect(stcaMinimum(separation, '35R', { sivigats: true, lvp: false, withDepartures: false })).toEqual({
      horizontalNm: 5,
      source: 'APPROACH',
      approachGap: null,
    });
    expect(stcaMinimum(separation, '35R', { sivigats: true, lvp: false, withDepartures: true })).toEqual({
      horizontalNm: 9,
      source: 'APPROACH',
      approachGap: null,
    });
  });

  it('sin pista en uso o sin mínimas de esa pista, la separación radar y lo declara', () => {
    const options = { sivigats: true, lvp: false, withDepartures: false };
    expect(stcaMinimum(separation, null, options).approachGap).toBe('NO_RUNWAY');
    // 35L no tiene aproximaciones publicadas ni mínimas cargadas.
    expect(stcaMinimum(separation, '35L', options).approachGap).toBe('NO_RUNWAY');
    expect(render([], exerciseSafety(separation, '35L', options))).toContain('no tiene mínima de aproximación');
  });
});

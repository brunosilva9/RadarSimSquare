/**
 * Panel de pistas y planes (N-06 punto 4): datos del sensor y del plan separados, planes sin pista
 * y pistas sin plan señalados, en los dos idiomas.
 */

import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it } from 'vitest';

import { DEFAULT_SAFETY } from '@atcsims-radar/rdp';
import type { ScopeFrame } from '@atcsims-radar/scope';

import { TrackPanel } from '../src/components/TrackPanel.js';
import { ScopeLegend, ScopeSettings } from '../src/components/ScopeSettings.js';
import { i18n } from '../src/i18n/index.js';
import { DEFAULT_SCOPE_OPTIONS, DEFAULT_SCOPE_PRESENTATION } from '@atcsims-radar/scope';

const frame: ScopeFrame = {
  step: 400,
  timeS: 100,
  tracks: [
    {
      id: 1,
      symbol: 'COMBINED',
      x: 0,
      y: 0,
      vxKt: 0,
      vyKt: -250,
      groundSpeedKt: 250,
      history: [],
      code: '4521',
      modeCFt: 9500,
      trend: 'DESCEND',
      flightId: 'LAN123',
      spi: false,
      duplicateCode: false,
      stca: false,
      planId: 'F1',
      codeMismatch: true,
      levelDiscrepancy: 'NOT_AT_LEVEL',
    },
    {
      id: 2,
      symbol: 'PSR',
      x: 5,
      y: 5,
      vxKt: 100,
      vyKt: 0,
      groundSpeedKt: 100,
      history: [],
      code: null,
      modeCFt: null,
      trend: null,
      flightId: null,
      spi: false,
      duplicateCode: false,
      stca: false,
      planId: null,
      codeMismatch: false,
      levelDiscrepancy: null,
    },
  ],
  plans: [
    {
      id: 'F1',
      callsign: 'LAN123',
      icaoType: 'A320',
      wake: 'M',
      adep: 'SAEZ',
      ades: 'SCEL',
      route: ['UMKAL', 'NEBEG'],
      procedure: null,
      status: 'ACTIVE',
      assignedCode: '5112',
      requestedLevelFt: 35000,
      clearedLevelFt: 9000,
      clearedReference: 'FL',
      clearedIasKt: null,
      clearedHold: null,
      trackId: 1,
    },
    {
      id: 'F2',
      callsign: 'SKU456',
      icaoType: 'A321',
      wake: 'M',
      adep: 'SCFA',
      ades: 'SCEL',
      route: [],
      procedure: null,
      status: 'ACTIVE',
      assignedCode: '5113',
      requestedLevelFt: 21000,
      clearedLevelFt: 6000,
      clearedReference: 'ALT',
      clearedIasKt: 210,
      clearedHold: null,
      trackId: null,
    },
  ],
  sensors: [],
  tracksWithoutPlan: [2],
  plansWithoutTrack: ['F2'],
  alerts: [],
  safety: DEFAULT_SAFETY,
};

const textOf = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

function render(selected: number | null): string {
  return textOf(renderToStaticMarkup(<TrackPanel frame={frame} selected={selected} onSelect={() => undefined} />));
}

describe('panel de pistas y planes', () => {
  afterEach(async () => {
    await i18n.changeLanguage('es');
  });

  it('la pista elegida muestra por separado lo del sensor y lo del plan', () => {
    const text = render(1);
    expect(text).toContain('Del sensor');
    expect(text).toContain('Del plan de vuelo');
    expect(text).toContain('Primario y secundario');
    expect(text).toContain('FL095 · descendiendo');
    expect(text).toContain('SAEZ → SCEL');
    expect(text).toContain('UMKAL NEBEG');
    expect(text).toContain('Fuera del nivel autorizado.');
    expect(text).toContain('El código observado no es el asignado.');
  });

  it('una pista sin plan lo dice', () => {
    const text = render(2);
    expect(text).toContain('Solo primario (PSR)');
    expect(text).toContain('Pista sin plan de vuelo.');
  });

  it('señala los planes sin pista y las pistas sin plan', () => {
    const text = render(null);
    expect(text).toContain('Elija un blanco o una etiqueta');
    expect(text).toContain('SKU456 5113 A060 SCEL Sin pista');
    expect(text).toContain('LAN123 5112 FL090 SCEL T1');
    expect(text).toContain('T2 · primario');
  });

  it('no deja claves sin traducir, en español ni en inglés', async () => {
    for (const language of ['es', 'en']) {
      await i18n.changeLanguage(language);
      const html = [render(1), render(2), render(null)].join(' ');
      const settings = textOf(
        renderToStaticMarkup(
          <>
            <ScopeSettings
              theme="dark"
              options={DEFAULT_SCOPE_OPTIONS}
              presentation={DEFAULT_SCOPE_PRESENTATION}
              onTheme={() => undefined}
              onOptions={() => undefined}
              onPresentation={() => undefined}
              onReset={() => undefined}
            />
            <ScopeLegend />
          </>,
        ),
      );
      expect(`${html} ${settings}`, language).not.toMatch(/\b(panel|display|legend|individual|scope)\.[a-zA-Z]/);
    }
  });
});

/**
 * Menús de la etiqueta (N-07): cada campo abre el menú que lo cambia, con los valores que muestra
 * el scope, y cada menú arma una línea que la línea de órdenes entiende igual.
 */

import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it } from 'vitest';

import { parseCommand, readback, sayCallsign } from '@atcsims-radar/comms';
import { DEFAULT_SAFETY } from '@atcsims-radar/rdp';
import type { ScopeFrame, ScopePlan, ScopeTrack } from '@atcsims-radar/scope';

import { prepare } from '../src/comms/controller.js';
import {
  commandFor,
  holdFixesOf,
  lineFor,
  MENU_TABS,
  menuContext,
  placeMenu,
  roundedHeading,
  stepValue,
  tabForField,
  type MenuAction,
  type MenuDraft,
} from '../src/comms/labelMenu.js';
import { LabelMenu } from '../src/components/LabelMenu.js';
import { i18n } from '../src/i18n/index.js';

const track: ScopeTrack = {
  id: 7,
  symbol: 'COMBINED',
  x: 10,
  y: 20,
  // Hacia el oeste: rumbo verdadero 270.
  vxKt: -250,
  vyKt: 0,
  groundSpeedKt: 250,
  history: [],
  code: '5110',
  modeCFt: 9_480,
  trend: null,
  flightId: null,
  spi: false,
  duplicateCode: false,
  stca: false,
  planId: 'p1',
  codeMismatch: false,
  levelDiscrepancy: null,
};

const plan: ScopePlan = {
  id: 'p1',
  callsign: 'LAN123',
  icaoType: 'A320',
  wake: 'M',
  adep: 'SPJC',
  ades: 'SCEL',
  route: ['ALFA', 'BRAVO', 'CHARLY'],
  procedure: 'ALFA1A',
  status: 'ACTIVE',
  assignedCode: '5110',
  requestedLevelFt: 21_000,
  clearedLevelFt: 11_000,
  clearedReference: 'FL',
  clearedIasKt: 250,
  clearedHold: null,
  trackId: 7,
};

const frame: ScopeFrame = { step: 400, timeS: 100, tracks: [track], plans: [plan], sensors: [], tracksWithoutPlan: [], plansWithoutTrack: [], alerts: [], safety: DEFAULT_SAFETY };

describe('qué abre cada campo', () => {
  it('cada campo abre el menú de lo que muestra', () => {
    expect(tabForField('CALLSIGN')).toBe('HEADING');
    expect(tabForField('TRACK_NUMBER')).toBe('HEADING');
    expect(tabForField('REPORTED_LEVEL')).toBe('LEVEL');
    expect(tabForField('CLEARED_LEVEL')).toBe('LEVEL');
    expect(tabForField('GROUND_SPEED')).toBe('SPEED');
    expect(tabForField('DESTINATION')).toBe('ROUTE');
    expect(tabForField('CODE')).toBe('CODE');
    expect(tabForField('ASSIGNED_CODE')).toBe('CODE');
  });

  it('el rumbo de partida es el del vector, en magnético y redondeado a 5°', () => {
    expect(roundedHeading(-250, 0, null)).toBe(270);
    // Variación 2° E: el magnético es 2° menos que el verdadero.
    expect(roundedHeading(-250, 0, 2)).toBe(270);
    expect(roundedHeading(-250, 0, 4)).toBe(265);
    expect(roundedHeading(0, 250, 1)).toBe(360);
    expect(roundedHeading(0, 0, 2)).toBeNull();
  });

  it('los valores de partida salen del plan y de la pista', () => {
    const { draft, routeFixes } = menuContext(frame, 7, 2);
    expect(draft).toMatchObject({ heading: '270', reference: 'FL', level: '110', speed: '250', code: '5110' });
    expect(routeFixes).toEqual(['ALFA', 'BRAVO', 'CHARLY']);
  });

  it('la espera ofrece los fixes de la ruta, primero los que tienen espera publicada (N-21)', () => {
    expect(holdFixesOf(['ALFA', 'BRAVO', 'ALFA', 'CHARLY'], ['CHARLY', 'ZULU'])).toEqual([
      { fix: 'CHARLY', published: true },
      { fix: 'ALFA', published: false },
      { fix: 'BRAVO', published: false },
    ]);
    const { draft, holdFixes } = menuContext(frame, 7, 2, ['BRAVO']);
    expect(holdFixes[0]).toEqual({ fix: 'BRAVO', published: true });
    expect(draft).toMatchObject({ holdFix: '', holdTurn: null, holdInbound: '' });
    // Con una espera ya autorizada, el menú parte de su fix.
    const holding: ScopeFrame = { ...frame, plans: [{ ...plan, clearedHold: { fix: 'BRAVO', inboundDeg: null, turn: null } }] };
    expect(menuContext(holding, 7, 2).draft.holdFix).toBe('BRAVO');
  });

  it('sin plan, el nivel de partida es el reportado redondeado y la velocidad queda por escribir', () => {
    const alone: ScopeFrame = { ...frame, tracks: [{ ...track, planId: null }], plans: [] };
    const { draft, routeFixes } = menuContext(alone, 7, 2);
    expect(draft).toMatchObject({ level: '090', speed: '', code: '5110' });
    expect(routeFixes).toEqual([]);
  });

  it('las flechas suben y bajan el valor dentro de sus límites', () => {
    expect(stepValue('heading', '360', 1, 360)).toBe('005');
    expect(stepValue('heading', '005', -1, 360)).toBe('360');
    expect(stepValue('heading', '', 1, 360)).toBe('005');
    expect(stepValue('level', '110', 1, 100)).toBe('120');
    expect(stepValue('level', '010', -1, 100)).toBe('010');
    expect(stepValue('speed', '250', -1, 250)).toBe('240');
    expect(stepValue('speed', '400', 1, 250)).toBe('400');
    expect(stepValue('turnDegrees', '5', -1, 20)).toBe('5');
    // El acercamiento de la espera da la vuelta como el rumbo.
    expect(stepValue('holdInbound', '360', 1, 360)).toBe('005');
    expect(stepValue('holdInbound', '', -1, 360)).toBe('355');
  });

  it('el menú se pone bajo el campo y, si no cabe, arriba, siempre dentro del scope', () => {
    const size = { w: 200, h: 120 };
    const bounds = { w: 800, h: 600 };
    expect(placeMenu({ x: 100, y: 100, w: 40, h: 15 }, size, bounds)).toEqual({ left: 100, top: 119 });
    expect(placeMenu({ x: 100, y: 500, w: 40, h: 15 }, size, bounds)).toEqual({ left: 100, top: 376 });
    expect(placeMenu({ x: 700, y: 100, w: 40, h: 15 }, size, bounds)).toEqual({ left: 600, top: 119 });
  });
});

describe('lo que transmite el menú', () => {
  const draft: MenuDraft = { ...menuContext(frame, 7, 2).draft, frequency: '119.7', fix: 'bravo' };

  const cases: [string, MenuDraft, MenuAction, unknown][] = [
    ['rumbo', draft, { kind: 'TAB', tab: 'HEADING' }, { kind: 'HEADING', headingDeg: 270, turn: null }],
    ['rumbo por la izquierda', { ...draft, turn: 'LEFT' }, { kind: 'TAB', tab: 'HEADING' }, { kind: 'HEADING', headingDeg: 270, turn: 'LEFT' }],
    ['virar a la derecha', { ...draft, headingMode: 'TURN', turn: 'RIGHT', turnDegrees: '30' }, { kind: 'TAB', tab: 'HEADING' }, { kind: 'TURN_BY', degrees: 30, turn: 'RIGHT' }],
    ['nivel', draft, { kind: 'TAB', tab: 'LEVEL' }, { kind: 'LEVEL_CHANGE', altitudeFt: 11_000, reference: 'FL' }],
    ['altitud', { ...draft, reference: 'ALT', level: '45' }, { kind: 'TAB', tab: 'LEVEL' }, { kind: 'LEVEL_CHANGE', altitudeFt: 4_500, reference: 'ALT' }],
    ['velocidad', draft, { kind: 'TAB', tab: 'SPEED' }, { kind: 'SPEED_RESTRICTION', iasKt: 250 }],
    ['velocidad normal', draft, { kind: 'SPEED_RESUME' }, { kind: 'SPEED_RESTRICTION', iasKt: null }],
    ['directo escrito', draft, { kind: 'TAB', tab: 'ROUTE' }, { kind: 'DIRECT', fix: 'BRAVO' }],
    ['directo de la ruta', draft, { kind: 'DIRECT', fix: 'ALFA' }, { kind: 'DIRECT', fix: 'ALFA' }],
    ['navegación propia', draft, { kind: 'RESUME_OWN_NAVIGATION' }, { kind: 'RESUME_OWN_NAVIGATION' }],
    ['código', draft, { kind: 'TAB', tab: 'CODE' }, { kind: 'SQUAWK', code: '5110' }],
    ['ident', draft, { kind: 'IDENT' }, { kind: 'IDENT' }],
    ['frecuencia', draft, { kind: 'TAB', tab: 'FREQUENCY' }, { kind: 'CONTACT', frequencyKhz: 119_700 }],
    ['espera publicada', { ...draft, holdFix: 'bravo' }, { kind: 'TAB', tab: 'HOLD' }, { kind: 'HOLD', fix: 'BRAVO', inboundDeg: null, turn: null }],
    ['espera a la izquierda', { ...draft, holdFix: 'ALFA', holdTurn: 'LEFT' }, { kind: 'TAB', tab: 'HOLD' }, { kind: 'HOLD', fix: 'ALFA', inboundDeg: null, turn: 'LEFT' }],
    [
      'espera con acercamiento',
      { ...draft, holdFix: 'CHARLY', holdTurn: 'RIGHT', holdInbound: '177' },
      { kind: 'TAB', tab: 'HOLD' },
      { kind: 'HOLD', fix: 'CHARLY', inboundDeg: 177, turn: 'RIGHT' },
    ],
  ];

  it.each(cases)('%s: la línea de órdenes la entiende igual', (_name, d, action, instruction) => {
    const parsed = parseCommand(lineFor('LAN123', d, action), { knownCallsigns: ['LAN123'] });
    expect(parsed).toEqual({ callsign: 'LAN123', instructions: [instruction], errors: [] });
  });

  it('un valor vacío no sale: la línea dice qué falta', () => {
    const parsed = parseCommand(lineFor('LAN123', { ...draft, speed: '' }, { kind: 'TAB', tab: 'SPEED' }), { knownCallsigns: ['LAN123'] });
    expect(parsed.errors.map((e) => e.problem)).toEqual(['MISSING_VALUE']);
    expect(commandFor({ ...draft, code: '8888' }, { kind: 'TAB', tab: 'CODE' })).toBe('sq8888');
  });

  it('un rumbo dado en la etiqueta se colaciona en español y en inglés', () => {
    const line = lineFor('LAN123', { ...draft, turn: 'LEFT' }, { kind: 'TAB', tab: 'HEADING' });
    const outcome = prepare({ line, frame, selected: null, variationDeg: 2 });
    if (!outcome.ok) throw new Error('la línea no salió');
    // El piloto vuela el verdadero; la colación repite el magnético que se le dijo.
    expect(outcome.prepared.instructions).toEqual([{ kind: 'HEADING', headingDeg: 272, turn: 'LEFT' }]);
    const answers = outcome.prepared.spoken.map((s) => ({ ...s, accepted: true }));
    const telephony = (prefix: string) => (prefix === 'LAN' ? 'LAN CHILE' : null);
    const es = readback(sayCallsign('LAN123', telephony, 'es'), answers, 'es');
    const en = readback(sayCallsign('LAN123', telephony, 'en'), answers, 'en');
    // El registro lleva el indicativo escrito; la voz, el designador radiotelefónico.
    expect(es.text).toBe('a la izquierda rumbo 270, LAN123');
    expect(en.text).toBe('left heading 270, LAN123');
    expect(es.speech).toMatch(/rumbo dos siete cero, LAN CHILE/i);
    expect(en.speech).toMatch(/heading two seven zero, LAN CHILE/i);
  });
});

describe('menú en pantalla', () => {
  afterEach(async () => {
    await i18n.changeLanguage('es');
  });

  const props = {
    initialTab: 'HEADING' as const,
    context: menuContext(frame, 7, 2),
    magnetic: true,
    anchor: { x: 100, y: 100, w: 48, h: 15 },
    onSubmit: () => ({ ok: true }) as const,
    onClose: () => undefined,
  };

  const textOf = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

  it('muestra el indicativo, las pestañas y la orden equivalente', async () => {
    for (const language of ['es', 'en'] as const) {
      await i18n.changeLanguage(language);
      const html = renderToStaticMarkup(<LabelMenu {...props} callsign="LAN123" />);
      expect(html).toContain('role="dialog"');
      const text = textOf(html);
      expect(text).toContain('LAN123 r270');
      expect(text).toContain('°M');
      for (const tab of MENU_TABS) expect(text).toContain(i18n.t(`labelMenu.tabs.${tab}`));
      expect(text).not.toMatch(/labelMenu\./);
    }
  });

  it('abre en la pestaña del campo tocado', () => {
    const text = textOf(renderToStaticMarkup(<LabelMenu {...props} initialTab="LEVEL" callsign="LAN123" />));
    expect(text).toContain('LAN123 n110');
    const route = textOf(renderToStaticMarkup(<LabelMenu {...props} initialTab="ROUTE" callsign="LAN123" />));
    for (const fix of ['ALFA', 'BRAVO', 'CHARLY']) expect(route).toContain(fix);
  });

  it('la pestaña de la espera marca los fixes con espera publicada y explica el estándar (N-21)', () => {
    const context = menuContext(frame, 7, 2, ['BRAVO']);
    const html = renderToStaticMarkup(<LabelMenu {...props} context={context} initialTab="HOLD" callsign="LAN123" />);
    expect(html).toContain(`title="${i18n.t('labelMenu.holdPublished')}"`);
    const text = textOf(html);
    for (const fix of ['ALFA', 'BRAVO', 'CHARLY']) expect(text).toContain(fix);
    expect(text).toContain(i18n.t('labelMenu.holdTurns.PUBLISHED'));
    expect(text).toContain(i18n.t('labelMenu.holdNote'));
  });

  it('sin indicativo dice por qué no hay a quién hablarle', () => {
    const text = textOf(renderToStaticMarkup(<LabelMenu {...props} callsign={null} />));
    expect(text).toContain(i18n.t('labelMenu.noCallsign'));
    expect(text).not.toContain(i18n.t('labelMenu.send'));
  });
});

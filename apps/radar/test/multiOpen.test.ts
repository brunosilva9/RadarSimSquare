/**
 * Abrir una sesión multipuesto (N-09): el setup que viaja a los puestos, el reloj en pausa y los
 * enlaces; y lo que lee el pseudopiloto de cada instrucción, en los dos idiomas.
 */

import { afterEach, describe, expect, it } from 'vitest';

import { clockStep } from '@atcsims-radar/session';

import { displayHeading, instructionText, levelText } from '../src/components/PilotPanel.js';
import { i18n } from '../src/i18n/index.js';
import { openingClock, sessionSetup, stationLink } from '../src/multi/open.js';
import { OFFSET_SAMPLES, sessionWrites } from '../src/multi/useStation.js';
import type { RadarWorld } from '../src/world/build.js';
import { demoDefinition } from '../src/world/definition.js';
import { testSensors } from '../src/world/testSensors.js';

afterEach(async () => {
  await i18n.changeLanguage('es');
});

const world = (sensors: RadarWorld['sensors']) =>
  ({ base: { name: 'base' }, sensors, fdp: { qnhHpa: 1013, ssrBlocks: [] }, variationDeg: 2 }) as unknown as RadarWorld;
const definition = demoDefinition({ aircraft: [], plans: [] }, 4, 'es');

describe('abrir la sesión', () => {
  it('con pilotos automáticos el setup no lleva el modo: queda igual al del modo individual', () => {
    const setup = sessionSetup(world(testSensors()), definition, 'AUTO');
    expect('pilotMode' in setup).toBe(false);
    expect(sessionSetup(world(testSensors()), definition, 'PSEUDOPILOT').pilotMode).toBe('PSEUDOPILOT');
  });

  it('sin sensores en la base van los de prueba; con sensores, los de la base', () => {
    expect(sessionSetup(world([]), definition, 'AUTO').sensors).toEqual(testSensors());
    const own = [{ ...testSensors()[0], id: 'mssr-scel' }] as unknown as RadarWorld['sensors'];
    expect(sessionSetup(world(own), definition, 'AUTO').sensors).toBe(own);
  });

  it('abre en pausa en el paso 0, y ahí se queda hasta que la comiencen', () => {
    const clock = openingClock(1_765_000_000_000);
    expect(clock.paused).toBe(true);
    expect(clockStep(clock, 1_765_000_600_000)).toBe(0);
  });

  it('cada puesto tiene su enlace en la misma aplicación', () => {
    const location = { origin: 'https://brunosilva9.github.io', pathname: '/RadarSimSquare/' };
    expect(stationLink('alumno', 'abc123', location)).toBe('https://brunosilva9.github.io/RadarSimSquare/#/controlador?s=abc123');
    expect(stationLink('pseudopiloto', 'a b', location)).toBe('https://brunosilva9.github.io/RadarSimSquare/#/pseudopiloto?s=a%20b');
  });
});

describe('escrituras de la sesión', () => {
  it('las del anfitrión, la sesión y su base, cada evento ajeno y la entrada de cada participante', () => {
    expect(OFFSET_SAMPLES).toBe(3);
    // Instructor, controlador y pseudopiloto: 2 al abrir + 10 propias + 20 eventos ajenos + 2 × (1 + 3).
    expect(sessionWrites(10, 20, 3)).toBe(40);
    expect(sessionWrites(0, 0, 1)).toBe(2);
  });

  it('el presupuesto de PLAN.md §5.2 queda bajo 500 por hora', () => {
    // 20 aeronaves: ~120 instrucciones y ~120 respuestas ajenas; el instructor: 3 mediciones, ~10 acciones, 60 snapshots y ~6 cambios de reloj.
    expect(sessionWrites(3 + 10 + 60 + 6, 240, 3)).toBeLessThan(500);
  });
});

describe('lo que lee el pseudopiloto', () => {
  it('rumbos magnéticos de 001 a 360, como el controlador', () => {
    expect(displayHeading(272, 2)).toBe('270');
    expect(displayHeading(2, 2)).toBe('360');
    expect(displayHeading(5, null)).toBe('005');
    expect(levelText(9000, 'FL')).toBe('FL090');
    expect(levelText(5000, 'ALT')).toBe('5000 ft');
  });

  it('cada instrucción en español y en inglés', async () => {
    const t = i18n.t.bind(i18n);
    const cases = [
      { kind: 'HEADING', headingDeg: 272, turn: 'LEFT' },
      { kind: 'HEADING', headingDeg: 92, turn: null },
      { kind: 'TURN_BY', degrees: 30, turn: 'RIGHT' },
      { kind: 'LEVEL_CHANGE', altitudeFt: 9000, reference: 'FL' },
      { kind: 'SPEED_RESTRICTION', iasKt: 210 },
      { kind: 'SPEED_RESTRICTION', iasKt: null },
      { kind: 'DIRECT', fix: 'TOBAL' },
      { kind: 'RESUME_OWN_NAVIGATION' },
      { kind: 'SQUAWK', code: '5112' },
      { kind: 'IDENT' },
      { kind: 'CONTACT', frequencyKhz: 118100 },
    ] as const;
    expect(cases.map((c) => instructionText(t, c, 2))).toEqual([
      'Rumbo 270 por la izquierda',
      'Rumbo 090',
      'Virar 30° a la derecha',
      'Nivel FL090',
      '210 kt IAS',
      'Velocidad normal',
      'Directo a TOBAL',
      'Retomar la ruta',
      'Código 5112',
      'IDENT',
      'Contactar 118.100',
    ]);
    await i18n.changeLanguage('en');
    expect(instructionText(t, cases[0], 2)).toBe('Heading 270 turning left');
    expect(instructionText(t, cases[6], 2)).toBe('Direct to TOBAL');
  });
});

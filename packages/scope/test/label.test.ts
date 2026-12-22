/**
 * Contenido de la etiqueta (criterio de aceptación de N-05 y criterio 8 de REQUISITOS.md §10):
 * qué dice, con qué origen y qué se resalta. El formato es el provisional de D-09.
 */

import { describe, expect, it } from 'vitest';
import {
  DEFAULT_LABEL_OPTIONS,
  formatGroundSpeed,
  formatLevel,
  labelLines,
  lineText,
  NO_LEVEL,
  type LabelLine,
  type ScopePlan,
  type ScopeTrack,
} from '../src/index.js';

function track(overrides: Partial<ScopeTrack> = {}): ScopeTrack {
  return {
    id: 7,
    symbol: 'COMBINED',
    x: 10,
    y: 20,
    vxKt: 0,
    vyKt: -250,
    groundSpeedKt: 250,
    history: [],
    code: '5112',
    modeCFt: 9500,
    trend: 'DESCEND',
    flightId: 'LAN123',
    spi: false,
    duplicateCode: false,
    stca: false,
    planId: 'F1',
    codeMismatch: false,
    levelDiscrepancy: null,
    ...overrides,
  };
}

function plan(overrides: Partial<ScopePlan> = {}): ScopePlan {
  return {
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
    trackId: 7,
    ...overrides,
  };
}

const texts = (lines: readonly LabelLine[]) => lines.map(lineText);
const fields = (lines: readonly LabelLine[]) => lines.flat().map((c) => `${c.field}:${c.source}:${c.emphasis}`);

describe('etiqueta de una pista', () => {
  it('pista correlacionada: indicativo, nivel reportado y autorizado, velocidad y destino', () => {
    const lines = labelLines(track(), plan());
    expect(texts(lines)).toEqual(['LAN123', '095↓ 090', '25 SCEL']);
    expect(fields(lines)).toEqual([
      'CALLSIGN:FDP:NORMAL',
      'REPORTED_LEVEL:SENSOR:NORMAL',
      'CLEARED_LEVEL:FDP:NORMAL',
      'GROUND_SPEED:SENSOR:NORMAL',
      'DESTINATION:FDP:NORMAL',
    ]);
  });

  it('distingue lo que viene del sensor de lo que viene del FDP', () => {
    const cells = labelLines(track(), plan()).flat();
    const bySource = (field: string) => cells.find((c) => c.field === field)?.source;
    expect(bySource('REPORTED_LEVEL')).toBe('SENSOR');
    expect(bySource('GROUND_SPEED')).toBe('SENSOR');
    expect(bySource('CLEARED_LEVEL')).toBe('FDP');
    expect(bySource('DESTINATION')).toBe('FDP');
    expect(bySource('CALLSIGN')).toBe('FDP');
  });

  it('resalta la discrepancia de nivel en el nivel reportado y en el autorizado', () => {
    const lines = labelLines(track({ trend: 'LEVEL', levelDiscrepancy: 'NOT_AT_LEVEL' }), plan());
    const level = lines[1] as LabelLine;
    expect(lineText(level)).toBe('095 090');
    expect(level.map((c) => c.emphasis)).toEqual(['WARN', 'WARN']);
    // El resto de la etiqueta no se resalta.
    expect(lines[0]?.every((c) => c.emphasis === 'NORMAL')).toBe(true);
  });

  it('con un código distinto del asignado muestra los dos y resalta el observado (EO-04)', () => {
    const lines = labelLines(track({ code: '4521', codeMismatch: true }), plan());
    expect(lineText(lines[0] as LabelLine)).toBe('LAN123 A4521 5112');
    expect(fields([lines[0] as LabelLine])).toEqual(['CALLSIGN:FDP:NORMAL', 'CODE:SENSOR:WARN', 'ASSIGNED_CODE:FDP:NORMAL']);
  });

  it('el nivel autorizado en altitud lleva una A', () => {
    const lines = labelLines(track({ modeCFt: 6000, trend: 'LEVEL' }), plan({ clearedLevelFt: 6000, clearedReference: 'ALT' }));
    expect(lineText(lines[1] as LabelLine)).toBe('060 A060');
  });

  it('sin plan se identifica con el FlightID de modo S y muestra el código', () => {
    const lines = labelLines(track({ planId: null }), null);
    expect(texts(lines)).toEqual(['LAN123 A5112', '095↓', '25']);
    expect(lines[0]?.[0]?.field).toBe('FLIGHT_ID');
    expect(lines[0]?.[0]?.source).toBe('SENSOR');
  });

  it('sin plan ni modo S se identifica con el código, sin repetirlo', () => {
    const lines = labelLines(track({ planId: null, flightId: null }), null);
    expect(texts(lines)).toEqual(['A5112', '095↓', '25']);
  });

  it('un blanco solo primario sin plan se identifica con el número de pista y no tiene nivel', () => {
    const lines = labelLines(
      track({ symbol: 'PSR', planId: null, flightId: null, code: null, modeCFt: null, trend: null }),
      null,
    );
    expect(texts(lines)).toEqual(['T7', '25']);
  });

  it('un blanco solo primario con plan muestra que no hay nivel reportado', () => {
    const lines = labelLines(track({ symbol: 'PSR', flightId: null, code: null, modeCFt: null, trend: null }), plan());
    expect(texts(lines)).toEqual(['LAN123', `${NO_LEVEL} 090`, '25 SCEL']);
  });

  it('marca el SPI y el código duplicado, este resaltado', () => {
    const lines = labelLines(track({ planId: null, spi: true, duplicateCode: true }), null);
    expect(lineText(lines[0] as LabelLine)).toBe('LAN123 A5112 ID DUP');
    expect(lines[0]?.find((c) => c.field === 'DUPLICATE')?.emphasis).toBe('WARN');
    expect(lines[0]?.find((c) => c.field === 'SPI')?.emphasis).toBe('NORMAL');
  });

  it('con una alerta de separación la etiqueta dice STCA, al final y en el énfasis de alerta (N-13)', () => {
    const lines = labelLines(track({ stca: true }), plan());
    expect(lineText(lines[0] as LabelLine)).toBe('LAN123 STCA');
    expect(lines[0]?.find((c) => c.field === 'STCA')?.emphasis).toBe('ALERT');
  });

  it('el STCA va después del código duplicado: lo urgente al final, sin correr el resto', () => {
    const lines = labelLines(track({ planId: null, spi: true, duplicateCode: true, stca: true }), null);
    expect(lineText(lines[0] as LabelLine)).toBe('LAN123 A5112 ID DUP STCA');
  });

  it('con las opciones, muestra siempre el código y el tipo de aeronave', () => {
    const lines = labelLines(track(), plan(), { ...DEFAULT_LABEL_OPTIONS, code: 'ALWAYS', aircraftType: true });
    expect(texts(lines)).toEqual(['LAN123 A5112', '095↓ 090', '25 SCEL A320']);
  });

  it('la tendencia de subida lleva su flecha', () => {
    expect(lineText(labelLines(track({ trend: 'CLIMB' }), plan())[1] as LabelLine)).toBe('095↑ 090');
  });
});

describe('formatos', () => {
  it('nivel en centenas de pie con tres cifras', () => {
    expect(formatLevel(9500)).toBe('095');
    expect(formatLevel(35000)).toBe('350');
    expect(formatLevel(40)).toBe('000');
    expect(formatLevel(-200)).toBe('-02');
  });

  it('velocidad en decenas de nudo con dos cifras', () => {
    expect(formatGroundSpeed(250)).toBe('25');
    expect(formatGroundSpeed(84)).toBe('08');
    expect(formatGroundSpeed(456)).toBe('46');
  });
});

/**
 * El ejercicio que se va a correr (N-08): la semilla de texto da siempre la misma semilla del
 * motor, el reloj muestra la hora UTC del ejercicio y cada vuelo ubicado entra con su evento.
 */

import { describe, expect, it } from 'vitest';

import type { GeneratorResult } from '@brunosilva9/atcsims-core';

import { demoDefinition, engineSeed, exerciseClock, generatedDefinition } from '../src/world/definition.js';
import type { ExerciseTraffic } from '../src/world/exercise.js';

describe('definición del ejercicio', () => {
  it('la semilla del motor sale de la del generador, siempre la misma', () => {
    expect(engineSeed('abc')).toBe(engineSeed('abc'));
    expect(engineSeed('abc')).not.toBe(engineSeed('abd'));
    expect(Number.isInteger(engineSeed('abc'))).toBe(true);
  });

  it('el reloj va en hora UTC desde el comienzo, y transcurrido sin hora', () => {
    expect(exerciseClock(11 * 60, 0)).toBe('11:00:00');
    expect(exerciseClock(11 * 60, 3725.9)).toBe('12:02:05');
    expect(exerciseClock(23 * 60 + 59, 120)).toBe('00:01:00');
    expect(exerciseClock(null, 65)).toBe('00:01:05');
  });

  it('un ejercicio generado guarda la semilla usada y entra todo por eventos', () => {
    const spec = { id: 'F01', callsign: 'LAN1', icaoType: 'A320', planTasKt: 450, position: { x: 1, y: 2 }, pressureAltFt: 18000, headingDeg: 90, route: [], squawk: '5110', transponderOn: true, modeSAddress: null, flightId: null };
    const plan = { id: 'F01', callsign: 'LAN1', icaoType: 'A320', wake: null, rules: 'I' as const, adep: 'SPJC', ades: 'SCEL', route: [], procedure: null, requestedLevelFt: 18000, tasKt: 450, assignedCode: '5110', clearedLevelFt: 18000 };
    const traffic: ExerciseTraffic = {
      placed: [{ flight: { id: 'F01', callsign: 'LAN1', ssr: '5110', icaoType: 'A320', tasKt: 450, adep: 'SPJC', ades: 'SCEL', kind: 'ARRIVAL', procedureIdent: null, route: ['ALFA'], entryTime: 662, levelFt: 18000 }, entryStep: 480, spec, plan, assumptions: [] }],
      unplaced: [],
    };
    const result = { seed: 'usada', flights: [], encounters: [], attempts: 1, matched: true, shortfall: [], notes: [], report: {} } as unknown as GeneratorResult;
    const request = { seed: '', arrivals: 1, departures: 0, targetEncounters: 0, startTime: 660, spreadMin: 5, focusFix: null, geometry: null };
    const d = generatedDefinition('SUR', '17L', request, result, traffic, 'en');
    expect(d.source).toMatchObject({ kind: 'GENERATED', configuration: 'SUR', runway: '17L', request: { seed: 'usada' } });
    expect(d.seed).toBe(engineSeed('usada'));
    expect(d.startTime).toBe(660);
    expect(d.aircraft).toEqual([]);
    expect(d.entries).toEqual([{ kind: 'ENTER', step: 480, author: 'exercise', seq: 0, aircraftId: 'F01', spec }]);
    expect(d.plans).toEqual([plan]);
    expect(d.language).toBe('en');
  });

  it('la demostración no tiene hora y sus aeronaves están desde el comienzo', () => {
    const d = demoDefinition({ aircraft: [], plans: [] }, 12, 'es');
    expect(d).toMatchObject({ source: { kind: 'DEMO', count: 12 }, startTime: null, entries: [], traffic: null });
  });
});

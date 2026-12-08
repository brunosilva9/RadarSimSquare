/**
 * La preparación del ejercicio en Firefox (N-08): generar muestra qué vuelos entran y cuáles no,
 * con el motivo; comenzar entrega el ejercicio con la semilla usada y la fraseología elegida.
 */

import { userEvent } from '@vitest/browser/context';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { Procedure } from '@brunosilva9/atcsims-core';

import { AIRCRAFT_TYPES, CATEGORY_PERFORMANCE, PERFORMANCE } from '../../../packages/sim/test/fixtures.js';
import { ExerciseSetup } from '../src/components/ExerciseSetup.js';
import { i18n } from '../src/i18n/index.js';
import { buildWorld } from '../src/world/build.js';
import type { ExerciseDefinition } from '../src/world/definition.js';
import { base, fix } from './fixtures.js';

function procedureWith(ident: string, type: 'STAR' | 'SID', fixes: readonly string[]): Procedure {
  const n = fixes.length;
  return {
    ident,
    type,
    runway: '17L',
    configuration: 'SUR',
    requiresSivigats: false,
    entryFix: type === 'STAR' ? (fixes[0] ?? null) : null,
    exitFix: fixes[n - 1] ?? '',
    totalDistNm: (n - 1) * 15,
    legs: fixes.map((f, i) => ({ seq: i + 1, fix: f, distToEndNm: (n - 1 - i) * 15, legDistNm: i === 0 ? null : 15 })),
  };
}

// SCEL sin coordenadas, como en Firestore hoy: las salidas no se pueden ubicar y la pantalla lo dice.
const nav = base({
  fixes: [fix('ALFA', 'WAYPOINT', -33.0, -70.3), fix('BRAVO', 'WAYPOINT', -33.2, -70.6), fix('CHARLY', 'WAYPOINT', -33.35, -70.75)],
  procedures: [procedureWith('ALFA1A', 'STAR', ['ALFA', 'BRAVO', 'CHARLY']), procedureWith('CHARLY1', 'SID', ['CHARLY', 'ALFA'])],
  performance: PERFORMANCE,
  categoryPerformance: CATEGORY_PERFORMANCE,
  aircraftTypes: AIRCRAFT_TYPES,
  ssrBlocks: [{ base: '5110', series: '51', codes: ['5110', '5111', '5112', '5113'] }],
  sampleFlights: [
    { callsign: 'LAN100', operator: 'LAN', icaoType: 'A320', tasKt: 450, adep: 'SPJC', ades: 'SCEL', ssr: '' },
    { callsign: 'SKU200', operator: 'SKU', icaoType: 'A320', tasKt: 450, adep: 'SCFA', ades: 'SCEL', ssr: '' },
    { callsign: 'LAN300', operator: 'LAN', icaoType: 'A320', tasKt: 450, adep: 'SCEL', ades: 'SAEZ', ssr: '' },
  ],
});

let root: Root | null = null;
let host: HTMLDivElement | null = null;

afterEach(async () => {
  root?.unmount();
  host?.remove();
  root = null;
  host = null;
  await i18n.changeLanguage('es');
});

const button = (label: string) => [...(host?.querySelectorAll('button') ?? [])].find((b) => b.textContent === label) ?? null;

describe('preparación del ejercicio', () => {
  it('genera, muestra lo que entra y lo que no, y comienza con la semilla usada', async () => {
    const world = buildWorld(nav).world;
    if (world === null) throw new Error('sin mundo');
    const started: ExerciseDefinition[] = [];
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    root.render(<ExerciseSetup nav={nav} world={world} previous={null} defaultLanguage="es" onStart={(d) => started.push(d)} />);

    const seed = await vi.waitFor(() => {
      const input = host?.querySelector<HTMLInputElement>(`input[placeholder="${i18n.t('setup.seedPlaceholder')}"]`);
      if (input === null || input === undefined) throw new Error('sin semilla');
      return input;
    });
    await userEvent.fill(seed, 'n08-ui');
    const begin = button(i18n.t('setup.begin'));
    expect(begin?.disabled).toBe(true);

    const generate = button(i18n.t('setup.generate'));
    if (generate === null) throw new Error('sin botón generar');
    await userEvent.click(generate);
    await vi.waitFor(() => expect(host?.querySelector('table')).not.toBeNull());
    const text = host?.textContent ?? '';
    // Dos llegadas pedidas de 5 por omisión, acotadas a las 2 plantillas; la salida no entra.
    expect(text).toContain('LAN100');
    expect(text).toContain('SKU200');
    expect(text).toContain(i18n.t('setup.problems.NO_DEPARTURE_POSITION', { detail: 'SCEL' }));
    expect(begin?.disabled).toBe(false);

    await userEvent.click(begin as HTMLButtonElement);
    await vi.waitFor(() => expect(started).toHaveLength(1));
    const definition = started[0];
    expect(definition?.source).toMatchObject({ kind: 'GENERATED', configuration: 'SUR', request: { seed: 'n08-ui' } });
    expect(definition?.entries.map((e) => e.spec.callsign).sort()).toEqual(['LAN100', 'SKU200']);
    expect(definition?.language).toBe('es');
  });
});

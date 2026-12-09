/**
 * La preparación del ejercicio en Firefox (N-08, N-12): generar muestra qué vuelos entran y cuáles
 * no, con el motivo; comenzar entrega el ejercicio con la semilla usada y la fraseología elegida.
 * Un ejercicio de ATCsimS se lee del enlace o se elige del banco, que solo ve el instructor.
 */

import { userEvent } from 'vitest/browser';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { encodePayload, PAYLOAD_VERSION } from '@brunosilva9/atcsims-core';

import { ExerciseSetup } from '../src/components/ExerciseSetup.js';
import { i18n } from '../src/i18n/index.js';
import type { BankState } from '../src/lib/bank.js';
import { buildRecipe } from '../src/world/atcsims.js';
import { buildWorld } from '../src/world/build.js';
import type { ExerciseDefinition } from '../src/world/definition.js';
import { exerciseBase, RECIPE } from './fixtures.js';

// SCEL sin coordenadas, como en Firestore hoy: las salidas no se pueden ubicar y la pantalla lo dice.
const nav = exerciseBase({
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

/** Monta la preparación y devuelve lo que se comenzó. */
function mount(bank: BankState): ExerciseDefinition[] {
  const world = buildWorld(nav).world;
  if (world === null) throw new Error('sin mundo');
  const started: ExerciseDefinition[] = [];
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  root.render(<ExerciseSetup nav={nav} world={world} previous={null} defaultLanguage="es" bank={bank} onStart={(d) => started.push(d)} />);
  return started;
}

async function chooseAtcsims(): Promise<void> {
  const radio = await vi.waitFor(() => {
    const input = host?.querySelector<HTMLInputElement>('input[type="radio"][value="ATCSIMS"]');
    if (input === null || input === undefined) throw new Error('sin la fuente de ATCsimS');
    return input;
  });
  await userEvent.click(radio);
}

describe('preparación del ejercicio', () => {
  it('genera, muestra lo que entra y lo que no, y comienza con la semilla usada', async () => {
    const started = mount({ status: 'NONE' });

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

  it('un instructor elige una receta del banco: se calcula con la base y se ve lo que ATCsimS rechazó', async () => {
    const recipe = structuredClone(RECIPE);
    const started = mount({ status: 'READY', recipes: [recipe] });
    await chooseAtcsims();
    const select = await vi.waitFor(() => {
      const found = host?.querySelector('select');
      if (found === null || found === undefined) throw new Error('sin banco');
      return found;
    });
    await userEvent.selectOptions(select, RECIPE.id);
    await vi.waitFor(() => expect(host?.querySelector('table')).not.toBeNull());
    const text = host?.textContent ?? '';
    expect(text).toContain('LAN100');
    expect(text).toContain('SKU200');
    expect(text).toContain(i18n.t('setup.atcsims.rejectedTitle', { count: 1 }));
    expect(text).toContain('LAN999 (NOEXISTE1A)');

    await userEvent.click(button(i18n.t('setup.begin')) as HTMLButtonElement);
    await vi.waitFor(() => expect(started).toHaveLength(1));
    expect(started[0]?.source).toMatchObject({
      kind: 'ATCSIMS',
      origin: { kind: 'BANK', recipeId: RECIPE.id, updatedAt: RECIPE.updatedAt },
      configuration: 'SUR',
      runway: '17L',
    });
    expect(started[0]?.entries.map((e) => e.spec.callsign)).toEqual(['LAN100', 'SKU200']);
    // La receta no se toca: lo calculado es una copia.
    expect(recipe).toEqual(RECIPE);
  });

  it('un alumno no ve el banco, pero abre el enlace que le dieron', async () => {
    const started = mount({ status: 'NONE' });
    await chooseAtcsims();
    expect(host?.textContent).not.toContain(i18n.t('setup.atcsims.bank'));
    expect(host?.querySelector('select option[value="' + RECIPE.id + '"]')).toBeNull();

    const input = host?.querySelector<HTMLInputElement>(`input[placeholder="${i18n.t('setup.atcsims.linkPlaceholder')}"]`);
    if (input === null || input === undefined) throw new Error('sin campo del enlace');
    await userEvent.fill(input, 'https://ejemplo.github.io/ATCsimS/#/exercise?e=basura');
    await userEvent.click(button(i18n.t('setup.atcsims.readLink')) as HTMLButtonElement);
    await vi.waitFor(() => expect(host?.querySelector('[role="alert"]')?.textContent).toContain(i18n.t('setup.atcsims.readError')));

    const { scenario } = buildRecipe(nav, RECIPE);
    const link = `https://ejemplo.github.io/ATCsimS/#/exercise?e=${encodePayload({ version: PAYLOAD_VERSION, scenario, instructions: [] })}`;
    await userEvent.fill(input, link);
    await userEvent.click(button(i18n.t('setup.atcsims.readLink')) as HTMLButtonElement);
    await vi.waitFor(() => expect(host?.querySelector('table')).not.toBeNull());
    expect(host?.querySelector('[role="alert"]')).toBeNull();

    await userEvent.click(button(i18n.t('setup.begin')) as HTMLButtonElement);
    await vi.waitFor(() => expect(started).toHaveLength(1));
    expect(started[0]?.source).toMatchObject({ kind: 'ATCSIMS', origin: { kind: 'LINK', scenario: { id: RECIPE.id } }, name: RECIPE.name });
    expect(started[0]?.startTime).toBe(scenario.startTime);
  });
});

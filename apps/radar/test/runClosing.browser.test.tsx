/**
 * La pantalla de cierre en Firefox (N-08): muestra el resumen y si el registro repite igual;
 * guardar es una acción del alumno, y si la base lo rechaza dice por qué y deja descargarlo.
 */

import { userEvent } from 'vitest/browser';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ENGINE_VERSION, type RunLog } from '@atcsims-radar/session';

import { RunClosing, type RunClosingProps } from '../src/components/RunClosing.js';
import { i18n } from '../src/i18n/index.js';
import type { ClosedRun } from '../src/runs/record.js';
import { demoDefinition } from '../src/world/definition.js';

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
const text = () => host?.textContent ?? '';
const settle = () => new Promise((resolve) => setTimeout(resolve, 50));

function closedRun(matches: boolean): ClosedRun {
  const log = { engineVersion: ENGINE_VERSION, setup: {}, events: [], finalStep: 7740, finalHash: 'abcd1234' } as unknown as RunLog;
  return {
    definition: demoDefinition({ aircraft: [], plans: [] }, 12),
    log,
    summary: { durationS: 1935, aircraft: 12, instructions: 34, readbacks: 33, unable: 1, tracksDropped: 0, stcaAlerts: 2, levelAlerts: 1 },
    replay: { matches, hash: matches ? 'abcd1234' : 'ffff0000' },
    language: 'es',
  };
}

async function render(props: Partial<RunClosingProps> & { run: ClosedRun }) {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  root.render(<RunClosing onSave={vi.fn()} onRepeat={vi.fn()} onNewExercise={vi.fn()} {...props} />);
  await settle();
}

describe('cierre del ejercicio', () => {
  it('muestra el resumen y que el registro repite igual', async () => {
    await render({ run: closedRun(true) });
    expect(text()).toContain('Ejercicio terminado');
    expect(text()).toContain('00:32:15');
    expect(text()).toContain('34');
    expect(text()).toContain('El registro se repitió desde el comienzo y llega al mismo estado final (resumen abcd1234).');
    expect(host?.querySelector('[role="alert"]')).toBeNull();
  });

  it('si no repite igual lo dice como falla, con los dos resúmenes', async () => {
    await render({ run: closedRun(false) });
    const alert = host?.querySelector('[role="alert"]');
    expect(alert?.textContent).toContain('ffff0000');
    expect(alert?.textContent).toContain('abcd1234');
  });

  it('guardar es una acción: si la base lo rechaza dice por qué, y al reintentar queda guardado', async () => {
    const onSave = vi.fn().mockRejectedValueOnce({ code: 'permission-denied' }).mockResolvedValueOnce('run123');
    await render({ run: closedRun(true), onSave });
    expect(onSave).not.toHaveBeenCalled();

    await userEvent.click(button('Guardar en la base') as HTMLButtonElement);
    await settle();
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave.mock.calls[0]?.[0]).toMatchObject({ schema: 1, mode: 'INDIVIDUAL', scenario: { kind: 'DEMO', count: 12 }, replayMatches: true });
    expect(text()).toContain('todavía no están aplicadas las reglas de radarRuns');

    await userEvent.click(button('Guardar en la base') as HTMLButtonElement);
    await settle();
    expect(text()).toContain('Guardado en radarRuns con el id run123.');
    expect((button('Guardar en la base') as HTMLButtonElement).disabled).toBe(true);
  });

  it('repetir y nuevo ejercicio avisan a quien la muestra', async () => {
    const onRepeat = vi.fn();
    const onNewExercise = vi.fn();
    await render({ run: closedRun(true), onRepeat, onNewExercise });
    await userEvent.click(button('Repetir el mismo ejercicio') as HTMLButtonElement);
    await userEvent.click(button('Nuevo ejercicio') as HTMLButtonElement);
    expect(onRepeat).toHaveBeenCalledTimes(1);
    expect(onNewExercise).toHaveBeenCalledTimes(1);
  });
});

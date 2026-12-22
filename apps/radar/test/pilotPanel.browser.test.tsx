/**
 * La lista del pseudopiloto en Firefox (N-09): lo que espera respuesta va primero, ejecutar o no
 * ejecutar se contesta una sola vez, y el código nuevo se valida antes de enviarlo.
 */

import { userEvent } from 'vitest/browser';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { PilotPanel, type PilotPanelProps } from '../src/components/PilotPanel.js';
import { i18n } from '../src/i18n/index.js';
import type { PilotAircraft } from '../src/session/pilotView.js';

let root: Root | null = null;
let host: HTMLDivElement | null = null;

afterEach(async () => {
  root?.unmount();
  host?.remove();
  root = null;
  host = null;
  await i18n.changeLanguage('es');
});

const buttons = (label: string) => [...(host?.querySelectorAll('button') ?? [])].filter((b) => b.textContent === label);
const settle = () => new Promise((resolve) => setTimeout(resolve, 50));

const aircraft = (id: string, callsign: string, awaiting: PilotAircraft['awaiting'] = []): PilotAircraft => ({
  id,
  callsign,
  icaoType: 'A320',
  headingDeg: 182,
  altitudeFt: 9000,
  targetAltFt: 9000,
  tasKt: 280,
  squawk: '5110',
  awaiting,
});

const fleet: PilotAircraft[] = [
  aircraft('A1', 'LAN100'),
  aircraft('A2', 'SKU201', [{ instructionId: 'tx1/0', instruction: { kind: 'HEADING', headingDeg: 272, turn: 'LEFT' }, receivedStep: 40, holdLevelOutside: null }]),
  aircraft('A3', 'ARG302'),
];

async function render(props: Partial<PilotPanelProps> = {}) {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  root.render(<PilotPanel aircraft={fleet} variationDeg={2} onAnswer={vi.fn()} onSquawk={vi.fn()} {...props} />);
  await settle();
}

describe('lista del pseudopiloto', () => {
  it('lo que espera respuesta va primero, con la instrucción en rumbo magnético', async () => {
    await render();
    const callsigns = [...(host?.querySelectorAll('li') ?? [])].map((li) => li.querySelector('button')?.textContent);
    expect(callsigns).toEqual(['SKU201', 'ARG302', 'LAN100']);
    expect(host?.textContent).toContain('1 aeronave espera respuesta.');
    expect(host?.textContent).toContain('Rumbo 270 por la izquierda');
  });

  it('ejecutar se contesta una vez: después los dos botones quedan deshabilitados', async () => {
    const onAnswer = vi.fn();
    await render({ onAnswer });
    await userEvent.click(buttons('Ejecutar')[0] as HTMLButtonElement);
    expect(onAnswer).toHaveBeenCalledWith('A2', 'tx1/0', true);
    expect(buttons('Ejecutar')[0]?.disabled).toBe(true);
    expect(buttons('No ejecutar')[0]?.disabled).toBe(true);
  });

  it('no ejecutar también es una respuesta', async () => {
    const onAnswer = vi.fn();
    await render({ onAnswer });
    await userEvent.click(buttons('No ejecutar')[0] as HTMLButtonElement);
    expect(onAnswer).toHaveBeenCalledWith('A2', 'tx1/0', false);
  });

  it('el código nuevo tiene que ser octal de cuatro cifras y distinto del actual', async () => {
    const onSquawk = vi.fn();
    await render({ onSquawk });
    await userEvent.click(buttons('LAN100')[0] as HTMLButtonElement);
    const input = host?.querySelector('input') as HTMLInputElement;
    const change = () => buttons('Cambiar')[0] as HTMLButtonElement;
    expect(change().disabled).toBe(true);
    await userEvent.clear(input);
    await userEvent.type(input, '7008');
    expect(change().disabled).toBe(true);
    expect(input.getAttribute('aria-invalid')).toBe('true');
    await userEvent.clear(input);
    await userEvent.type(input, '7001');
    await userEvent.click(change());
    expect(onSquawk).toHaveBeenCalledWith('A1', '7001');
    expect(host?.querySelector('input')).toBeNull();
  });

  it('si el nivel queda fuera de la espera, la instrucción lo avisa antes de ejecutar (N-21)', async () => {
    const holding = aircraft('A4', 'JAT404', [
      {
        instructionId: 'tx2/0',
        instruction: { kind: 'HOLD', fix: 'UGOLA', inboundDeg: null, turn: null },
        receivedStep: 60,
        holdLevelOutside: { lowerFt: 9000, upperFt: 12000, transitionAltitudeFt: 10000 },
      },
    ]);
    await render({ aircraft: [...fleet, holding] });
    const note = host?.querySelector('[role="note"]');
    expect(note?.textContent).toBe('Nivel fuera de la espera (9000 ft a FL120): al ejecutar, la colación se lo avisa al controlador.');
    expect(host?.textContent).toContain('Espera en UGOLA');
  });

  it('en inglés', async () => {
    await i18n.changeLanguage('en');
    await render();
    expect(host?.textContent).toContain('1 aircraft awaits an answer.');
    expect(host?.textContent).toContain('Heading 270 turning left');
    expect(buttons('Execute')).toHaveLength(1);
  });
});

/**
 * El menú de la etiqueta con teclado y ratón, en Firefox (`npm run test:browser -w
 * @atcsims-radar/app`): abre con el valor listo para cambiar, las flechas lo mueven, Intro
 * transmite, Escape cierra, y queda dentro del scope (N-07).
 */

import { userEvent } from 'vitest/browser';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { SubmitResult } from '../src/components/CommsPanel.js';
import { LabelMenu, type LabelMenuProps } from '../src/components/LabelMenu.js';
import type { MenuContext } from '../src/comms/labelMenu.js';
import { i18n } from '../src/i18n/index.js';

const context: MenuContext = {
  draft: {
    headingMode: 'HEADING',
    heading: '270',
    turnDegrees: '20',
    turn: null,
    reference: 'FL',
    level: '110',
    speed: '250',
    fix: '',
    holdFix: '',
    holdTurn: null,
    holdInbound: '',
    code: '5110',
    frequency: '',
  },
  routeFixes: ['ALFA', 'BRAVO'],
  holdFixes: [
    { fix: 'ALFA', published: false },
    { fix: 'BRAVO', published: true },
  ],
};

let root: Root | null = null;
let host: HTMLDivElement | null = null;

function mount(overrides: Partial<LabelMenuProps> = {}) {
  host = document.createElement('div');
  host.style.cssText = 'position: relative; width: 640px; height: 400px;';
  document.body.append(host);
  const lines: string[] = [];
  const closed = { count: 0 };
  const props: LabelMenuProps = {
    callsign: 'LAN123',
    initialTab: 'HEADING',
    context,
    magnetic: true,
    anchor: { x: 100, y: 100, w: 48, h: 15 },
    onSubmit: (line): SubmitResult => {
      lines.push(line);
      return { ok: true };
    },
    onClose: () => {
      closed.count++;
    },
    ...overrides,
  };
  root = createRoot(host);
  root.render(<LabelMenu {...props} />);
  return { lines, closed, host };
}

const dialog = () => host?.querySelector<HTMLElement>('[role="dialog"]') ?? null;
const button = (label: string) =>
  [...(host?.querySelectorAll('button') ?? [])].find((b) => b.textContent === label) ?? null;

afterEach(async () => {
  root?.unmount();
  host?.remove();
  root = null;
  host = null;
  await i18n.changeLanguage('es');
});

describe('menú de la etiqueta en el navegador', () => {
  it('abre con el rumbo elegido, las flechas lo mueven e Intro transmite', async () => {
    const { lines, closed } = mount();
    await vi.waitFor(() => expect(document.activeElement).toBeInstanceOf(HTMLInputElement));
    const input = document.activeElement as HTMLInputElement;
    expect(input.value).toBe('270');

    await userEvent.keyboard('{ArrowUp}{ArrowUp}');
    await vi.waitFor(() => expect(input.value).toBe('280'));
    const left = button(i18n.t('labelMenu.turns.LEFT'));
    if (left === null) throw new Error('sin botón de izquierda');
    await userEvent.click(left);
    await vi.waitFor(() => expect(dialog()?.textContent).toContain('LAN123 ri280'));

    await userEvent.click(input);
    await userEvent.keyboard('{Enter}');
    await vi.waitFor(() => expect(lines).toEqual(['LAN123 ri280']));
    expect(closed.count).toBe(1);
  });

  it('una línea que no sale queda abierta con el motivo, y Escape cierra', async () => {
    const { closed } = mount({
      initialTab: 'SPEED',
      onSubmit: () => ({ ok: false, errors: [{ token: 'v', problem: 'MISSING_VALUE', command: 'SPEED' }], noTarget: false }),
    });
    await vi.waitFor(() => expect(document.activeElement).toBeInstanceOf(HTMLInputElement));
    await userEvent.keyboard('{Enter}');
    await vi.waitFor(() => expect(host?.querySelector('[role="alert"]')?.textContent).toContain(i18n.t('comms.commands.SPEED')));
    expect(closed.count).toBe(0);
    await userEvent.keyboard('{Escape}');
    expect(closed.count).toBe(1);
  });

  it('un fix de la ruta sale con un clic', async () => {
    const { lines } = mount({ initialTab: 'ROUTE' });
    const bravo = await vi.waitFor(() => {
      const b = button('BRAVO');
      if (b === null) throw new Error('sin BRAVO');
      return b;
    });
    await userEvent.click(bravo);
    await vi.waitFor(() => expect(lines).toEqual(['LAN123 d BRAVO']));
  });

  it('junto a un campo en la esquina, el menú queda dentro del scope', async () => {
    mount({ anchor: { x: 610, y: 385, w: 24, h: 15 } });
    await vi.waitFor(() => {
      expect(dialog()).not.toBeNull();
      expect(dialog()?.style.visibility).not.toBe('hidden');
    });
    const box = dialog()?.getBoundingClientRect();
    const bounds = host?.getBoundingClientRect();
    if (box === undefined || bounds === undefined) throw new Error('sin cajas');
    expect(box.left).toBeGreaterThanOrEqual(bounds.left);
    expect(box.top).toBeGreaterThanOrEqual(bounds.top);
    expect(box.right).toBeLessThanOrEqual(bounds.right + 0.5);
    expect(box.bottom).toBeLessThanOrEqual(bounds.bottom + 0.5);
  });
});

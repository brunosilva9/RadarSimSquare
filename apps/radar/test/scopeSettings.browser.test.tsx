/**
 * Tema y ajustes de la presentación en Firefox (N-18, `npm run test:browser -w
 * @atcsims-radar/app`): el tema elegido queda en la raíz del documento —de donde el scope relee sus
 * tokens—, cada tema guarda sus propios ajustes y «Valores de fábrica» devuelve solo el tema activo.
 *
 * Se monta el panel con el mismo `useScopeSettings` que usa la posición, sin el scope: lo que se
 * comprueba es la elección y su guardado, no el dibujo (eso está en `packages/scope`).
 */

import { userEvent } from 'vitest/browser';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ScopeSettings } from '../src/components/ScopeSettings.js';
import { i18n } from '../src/i18n/index.js';
import { useScopeSettings } from '../src/lib/scopeSettings.js';

let root: Root | null = null;
let host: HTMLDivElement | null = null;

/** El panel con el estado real del puesto: el mismo que arma la posición. */
function Harness() {
  const scope = useScopeSettings();
  return (
    <ScopeSettings
      theme={scope.theme}
      options={scope.options}
      presentation={scope.presentation}
      onTheme={scope.setTheme}
      onOptions={scope.setOptions}
      onPresentation={scope.setPresentation}
      onReset={scope.reset}
    />
  );
}

function mount(): void {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  root.render(<Harness />);
}

beforeEach(() => {
  localStorage.removeItem('radar.scope.theme');
  localStorage.removeItem('radar.scope.dark');
  localStorage.removeItem('radar.scope.light');
});

afterEach(async () => {
  root?.unmount();
  host?.remove();
  root = null;
  host = null;
  Reflect.deleteProperty(document.documentElement.dataset, 'scopeTheme');
  await i18n.changeLanguage('es');
});

/** El deslizante de un ajuste, por el texto de su etiqueta. */
function slider(label: string): HTMLInputElement {
  const found = [...(host?.querySelectorAll('input[type="range"]') ?? [])].find((input) => {
    const id = input.getAttribute('id');
    return id !== null && host?.querySelector(`label[for="${id}"]`)?.textContent === label;
  });
  if (found === undefined) throw new Error(`Sin deslizante para «${label}».`);
  return found as HTMLInputElement;
}

const radio = (label: string) =>
  [...(host?.querySelectorAll('input[type="radio"]') ?? [])].find((input) => input.closest('label')?.textContent?.trim() === label) as
    | HTMLInputElement
    | undefined;

const button = (label: string) => [...(host?.querySelectorAll('button') ?? [])].find((b) => b.textContent === label) as HTMLButtonElement;

/** Mueve un deslizante con el teclado, como lo movería quien lo usa: un paso por tecla. */
async function step(input: HTMLInputElement, times: number): Promise<void> {
  input.focus();
  await userEvent.keyboard('{ArrowRight}'.repeat(times));
}

const textSize = () => i18n.t('display.labelFontPx');
const stored = (theme: 'dark' | 'light') => JSON.parse(localStorage.getItem(`radar.scope.${theme}`) ?? '{}') as {
  presentation?: { labelFontPx?: number };
};

describe('tema del scope', () => {
  it('arranca en oscuro y lo deja en la raíz del documento', async () => {
    mount();
    await vi.waitFor(() => expect(radio(i18n.t('display.themes.dark'))?.checked).toBe(true));
    expect(document.documentElement.dataset.scopeTheme).toBe('dark');
  });

  it('elegir el claro lo aplica a la raíz y lo guarda', async () => {
    mount();
    await vi.waitFor(() => expect(radio(i18n.t('display.themes.light'))).toBeDefined());
    await userEvent.click(radio(i18n.t('display.themes.light')) as HTMLInputElement);
    await vi.waitFor(() => expect(document.documentElement.dataset.scopeTheme).toBe('light'));
    expect(localStorage.getItem('radar.scope.theme')).toBe('light');
  });
});

describe('ajustes por tema', () => {
  it('lo elegido en un tema no viaja al otro, y vuelve al volver a él', async () => {
    mount();
    await vi.waitFor(() => expect(slider(textSize()).value).toBe('13'));

    // En oscuro, el texto más grande: tres pasos de 2 px.
    await step(slider(textSize()), 3);
    await vi.waitFor(() => expect(slider(textSize()).value).toBe('19'));
    await vi.waitFor(() => expect(stored('dark').presentation?.labelFontPx).toBe(19));

    await userEvent.click(radio(i18n.t('display.themes.light')) as HTMLInputElement);
    // El claro no heredó nada: empieza en los suyos.
    await vi.waitFor(() => expect(slider(textSize()).value).toBe('13'));

    await userEvent.click(radio(i18n.t('display.themes.dark')) as HTMLInputElement);
    await vi.waitFor(() => expect(slider(textSize()).value).toBe('19'));
  });

  it('«Valores de fábrica» devuelve el tema activo y deja el otro como estaba', async () => {
    mount();
    await vi.waitFor(() => expect(slider(textSize()).value).toBe('13'));
    await step(slider(textSize()), 3);
    await vi.waitFor(() => expect(stored('dark').presentation?.labelFontPx).toBe(19));

    await userEvent.click(radio(i18n.t('display.themes.light')) as HTMLInputElement);
    await vi.waitFor(() => expect(slider(textSize()).value).toBe('13'));
    await step(slider(textSize()), 2);
    await vi.waitFor(() => expect(slider(textSize()).value).toBe('17'));

    await userEvent.click(button(i18n.t('display.reset')));
    await vi.waitFor(() => expect(slider(textSize()).value).toBe('13'));
    // El oscuro conserva lo suyo.
    expect(stored('dark').presentation?.labelFontPx).toBe(19);
  });

  it('cada deslizante tiene su etiqueta, su valor en cifras y toma el foco', async () => {
    mount();
    await vi.waitFor(() => expect(slider(textSize())).toBeDefined());
    for (const key of ['mapBrightness', 'contrast', 'strokeWidth', 'labelFontPx'] as const) {
      const input = slider(i18n.t(`display.${key}`));
      expect(input.labels?.length, key).toBe(1);
      const described = input.getAttribute('aria-describedby');
      expect(host?.querySelector(`#${described}`)?.textContent?.trim(), key).not.toBe('');
      input.focus();
      expect(document.activeElement, key).toBe(input);
    }
  });
});

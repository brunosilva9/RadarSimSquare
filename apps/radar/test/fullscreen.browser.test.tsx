/**
 * Pantalla completa de la posición radar en Firefox (N-15, `npm run test:browser -w
 * @atcsims-radar/app`): al montarse, la posición la pide si la preferencia lo dice y el navegador
 * todavía tiene el gesto que comenzó el ejercicio; el botón de la barra entra y sale y deja
 * guardada la elección; y mientras dura, la advertencia de finalidad formativa va dentro de la
 * posición, porque la cabecera de la aplicación queda fuera de la pantalla (RNF-15).
 *
 * El navegador no concede la pantalla completa de verdad en una prueba, así que la API está
 * sustituida: lo que se comprueba es qué pide la posición y con qué elemento.
 */

import { userEvent } from 'vitest/browser';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ExerciseSetup } from '../src/components/ExerciseSetup.js';
import { RadarPosition } from '../src/components/RadarPosition.js';
import { i18n } from '../src/i18n/index.js';
import { storedFullScreen, storeFullScreen } from '../src/lib/fullscreen.js';
import { buildWorld } from '../src/world/build.js';
import { exerciseBase } from './fixtures.js';

const nav = exerciseBase();
const world = buildWorld(nav).world;
if (world === null) throw new Error('sin mundo');

let root: Root | null = null;
let host: HTMLDivElement | null = null;

/** La API del navegador sustituida: quién pidió entrar, cuántas veces se salió y el elemento vigente. */
interface FakeFullScreen {
  readonly requests: Element[];
  readonly exits: { count: number };
  /** Si el navegador informa un gesto del usuario vigente. */
  activation(active: boolean): void;
}

function fakeFullScreen(): FakeFullScreen {
  const requests: Element[] = [];
  const exits = { count: 0 };
  let current: Element | null = null;
  let active = true;
  const define = (name: string, get: () => unknown) => Object.defineProperty(document, name, { configurable: true, get });
  define('fullscreenEnabled', () => true);
  define('fullscreenElement', () => current);
  Object.defineProperty(navigator, 'userActivation', {
    configurable: true,
    get: () => ({ isActive: active, hasBeenActive: true }),
  });
  vi.spyOn(Element.prototype, 'requestFullscreen').mockImplementation(function (this: Element) {
    requests.push(this);
    current = this;
    document.dispatchEvent(new Event('fullscreenchange'));
    return Promise.resolve();
  });
  vi.spyOn(document, 'exitFullscreen').mockImplementation(() => {
    exits.count += 1;
    current = null;
    document.dispatchEvent(new Event('fullscreenchange'));
    return Promise.resolve();
  });
  return {
    requests,
    exits,
    activation: (value) => {
      active = value;
    },
  };
}

afterEach(async () => {
  root?.unmount();
  host?.remove();
  root = null;
  host = null;
  vi.restoreAllMocks();
  Reflect.deleteProperty(document, 'fullscreenEnabled');
  Reflect.deleteProperty(document, 'fullscreenElement');
  Reflect.deleteProperty(navigator, 'userActivation');
  storeFullScreen(true);
  await i18n.changeLanguage('es');
});

/** Monta la posición sin radio: basta la barra, que es donde está el botón. */
function mount(): void {
  host = document.createElement('div');
  host.style.cssText = 'width: 900px; height: 600px;';
  document.body.append(host);
  root = createRoot(host);
  root.render(
    // Los avisos de la posición enlazan «Datos»: el enlace necesita un router.
    <MemoryRouter>
      <RadarPosition
        world={world!}
        frame={null}
        selected={null}
        onSelect={() => undefined}
        radio={null}
        notices={[]}
        toolbarStart={null}
        toolbarEnd={null}
      />
    </MemoryRouter>,
  );
}

/** La preparación del ejercicio, con la casilla de la pantalla completa junto a «Comenzar». */
function mountSetup(): void {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  root.render(<ExerciseSetup nav={nav} world={world!} previous={null} bank={{ status: 'NONE' }} onStart={() => undefined} />);
}

const position = () => host?.querySelector('[role="toolbar"]')?.parentElement ?? null;
const button = (label: string) => [...(host?.querySelectorAll('button') ?? [])].find((b) => b.textContent === label) ?? null;
const notice = () => [...(host?.querySelectorAll('[role="note"]') ?? [])].map((n) => n.textContent);

describe('pantalla completa de la posición', () => {
  it('la pide al montarse con la preferencia encendida y muestra la advertencia dentro', async () => {
    const api = fakeFullScreen();
    storeFullScreen(true);
    mount();

    await vi.waitFor(() => {
      if (api.requests.length === 0) throw new Error('no la pidió');
    });
    expect(api.requests[0]).toBe(position());
    await vi.waitFor(() => {
      if (button(i18n.t('individual.fullScreenExit')) === null) throw new Error('sin el botón de salir');
    });
    expect(notice()).toContain(i18n.t('notice.training'));
  });

  it('no la pide sin la preferencia, y el botón de la barra entra y sale', async () => {
    const api = fakeFullScreen();
    storeFullScreen(false);
    mount();

    const enter = await vi.waitFor(() => {
      const found = button(i18n.t('individual.fullScreen'));
      if (found === null) throw new Error('sin el botón de entrar');
      return found;
    });
    expect(api.requests).toHaveLength(0);
    // Fuera de la pantalla completa, la advertencia la lleva la cabecera de la aplicación.
    expect(notice()).toHaveLength(0);

    await userEvent.click(enter);
    expect(api.requests[0]).toBe(position());
    expect(storedFullScreen()).toBe(true);

    const exit = await vi.waitFor(() => {
      const found = button(i18n.t('individual.fullScreenExit'));
      if (found === null) throw new Error('sin el botón de salir');
      return found;
    });
    await userEvent.click(exit);
    expect(api.exits.count).toBe(1);
    expect(storedFullScreen()).toBe(false);
  });

  it('no la pide si el navegador ya no tiene el gesto del usuario', async () => {
    const api = fakeFullScreen();
    api.activation(false);
    storeFullScreen(true);
    mount();

    await vi.waitFor(() => {
      if (button(i18n.t('individual.fullScreen')) === null) throw new Error('sin el botón de entrar');
    });
    expect(api.requests).toHaveLength(0);
  });

  it('la preparación del ejercicio guarda la elección para el próximo', async () => {
    fakeFullScreen();
    storeFullScreen(true);
    mountSetup();

    const check = await vi.waitFor(() => {
      const input = host?.querySelector<HTMLInputElement>('input[type="checkbox"]');
      if (input === null || input === undefined) throw new Error('sin la casilla');
      return input;
    });
    expect(check.checked).toBe(true);

    await userEvent.click(check);
    expect(storedFullScreen()).toBe(false);
  });
});

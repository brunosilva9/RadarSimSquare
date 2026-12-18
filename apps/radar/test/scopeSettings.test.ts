/**
 * Guardado del tema y los ajustes del scope, por tema (N-18).
 *
 * Son del puesto: viven en `localStorage` con el prefijo `radar.`, no en la sesión. Lo que vuelve de
 * ahí puede ser de otra versión, estar a medias o manipulado, así que se sanea al leerlo; y donde no
 * hay `localStorage` (navegación privada estricta) la posición tiene que abrir igual, con los
 * valores de fábrica.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { DEFAULT_SCOPE_OPTIONS, DEFAULT_SCOPE_PRESENTATION } from '@atcsims-radar/scope';

import {
  applyScopeTheme,
  DEFAULT_SCOPE_SETTINGS,
  storedScopeSettings,
  storedScopeTheme,
  storeScopeSettings,
  storeScopeTheme,
} from '../src/lib/scopeSettings.js';

/** `localStorage` de mentira, con lo justo que usa el módulo. */
function fakeStorage(): Map<string, string> {
  const data = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    removeItem: (key: string) => void data.delete(key),
  });
  return data;
}

beforeEach(() => {
  fakeStorage();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('tema guardado', () => {
  it('sin nada guardado, el de fábrica es el oscuro', () => {
    expect(storedScopeTheme()).toBe('dark');
  });

  it('lo guardado vuelve, y un valor inventado no', () => {
    storeScopeTheme('light');
    expect(storedScopeTheme()).toBe('light');
    localStorage.setItem('radar.scope.theme', 'proyector');
    expect(storedScopeTheme()).toBe('dark');
  });
});

describe('ajustes guardados por tema', () => {
  it('cada tema guarda los suyos y no pisa al otro', () => {
    storeScopeSettings('light', {
      options: { ...DEFAULT_SCOPE_OPTIONS, historyLength: 2 },
      presentation: { ...DEFAULT_SCOPE_PRESENTATION, labelFontPx: 19, strokeWidth: 2 },
    });
    const light = storedScopeSettings('light');
    expect(light.options.historyLength).toBe(2);
    expect(light.presentation.labelFontPx).toBe(19);
    expect(light.presentation.strokeWidth).toBe(2);
    // El oscuro sigue en los de fábrica: no se tocó.
    expect(storedScopeSettings('dark')).toEqual(DEFAULT_SCOPE_SETTINGS);
  });

  it('las claves son del radar y llevan el tema en el nombre', () => {
    storeScopeSettings('dark', DEFAULT_SCOPE_SETTINGS);
    storeScopeTheme('dark');
    expect(localStorage.getItem('radar.scope.dark')).not.toBeNull();
    expect(localStorage.getItem('radar.scope.light')).toBeNull();
  });

  it('un valor manipulado o de otra versión se sanea al leerlo', () => {
    localStorage.setItem('radar.scope.light', JSON.stringify({ presentation: { labelFontPx: 99, contrast: 'mucho' }, options: 5 }));
    const { options, presentation } = storedScopeSettings('light');
    expect(presentation.labelFontPx).toBe(19);
    expect(presentation.contrast).toBe(DEFAULT_SCOPE_PRESENTATION.contrast);
    expect(options).toEqual(DEFAULT_SCOPE_OPTIONS);
  });

  it('lo que no es JSON no rompe la posición', () => {
    localStorage.setItem('radar.scope.dark', '{roto');
    expect(storedScopeSettings('dark')).toEqual(DEFAULT_SCOPE_SETTINGS);
  });
});

describe('sin localStorage', () => {
  it('la posición abre con los valores de fábrica y guardar no falla', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('sin almacenamiento');
      },
      setItem: () => {
        throw new Error('sin almacenamiento');
      },
    });
    expect(storedScopeTheme()).toBe('dark');
    expect(storedScopeSettings('light')).toEqual(DEFAULT_SCOPE_SETTINGS);
    expect(() => storeScopeTheme('light')).not.toThrow();
    expect(() => storeScopeSettings('light', DEFAULT_SCOPE_SETTINGS)).not.toThrow();
  });

  it('aplicar el tema fuera de un navegador no falla', () => {
    expect(() => applyScopeTheme('light')).not.toThrow();
  });
});

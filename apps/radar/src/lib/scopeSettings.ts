/**
 * Tema y ajustes de la presentación radar, guardados por puesto (N-18).
 *
 * El tema del scope se elige aparte del de la aplicación: lo decide la sala —un proyector en un
 * ambiente iluminado necesita el claro— y no el sistema operativo. Se aplica con
 * `data-scope-theme` en la raíz, de donde el scope relee sus tokens al cambiarlo, sin recrear la
 * sesión ni perder el ejercicio en curso.
 *
 * Cada tema guarda sus propios ajustes: quien proyecta en claro no quiere los trazos finos que
 * usaba en la penumbra. Son del puesto, no del ejercicio: no viajan a la sesión multipuesto ni
 * cambian lo que calcula el motor. Lo guardado se sanea al leerlo (`parseScopeOptions`,
 * `parseScopePresentation`): una clave de otra versión o manipulada no rompe la posición.
 */

import { useCallback, useEffect, useState } from 'react';

import {
  DEFAULT_SCOPE_OPTIONS,
  DEFAULT_SCOPE_PRESENTATION,
  parseScopeOptions,
  parseScopePresentation,
  parseScopeTheme,
  type ScopeOptions,
  type ScopePresentation,
  type ScopeTheme,
} from '@atcsims-radar/scope';

import { localKey } from './localKeys.js';

const THEME_KEY = localKey('scope.theme');
const settingsKey = (theme: ScopeTheme) => localKey(`scope.${theme}`);

export interface ScopeSettings {
  readonly options: ScopeOptions;
  readonly presentation: ScopePresentation;
}

export const DEFAULT_SCOPE_SETTINGS: ScopeSettings = {
  options: DEFAULT_SCOPE_OPTIONS,
  presentation: DEFAULT_SCOPE_PRESENTATION,
};

/** El tema guardado; sin nada guardado, el de fábrica (oscuro). */
export function storedScopeTheme(): ScopeTheme {
  try {
    return parseScopeTheme(localStorage.getItem(THEME_KEY));
  } catch {
    // Sin localStorage (navegación privada estricta): el tema de fábrica.
    return parseScopeTheme(null);
  }
}

export function storeScopeTheme(theme: ScopeTheme): void {
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // La elección vale para esta sesión aunque no se pueda guardar.
  }
}

export function storedScopeSettings(theme: ScopeTheme): ScopeSettings {
  let raw: unknown = null;
  try {
    const text = localStorage.getItem(settingsKey(theme));
    raw = text === null ? null : JSON.parse(text);
  } catch {
    // Sin localStorage, o con un valor que no es JSON: los de fábrica.
    raw = null;
  }
  const stored = typeof raw === 'object' && raw !== null ? (raw as { options?: unknown; presentation?: unknown }) : {};
  return { options: parseScopeOptions(stored.options), presentation: parseScopePresentation(stored.presentation) };
}

export function storeScopeSettings(theme: ScopeTheme, settings: ScopeSettings): void {
  try {
    localStorage.setItem(settingsKey(theme), JSON.stringify(settings));
  } catch {
    // Lo elegido vale para esta sesión aunque no se pueda guardar.
  }
}

/** El tema en la raíz del documento, de donde el CSS y el scope toman los tokens `--scope-*`. */
export function applyScopeTheme(theme: ScopeTheme): void {
  if (typeof document !== 'undefined') document.documentElement.dataset.scopeTheme = theme;
}

export interface ScopeSettingsState extends ScopeSettings {
  readonly theme: ScopeTheme;
  /** Cambia de tema y trae los ajustes guardados de ese tema. */
  readonly setTheme: (theme: ScopeTheme) => void;
  readonly setOptions: (options: ScopeOptions) => void;
  readonly setPresentation: (presentation: ScopePresentation) => void;
  /** Valores de fábrica del tema activo; el otro queda como estaba. */
  readonly reset: () => void;
}

/**
 * El tema y los ajustes de esta posición. El tema se aplica a la raíz en el mismo momento en que se
 * elige, no en un efecto: el scope lee los tokens cuando se entera del cambio, y para entonces el
 * CSS ya tiene que ser el del tema nuevo.
 */
export function useScopeSettings(): ScopeSettingsState {
  const [state, setState] = useState<ScopeSettings & { readonly theme: ScopeTheme }>(() => {
    const theme = storedScopeTheme();
    applyScopeTheme(theme);
    return { theme, ...storedScopeSettings(theme) };
  });

  useEffect(() => {
    storeScopeSettings(state.theme, { options: state.options, presentation: state.presentation });
  }, [state]);

  const setTheme = useCallback((theme: ScopeTheme) => {
    storeScopeTheme(theme);
    applyScopeTheme(theme);
    setState({ theme, ...storedScopeSettings(theme) });
  }, []);

  const setOptions = useCallback((options: ScopeOptions) => setState((s) => ({ ...s, options })), []);
  const setPresentation = useCallback((presentation: ScopePresentation) => setState((s) => ({ ...s, presentation })), []);
  const reset = useCallback(() => setState((s) => ({ theme: s.theme, ...DEFAULT_SCOPE_SETTINGS })), []);

  return { ...state, setTheme, setOptions, setPresentation, reset };
}

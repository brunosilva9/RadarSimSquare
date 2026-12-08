/**
 * Idioma de la interfaz: español por defecto e inglés opcional (REQUISITOS.md RNF-13).
 *
 * Ningún texto visible se escribe en un componente: todos salen de `es.ts` y `en.ts`. Los recursos
 * van en el bundle y la inicialización es síncrona, así que la primera pantalla ya sale traducida
 * y no hace falta un `Suspense` alrededor de la aplicación.
 */

import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';

import { localKey } from '../lib/localKeys.js';
import { en } from './en.js';
import { es } from './es.js';

export const LANGUAGES = ['es', 'en'] as const;
export type Language = (typeof LANGUAGES)[number];

const STORAGE_KEY = localKey('language');

function storedLanguage(): Language {
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    return LANGUAGES.find((l) => l === value) ?? 'es';
  } catch {
    // Sin localStorage (navegación privada estricta): se queda el idioma por defecto.
    return 'es';
  }
}

declare module 'i18next' {
  interface CustomTypeOptions {
    defaultNS: 'translation';
    resources: { translation: typeof es };
  }
}

function applyToDocument(language: string): void {
  // Las pruebas corren en Node, sin documento.
  if (typeof document === 'undefined') return;
  document.documentElement.lang = language;
  document.title = i18n.t('app.documentTitle');
}

void i18n.use(initReactI18next).init({
  resources: { es: { translation: es }, en: { translation: en } },
  lng: storedLanguage(),
  fallbackLng: 'es',
  initAsync: false,
  // React ya escapa lo que dibuja.
  interpolation: { escapeValue: false },
});

applyToDocument(i18n.language);
i18n.on('languageChanged', (language) => {
  applyToDocument(language);
  try {
    localStorage.setItem(STORAGE_KEY, language);
  } catch {
    // Si no se puede guardar, el idioma vale solo para esta visita.
  }
});

export { i18n };

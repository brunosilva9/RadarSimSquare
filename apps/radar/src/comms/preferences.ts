/**
 * Preferencias de comunicaciones del usuario (REQUISITOS.md §19.1: idioma por ejercicio y por
 * usuario). En el modo individual el ejercicio usa la del usuario.
 */

import { DEFAULT_LANGUAGE, LANGUAGES, type Language } from '@atcsims-radar/comms';

import { localKey } from '../lib/localKeys.js';

const LANGUAGE_KEY = localKey('comms.language');
const VOICE_KEY = localKey('comms.voice');

export function storedPhraseology(): Language {
  try {
    const value = localStorage.getItem(LANGUAGE_KEY);
    return LANGUAGES.find((l) => l === value) ?? DEFAULT_LANGUAGE;
  } catch {
    // Sin localStorage (navegación privada estricta): el valor por defecto.
    return DEFAULT_LANGUAGE;
  }
}

export function storePhraseology(language: Language): void {
  try {
    localStorage.setItem(LANGUAGE_KEY, language);
  } catch {
    // La preferencia vale para esta sesión aunque no se pueda guardar.
  }
}

export function storedVoice(): boolean {
  try {
    return localStorage.getItem(VOICE_KEY) !== 'off';
  } catch {
    return true;
  }
}

export function storeVoice(on: boolean): void {
  try {
    localStorage.setItem(VOICE_KEY, on ? 'on' : 'off');
  } catch {
    // Igual que arriba.
  }
}

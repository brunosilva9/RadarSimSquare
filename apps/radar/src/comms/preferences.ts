/**
 * Idioma y voz de las comunicaciones del puesto.
 *
 * La fraseología y la voz de los pilotos siguen siempre el idioma de la interfaz (D-10): no hay un
 * idioma aparte por ejercicio ni por usuario, así que el controlador oye y lee la radio en el mismo
 * idioma que el resto del HUD, y cambiarlo con el selector de idioma cambia también la radio.
 */

import { DEFAULT_LANGUAGE, LANGUAGES, type Language } from '@atcsims-radar/comms';

import { localKey } from '../lib/localKeys.js';

const VOICE_KEY = localKey('comms.voice');

/** El idioma de la radio a partir del de la interfaz (`i18n.resolvedLanguage`). */
export function radioLanguage(uiLanguage: string | undefined): Language {
  return LANGUAGES.find((l) => l === uiLanguage) ?? DEFAULT_LANGUAGE;
}

export function storedVoice(): boolean {
  try {
    return localStorage.getItem(VOICE_KEY) !== 'off';
  } catch {
    // Sin localStorage (navegación privada estricta): la voz queda encendida.
    return true;
  }
}

export function storeVoice(on: boolean): void {
  try {
    localStorage.setItem(VOICE_KEY, on ? 'on' : 'off');
  } catch {
    // La preferencia vale para esta sesión aunque no se pueda guardar.
  }
}

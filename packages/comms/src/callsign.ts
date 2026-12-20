/**
 * Indicativo dicho como en radio (REQUISITOS.md §19.1, PLAN.md §4.8).
 *
 * Con el designador radiotelefónico del operador (`operators.telephony`, Doc 8585) se dice el
 * designador y el número cifra por cifra: «LAN345» es «Lan tres cuatro cinco». Sin designador no
 * se inventa uno: se deletrea el código, «Lima Alfa November tres cuatro cinco».
 *
 * La voz sintética lee lo que recibe, y una palabra en mayúsculas la lee como sigla: «LAN CHILE»
 * le sale «ele-a-ene, chile». Por eso la mayúscula del designador es un dato con significado, y el
 * criterio es el mismo de `sayFix` con los puntos de cinco letras (decisión del usuario del
 * 2026-12-20):
 *
 * - Designador en MAYÚSCULAS: es una sigla y la voz lo deletrea, que es lo que se dice en radio
 *   («KLM»).
 * - Designador con mayúscula inicial: es una palabra y la voz la dice entera («Lan Chile»).
 *
 * Eso se cumple escribiéndolo así en `operators.telephony`, y el ATC lo dejó corregido en la base
 * el 2026-12-20: «Lan Chile», «Sky», «Tam», «Dap», «Fach», «Lan-ex», «Rock-Smart», «Ejército», y
 * KLM como única sigla. Aquí no hay tabla de pronunciación: pisaría lo que él escribió, y una
 * pronunciación que suene mal se arregla en `/admin` de ATCsimS.
 */

import type { Language } from './language.js';
import { spell } from './radio.js';

/** Indicativo escrito y dicho. */
export interface Callsign {
  readonly text: string;
  readonly speech: string;
  /** Si se dijo con el designador del operador o deletreado. */
  readonly telephony: boolean;
}

/** Designador radiotelefónico de un prefijo OACI, o null si la base no lo tiene. */
export type TelephonyLookup = (icaoPrefix: string) => string | null;

/** Vuelo de una aerolínea: tres letras del operador y el número, que puede terminar en letras. */
const AIRLINE = /^([A-Z]{3})(\d[A-Z0-9]*)$/;

export function sayCallsign(callsign: string, telephonyOf: TelephonyLookup, language: Language): Callsign {
  const text = callsign.trim().toUpperCase();
  const airline = AIRLINE.exec(text);
  const designator = airline === null ? null : telephonyOf(airline[1] as string);
  if (airline !== null && designator !== null && designator.trim() !== '') {
    // El designador va tal como está en la base: la mayúscula es el dato, no un formato que
    // corregir aquí. Una tabla de pronunciación propia pisaría lo que el ATC escribió.
    return { text, speech: `${designator.trim()} ${spell(airline[2] as string, language)}`, telephony: true };
  }
  return { text, speech: spell(text, language), telephony: false };
}

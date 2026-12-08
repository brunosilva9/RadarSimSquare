/**
 * Indicativo dicho como en radio (REQUISITOS.md §19.1, PLAN.md §4.8).
 *
 * Con el designador radiotelefónico del operador (`operators.telephony`, Doc 8585) se dice el
 * designador y el número cifra por cifra: «LAN345» es «LAN tres cuatro cinco». Sin designador no
 * se inventa uno: se deletrea el código, «Lima Alfa November tres cuatro cinco».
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
    return { text, speech: `${designator.trim()} ${spell(airline[2] as string, language)}`, telephony: true };
  }
  return { text, speech: spell(text, language), telephony: false };
}

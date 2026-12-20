/**
 * Indicativo dicho como en radio (REQUISITOS.md §19.1, PLAN.md §4.8).
 *
 * Con el designador radiotelefónico del operador (`operators.telephony`, Doc 8585) se dice el
 * designador y el número cifra por cifra: «LAN345» es «Lan tres cuatro cinco». Sin designador no
 * se inventa uno: se deletrea el código, «Lima Alfa November tres cuatro cinco».
 *
 * La voz sintética lee lo que recibe, y una palabra en mayúsculas la lee como sigla: «LAN CHILE»
 * le sale «ele-a-ene, chile». Por eso la mayúscula marca la sigla, igual que en `sayFix` con los
 * puntos de cinco letras (decisión del usuario del 2026-12-20):
 *
 * - Designador en MAYÚSCULAS: es una sigla y se deletrea, que es lo que se dice en radio («KLM»).
 * - Designador con mayúscula inicial: es una palabra y se dice entera («Lan Chile»).
 *
 * La base escribe casi todos los designadores con su forma natural («American», «Air Canada»),
 * pero unos pocos quedaron en mayúsculas siendo palabra. Mientras el ATC no corrija esas filas en
 * `/admin` de ATCsimS, `SPOKEN_DESIGNATORS` dice cómo se pronuncian aquí. **No cambia el texto
 * escrito**: el registro y la etiqueta siguen mostrando lo que dice la base.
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

/**
 * Designadores que la base tiene en mayúsculas pero son palabra, con la forma en que se dicen.
 * La clave es el designador de la base en mayúsculas; el valor, lo que se le entrega a la voz.
 * Cada línea es también una corrección pendiente de la base: si allá se escribe «Lan Chile», la
 * línea sobra. Lo que sí es sigla —KLM— no está aquí, justamente para que se siga deletreando.
 */
export const SPOKEN_DESIGNATORS: Readonly<Record<string, string>> = {
  'LAN CHILE': 'Lan Chile',
  'LAN CARGO': 'Lan Cargo',
  'LAN PERÚ': 'Lan Perú',
  LANEX: 'Lanex',
  SKY: 'Sky',
  TAM: 'Tam',
  DAP: 'Dap',
  FACH: 'Fach',
  EJERCITO: 'Ejército',
  'EJERCITO C': 'Ejército',
  'ROCK-SMART': 'Rock Smart',
};

/** Cómo se le entrega el designador a la voz. El texto escrito no pasa por aquí. */
export function spokenDesignator(designator: string): string {
  const clean = designator.trim();
  return SPOKEN_DESIGNATORS[clean.toUpperCase()] ?? clean;
}

export function sayCallsign(callsign: string, telephonyOf: TelephonyLookup, language: Language): Callsign {
  const text = callsign.trim().toUpperCase();
  const airline = AIRLINE.exec(text);
  const designator = airline === null ? null : telephonyOf(airline[1] as string);
  if (airline !== null && designator !== null && designator.trim() !== '') {
    return { text, speech: `${spokenDesignator(designator)} ${spell(airline[2] as string, language)}`, telephony: true };
  }
  return { text, speech: spell(text, language), telephony: false };
}

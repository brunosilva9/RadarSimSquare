/**
 * Números y letras dichos como en radio (REQUISITOS.md §19.1, OACI Doc 9432).
 *
 * Cada valor se dice cifra por cifra, salvo las altitudes, que van en miles y cientos. En inglés
 * se usa la pronunciación de la OACI escrita como se dice («tree», «fife», «niner»), porque la
 * voz sintética lee lo que recibe.
 */

import type { Language } from './language.js';

const DIGITS: Readonly<Record<Language, readonly string[]>> = {
  es: ['cero', 'uno', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve'],
  en: ['zero', 'one', 'two', 'tree', 'four', 'fife', 'six', 'seven', 'eight', 'niner'],
};

/** Alfabeto de deletreo de la OACI: es el mismo en los dos idiomas. */
const PHONETIC: Readonly<Record<string, string>> = {
  A: 'Alfa',
  B: 'Bravo',
  C: 'Charlie',
  D: 'Delta',
  E: 'Echo',
  F: 'Foxtrot',
  G: 'Golf',
  H: 'Hotel',
  I: 'India',
  J: 'Juliett',
  K: 'Kilo',
  L: 'Lima',
  M: 'Mike',
  N: 'November',
  O: 'Oscar',
  P: 'Papa',
  Q: 'Quebec',
  R: 'Romeo',
  S: 'Sierra',
  T: 'Tango',
  U: 'Uniform',
  V: 'Victor',
  W: 'Whiskey',
  X: 'X-ray',
  Y: 'Yankee',
  Z: 'Zulu',
};

const DECIMAL: Readonly<Record<Language, string>> = { es: 'decimal', en: 'decimal' };
const THOUSAND: Readonly<Record<Language, string>> = { es: 'mil', en: 'thousand' };

/** Cientos en español, de 100 a 900: «quinientos», no «cinco cientos». */
const HUNDREDS_ES = ['', 'cien', 'doscientos', 'trescientos', 'cuatrocientos', 'quinientos', 'seiscientos', 'setecientos', 'ochocientos', 'novecientos'];

/**
 * Cifra por cifra y letra por letra: «4123» es «cuatro uno dos tres»; «A1» es «Alfa uno». Otros
 * caracteres se saltan.
 */
export function spell(value: string, language: Language): string {
  const words: string[] = [];
  for (const ch of value.toUpperCase()) {
    if (ch >= '0' && ch <= '9') words.push(DIGITS[language][ch.charCodeAt(0) - 48] as string);
    else if (PHONETIC[ch] !== undefined) words.push(PHONETIC[ch]);
  }
  return words.join(' ');
}

/** Rumbo con tres cifras, y el norte como 360: «rumbo cero nueve cero», «rumbo tres seis cero». */
export function headingText(headingDeg: number): string {
  const rounded = Math.round(headingDeg) % 360;
  return String(rounded === 0 ? 360 : rounded).padStart(3, '0');
}

/** Nivel de vuelo con tres cifras: 9000 ft es «090». */
export function flightLevelText(altitudeFt: number): string {
  return String(Math.round(altitudeFt / 100)).padStart(3, '0');
}

/**
 * Altitud en miles y cientos, con los miles cifra por cifra como pide la OACI: 4500 es «cuatro
 * mil quinientos» / «four thousand five hundred», y 11000 es «uno uno mil» / «one one thousand».
 * Una altitud que no es múltiplo de 100 se dice cifra por cifra.
 */
export function sayAltitude(altitudeFt: number, language: Language): string {
  const ft = Math.round(altitudeFt);
  if (ft <= 0 || ft % 100 !== 0) return spell(String(Math.max(ft, 0)), language);
  const thousands = Math.floor(ft / 1000);
  const hundreds = (ft % 1000) / 100;
  const words: string[] = [];
  if (thousands > 0) words.push(spell(String(thousands), language), THOUSAND[language]);
  if (hundreds > 0) {
    words.push(language === 'es' ? (HUNDREDS_ES[hundreds] as string) : `${spell(String(hundreds), language)} hundred`);
  }
  return words.join(' ');
}

/**
 * Frecuencia en MHz con los ceros finales quitados pero al menos una cifra decimal: 118100 kHz es
 * «118.1», 121500 kHz es «121.5» y 118000 kHz es «118.0».
 */
export function frequencyText(frequencyKhz: number): string {
  const mhz = Math.floor(frequencyKhz / 1000);
  const decimals = String(frequencyKhz % 1000).padStart(3, '0').replace(/0+$/, '');
  return `${mhz}.${decimals === '' ? '0' : decimals}`;
}

/** «uno uno ocho decimal uno» / «one one eight decimal one». */
export function sayFrequency(frequencyKhz: number, language: Language): string {
  const [whole, decimals] = frequencyText(frequencyKhz).split('.') as [string, string];
  return `${spell(whole, language)} ${DECIMAL[language]} ${spell(decimals, language)}`;
}

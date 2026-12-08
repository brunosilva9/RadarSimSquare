/**
 * ⚠ FRASEOLOGÍA PROVISIONAL ⚠ (D-06)
 *
 * Plantillas de la instrucción del controlador y de la colación del piloto, como datos separados
 * de la lógica (REQUISITOS.md §19.4, D-08: en `packages/comms` durante la etapa 1). Siguen OACI
 * Doc 4444 y Doc 9432 en sus versiones en español e inglés; falta que un controlador del TMA
 * Santiago las valide contra la fraseología de la DGAC. Corregir una frase es cambiar este
 * archivo, no el código.
 *
 * Cada plantilla es una parte de una transmisión, sin el indicativo: la transmisión lo pone al
 * comienzo («LAN345, vire a la izquierda rumbo 270, descienda a nivel de vuelo 120») y la
 * colación, al final («a la izquierda rumbo 270, descendiendo a nivel de vuelo 120, LAN345»).
 * Las marcas `{...}` se reemplazan por el valor escrito o dicho.
 */

import type { Language } from './language.js';

export const PHRASEOLOGY_STATUS = 'Provisional: OACI Doc 4444 y Doc 9432, pendiente de validar con un controlador (D-06)';

export type PhraseKey =
  | 'HEADING'
  | 'HEADING_TURN'
  | 'TURN_BY'
  | 'CLIMB'
  | 'DESCEND'
  | 'MAINTAIN_LEVEL'
  | 'SPEED_INCREASE'
  | 'SPEED_REDUCE'
  | 'SPEED_MAINTAIN'
  | 'SPEED_RESUME'
  | 'DIRECT'
  | 'RESUME_OWN_NAVIGATION'
  | 'SQUAWK'
  | 'IDENT'
  | 'CONTACT';

export interface PhraseTemplate {
  /** Lo que dice el controlador. */
  readonly instruction: string;
  /** Lo que colaciona el piloto. */
  readonly readback: string;
}

export interface Phraseology {
  readonly phrases: Readonly<Record<PhraseKey, PhraseTemplate>>;
  /** Respuesta del piloto a una instrucción que no puede cumplir. */
  readonly unable: string;
  readonly left: string;
  readonly right: string;
  readonly flightLevel: string;
  readonly feet: string;
  readonly knots: string;
  readonly degrees: string;
}

export const PHRASEOLOGY: Readonly<Record<Language, Phraseology>> = {
  es: {
    phrases: {
      HEADING: { instruction: 'vuele rumbo {heading}', readback: 'rumbo {heading}' },
      HEADING_TURN: { instruction: 'vire {direction} rumbo {heading}', readback: '{direction} rumbo {heading}' },
      TURN_BY: { instruction: 'vire {direction} {degrees}', readback: '{direction} {degrees}' },
      CLIMB: { instruction: 'ascienda a {level}', readback: 'ascendiendo a {level}' },
      DESCEND: { instruction: 'descienda a {level}', readback: 'descendiendo a {level}' },
      MAINTAIN_LEVEL: { instruction: 'mantenga {level}', readback: 'manteniendo {level}' },
      SPEED_INCREASE: { instruction: 'aumente velocidad a {speed}', readback: 'aumentando a {speed}' },
      SPEED_REDUCE: { instruction: 'reduzca velocidad a {speed}', readback: 'reduciendo a {speed}' },
      SPEED_MAINTAIN: { instruction: 'mantenga {speed}', readback: 'manteniendo {speed}' },
      SPEED_RESUME: { instruction: 'reanude velocidad normal', readback: 'reanudando velocidad normal' },
      DIRECT: { instruction: 'proceda directo a {fix}', readback: 'directo a {fix}' },
      RESUME_OWN_NAVIGATION: { instruction: 'reanude navegación propia', readback: 'reanudando navegación propia' },
      SQUAWK: { instruction: 'transponda {code}', readback: 'transpondo {code}' },
      IDENT: { instruction: 'transponda ident', readback: 'ident' },
      CONTACT: { instruction: 'contacte {frequency}', readback: '{frequency}' },
    },
    unable: 'imposible',
    left: 'a la izquierda',
    right: 'a la derecha',
    flightLevel: 'nivel de vuelo',
    feet: 'pies',
    knots: 'nudos',
    degrees: 'grados',
  },
  en: {
    phrases: {
      HEADING: { instruction: 'fly heading {heading}', readback: 'heading {heading}' },
      HEADING_TURN: { instruction: 'turn {direction} heading {heading}', readback: '{direction} heading {heading}' },
      TURN_BY: { instruction: 'turn {direction} {degrees}', readback: '{direction} {degrees}' },
      CLIMB: { instruction: 'climb to {level}', readback: 'climbing to {level}' },
      DESCEND: { instruction: 'descend to {level}', readback: 'descending to {level}' },
      MAINTAIN_LEVEL: { instruction: 'maintain {level}', readback: 'maintaining {level}' },
      SPEED_INCREASE: { instruction: 'increase speed to {speed}', readback: 'increasing to {speed}' },
      SPEED_REDUCE: { instruction: 'reduce speed to {speed}', readback: 'reducing to {speed}' },
      SPEED_MAINTAIN: { instruction: 'maintain {speed}', readback: 'maintaining {speed}' },
      SPEED_RESUME: { instruction: 'resume normal speed', readback: 'resuming normal speed' },
      DIRECT: { instruction: 'proceed direct {fix}', readback: 'direct {fix}' },
      RESUME_OWN_NAVIGATION: { instruction: 'resume own navigation', readback: 'resuming own navigation' },
      SQUAWK: { instruction: 'squawk {code}', readback: 'squawk {code}' },
      IDENT: { instruction: 'squawk ident', readback: 'squawk ident' },
      CONTACT: { instruction: 'contact {frequency}', readback: '{frequency}' },
    },
    unable: 'unable',
    left: 'left',
    right: 'right',
    flightLevel: 'flight level',
    feet: 'feet',
    knots: 'knots',
    degrees: 'degrees',
  },
};

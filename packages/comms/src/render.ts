/**
 * Arma la transmisión del controlador y la colación del piloto con las plantillas de
 * `phraseology.ts`. Cada frase sale en dos formas: escrita, con cifras, para el registro de
 * comunicaciones; y dicha, con los números como en radio, para la voz sintética.
 */

import type { HoldNote, RadarInstruction } from '@atcsims-radar/sim';
import type { Callsign } from './callsign.js';
import type { Language } from './language.js';
import { PHRASEOLOGY, type PhraseKey, type Phraseology } from './phraseology.js';
import { flightLevelText, frequencyText, headingText, sayAltitude, sayFrequency, spell } from './radio.js';

export interface Phrase {
  readonly text: string;
  readonly speech: string;
}

/**
 * Lo que la frase necesita saber de la aeronave para elegir el verbo. La interfaz lo saca de lo
 * que ve el controlador, no de la verdad del simulador.
 */
export interface PhraseContext {
  /**
   * Nivel con que se compara uno nuevo para decir «ascienda» o «descienda»: el modo C o, sin él, el
   * nivel autorizado. Sin ninguno, la frase usa «mantenga».
   */
  readonly referenceLevelFt: number | null;
  /** IAS actual, si se conoce, para decir «aumente» o «reduzca»; sin ella, «mantenga». */
  readonly currentIasKt: number | null;
}

export const NO_CONTEXT: PhraseContext = { referenceLevelFt: null, currentIasKt: null };

/** Una instrucción con su contexto. El rumbo va en magnético: es lo que dijo el controlador. */
export interface SpokenInstruction {
  readonly instruction: RadarInstruction;
  readonly context: PhraseContext;
}

/** Diferencia bajo la cual un nivel nuevo es el mismo: la resolución del modo C más un margen. */
const SAME_LEVEL_FT = 200;
/** Diferencia de IAS bajo la cual se dice «mantenga». */
const SAME_SPEED_KT = 5;

/** «LAN345, vire a la izquierda rumbo 270, descienda a nivel de vuelo 120». */
export function transmission(callsign: Callsign, parts: readonly SpokenInstruction[], language: Language): Phrase {
  const phrases = parts.map((p) => fill(language, p, 'instruction'));
  return {
    text: [callsign.text, ...phrases.map((p) => p.text)].join(', '),
    speech: [callsign.speech, ...phrases.map((p) => p.speech)].join(', '),
  };
}

/** Respuesta del piloto a una de las instrucciones de la transmisión. */
export interface Answer extends SpokenInstruction {
  /** False si el piloto la rechazó (`UNABLE`). */
  readonly accepted: boolean;
  /** En una espera: de dónde saca la forma y si el nivel queda fuera de ella (N-21). */
  readonly hold?: HoldNote;
}

/**
 * «a la izquierda rumbo 270, descendiendo a nivel de vuelo 120, LAN345». Si rechazó alguna, lo
 * dice una vez al final, antes del indicativo: «rumbo 270, imposible, LAN345».
 *
 * En una espera sin forma dictada, el piloto dice cuál va a volar: «espera en UGOLA según lo
 * publicado» o «espera estándar en LOSAN»; y si el nivel queda fuera de la espera, lo agrega.
 */
export function readback(callsign: Callsign, answers: readonly Answer[], language: Language): Phrase {
  const words = PHRASEOLOGY[language];
  const phrases: Phrase[] = [];
  for (const answer of answers) {
    if (!answer.accepted) continue;
    phrases.push(fill(language, answer, 'readback', readbackKey(answer)));
    if (answer.hold?.levelOutside != null) phrases.push({ text: words.holdLevelOutside, speech: words.holdLevelOutside });
  }
  if (answers.some((a) => !a.accepted)) phrases.push({ text: words.unable, speech: words.unable });
  return {
    text: [...phrases.map((p) => p.text), callsign.text].join(', '),
    speech: [...phrases.map((p) => p.speech), callsign.speech].join(', '),
  };
}

/** La plantilla de la colación: la de la instrucción, salvo la espera sin forma dictada. */
function readbackKey(answer: Answer): PhraseKey {
  const key = phraseKey(answer);
  if (key !== 'HOLD' || answer.hold === undefined) return key;
  return answer.hold.source === 'PUBLISHED' ? 'HOLD_PUBLISHED' : answer.hold.source === 'STANDARD' ? 'HOLD_STANDARD' : key;
}

/** Qué plantilla corresponde a la instrucción. */
export function phraseKey(part: SpokenInstruction): PhraseKey {
  const { instruction, context } = part;
  switch (instruction.kind) {
    case 'HEADING':
      return instruction.turn === null ? 'HEADING' : 'HEADING_TURN';
    case 'TURN_BY':
      return 'TURN_BY';
    case 'LEVEL_CHANGE': {
      const from = context.referenceLevelFt;
      if (from === null || Math.abs(instruction.altitudeFt - from) < SAME_LEVEL_FT) return 'MAINTAIN_LEVEL';
      return instruction.altitudeFt > from ? 'CLIMB' : 'DESCEND';
    }
    case 'SPEED_RESTRICTION': {
      if (instruction.iasKt === null) return 'SPEED_RESUME';
      const from = context.currentIasKt;
      if (from === null || Math.abs(instruction.iasKt - from) < SAME_SPEED_KT) return 'SPEED_MAINTAIN';
      return instruction.iasKt > from ? 'SPEED_INCREASE' : 'SPEED_REDUCE';
    }
    case 'DIRECT':
      return 'DIRECT';
    case 'RESUME_OWN_NAVIGATION':
      return 'RESUME_OWN_NAVIGATION';
    case 'HOLD':
      return instruction.inboundDeg !== null ? 'HOLD_DETAILED' : instruction.turn !== null ? 'HOLD_TURN' : 'HOLD';
    case 'SQUAWK':
      return 'SQUAWK';
    case 'IDENT':
      return 'IDENT';
    case 'CONTACT':
      return 'CONTACT';
  }
}

function fill(language: Language, part: SpokenInstruction, side: 'instruction' | 'readback', key: PhraseKey = phraseKey(part)): Phrase {
  const words = PHRASEOLOGY[language];
  const template = words.phrases[key][side];
  const values = valuesOf(words, part.instruction, language);
  const apply = (form: keyof Phrase): string =>
    template.replace(/\{(\w+)\}/g, (_, name: string) => {
      const value = values[name];
      if (value === undefined) throw new Error(`La plantilla «${template}» usa {${name}}, que la instrucción no tiene.`);
      return value[form];
    });
  return { text: apply('text'), speech: apply('speech') };
}

function valuesOf(words: Phraseology, instruction: RadarInstruction, language: Language): Record<string, Phrase> {
  const same = (value: string): Phrase => ({ text: value, speech: value });
  switch (instruction.kind) {
    case 'HEADING': {
      const heading = headingText(instruction.headingDeg);
      return {
        heading: { text: heading, speech: spell(heading, language) },
        direction: same(instruction.turn === 'LEFT' ? words.left : words.right),
      };
    }
    case 'TURN_BY': {
      const degrees = String(Math.round(instruction.degrees));
      return {
        degrees: { text: `${degrees} ${words.degrees}`, speech: `${spell(degrees, language)} ${words.degrees}` },
        direction: same(instruction.turn === 'LEFT' ? words.left : words.right),
      };
    }
    case 'LEVEL_CHANGE': {
      if (instruction.reference === 'FL') {
        const fl = flightLevelText(instruction.altitudeFt);
        return { level: { text: `${words.flightLevel} ${fl}`, speech: `${words.flightLevel} ${spell(fl, language)}` } };
      }
      const ft = Math.round(instruction.altitudeFt);
      return { level: { text: `${ft} ${words.feet}`, speech: `${sayAltitude(ft, language)} ${words.feet}` } };
    }
    case 'SPEED_RESTRICTION': {
      if (instruction.iasKt === null) return {};
      const ias = String(Math.round(instruction.iasKt));
      return { speed: { text: `${ias} ${words.knots}`, speech: `${spell(ias, language)} ${words.knots}` } };
    }
    case 'DIRECT':
      return { fix: { text: instruction.fix, speech: sayFix(instruction.fix, language) } };
    case 'HOLD': {
      const values: Record<string, Phrase> = {
        fix: { text: instruction.fix, speech: sayFix(instruction.fix, language) },
        direction: same(instruction.turn === 'LEFT' ? words.left : words.right),
      };
      if (instruction.inboundDeg !== null) {
        const inbound = headingText(instruction.inboundDeg);
        values['inbound'] = { text: inbound, speech: spell(inbound, language) };
      }
      return values;
    }
    case 'SQUAWK':
      return { code: { text: instruction.code, speech: spell(instruction.code, language) } };
    case 'CONTACT':
      return {
        frequency: { text: frequencyText(instruction.frequencyKhz), speech: sayFrequency(instruction.frequencyKhz, language) },
      };
    case 'RESUME_OWN_NAVIGATION':
    case 'IDENT':
      return {};
  }
}

/**
 * Un punto de cinco letras se dice como palabra («Asimo»): así lo nombra la carta. Un
 * radioayuda o un código más corto se deletrea.
 */
export function sayFix(fix: string, language: Language): string {
  const ident = fix.trim().toUpperCase();
  if (/^[A-Z]{5}$/.test(ident)) return ident.charAt(0) + ident.slice(1).toLowerCase();
  return spell(ident, language);
}

import type { RadarInstruction } from '@atcsims-radar/sim';
import { describe, expect, it } from 'vitest';
import {
  LANGUAGES,
  NO_CONTEXT,
  PHRASEOLOGY,
  phraseKey,
  readback,
  sayCallsign,
  transmission,
  type PhraseContext,
  type PhraseKey,
} from '../src/index.js';

const lan = (language: 'es' | 'en') => sayCallsign('LAN345', (p) => (p === 'LAN' ? 'LAN' : null), language);
const at = (referenceLevelFt: number | null, currentIasKt: number | null = null): PhraseContext => ({ referenceLevelFt, currentIasKt });

describe('fraseología (REQUISITOS §19.4)', () => {
  it('rumbo con sentido de viraje, en español y en inglés', () => {
    const heading = { instruction: { kind: 'HEADING', headingDeg: 270, turn: 'LEFT' } as RadarInstruction, context: NO_CONTEXT };
    expect(transmission(lan('es'), [heading], 'es')).toEqual({
      text: 'LAN345, vire a la izquierda rumbo 270',
      speech: 'LAN tres cuatro cinco, vire a la izquierda rumbo dos siete cero',
    });
    expect(readback(lan('es'), [{ ...heading, accepted: true }], 'es')).toEqual({
      text: 'a la izquierda rumbo 270, LAN345',
      speech: 'a la izquierda rumbo dos siete cero, LAN tres cuatro cinco',
    });
    expect(readback(lan('en'), [{ ...heading, accepted: true }], 'en')).toEqual({
      text: 'left heading 270, LAN345',
      speech: 'left heading two seven zero, LAN tree four fife',
    });
  });

  it('el verbo del nivel sale del nivel de referencia', () => {
    const fl120: RadarInstruction = { kind: 'LEVEL_CHANGE', altitudeFt: 12000, reference: 'FL' };
    expect(phraseKey({ instruction: fl120, context: at(8000) })).toBe('CLIMB');
    expect(phraseKey({ instruction: fl120, context: at(15000) })).toBe('DESCEND');
    expect(phraseKey({ instruction: fl120, context: at(12100) })).toBe('MAINTAIN_LEVEL');
    expect(phraseKey({ instruction: fl120, context: NO_CONTEXT })).toBe('MAINTAIN_LEVEL');
    expect(transmission(lan('es'), [{ instruction: fl120, context: at(15000) }], 'es').speech).toBe(
      'LAN tres cuatro cinco, descienda a nivel de vuelo uno dos cero',
    );
    const alt = { instruction: { kind: 'LEVEL_CHANGE', altitudeFt: 4500, reference: 'ALT' } as RadarInstruction, context: at(9000) };
    expect(transmission(lan('en'), [alt], 'en').speech).toBe('LAN tree four fife, descend to four thousand fife hundred feet');
  });

  it('varias instrucciones en una transmisión, y una rechazada en la colación', () => {
    const parts = [
      { instruction: { kind: 'HEADING', headingDeg: 90, turn: null } as RadarInstruction, context: NO_CONTEXT },
      { instruction: { kind: 'DIRECT', fix: 'NOWHERE' } as RadarInstruction, context: NO_CONTEXT },
    ];
    expect(transmission(lan('es'), parts, 'es').text).toBe('LAN345, vuele rumbo 090, proceda directo a NOWHERE');
    const answers = [
      { ...parts[0]!, accepted: true },
      { ...parts[1]!, accepted: false },
    ];
    expect(readback(lan('es'), answers, 'es').text).toBe('rumbo 090, imposible, LAN345');
    expect(readback(lan('en'), answers, 'en').text).toBe('heading 090, unable, LAN345');
  });

  it('código, frecuencia y velocidad', () => {
    const say = (instruction: RadarInstruction, context = NO_CONTEXT) => transmission(lan('en'), [{ instruction, context }], 'en').speech;
    expect(say({ kind: 'SQUAWK', code: '4521' })).toBe('LAN tree four fife, squawk four fife two one');
    expect(say({ kind: 'CONTACT', frequencyKhz: 119700 })).toBe('LAN tree four fife, contact one one niner decimal seven');
    expect(say({ kind: 'SPEED_RESTRICTION', iasKt: 210 }, at(null, 250))).toBe('LAN tree four fife, reduce speed to two one zero knots');
    expect(say({ kind: 'SPEED_RESTRICTION', iasKt: null })).toBe('LAN tree four fife, resume normal speed');
  });

  it('cada plantilla se arma en los dos idiomas con los valores de su instrucción', () => {
    // Las dos de la espera sin forma dictada son solo de la colación: las elige la nota del piloto.
    const samples: Record<Exclude<PhraseKey, 'HOLD_PUBLISHED' | 'HOLD_STANDARD'>, { instruction: RadarInstruction; context: PhraseContext }> = {
      HEADING: { instruction: { kind: 'HEADING', headingDeg: 10, turn: null }, context: NO_CONTEXT },
      HEADING_TURN: { instruction: { kind: 'HEADING', headingDeg: 10, turn: 'RIGHT' }, context: NO_CONTEXT },
      TURN_BY: { instruction: { kind: 'TURN_BY', degrees: 20, turn: 'LEFT' }, context: NO_CONTEXT },
      CLIMB: { instruction: { kind: 'LEVEL_CHANGE', altitudeFt: 20000, reference: 'FL' }, context: at(10000) },
      DESCEND: { instruction: { kind: 'LEVEL_CHANGE', altitudeFt: 5000, reference: 'ALT' }, context: at(10000) },
      MAINTAIN_LEVEL: { instruction: { kind: 'LEVEL_CHANGE', altitudeFt: 10000, reference: 'FL' }, context: at(10000) },
      SPEED_INCREASE: { instruction: { kind: 'SPEED_RESTRICTION', iasKt: 280 }, context: at(null, 250) },
      SPEED_REDUCE: { instruction: { kind: 'SPEED_RESTRICTION', iasKt: 180 }, context: at(null, 250) },
      SPEED_MAINTAIN: { instruction: { kind: 'SPEED_RESTRICTION', iasKt: 250 }, context: NO_CONTEXT },
      SPEED_RESUME: { instruction: { kind: 'SPEED_RESTRICTION', iasKt: null }, context: NO_CONTEXT },
      DIRECT: { instruction: { kind: 'DIRECT', fix: 'ASIMO' }, context: NO_CONTEXT },
      RESUME_OWN_NAVIGATION: { instruction: { kind: 'RESUME_OWN_NAVIGATION' }, context: NO_CONTEXT },
      HOLD: { instruction: { kind: 'HOLD', fix: 'UGOLA', inboundDeg: null, turn: null }, context: NO_CONTEXT },
      HOLD_TURN: { instruction: { kind: 'HOLD', fix: 'KADAK', inboundDeg: null, turn: 'LEFT' }, context: NO_CONTEXT },
      HOLD_DETAILED: { instruction: { kind: 'HOLD', fix: 'LOSAN', inboundDeg: 177, turn: 'RIGHT' }, context: NO_CONTEXT },
      SQUAWK: { instruction: { kind: 'SQUAWK', code: '1200' }, context: NO_CONTEXT },
      IDENT: { instruction: { kind: 'IDENT' }, context: NO_CONTEXT },
      CONTACT: { instruction: { kind: 'CONTACT', frequencyKhz: 121500 }, context: NO_CONTEXT },
    };
    for (const language of LANGUAGES) {
      for (const [key, sample] of Object.entries(samples)) {
        expect(phraseKey(sample), key).toBe(key);
        const said = transmission(lan(language), [sample], language);
        const back = readback(lan(language), [{ ...sample, accepted: true }], language);
        for (const phrase of [said.text, said.speech, back.text, back.speech]) expect(phrase, `${language} ${key}`).not.toMatch(/[{}]/);
      }
      expect(Object.keys(PHRASEOLOGY[language].phrases).sort()).toEqual([...Object.keys(samples), 'HOLD_PUBLISHED', 'HOLD_STANDARD'].sort());
    }
  });

  it('espera: el controlador la da y el piloto dice cuál va a volar (N-21)', () => {
    const hold = { instruction: { kind: 'HOLD', fix: 'UGOLA', inboundDeg: null, turn: null } as RadarInstruction, context: NO_CONTEXT };
    expect(transmission(lan('es'), [hold], 'es').text).toBe('LAN345, espere en UGOLA');
    expect(readback(lan('es'), [{ ...hold, accepted: true, hold: { source: 'PUBLISHED', levelOutside: null } }], 'es').text).toBe(
      'espera en UGOLA según lo publicado, LAN345',
    );
    expect(
      readback(lan('es'), [{ ...hold, accepted: true, hold: { source: 'STANDARD', levelOutside: { lowerFt: 9000, upperFt: 12000 } } }], 'es').text,
    ).toBe('espera estándar en UGOLA, nivel fuera de los límites de la espera, LAN345');
    expect(readback(lan('en'), [{ ...hold, accepted: true, hold: { source: 'STANDARD', levelOutside: null } }], 'en').text).toBe(
      'standard holding at UGOLA, LAN345',
    );
    const detailed = { instruction: { kind: 'HOLD', fix: 'LOSAN', inboundDeg: 177, turn: 'RIGHT' } as RadarInstruction, context: NO_CONTEXT };
    expect(transmission(lan('es'), [detailed], 'es')).toEqual({
      text: 'LAN345, espere en LOSAN, acercamiento 177, virajes a la derecha',
      speech: 'LAN tres cuatro cinco, espere en Losan, acercamiento uno siete siete, virajes a la derecha',
    });
    expect(readback(lan('en'), [{ ...detailed, accepted: true, hold: { source: 'INSTRUCTED', levelOutside: null } }], 'en').text).toBe(
      'holding at LOSAN, inbound track 177, right turns, LAN345',
    );
  });
});

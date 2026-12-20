import { describe, expect, it } from 'vitest';
import {
  flightLevelText,
  frequencyText,
  headingText,
  sayAltitude,
  sayCallsign,
  sayFix,
  sayFrequency,
  spell,
  spokenDesignator,
} from '../src/index.js';

describe('números como en radio (REQUISITOS §19.1)', () => {
  it('cifra por cifra, con la pronunciación OACI en inglés', () => {
    expect(spell('4123', 'es')).toBe('cuatro uno dos tres');
    expect(spell('1359', 'en')).toBe('one tree fife niner');
    expect(spell('A1', 'es')).toBe('Alfa uno');
  });

  it('rumbo con tres cifras y el norte como 360', () => {
    expect(headingText(90)).toBe('090');
    expect(headingText(0)).toBe('360');
    expect(headingText(360)).toBe('360');
    expect(headingText(269.6)).toBe('270');
  });

  it('nivel de vuelo con tres cifras', () => {
    expect(flightLevelText(12000)).toBe('120');
    expect(flightLevelText(9000)).toBe('090');
  });

  it('altitudes en miles y cientos, con los miles cifra por cifra', () => {
    expect(sayAltitude(4500, 'es')).toBe('cuatro mil quinientos');
    expect(sayAltitude(4500, 'en')).toBe('four thousand fife hundred');
    expect(sayAltitude(11000, 'es')).toBe('uno uno mil');
    expect(sayAltitude(11000, 'en')).toBe('one one thousand');
    expect(sayAltitude(800, 'es')).toBe('ochocientos');
    expect(sayAltitude(2100, 'es')).toBe('dos mil cien');
    expect(sayAltitude(2150, 'en')).toBe('two one fife zero');
  });

  it('frecuencias sin ceros finales y con «decimal»', () => {
    expect(frequencyText(118100)).toBe('118.1');
    expect(frequencyText(119700)).toBe('119.7');
    expect(frequencyText(118000)).toBe('118.0');
    expect(frequencyText(121375)).toBe('121.375');
    expect(sayFrequency(118100, 'es')).toBe('uno uno ocho decimal uno');
    expect(sayFrequency(119700, 'en')).toBe('one one niner decimal seven');
  });

  it('un punto de cinco letras se dice como palabra; uno más corto, deletreado', () => {
    expect(sayFix('ASIMO', 'es')).toBe('Asimo');
    expect(sayFix('SCL', 'en')).toBe('Sierra Charlie Lima');
  });
});

describe('indicativo (REQUISITOS §19.1)', () => {
  /** Los designadores tal como están en la base compartida. */
  const telephony = (prefix: string): string | null =>
    ({ LAN: 'LAN CHILE', SKU: 'SKY', KLM: 'KLM', AAL: 'American' })[prefix] ?? null;

  it('con designador radiotelefónico: designador y número cifra por cifra', () => {
    expect(sayCallsign('LAN345', telephony, 'es')).toEqual({ text: 'LAN345', speech: 'Lan Chile tres cuatro cinco', telephony: true });
    expect(sayCallsign('sku1093', telephony, 'en')).toEqual({ text: 'SKU1093', speech: 'Sky one zero niner tree', telephony: true });
  });

  it('la mayúscula marca la sigla: KLM se deletrea y lo que es palabra se dice entero', () => {
    // La voz lee lo que recibe: en mayúsculas lo deletrea, que es lo que se dice en radio.
    expect(sayCallsign('KLM701', telephony, 'es').speech).toBe('KLM siete cero uno');
    expect(sayCallsign('AAL101', telephony, 'es').speech).toBe('American uno cero uno');
    expect(spokenDesignator('LAN CHILE')).toBe('Lan Chile');
    expect(spokenDesignator('KLM')).toBe('KLM');
    // Lo que la base ya escribe bien pasa tal cual, sin tabla.
    expect(spokenDesignator('Air Canada')).toBe('Air Canada');
  });

  it('el texto escrito es el de la base, aunque se diga de otra forma', () => {
    expect(sayCallsign('LAN345', telephony, 'es').text).toBe('LAN345');
    expect(sayCallsign('LAN345', telephony, 'es').telephony).toBe(true);
  });

  it('sin designador en la base no inventa uno: deletrea el código', () => {
    expect(sayCallsign('ARG1140', telephony, 'es').speech).toBe('Alfa Romeo Golf uno uno cuatro cero');
    expect(sayCallsign('CCABC', telephony, 'en')).toEqual({ text: 'CCABC', speech: 'Charlie Charlie Alfa Bravo Charlie', telephony: false });
  });
});

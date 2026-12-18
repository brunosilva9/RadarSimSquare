import { describe, expect, it } from 'vitest';

import { ALERT_BLINK_PERIOD_MS, alertBlink, IDENT_PULSE_PERIOD_MS, identPulse } from '../src/pulse.js';

describe('pulso de IDENT', () => {
  it('empieza y termina cada período en el color del blanco', () => {
    expect(identPulse(0)).toBe(0);
    expect(identPulse(700)).toBe(0);
    expect(identPulse(999)).toBe(0);
  });

  it('brilla en rojo pleno una fracción de segundo', () => {
    expect(identPulse(100)).toBe(1);
    expect(identPulse(180)).toBe(1);
    expect(identPulse(249)).toBe(1);
  });

  it('sube y baja de a poco, sin saltar de apagado a encendido', () => {
    const samples = Array.from({ length: IDENT_PULSE_PERIOD_MS }, (_, ms) => identPulse(ms));
    for (let i = 1; i < samples.length; i++) {
      expect(Math.abs((samples[i] as number) - (samples[i - 1] as number))).toBeLessThan(0.05);
    }
    // Pasa por valores intermedios al encender y al apagar.
    expect(identPulse(50)).toBeGreaterThan(0.2);
    expect(identPulse(50)).toBeLessThan(0.9);
    expect(identPulse(450)).toBeCloseTo(0.5, 5);
  });

  it('al apagarse solo baja', () => {
    for (let ms = 251; ms < 650; ms++) expect(identPulse(ms)).toBeLessThanOrEqual(identPulse(ms - 1));
  });

  it('se repite cada período, también con el reloj de la página', () => {
    for (const ms of [0, 60, 200, 400, 800]) {
      expect(identPulse(ms + 3 * IDENT_PULSE_PERIOD_MS)).toBeCloseTo(identPulse(ms), 9);
      expect(identPulse(123456.789 + ms)).toBeGreaterThanOrEqual(0);
      expect(identPulse(123456.789 + ms)).toBeLessThanOrEqual(1);
    }
  });
});

describe('parpadeo de las alertas', () => {
  it('medio período encendido y medio apagado, sin valores intermedios', () => {
    for (let ms = 0; ms < ALERT_BLINK_PERIOD_MS; ms++) {
      const value = alertBlink(ms);
      expect(value === 0 || value === 1).toBe(true);
      expect(value).toBe(ms < ALERT_BLINK_PERIOD_MS / 2 ? 1 : 0);
    }
  });

  it('no se parece al pulso del IDENT: salta de apagado a encendido (D-09)', () => {
    // Dos saltos por período, uno al encender y otro al apagar, y nada en el medio.
    const jumps = Array.from({ length: ALERT_BLINK_PERIOD_MS }, (_, ms) => ms).filter((ms) => alertBlink(ms) !== alertBlink(ms - 1));
    expect(jumps).toEqual([0, ALERT_BLINK_PERIOD_MS / 2]);
  });

  it('se repite cada período, también con el reloj de la página', () => {
    for (const ms of [0, 120, 499, 500, 900]) {
      expect(alertBlink(ms + 5 * ALERT_BLINK_PERIOD_MS)).toBe(alertBlink(ms));
      expect(alertBlink(123456.789 + ms)).toBeGreaterThanOrEqual(0);
    }
  });
});

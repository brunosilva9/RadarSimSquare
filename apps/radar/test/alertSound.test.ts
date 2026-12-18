/**
 * Aviso sonoro de las alertas (N-13 punto 3): es del puesto, viene encendido y se guarda con el
 * prefijo `radar.`. Donde no hay `localStorage` ni Web Audio, la posición sigue funcionando y la
 * alerta se ve igual.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { playAlertTone, storeAlertSound, storedAlertSound } from '../src/lib/alertSound.js';

function fakeStorage(): Map<string, string> {
  const data = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    removeItem: (key: string) => void data.delete(key),
  });
  return data;
}

beforeEach(() => {
  fakeStorage();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('aviso sonoro de las alertas', () => {
  it('viene encendido y se guarda la elección', () => {
    expect(storedAlertSound()).toBe(true);
    storeAlertSound(false);
    expect(storedAlertSound()).toBe(false);
    storeAlertSound(true);
    expect(storedAlertSound()).toBe(true);
  });

  it('se guarda con el prefijo del radar, para no pisar una clave de ATCsimS', () => {
    const data = fakeStorage();
    storeAlertSound(false);
    expect([...data.keys()]).toEqual(['radar.alerts.sound']);
  });

  it('sin localStorage, suena igual y queda encendido', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('bloqueado');
      },
      setItem: () => {
        throw new Error('bloqueado');
      },
    });
    expect(storedAlertSound()).toBe(true);
    expect(() => storeAlertSound(false)).not.toThrow();
  });

  it('sin Web Audio no suena y no rompe la pantalla', () => {
    vi.stubGlobal('AudioContext', undefined);
    expect(() => playAlertTone()).not.toThrow();
  });

  it('con Web Audio arma dos tonos y los programa uno después del otro', () => {
    const starts: number[] = [];
    const stops: number[] = [];
    const oscillator = () => ({
      type: '',
      frequency: { value: 0 },
      connect: (node: unknown) => node,
      start: (at: number) => void starts.push(at),
      stop: (at: number) => void stops.push(at),
    });
    const gain = () => ({
      gain: { setValueAtTime: () => undefined, linearRampToValueAtTime: () => undefined },
      connect: (node: unknown) => node,
    });
    class FakeAudioContext {
      readonly state = 'running';
      readonly currentTime = 10;
      readonly destination = {};
      createOscillator = oscillator;
      createGain = gain;
    }
    vi.stubGlobal('AudioContext', FakeAudioContext);
    playAlertTone();
    expect(starts).toHaveLength(2);
    expect(stops).toHaveLength(2);
    // El segundo tono empieza después de que terminó el primero.
    expect(starts[1] as number).toBeGreaterThan(stops[0] as number);
  });
});

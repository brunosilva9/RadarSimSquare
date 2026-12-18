/**
 * Aviso sonoro de las alertas (N-13 punto 3), guardado por puesto.
 *
 * El sonido es del puesto y no del ejercicio: en una sala con varias posiciones, que suene en todas
 * a la vez no ayuda a nadie, y el instructor ya decide con sus parámetros si la alerta existe. Viene
 * encendido, porque una red de seguridad que avisa en silencio sirve solo si el controlador está
 * mirando esa parte de la pantalla.
 *
 * Dos tonos cortos, sintetizados con la Web Audio API: no hay archivo que cargar ni que versionar.
 * El navegador no deja sonar hasta que la persona interactuó con la página; mientras tanto, el
 * intento falla en silencio y la alerta se ve igual.
 */

import { useEffect, useRef, useState } from 'react';

import type { SafetyAlert } from '@atcsims-radar/rdp';

import { localKey } from './localKeys.js';

const SOUND_KEY = localKey('alerts.sound');

/** Dos tonos de 120 ms, el segundo más agudo: se distingue de cualquier aviso del sistema. */
const TONES_HZ = [740, 988];
const TONE_MS = 120;
const GAP_MS = 60;
/** Bajo: es un aviso en una sala, no una alarma de incendio. */
const VOLUME = 0.12;

type AudioContextCtor = typeof AudioContext;

let context: AudioContext | null = null;

function audio(): AudioContext | null {
  const Ctor = (globalThis as { AudioContext?: AudioContextCtor }).AudioContext;
  if (Ctor === undefined) return null;
  context ??= new Ctor();
  return context;
}

/** Suena una vez. Nunca lanza: sin audio disponible, no suena y la pantalla sigue igual. */
export function playAlertTone(): void {
  try {
    const ctx = audio();
    if (ctx === null) return;
    if (ctx.state === 'suspended') void ctx.resume().catch(() => undefined);
    const start = ctx.currentTime;
    TONES_HZ.forEach((hz, i) => {
      const from = start + (i * (TONE_MS + GAP_MS)) / 1000;
      const to = from + TONE_MS / 1000;
      const oscillator = ctx.createOscillator();
      const gain = ctx.createGain();
      oscillator.type = 'square';
      oscillator.frequency.value = hz;
      // Entrada y salida suaves: un tono cuadrado que corta de golpe chasquea.
      gain.gain.setValueAtTime(0, from);
      gain.gain.linearRampToValueAtTime(VOLUME, from + 0.01);
      gain.gain.setValueAtTime(VOLUME, to - 0.02);
      gain.gain.linearRampToValueAtTime(0, to);
      oscillator.connect(gain).connect(ctx.destination);
      oscillator.start(from);
      oscillator.stop(to);
    });
  } catch {
    // Sin audio (permiso, navegador sin Web Audio): la alerta se ve, no se oye.
  }
}

export function storedAlertSound(): boolean {
  try {
    return localStorage.getItem(SOUND_KEY) !== 'off';
  } catch {
    return true;
  }
}

export function storeAlertSound(on: boolean): void {
  try {
    localStorage.setItem(SOUND_KEY, on ? 'on' : 'off');
  } catch {
    // Vale para esta sesión aunque no se pueda guardar.
  }
}

export interface AlertSound {
  readonly on: boolean;
  readonly setOn: (on: boolean) => void;
}

/**
 * Suena una vez por alerta nueva. Una alerta que pasa de prevista a activa no vuelve a sonar: es la
 * misma. Si el puesto venía mudo, al encender el sonido no suena lo que ya estaba a la vista.
 */
export function useAlertSound(alerts: readonly SafetyAlert[] | null): AlertSound {
  const [on, setOn] = useState(storedAlertSound);
  const announced = useRef(new Set<string>());

  useEffect(() => {
    const live = (alerts ?? []).filter((alert) => alert.state !== 'RESOLVED');
    const ids = new Set(live.map((alert) => alert.id));
    let fresh = false;
    for (const id of ids) {
      if (!announced.current.has(id)) fresh = true;
    }
    announced.current = ids;
    if (fresh && on) playAlertTone();
  }, [alerts, on]);

  return {
    on,
    setOn: (next: boolean) => {
      setOn(next);
      storeAlertSound(next);
    },
  };
}

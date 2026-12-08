/**
 * Voz del piloto (REQUISITOS.md §19.2, nivel 1): Web Speech API con efecto de radio en Web Audio.
 *
 * `speechSynthesis` no entrega el audio de la voz, así que no se le puede aplicar el filtro de
 * banda del §19.3. El efecto se arma alrededor: el clic del squelch al abrir y al cerrar, y un
 * soplido filtrado a la banda de la radio mientras el piloto habla. El filtro sobre la voz misma
 * llega con las voces de Piper (M-06), que sí entregan muestras.
 *
 * Cada piloto tiene su voz: la elección, el tono y la velocidad salen de su indicativo, así que la
 * misma aeronave suena igual toda la sesión.
 */

import type { Language } from '@atcsims-radar/comms';

/** Lo que se usa de `speechSynthesis`, para poder probarlo sin navegador. */
export interface SpeechSynth {
  getVoices(): readonly { readonly name: string; readonly lang: string }[];
  speak(utterance: SpeechSynthesisUtterance): void;
  cancel(): void;
}

export interface VoiceEnvironment {
  readonly synth: SpeechSynth | null;
  readonly createUtterance: (text: string) => SpeechSynthesisUtterance;
  /** Null si no hay Web Audio: la voz sale sin efecto. */
  readonly createAudioContext: (() => AudioContext) | null;
}

export interface PilotVoice {
  /** Si el navegador puede hablar. */
  readonly available: boolean;
  speak(text: string, language: Language, pilotKey: string): void;
  cancel(): void;
}

/** Idioma que se pide al navegador cuando no tiene una voz del idioma. */
const FALLBACK_LANG: Readonly<Record<Language, string>> = { es: 'es-CL', en: 'en-US' };

/** Volumen del soplido de fondo y del squelch. */
const HISS_GAIN = 0.025;
const SQUELCH_GAIN = 0.12;

export function browserVoiceEnvironment(): VoiceEnvironment {
  const synth = typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : null;
  return {
    synth,
    createUtterance: (text) => new SpeechSynthesisUtterance(text),
    createAudioContext: typeof AudioContext === 'undefined' ? null : () => new AudioContext(),
  };
}

export function createPilotVoice(env: VoiceEnvironment = browserVoiceEnvironment()): PilotVoice {
  let audio: AudioContext | null = null;
  const context = (): AudioContext | null => {
    if (env.createAudioContext === null) return null;
    audio ??= env.createAudioContext();
    // El navegador lo crea suspendido hasta un gesto del usuario; la transmisión lo es.
    if (audio.state === 'suspended') void audio.resume();
    return audio;
  };

  return {
    available: env.synth !== null,
    speak(text, language, pilotKey) {
      const synth = env.synth;
      if (synth === null || text.trim() === '') return;
      const hash = hashOf(pilotKey);
      const voices = synth.getVoices().filter((v) => v.lang.toLowerCase().startsWith(language));
      const voice = voices.length === 0 ? null : voices[hash % voices.length];
      const utterance = env.createUtterance(text);
      utterance.lang = voice?.lang ?? FALLBACK_LANG[language];
      if (voice !== null && voice !== undefined) utterance.voice = voice as SpeechSynthesisVoice;
      // Tono de 0,85 a 1,15 y velocidad de 1,0 a 1,2: la radio se habla rápido.
      utterance.pitch = 0.85 + ((hash >>> 3) % 31) / 100;
      utterance.rate = 1 + ((hash >>> 8) % 21) / 100;
      let hiss: (() => void) | null = null;
      utterance.onstart = () => {
        const ctx = context();
        if (ctx === null) return;
        squelch(ctx);
        hiss = startHiss(ctx);
      };
      const close = () => {
        hiss?.();
        hiss = null;
        const ctx = context();
        if (ctx !== null) squelch(ctx);
      };
      utterance.onend = close;
      utterance.onerror = close;
      synth.speak(utterance);
    },
    cancel() {
      env.synth?.cancel();
    },
  };
}

/** FNV-1a de 32 bits: la misma aeronave, la misma voz. */
export function hashOf(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

function noise(ctx: AudioContext, seconds: number): AudioBuffer {
  const buffer = ctx.createBuffer(1, Math.max(1, Math.floor(ctx.sampleRate * seconds)), ctx.sampleRate);
  const data = buffer.getChannelData(0);
  // El ruido es de la pantalla, no del motor: aquí sí vale Math.random.
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return buffer;
}

/** Banda de la radio VHF, ~300–3400 Hz. */
function radioBand(ctx: AudioContext): BiquadFilterNode {
  const band = ctx.createBiquadFilter();
  band.type = 'bandpass';
  band.frequency.value = 1000;
  band.Q.value = 0.3;
  return band;
}

function squelch(ctx: AudioContext): void {
  const source = ctx.createBufferSource();
  source.buffer = noise(ctx, 0.06);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(SQUELCH_GAIN, ctx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.06);
  source.connect(radioBand(ctx)).connect(gain).connect(ctx.destination);
  source.start();
}

function startHiss(ctx: AudioContext): () => void {
  const source = ctx.createBufferSource();
  source.buffer = noise(ctx, 1);
  source.loop = true;
  const gain = ctx.createGain();
  gain.gain.value = HISS_GAIN;
  source.connect(radioBand(ctx)).connect(gain).connect(ctx.destination);
  source.start();
  return () => {
    try {
      source.stop();
    } catch {
      // Ya se había detenido.
    }
    source.disconnect();
  };
}

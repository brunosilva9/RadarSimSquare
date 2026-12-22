/**
 * La voz del piloto y el panel de comunicaciones de N-07: cada aeronave suena siempre igual, en el
 * idioma de la fraseología, y el panel dice qué está mal en una línea que no salió.
 */

import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it } from 'vitest';

import { CommsPanel, problemMessages } from '../src/components/CommsPanel.js';
import { radioLanguage } from '../src/comms/preferences.js';
import { useRadio } from '../src/comms/useRadio.js';
import { createPilotVoice, hashOf, type SpeechSynth, type VoiceEnvironment } from '../src/comms/voice.js';
import { i18n } from '../src/i18n/index.js';
import { base } from './fixtures.js';

/** Lo que la voz deja puesto en el enunciado, sin navegador. */
interface FakeUtterance {
  text: string;
  lang: string;
  voice: unknown;
  pitch: number;
  rate: number;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
}

const VOICES = [
  { name: 'Paulina', lang: 'es-MX' },
  { name: 'Jorge', lang: 'es-ES' },
  { name: 'Diego', lang: 'es-AR' },
  { name: 'Samantha', lang: 'en-US' },
];

/** Una fuente del AudioContext falso: interesa si está en bucle y cuándo se la mandó parar. */
interface FakeSource {
  loop: boolean;
  started: boolean;
  disconnected: boolean;
  buffer: unknown;
  readonly stops: number[];
  connect(next: unknown): unknown;
  disconnect(): void;
  start(): void;
  stop(at?: number): void;
}

/**
 * AudioContext falso: no suena nada, pero deja ver qué fuentes se crearon, cuáles están en bucle
 * —el soplido— y cuándo se las detuvo. Es lo que hace comprobable que el ruido no se queda solo.
 */
function fakeAudio() {
  const sources: FakeSource[] = [];
  const sink = { connect: (next: unknown) => next, disconnect: () => undefined };
  const ctx = {
    state: 'running',
    currentTime: 0,
    sampleRate: 8000,
    destination: sink,
    resume: () => Promise.resolve(),
    createBuffer: (_channels: number, length: number) => ({ getChannelData: () => new Float32Array(length) }),
    createGain: () => ({
      ...sink,
      gain: { value: 0, setValueAtTime: () => undefined, exponentialRampToValueAtTime: () => undefined, linearRampToValueAtTime: () => undefined },
    }),
    createBiquadFilter: () => ({ ...sink, type: '', frequency: { value: 0 }, Q: { value: 0 } }),
    createBufferSource: () => {
      const source: FakeSource = {
        loop: false,
        started: false,
        disconnected: false,
        buffer: null,
        stops: [],
        connect: (next) => next,
        disconnect: () => {
          source.disconnected = true;
        },
        start: () => {
          source.started = true;
        },
        stop: (at) => {
          source.stops.push(at ?? 0);
        },
      };
      sources.push(source);
      return source;
    },
  };
  return { context: () => ctx as unknown as AudioContext, hisses: () => sources.filter((s) => s.loop) };
}

function fakeEnvironment(voices: readonly { name: string; lang: string }[] = VOICES, audio: ReturnType<typeof fakeAudio> | null = null) {
  const spoken: FakeUtterance[] = [];
  let cancelled = 0;
  const synth: SpeechSynth = {
    getVoices: () => voices,
    speak: (u) => {
      spoken.push(u as unknown as FakeUtterance);
    },
    cancel: () => {
      cancelled++;
    },
  };
  const env: VoiceEnvironment = {
    synth,
    createUtterance: (text) =>
      ({ text, lang: '', voice: null, pitch: 1, rate: 1, onstart: null, onend: null, onerror: null }) as unknown as SpeechSynthesisUtterance,
    createAudioContext: audio === null ? null : audio.context,
  };
  return { env, spoken, cancelled: () => cancelled };
}

describe('voz del piloto', () => {
  it('la misma aeronave tiene siempre la misma voz, tono y velocidad', () => {
    const { env, spoken } = fakeEnvironment();
    const voice = createPilotVoice(env);
    voice.speak('rumbo 090', 'es', 'LAN123');
    voice.speak('ascienda nivel 120', 'es', 'LAN123');
    const [a, b] = spoken;
    expect(a?.voice).toBe(b?.voice);
    expect(a?.pitch).toBe(b?.pitch);
    expect(a?.rate).toBe(b?.rate);
    expect(a?.pitch).toBeGreaterThanOrEqual(0.85);
    expect(a?.pitch).toBeLessThanOrEqual(1.15);
    expect(a?.rate).toBeGreaterThanOrEqual(1);
    expect(a?.rate).toBeLessThanOrEqual(1.2);
  });

  it('elige entre las voces del idioma de la fraseología', () => {
    const { env, spoken } = fakeEnvironment();
    const voice = createPilotVoice(env);
    for (const key of ['LAN123', 'SKU45', 'JAT9', 'CCAPP']) voice.speak('roger', 'es', key);
    voice.speak('roger', 'en', 'LAN123');
    for (const u of spoken.slice(0, 4)) expect(u.lang.startsWith('es')).toBe(true);
    expect(spoken[4]?.lang).toBe('en-US');
    expect((spoken[0]?.voice as { name: string }).name).toBe(VOICES[hashOf('LAN123') % 3]?.name);
  });

  it('sin voces del idioma pide la voz por idioma y deja elegir al navegador', () => {
    const { env, spoken } = fakeEnvironment([{ name: 'Samantha', lang: 'en-US' }]);
    createPilotVoice(env).speak('rumbo 090', 'es', 'LAN123');
    expect(spoken[0]?.lang).toBe('es-CL');
    expect(spoken[0]?.voice).toBeNull();
  });

  it('sin Web Audio la voz sale igual, sin efecto', () => {
    const { env, spoken } = fakeEnvironment();
    createPilotVoice(env).speak('rumbo 090', 'es', 'LAN123');
    const u = spoken[0];
    expect(() => {
      u?.onstart?.();
      u?.onend?.();
    }).not.toThrow();
  });

  it('un texto vacío no se dice, y cancelar calla al piloto', () => {
    const fake = fakeEnvironment();
    const voice = createPilotVoice(fake.env);
    voice.speak('  ', 'es', 'LAN123');
    expect(fake.spoken).toEqual([]);
    voice.cancel();
    expect(fake.cancelled()).toBe(1);
  });

  it('cancelar corta el soplido aunque el navegador nunca avise el final', () => {
    const audio = fakeAudio();
    const fake = fakeEnvironment(VOICES, audio);
    const voice = createPilotVoice(fake.env);
    voice.speak('rumbo 090', 'es', 'LAN123');
    fake.spoken[0]?.onstart?.();
    const [hiss] = audio.hisses();
    expect(hiss?.started).toBe(true);
    expect(hiss?.disconnected).toBe(false);
    voice.cancel();
    expect(hiss?.disconnected).toBe(true);
    expect(hiss?.stops).toContain(0);
  });

  it('la transmisión siguiente apaga el soplido de la anterior', () => {
    const audio = fakeAudio();
    const fake = fakeEnvironment(VOICES, audio);
    const voice = createPilotVoice(fake.env);
    voice.speak('rumbo 090', 'es', 'LAN123');
    fake.spoken[0]?.onstart?.();
    // Sin `onend`: el navegador se comió el aviso de la primera.
    voice.speak('ascienda nivel 120', 'es', 'SKU45');
    fake.spoken[1]?.onstart?.();
    const [first, second] = audio.hisses();
    expect(first?.disconnected).toBe(true);
    expect(second?.disconnected).toBe(false);
    // Y cerrar la segunda no reabre nada: queda la frecuencia en silencio.
    fake.spoken[1]?.onend?.();
    expect(second?.disconnected).toBe(true);
  });

  it('el soplido lleva un techo programado, por si no llega ningún aviso', () => {
    const audio = fakeAudio();
    const fake = fakeEnvironment(VOICES, audio);
    createPilotVoice(fake.env).speak('rumbo 090', 'es', 'LAN123');
    fake.spoken[0]?.onstart?.();
    const ceiling = audio.hisses()[0]?.stops[0] ?? 0;
    expect(ceiling).toBeGreaterThan(0);
    expect(ceiling).toBeLessThanOrEqual(20);
  });

  it('un aviso de inicio que llega después de cancelar no enciende el soplido', () => {
    const audio = fakeAudio();
    const fake = fakeEnvironment(VOICES, audio);
    const voice = createPilotVoice(fake.env);
    voice.speak('rumbo 090', 'es', 'LAN123');
    voice.cancel();
    fake.spoken[0]?.onstart?.();
    expect(audio.hisses()).toEqual([]);
  });

  it('cerrar dos veces la misma transmisión no suena dos veces', () => {
    const audio = fakeAudio();
    const fake = fakeEnvironment(VOICES, audio);
    createPilotVoice(fake.env).speak('rumbo 090', 'es', 'LAN123');
    fake.spoken[0]?.onstart?.();
    const before = audio.hisses().length;
    fake.spoken[0]?.onend?.();
    const stops = audio.hisses()[0]?.stops.length ?? 0;
    fake.spoken[0]?.onerror?.();
    expect(audio.hisses().length).toBe(before);
    expect(audio.hisses()[0]?.stops.length).toBe(stops);
  });

  it('sin síntesis de voz no está disponible y no hace nada', () => {
    const voice = createPilotVoice({ synth: null, createUtterance: () => { throw new Error('no debe crearse'); }, createAudioContext: null });
    expect(voice.available).toBe(false);
    expect(() => voice.speak('rumbo 090', 'es', 'LAN123')).not.toThrow();
  });
});

describe('panel de comunicaciones', () => {
  afterEach(async () => {
    await i18n.changeLanguage('es');
  });

  const props = {
    target: 'LAN123',
    voiceOn: true,
    voiceAvailable: true,
    onVoiceChange: () => undefined,
    onSubmit: () => ({ ok: true }) as const,
  };

  function textOf(html: string): string {
    return html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  }

  it('muestra el registro con la hora de la simulación y quién habló', () => {
    const html = renderToStaticMarkup(
      <CommsPanel
        {...props}
        entries={[
          { id: '1', timeS: 3725, from: 'CONTROLLER', text: 'LAN123, vire a la izquierda rumbo 270' },
          { id: '2', timeS: 3731, from: 'PILOT', text: 'Vire a la izquierda rumbo 270, LAN123' },
        ]}
      />,
    );
    expect(html).toContain('role="log"');
    const text = textOf(html);
    expect(text).toContain('01:02:05');
    expect(text).toContain('LAN123, vire a la izquierda rumbo 270');
    expect(text).toContain('01:02:11');
    expect(text).not.toContain(i18n.t('comms.empty'));
  });

  it('una alerta queda en el registro como tal, no como un aviso más de la frecuencia (N-13)', () => {
    const html = renderToStaticMarkup(
      <CommsPanel {...props} entries={[{ id: '1', timeS: 120, from: 'ALERT', text: 'STCA: LAN123 / SKU456, separadas 3.4 NM.' }]} />,
    );
    const text = textOf(html);
    expect(text).toContain('00:02:00');
    expect(text).toContain(i18n.t('comms.from.ALERT'));
    expect(text).toContain('STCA: LAN123 / SKU456, separadas 3.4 NM.');
    expect(text).not.toContain(i18n.t('comms.from.SYSTEM'));
  });

  it('sin transmisiones dice qué hacer, y sin pista elegida pide el indicativo', () => {
    const text = textOf(renderToStaticMarkup(<CommsPanel {...props} target={null} entries={[]} />));
    expect(text).toContain(i18n.t('comms.empty'));
    expect(text).toContain(i18n.t('comms.noTarget'));
  });

  it('no tiene un selector de idioma propio: la radio sigue al de la interfaz (D-10)', () => {
    const html = renderToStaticMarkup(<CommsPanel {...props} entries={[]} />);
    expect(html).not.toContain('<select');
  });

  it('sin síntesis de voz, la casilla de voz queda deshabilitada', () => {
    const html = renderToStaticMarkup(<CommsPanel {...props} voiceAvailable={false} entries={[]} />);
    expect(html).toMatch(/<input type="checkbox" disabled=""/);
  });

  it('los errores de la línea se explican en los dos idiomas', async () => {
    for (const language of ['es', 'en'] as const) {
      await i18n.changeLanguage(language);
      const messages = problemMessages(
        {
          ok: false,
          noTarget: false,
          errors: [
            { token: 'zz', problem: 'UNKNOWN_COMMAND', command: null },
            { token: 'r', problem: 'MISSING_VALUE', command: 'HEADING' },
          ],
        },
        i18n.t,
      );
      expect(messages).toHaveLength(2);
      expect(messages[0]).toContain('zz');
      expect(messages[1]).toContain(i18n.t('comms.commands.HEADING'));
      for (const m of messages) expect(m).not.toMatch(/comms\.|\{\{/);
    }
  });

  it('sin destinatario lo dice primero, y no repite que falta la orden', () => {
    const messages = problemMessages({ ok: false, noTarget: true, errors: [{ token: '', problem: 'NO_COMMANDS', command: null }] }, i18n.t);
    expect(messages).toEqual([i18n.t('comms.errors.NO_TARGET')]);
  });
});

describe('la radio habla el idioma del HUD (D-10)', () => {
  afterEach(async () => {
    await i18n.changeLanguage('es');
  });

  const silent = createPilotVoice({ synth: null, createUtterance: () => { throw new Error('no debe crearse'); }, createAudioContext: null });
  const nav = base();

  function Probe() {
    const radio = useRadio({ nav, frame: null, selected: null, variationDeg: null, send: null, voice: silent });
    return <output>{radio.language}</output>;
  }

  it('toma el idioma de la interfaz, y el español si la interfaz está en otro', () => {
    expect(radioLanguage('en')).toBe('en');
    expect(radioLanguage('es')).toBe('es');
    expect(radioLanguage('fr')).toBe('es');
    expect(radioLanguage(undefined)).toBe('es');
  });

  it('cambiar el idioma del HUD cambia el de la radio, sin otro ajuste', async () => {
    await i18n.changeLanguage('en');
    expect(renderToStaticMarkup(<Probe />)).toBe('<output>en</output>');
    await i18n.changeLanguage('es');
    expect(renderToStaticMarkup(<Probe />)).toBe('<output>es</output>');
  });
});

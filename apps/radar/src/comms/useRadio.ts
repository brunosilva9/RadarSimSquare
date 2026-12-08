/**
 * Estado de las comunicaciones del puesto (N-07): arma la transmisión desde la línea de órdenes,
 * la manda al Web Worker y, cuando el piloto contesta, escribe y dice la colación.
 */

import { useCallback, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { readback, sayCallsign, transmission, type Language, type SpokenInstruction, type TelephonyLookup } from '@atcsims-radar/comms';
import type { ScopeFrame } from '@atcsims-radar/scope';
import { DT_S } from '@atcsims-radar/sim';

import type { SubmitResult } from '../components/CommsPanel.js';
import type { NavBase } from '../navdata/types.js';
import type { ReplyMessage, TransmitMessage } from '../session/protocol.js';
import { prepare, type CommsEntry } from './controller.js';
import { storedPhraseology, storedVoice, storePhraseology, storeVoice } from './preferences.js';
import { createPilotVoice, type PilotVoice } from './voice.js';

/** Líneas que guarda el registro: unos minutos de frecuencia. */
const LOG_LIMIT = 200;

interface Sent {
  readonly callsign: string;
  readonly spoken: readonly SpokenInstruction[];
  /** El idioma de la transmisión: la colación sale en el mismo aunque el usuario lo cambie. */
  readonly language: Language;
}

export interface RadioInput {
  readonly nav: NavBase;
  readonly frame: ScopeFrame | null;
  readonly selected: number | null;
  readonly variationDeg: number | null;
  readonly send: ((message: Omit<TransmitMessage, 'type'>) => void) | null;
  /** Para probarlo sin navegador. */
  readonly voice?: PilotVoice;
}

export function useRadio(input: RadioInput) {
  const { t } = useTranslation();
  const [entries, setEntries] = useState<CommsEntry[]>([]);
  const [language, setLanguageState] = useState<Language>(storedPhraseology);
  const [voiceOn, setVoiceOnState] = useState<boolean>(storedVoice);
  const voice = useMemo(() => input.voice ?? createPilotVoice(), [input.voice]);
  const sent = useRef(new Map<string, Sent>());
  const counter = useRef(0);
  const voiceOnRef = useRef(voiceOn);
  voiceOnRef.current = voiceOn;

  const telephonyOf: TelephonyLookup = useMemo(() => {
    const byPrefix = new Map(input.nav.operators.map((o) => [o.icaoPrefix.toUpperCase(), o.telephony ?? null]));
    return (prefix) => byPrefix.get(prefix.toUpperCase()) ?? null;
  }, [input.nav.operators]);

  const log = useCallback((entry: Omit<CommsEntry, 'id'>) => {
    const id = `e${++counter.current}`;
    setEntries((list) => [...list, { ...entry, id }].slice(-LOG_LIMIT));
  }, []);

  const submit = useCallback(
    (line: string): SubmitResult => {
      const outcome = prepare({ line, frame: input.frame, selected: input.selected, variationDeg: input.variationDeg });
      if (!outcome.ok) return outcome;
      if (input.send === null) return { ok: false, errors: [], noTarget: true };
      const { callsign, spoken, instructions } = outcome.prepared;
      const transmissionId = `tx${++counter.current}`;
      sent.current.set(transmissionId, { callsign, spoken, language });
      log({ timeS: input.frame?.timeS ?? 0, from: 'CONTROLLER', text: transmission(sayCallsign(callsign, telephonyOf, language), spoken, language).text });
      input.send({ transmissionId, callsign, instructions });
      return { ok: true };
    },
    [input, language, log, telephonyOf],
  );

  const onReply = useCallback(
    (message: ReplyMessage) => {
      const tx = sent.current.get(message.transmissionId);
      if (tx === undefined) return;
      sent.current.delete(message.transmissionId);
      const callsign = sayCallsign(tx.callsign, telephonyOf, tx.language);
      const answers = tx.spoken.map((part, i) => ({ ...part, accepted: message.answers[i]?.accepted ?? false }));
      const phrase = readback(callsign, answers, tx.language);
      const timeS = message.step * DT_S;
      log({ timeS, from: 'PILOT', text: phrase.text });
      const reasons = message.answers
        .map((a) => a.problem)
        .filter((p): p is NonNullable<typeof p> => p !== null)
        .map((p) => t(`comms.problems.${p}`));
      if (reasons.length > 0) log({ timeS, from: 'SYSTEM', text: t('comms.unable', { callsign: tx.callsign, reasons: reasons.join(', ') }) });
      if (voiceOnRef.current) voice.speak(phrase.speech, tx.language, tx.callsign);
    },
    [log, t, telephonyOf, voice],
  );

  const onNoReply = useCallback(
    (transmissionId: string) => {
      const tx = sent.current.get(transmissionId);
      sent.current.delete(transmissionId);
      if (tx !== undefined) log({ timeS: input.frame?.timeS ?? 0, from: 'SYSTEM', text: t('comms.noReply', { callsign: tx.callsign }) });
    },
    [input.frame, log, t],
  );

  const reset = useCallback(() => {
    sent.current.clear();
    voice.cancel();
    setEntries([]);
  }, [voice]);

  const setLanguage = useCallback((next: Language) => {
    storePhraseology(next);
    setLanguageState(next);
  }, []);

  const setVoiceOn = useCallback(
    (on: boolean) => {
      storeVoice(on);
      setVoiceOnState(on);
      if (!on) voice.cancel();
    },
    [voice],
  );

  return { entries, language, setLanguage, voiceOn, setVoiceOn, voiceAvailable: voice.available, submit, onReply, onNoReply, reset };
}

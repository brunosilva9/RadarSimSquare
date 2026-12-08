/**
 * Panel de comunicaciones (CU-14, N-07): la línea de órdenes, su ayuda y el registro de lo que dijo
 * el controlador y lo que colacionaron los pilotos.
 */

import { useEffect, useId, useRef, useState, type FormEvent, type RefObject } from 'react';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';

import { COMMANDS, LANGUAGES, type CommandError, type Language } from '@atcsims-radar/comms';

import type { CommsEntry } from '../comms/controller.js';
import styles from './CommsPanel.module.css';

export type SubmitResult = { readonly ok: true } | { readonly ok: false; readonly errors: readonly CommandError[]; readonly noTarget: boolean };

export interface CommsPanelProps {
  readonly entries: readonly CommsEntry[];
  /** Indicativo de la pista seleccionada: recibe una línea sin indicativo. */
  readonly target: string | null;
  readonly language: Language;
  readonly onLanguageChange: (language: Language) => void;
  readonly voiceOn: boolean;
  readonly voiceAvailable: boolean;
  readonly onVoiceChange: (on: boolean) => void;
  readonly onSubmit: (line: string) => SubmitResult;
  readonly inputRef?: RefObject<HTMLInputElement | null>;
}

/**
 * Qué decirle al controlador de una línea que no salió. Sin destinatario, eso va primero; «no hay
 * órdenes» sobra si además falta el indicativo.
 */
export function problemMessages(result: Extract<SubmitResult, { ok: false }>, t: TFunction): string[] {
  const messages: string[] = result.errors
    .filter((e) => e.problem !== 'NO_COMMANDS' || !result.noTarget)
    .map((e) =>
      t(`comms.errors.${e.problem}`, {
        token: e.token,
        command: e.command === null ? '' : t(`comms.commands.${e.command}`),
      }),
    );
  if (result.noTarget) messages.unshift(t('comms.errors.NO_TARGET'));
  return messages;
}

function clock(seconds: number): string {
  const s = Math.floor(seconds);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
}

export function CommsPanel(props: CommsPanelProps) {
  const { t } = useTranslation();
  const [line, setLine] = useState('');
  const [problems, setProblems] = useState<string[]>([]);
  const [helpOpen, setHelpOpen] = useState(false);
  const logRef = useRef<HTMLOListElement | null>(null);
  const inputId = useId();
  const errorId = useId();
  const helpId = useId();

  // El registro muestra siempre lo último, como una radio.
  useEffect(() => {
    const log = logRef.current;
    if (log !== null) log.scrollTop = log.scrollHeight;
  }, [props.entries.length]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (line.trim() === '') return;
    const result = props.onSubmit(line);
    if (result.ok) {
      setLine('');
      setProblems([]);
      return;
    }
    setProblems(problemMessages(result, t));
  };

  return (
    <section className={styles.panel} aria-label={t('comms.title')}>
      <div className={styles.head}>
        <h2 className={styles.title}>{t('comms.title')}</h2>
        <label className={styles.inline}>
          {t('comms.language')}
          <select value={props.language} onChange={(e) => props.onLanguageChange(e.target.value as Language)}>
            {LANGUAGES.map((l) => (
              <option key={l} value={l}>
                {t(`comms.languages.${l}`)}
              </option>
            ))}
          </select>
        </label>
        <label className={styles.inline} title={props.voiceAvailable ? t('comms.voiceHint') : t('comms.voiceUnavailable')}>
          <input
            type="checkbox"
            checked={props.voiceOn && props.voiceAvailable}
            disabled={!props.voiceAvailable}
            onChange={(e) => props.onVoiceChange(e.target.checked)}
          />
          {t('comms.voice')}
        </label>
        <button
          type="button"
          className={styles.link}
          aria-expanded={helpOpen}
          aria-controls={helpId}
          onClick={() => setHelpOpen((o) => !o)}
        >
          {helpOpen ? t('comms.hideHelp') : t('comms.showHelp')}
        </button>
      </div>

      <div className={styles.body}>
        <ol ref={logRef} className={styles.log} role="log" aria-live="polite" aria-label={t('comms.log')}>
          {props.entries.length === 0 ? <li className={styles.empty}>{t('comms.empty')}</li> : null}
          {props.entries.map((entry) => (
            <li key={entry.id} className={styles[entry.from]}>
              <span className={styles.time}>{clock(entry.timeS)}</span>
              <span className={styles.who}>{t(`comms.from.${entry.from}`)}</span>
              <span className={styles.text}>{entry.text}</span>
            </li>
          ))}
        </ol>

        {helpOpen ? (
          <div id={helpId} className={styles.help}>
            <p className={styles.helpLead}>{t('comms.helpLead')}</p>
            <dl className={styles.commands}>
              {COMMANDS.map((c) => (
                <div key={c.id} className={styles.command}>
                  <dt>{c.example}</dt>
                  <dd>{t(`comms.commands.${c.id}`)}</dd>
                </div>
              ))}
            </dl>
            <p className={styles.helpNote}>{t('comms.helpNote')}</p>
          </div>
        ) : null}
      </div>

      <form className={styles.form} onSubmit={submit}>
        <label htmlFor={inputId} className={styles.prompt}>
          {props.target ?? t('comms.noTarget')}
        </label>
        <input
          id={inputId}
          ref={props.inputRef}
          className={styles.input}
          value={line}
          onChange={(e) => setLine(e.target.value)}
          placeholder={props.target === null ? t('comms.placeholderCallsign') : t('comms.placeholder')}
          autoComplete="off"
          spellCheck={false}
          aria-invalid={problems.length > 0}
          aria-describedby={problems.length > 0 ? errorId : undefined}
        />
        <button type="submit" className={styles.send}>
          {t('comms.send')}
        </button>
      </form>
      {problems.length > 0 ? (
        <ul id={errorId} className={styles.problems} role="alert">
          {problems.map((p, i) => (
            <li key={i}>{p}</li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

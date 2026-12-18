/**
 * Cierre del ejercicio individual (N-08): el resumen, si el registro repite igual y qué hacer con
 * él. Guardarlo en la base es una acción del alumno, no algo que pase solo: un ejercicio de prueba
 * no deja un documento en `radarRuns`.
 */

import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { runFile, runFileName, saveRunErrorOf, type ClosedRun, type RunFile, type SaveRunError } from '../runs/record.js';
import { exerciseClock } from '../world/definition.js';
import styles from './RunClosing.module.css';

export interface RunClosingProps {
  readonly run: ClosedRun;
  /** Guarda en `radarRuns` y devuelve el id del documento. */
  readonly onSave: (file: RunFile) => Promise<string>;
  readonly onRepeat: () => void;
  readonly onNewExercise: () => void;
}

type SaveState =
  | { readonly kind: 'IDLE' }
  | { readonly kind: 'SAVING' }
  | { readonly kind: 'SAVED'; readonly id: string }
  | { readonly kind: 'FAILED'; readonly reason: SaveRunError };

const SUMMARY_FIELDS = ['aircraft', 'instructions', 'readbacks', 'unable', 'tracksDropped', 'stcaAlerts', 'levelAlerts'] as const;

export function RunClosing({ run, onSave, onRepeat, onNewExercise }: RunClosingProps) {
  const { t } = useTranslation();
  const file = useMemo(() => runFile(run), [run]);
  const [save, setSave] = useState<SaveState>({ kind: 'IDLE' });
  const { summary, definition } = run;
  const source = definition.source;

  const span = {
    from: exerciseClock(definition.startTime, 0).slice(0, 5),
    to: exerciseClock(definition.startTime, summary.durationS).slice(0, 5),
  };
  const scenario =
    source.kind === 'DEMO'
      ? t('run.scenario.DEMO', { count: source.count })
      : source.kind === 'GENERATED'
        ? t('run.scenario.GENERATED', { configuration: source.configuration, seed: source.request.seed, ...span })
        : t('run.scenario.ATCSIMS', {
            name: source.name,
            origin: t(`setup.atcsims.origins.${source.origin.kind}`),
            configuration: source.configuration,
            ...span,
          });

  const doSave = () => {
    setSave({ kind: 'SAVING' });
    onSave(file).then(
      (id) => setSave({ kind: 'SAVED', id }),
      (err: unknown) => setSave({ kind: 'FAILED', reason: saveRunErrorOf(err) }),
    );
  };

  const download = () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(file, null, 1)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = runFileName(file, new Date());
    link.click();
    // El navegador ya tomó el archivo; la URL no se necesita más.
    setTimeout(() => URL.revokeObjectURL(url), 0);
  };

  return (
    <div className={styles.closing}>
      <header>
        <p className={styles.eyebrow}>{t(`run.eyebrow.${file.mode}`)}</p>
        <h1 className={styles.title}>{t('run.title')}</h1>
        <p className={styles.lead}>{scenario}</p>
      </header>

      <section aria-label={t('run.summaryLabel')}>
        <dl className={styles.summary}>
          <div className={styles.item}>
            <dt>{t('run.fields.duration')}</dt>
            <dd className={styles.value}>{exerciseClock(null, summary.durationS)}</dd>
          </div>
          {SUMMARY_FIELDS.map((field) => (
            <div key={field} className={styles.item}>
              <dt>{t(`run.fields.${field}`)}</dt>
              <dd className={styles.value}>{summary[field]}</dd>
            </div>
          ))}
        </dl>
        <p className={styles.note}>{t('run.notYet')}</p>
      </section>

      {run.replay.matches ? (
        <p className={styles.replayOk}>{t('run.replayOk', { hash: run.replay.hash })}</p>
      ) : (
        <p className={styles.replayBad} role="alert">
          {t('run.replayBad', { hash: run.replay.hash, expected: run.log.finalHash })}
        </p>
      )}
      <p className={styles.note}>{t('run.positions')}</p>

      <div className={styles.actions}>
        <button type="button" className={styles.primary} disabled={save.kind === 'SAVING' || save.kind === 'SAVED'} onClick={doSave}>
          {save.kind === 'SAVING' ? t('run.saving') : t('run.save')}
        </button>
        <button type="button" className={styles.secondary} onClick={download}>
          {t('run.download')}
        </button>
        <button type="button" className={styles.secondary} onClick={onRepeat}>
          {t('run.repeat')}
        </button>
        <button type="button" className={styles.secondary} onClick={onNewExercise}>
          {t('run.newExercise')}
        </button>
      </div>
      <div aria-live="polite">
        {save.kind === 'SAVED' ? <p className={styles.saved}>{t('run.saved', { id: save.id })}</p> : null}
        {save.kind === 'FAILED' ? <p className={styles.failed}>{t(`run.errors.${save.reason}`)}</p> : null}
      </div>
    </div>
  );
}

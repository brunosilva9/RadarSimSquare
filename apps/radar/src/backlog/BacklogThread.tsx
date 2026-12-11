/**
 * Los comentarios de un ítem del backlog, o la sección «Sugerencias y errores» (N-14).
 *
 * En un ítem, el ATC deja la fuente de un valor, una observación o una duda sobre un punto del
 * alcance, para que quien lo implemente la lea antes de empezar. En «Sugerencias y errores» deja
 * lo que no es de un ítem, y cada entrada dice si es una recomendación, una sugerencia o un error:
 * con eso, quien revisa el backlog decide si corrige o abre un ítem. Cada autor edita o borra solo
 * lo suyo; las reglas lo exigen, esta pantalla solo no ofrece el botón.
 *
 * No escribe en Firestore por su cuenta: recibe las acciones, para poder dibujarlo sin red.
 */

import { type FormEvent, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { FEEDBACK_KINDS, linkify, type BacklogComment, type FeedbackKind } from './backlog.js';
import { COMMENT_MAX_LENGTH } from './comments.js';
import styles from './BacklogThread.module.css';

export interface ThreadActions {
  readonly add: (text: string, kind: FeedbackKind | null) => Promise<void>;
  readonly edit: (id: string, text: string) => Promise<void>;
  readonly remove: (id: string) => Promise<void>;
}

export interface BacklogThreadProps {
  readonly itemId: string;
  readonly comments: readonly BacklogComment[];
  /** El uid de quien está conectado: decide qué comentarios puede editar. */
  readonly uid: string;
  /** false para un ítem cerrado: se leen sus comentarios, pero ya no se agregan. */
  readonly canAdd: boolean;
  /** «Sugerencias y errores»: cada entrada lleva su tipo, que se elige al escribirla. */
  readonly feedback: boolean;
  readonly actions: ThreadActions;
}

const KIND_CLASS: Readonly<Record<FeedbackKind, string | undefined>> = {
  recomendacion: styles.kindRecomendacion,
  sugerencia: styles.kindSugerencia,
  error: styles.kindError,
};

export function BacklogThread({ itemId, comments, uid, canAdd, feedback, actions }: BacklogThreadProps) {
  const { t, i18n } = useTranslation();
  const [draft, setDraft] = useState('');
  // Sin valor inicial: un tipo puesto por defecto se queda mal puesto cuando nadie lo cambia.
  const [kind, setKind] = useState<FeedbackKind | null>(null);
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dates = useMemo(() => new Intl.DateTimeFormat(i18n.language, { dateStyle: 'medium', timeStyle: 'short' }), [i18n.language]);

  /** Corre una escritura y avisa si falla, con la causa más probable. */
  const write = async (action: () => Promise<void>): Promise<boolean> => {
    setBusy(true);
    setError(null);
    try {
      await action();
      return true;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setError(/permission/i.test(message) ? t('backlog.thread.errorPermission') : t('backlog.thread.errorGeneric', { message }));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    if (text === '' || (feedback && kind === null)) return;
    if (await write(() => actions.add(text, feedback ? kind : null))) {
      setDraft('');
      setKind(null);
    }
  };

  const saveEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (editing === null || editing.text.trim() === '') return;
    const { id, text } = editing;
    if (await write(() => actions.edit(id, text.trim()))) setEditing(null);
  };

  const remove = async (c: BacklogComment) => {
    if (!window.confirm(t('backlog.thread.confirmRemove'))) return;
    await write(() => actions.remove(c.id));
  };

  const empty = feedback ? 'backlog.thread.emptyFeedback' : canAdd ? 'backlog.thread.emptyItem' : 'backlog.thread.emptyClosed';
  const missingKind = feedback && kind === null;

  return (
    <section className={styles.thread} aria-labelledby={`thread-${itemId}`}>
      <h4 id={`thread-${itemId}`} className={styles.heading}>
        {feedback ? t('backlog.thread.headingFeedback') : t('backlog.thread.heading')} <span className={styles.count}>{comments.length}</span>
      </h4>

      {comments.length === 0 ? (
        <p className={styles.empty}>{t(empty)}</p>
      ) : (
        <ol className={styles.list}>
          {comments.map((c) => {
            const own = c.authorUid === uid;
            const isEditing = editing?.id === c.id;
            return (
              <li key={c.id} className={styles.comment}>
                <div className={styles.meta}>
                  {c.kind !== null ? <span className={KIND_CLASS[c.kind]}>{t(`backlog.kinds.${c.kind}`)}</span> : null}
                  <span className={styles.author}>{c.authorEmail || t('backlog.thread.noAuthor')}</span>
                  <time dateTime={new Date(c.createdAt).toISOString()}>{dates.format(c.createdAt)}</time>
                  {c.updatedAt - c.createdAt > 1000 ? <span title={dates.format(c.updatedAt)}>{t('backlog.thread.edited')}</span> : null}
                </div>

                {isEditing ? (
                  <form className={styles.form} onSubmit={(e) => void saveEdit(e)}>
                    <label className={styles.srOnly} htmlFor={`edit-${c.id}`}>
                      {t('backlog.thread.editLabel')}
                    </label>
                    <textarea
                      id={`edit-${c.id}`}
                      className={styles.textarea}
                      rows={4}
                      maxLength={COMMENT_MAX_LENGTH}
                      value={editing.text}
                      onChange={(e) => setEditing({ id: c.id, text: e.target.value })}
                    />
                    <div className={styles.formActions}>
                      <button type="button" className={styles.secondary} disabled={busy} onClick={() => setEditing(null)}>
                        {t('backlog.thread.cancel')}
                      </button>
                      <button type="submit" className={styles.primary} disabled={busy || editing.text.trim() === ''}>
                        {t('backlog.thread.save')}
                      </button>
                    </div>
                  </form>
                ) : (
                  <p className={styles.text}>
                    {linkify(c.text).map((part, i) =>
                      part.kind === 'link' ? (
                        <a key={i} href={part.href} target="_blank" rel="noopener noreferrer">
                          {part.href}
                        </a>
                      ) : (
                        <span key={i}>{part.text}</span>
                      ),
                    )}
                  </p>
                )}

                {own && !isEditing ? (
                  <div className={styles.commentActions}>
                    <button type="button" className={styles.link} disabled={busy} onClick={() => setEditing({ id: c.id, text: c.text })}>
                      {t('backlog.thread.edit')}
                    </button>
                    <button type="button" className={styles.linkDanger} disabled={busy} onClick={() => void remove(c)}>
                      {t('backlog.thread.remove')}
                    </button>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ol>
      )}

      {canAdd ? (
        <form className={styles.form} onSubmit={(e) => void submit(e)}>
          {feedback ? (
            <fieldset className={styles.kinds}>
              <legend className={styles.label}>{t('backlog.thread.kind')}</legend>
              {FEEDBACK_KINDS.map((k) => (
                <label key={k} className={styles.kindOption}>
                  <input type="radio" name={`kind-${itemId}`} value={k} checked={kind === k} onChange={() => setKind(k)} />
                  {t(`backlog.kinds.${k}`)}
                </label>
              ))}
            </fieldset>
          ) : null}
          <label className={styles.label} htmlFor={`new-${itemId}`}>
            {feedback ? t('backlog.thread.newFeedback') : t('backlog.thread.newItem')}
          </label>
          <textarea
            id={`new-${itemId}`}
            className={styles.textarea}
            rows={4}
            maxLength={COMMENT_MAX_LENGTH}
            placeholder={feedback ? t('backlog.thread.placeholderFeedback') : t('backlog.thread.placeholderItem')}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
          />
          <div className={styles.formActions}>
            <span className={styles.chars}>
              {draft.length} / {COMMENT_MAX_LENGTH}
            </span>
            {missingKind && draft.trim() !== '' ? <span className={styles.hint}>{t('backlog.thread.chooseKind')}</span> : null}
            <button type="submit" className={styles.primary} disabled={busy || draft.trim() === '' || missingKind}>
              {busy ? t('backlog.thread.saving') : feedback ? t('backlog.thread.submitFeedback') : t('backlog.thread.submitItem')}
            </button>
          </div>
        </form>
      ) : null}

      {error !== null ? (
        <p className={styles.error} role="alert">
          {error}
        </p>
      ) : null}
    </section>
  );
}

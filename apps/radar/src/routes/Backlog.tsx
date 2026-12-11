/**
 * `#/backlog`: lo planificado para el radar y lo que deja el ATC, solo para admin (N-14).
 *
 * El texto es docs/BACKLOG.md incorporado al build: se ve lo que quedó en la última publicación y
 * no se edita desde aquí, porque el backlog cambia solo por commit. Lo que sí se escribe aquí son
 * los comentarios de cada ítem y «Sugerencias y errores», para lo que no es de ningún ítem. Esa
 * sección va primero y es la que se abre al entrar: es lo que el ATC viene a escribir más seguido.
 *
 * Se carga bajo demanda (App.tsx): el markdown y su conversor no los necesita nadie más.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';

import backlogSource from '../../../../docs/BACKLOG.md?raw';
import { FEEDBACK_ITEM, groupComments, parseBacklog, renderBacklogMarkdown, type BacklogComment, type BacklogItem } from '../backlog/backlog.js';
import { BacklogThread, type ThreadActions } from '../backlog/BacklogThread.js';
import { addComment, editComment, listComments, removeComment, type CommentAuthor } from '../backlog/comments.js';
import { db } from '../lib/firebase.js';
import type { RoleState } from '../state/role.js';
import styles from './Backlog.module.css';
import shared from './shared.module.css';

export type CommentsState =
  | { readonly status: 'loading' }
  | { readonly status: 'ready'; readonly list: readonly BacklogComment[] }
  | { readonly status: 'error'; readonly permission: boolean; readonly message: string };

const ITEMS: readonly BacklogItem[] = parseBacklog(backlogSource);

export interface BacklogProps {
  readonly role: RoleState;
  /** Quien inició sesión: firma los comentarios. */
  readonly user: CommentAuthor;
}

export function Backlog({ role, user }: BacklogProps) {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const [comments, setComments] = useState<CommentsState>({ status: 'loading' });
  const admin = role.status === 'ready' && role.role === 'admin';

  const load = useCallback(async () => {
    try {
      setComments({ status: 'ready', list: await listComments(db) });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setComments({ status: 'error', permission: /permission/i.test(message), message });
    }
  }, []);

  useEffect(() => {
    if (admin) void load();
  }, [admin, load]);

  const selectedId = params.get('item') ?? FEEDBACK_ITEM;

  const actions = useMemo((): ThreadActions => {
    const author = { uid: user.uid, email: user.email };
    // Después de cada escritura se vuelve a leer la colección: es chica y así se ve lo que quedó.
    return {
      add: async (text, kind) => {
        await addComment(db, selectedId, text, author, kind, Date.now());
        await load();
      },
      edit: async (id, text) => {
        await editComment(db, id, text, Date.now());
        await load();
      },
      remove: async (id) => {
        await removeComment(db, id);
        await load();
      },
    };
  }, [user.uid, user.email, selectedId, load]);

  if (role.status === 'loading') return <p className={shared.note}>{t('backlog.checkingRole')}</p>;
  if (!admin) {
    return (
      <div className={shared.page}>
        <div className={shared.notice}>{t('backlog.adminOnly')}</div>
      </div>
    );
  }

  return (
    <BacklogView
      items={ITEMS}
      comments={comments}
      selectedId={selectedId}
      onSelect={(id) => setParams({ item: id }, { replace: true })}
      uid={user.uid}
      actions={actions}
    />
  );
}

export interface BacklogViewProps {
  readonly items: readonly BacklogItem[];
  readonly comments: CommentsState;
  /** El ítem abierto, o FEEDBACK_ITEM. */
  readonly selectedId: string;
  readonly onSelect: (id: string) => void;
  readonly uid: string;
  readonly actions: ThreadActions;
}

/** La pantalla sin Firebase ni rutas, para poder dibujarla en las pruebas. */
export function BacklogView({ items, comments, selectedId, onSelect, uid, actions }: BacklogViewProps) {
  const { t, i18n } = useTranslation();

  const grouped = useMemo(
    () =>
      groupComments(
        comments.status === 'ready' ? comments.list : [],
        items.map((i) => i.id),
      ),
    [comments, items],
  );

  const feedbackSelected = selectedId === FEEDBACK_ITEM;
  const item = items.find((i) => i.id === selectedId) ?? null;
  const closedSelected = item === null && grouped.closed.has(selectedId);
  const html = useMemo(() => (item === null ? '' : renderBacklogMarkdown(item.body)), [item]);
  const thread = feedbackSelected ? grouped.feedback : (grouped.byItem.get(selectedId) ?? grouped.closed.get(selectedId) ?? []);

  const count = (n: number) =>
    n > 0 ? (
      <span className={styles.entryCount} aria-label={t('backlog.count', { count: n })}>
        {n}
      </span>
    ) : null;

  const entry = (id: string, title: string | null) => (
    <li key={id}>
      <button
        type="button"
        className={id === selectedId ? styles.entryOn : styles.entry}
        aria-current={id === selectedId ? 'true' : undefined}
        onClick={() => onSelect(id)}
      >
        <span className={styles.entryId}>{id}</span>
        <span className={styles.entryTitle}>{title ?? t('backlog.closedTitle')}</span>
        {count((grouped.byItem.get(id) ?? grouped.closed.get(id) ?? []).length)}
      </button>
    </li>
  );

  return (
    <div className={shared.page}>
      <header className={shared.pageHead}>
        <div>
          <p className={shared.eyebrow}>{t('backlog.eyebrow')}</p>
          <h2 className={shared.pageTitle}>{t('backlog.title')}</h2>
          <p className={shared.lead}>{t('backlog.lead')}</p>
        </div>
      </header>

      {comments.status === 'error' ? (
        <div className={shared.notice} role="alert">
          <strong>{t('backlog.loadError')}</strong> {comments.permission ? t('backlog.loadErrorPermission') : comments.message}
        </div>
      ) : null}

      <div className={styles.layout}>
        <nav className={styles.index} aria-label={t('backlog.indexLabel')}>
          <div className={styles.group}>
            <h3 className={styles.groupTitle}>
              {t('backlog.feedbackGroup')}
              <span className={styles.groupHint}>{t('backlog.feedbackHint')}</span>
            </h3>
            <ul className={styles.entries}>
              <li>
                <button
                  type="button"
                  className={feedbackSelected ? styles.entryOn : styles.entry}
                  aria-current={feedbackSelected ? 'true' : undefined}
                  onClick={() => onSelect(FEEDBACK_ITEM)}
                >
                  <span className={styles.entryTitleWide}>{t('backlog.feedbackTitle')}</span>
                  {count(grouped.feedback.length)}
                </button>
              </li>
            </ul>
          </div>
          {(['next', 'maybe'] as const).map((level) => (
            <div key={level} className={styles.group}>
              <h3 className={styles.groupTitle}>
                {t(`backlog.${level}`)}
                <span className={styles.groupHint}>{t(`backlog.${level}Hint`)}</span>
              </h3>
              <ul className={styles.entries}>{items.filter((i) => i.level === level).map((i) => entry(i.id, i.title))}</ul>
            </div>
          ))}
          {grouped.closed.size > 0 ? (
            <div className={styles.group}>
              <h3 className={styles.groupTitle}>
                {t('backlog.closed')}
                <span className={styles.groupHint}>{t('backlog.closedHint')}</span>
              </h3>
              <ul className={styles.entries}>{[...grouped.closed.keys()].map((id) => entry(id, null))}</ul>
            </div>
          ) : null}
        </nav>

        <article className={styles.detail}>
          {feedbackSelected ? (
            <header className={styles.detailHead}>
              <p className={shared.eyebrow}>{t('backlog.feedbackGroup')}</p>
              <h3 className={styles.detailTitle}>{t('backlog.feedbackTitle')}</h3>
              <p className={shared.note}>{t('backlog.feedbackIntro')}</p>
            </header>
          ) : item !== null ? (
            <>
              <header className={styles.detailHead}>
                <p className={styles.detailId}>
                  {item.id}
                  {item.formerId !== null ? ` (${item.formerId})` : ''}
                  <span className={item.level === 'next' ? styles.levelNext : styles.levelMaybe}>{t(`backlog.${item.level}`)}</span>
                </p>
                <h3 className={styles.detailTitle}>{item.title}</h3>
                {i18n.language !== 'es' ? <p className={styles.language}>{t('backlog.writtenInSpanish')}</p> : null}
              </header>
              <div className={styles.markdown} lang="es" dangerouslySetInnerHTML={{ __html: html }} />
            </>
          ) : closedSelected ? (
            <header className={styles.detailHead}>
              <p className={styles.detailId}>{selectedId}</p>
              <h3 className={styles.detailTitle}>{t('backlog.closedTitle')}</h3>
              <p className={shared.note}>{t('backlog.closedNote')}</p>
            </header>
          ) : (
            <p className={shared.note}>{t('backlog.missing', { id: selectedId })}</p>
          )}

          {feedbackSelected || item !== null || closedSelected ? (
            comments.status === 'loading' ? (
              <p className={shared.note}>{t('backlog.loadingComments')}</p>
            ) : comments.status === 'ready' ? (
              <BacklogThread
                key={selectedId}
                itemId={selectedId}
                comments={thread}
                uid={uid}
                canAdd={feedbackSelected || item !== null}
                feedback={feedbackSelected}
                actions={actions}
              />
            ) : null
          ) : null}
        </article>
      </div>
    </div>
  );
}

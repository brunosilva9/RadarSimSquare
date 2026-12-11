/**
 * Los comentarios del backlog del radar, en Firestore (colección `radarBacklogComments`, ID
 * automático). N-14.
 *
 * Tienen la forma de `backlogComments` de ATCsimS, pero van en una colección propia porque los
 * identificadores de los dos backlogs se repiten (los dos tienen un N-13). Los lee y escribe solo
 * admin, y cada autor modifica o borra solo los suyos: lo exige el `firestore.rules` de ATCsimS,
 * no esta pantalla. Desde el repositorio se leen con `tools/backlog-comments.mjs`.
 *
 * Recibe la base como parámetro, igual que `multi/firestore.ts`, para probarla en el emulador.
 */

import { addDoc, collection, deleteDoc, doc, getDocs, updateDoc, type DocumentData, type Firestore } from 'firebase/firestore';

import { FEEDBACK_ITEM, feedbackKindOf, type BacklogComment, type FeedbackKind } from './backlog.js';

export const BACKLOG_COMMENTS_COLLECTION = 'radarBacklogComments';

/** El mismo tope que las reglas: una referencia o un reporte, no un documento entero. */
export const COMMENT_MAX_LENGTH = 4000;

export interface CommentAuthor {
  readonly uid: string;
  readonly email: string | null;
}

function toComment(id: string, data: DocumentData): BacklogComment {
  return {
    id,
    itemId: String(data['itemId'] ?? ''),
    kind: feedbackKindOf(data['kind']),
    text: String(data['text'] ?? ''),
    authorUid: String(data['authorUid'] ?? ''),
    authorEmail: String(data['authorEmail'] ?? ''),
    createdAt: Number(data['createdAt'] ?? 0),
    updatedAt: Number(data['updatedAt'] ?? data['createdAt'] ?? 0),
  };
}

export async function listComments(db: Firestore): Promise<BacklogComment[]> {
  const snap = await getDocs(collection(db, BACKLOG_COMMENTS_COLLECTION));
  return snap.docs.map((d) => toComment(d.id, d.data()));
}

/**
 * Un comentario nuevo. `kind` va solo en «Sugerencias y errores» (FEEDBACK_ITEM), y ahí es
 * obligatorio: las reglas rechazan la entrada general sin tipo y el comentario de ítem con tipo.
 */
export async function addComment(
  db: Firestore,
  itemId: string,
  text: string,
  author: CommentAuthor,
  kind: FeedbackKind | null,
  nowMs: number,
): Promise<void> {
  if ((itemId === FEEDBACK_ITEM) !== (kind !== null)) {
    throw new Error(`El tipo va solo en «Sugerencias y errores» (${itemId}, ${String(kind)}).`);
  }
  await addDoc(collection(db, BACKLOG_COMMENTS_COLLECTION), {
    itemId,
    ...(kind === null ? {} : { kind }),
    text,
    authorUid: author.uid,
    authorEmail: author.email ?? '',
    createdAt: nowMs,
    updatedAt: nowMs,
  });
}

/** Solo cambia el texto: el ítem, el tipo, el autor y la fecha de creación no se tocan (las reglas tampoco lo dejan). */
export async function editComment(db: Firestore, id: string, text: string, nowMs: number): Promise<void> {
  await updateDoc(doc(db, BACKLOG_COMMENTS_COLLECTION, id), { text, updatedAt: nowMs });
}

export async function removeComment(db: Firestore, id: string): Promise<void> {
  await deleteDoc(doc(db, BACKLOG_COMMENTS_COLLECTION, id));
}

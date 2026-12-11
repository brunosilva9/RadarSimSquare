/**
 * El backlog dentro de la aplicación (N-14): docs/BACKLOG.md separado en ítems y los comentarios
 * del ATC agrupados por ítem, más la sección «Sugerencias y errores».
 *
 * El texto sale del archivo del repositorio, incorporado al build, y no de Firestore: el backlog
 * cambia solo por commit (AGENTS.md), así que lo que se ve en `#/backlog` es lo que quedó en la
 * última publicación. Los comentarios, en cambio, viven en Firestore (`comments.ts`): son del ATC,
 * que no hace commits. Es el mismo método que `/backlog` de ATCsimS (su N-09 y N-22), para que el
 * ATC trabaje igual en los dos.
 *
 * Este módulo no toca Firebase, para poder probarlo sin red.
 */

import { Marked, Renderer, type Tokens } from 'marked';

export type BacklogLevel = 'next' | 'maybe';

export interface BacklogItem {
  /** `N-07` en Next, `M-10` en Maybe. */
  readonly id: string;
  /** El identificador que tenía en Maybe antes de pasar a Next (`M-03`), si lo tuvo. */
  readonly formerId: string | null;
  readonly title: string;
  readonly level: BacklogLevel;
  /** El cuerpo en markdown, sin el título. */
  readonly body: string;
}

/** `### N-13 (M-03) · STCA y alerta de discrepancia de nivel` */
const HEADING = /^### ([NM]-\d+)(?: \(([NM]-\d+)\))? · (.+)$/;

/**
 * Los ítems de Next y Maybe, en el orden del archivo. Lo que hay antes de `## Next` («Cómo se
 * usa») no es un ítem y queda fuera.
 */
export function parseBacklog(source: string): BacklogItem[] {
  const items: BacklogItem[] = [];
  let level: BacklogLevel | null = null;
  let current: { id: string; formerId: string | null; title: string; lines: string[] } | null = null;

  const close = () => {
    if (current !== null && level !== null) {
      items.push({ id: current.id, formerId: current.formerId, title: current.title, level, body: trimBody(current.lines) });
    }
    current = null;
  };

  for (const line of source.split(/\r?\n/)) {
    if (line.startsWith('## ')) {
      close();
      const name = line.slice(3).trim().toLowerCase();
      level = name === 'next' ? 'next' : name === 'maybe' ? 'maybe' : null;
      continue;
    }
    if (line.startsWith('### ')) {
      close();
      const match = HEADING.exec(line.trim());
      if (match !== null && level !== null) {
        current = { id: match[1]!, formerId: match[2] ?? null, title: match[3]!.trim(), lines: [] };
      }
      continue;
    }
    current?.lines.push(line);
  }
  close();
  return items;
}

/** Sin líneas en blanco en los bordes ni el `---` que separa Next de Maybe. */
function trimBody(lines: readonly string[]): string {
  let start = 0;
  let end = lines.length;
  const blank = (l: string) => l.trim() === '' || l.trim() === '---';
  while (start < end && blank(lines[start]!)) start++;
  while (end > start && blank(lines[end - 1]!)) end--;
  return lines.slice(start, end).join('\n');
}

// --------------------------------------------------------------------------------- comentarios

/**
 * El `itemId` de «Sugerencias y errores»: lo que el ATC quiere decir y no es de un ítem, como un
 * error que encontró en un ejercicio. No choca con un identificador del backlog. Es el mismo valor
 * que exige el `firestore.rules` de ATCsimS.
 */
export const FEEDBACK_ITEM = 'general';

/** Qué es cada entrada de «Sugerencias y errores». Los valores son los que aceptan las reglas. */
export const FEEDBACK_KINDS = ['recomendacion', 'sugerencia', 'error'] as const;
export type FeedbackKind = (typeof FEEDBACK_KINDS)[number];

/** El tipo guardado, o null si falta o no es uno conocido (un comentario de ítem no lo lleva). */
export function feedbackKindOf(value: unknown): FeedbackKind | null {
  return FEEDBACK_KINDS.find((k) => k === value) ?? null;
}

export interface BacklogComment {
  readonly id: string;
  /** El ítem comentado (`N-07`), o FEEDBACK_ITEM. Se conserva aunque el ítem se cierre. */
  readonly itemId: string;
  /** Solo en «Sugerencias y errores». */
  readonly kind: FeedbackKind | null;
  readonly text: string;
  readonly authorUid: string;
  readonly authorEmail: string;
  /** Epoch ms. */
  readonly createdAt: number;
  readonly updatedAt: number;
}

export interface GroupedComments {
  /** Por ítem del backlog, del más antiguo al más nuevo: se leen como una conversación. */
  readonly byItem: ReadonlyMap<string, readonly BacklogComment[]>;
  /**
   * Los de ítems que ya no están en el archivo. Al cerrar un ítem se borra del backlog, pero lo
   * que dejó el ATC sigue sirviendo, así que no se esconde.
   */
  readonly closed: ReadonlyMap<string, readonly BacklogComment[]>;
  /** «Sugerencias y errores», en el mismo orden. No es un ítem, así que nunca está cerrado. */
  readonly feedback: readonly BacklogComment[];
}

export function groupComments(comments: readonly BacklogComment[], itemIds: readonly string[]): GroupedComments {
  const known = new Set(itemIds);
  const byItem = new Map<string, BacklogComment[]>();
  const closed = new Map<string, BacklogComment[]>();
  const feedback: BacklogComment[] = [];
  for (const c of [...comments].sort((a, b) => a.createdAt - b.createdAt)) {
    if (c.itemId === FEEDBACK_ITEM) {
      feedback.push(c);
      continue;
    }
    const target = known.has(c.itemId) ? byItem : closed;
    const list = target.get(c.itemId);
    if (list === undefined) target.set(c.itemId, [c]);
    else list.push(c);
  }
  const closedSorted = new Map([...closed.entries()].sort(([a], [b]) => a.localeCompare(b, 'es', { numeric: true })));
  return { byItem, closed: closedSorted, feedback };
}

export type TextPart = { readonly kind: 'text'; readonly text: string } | { readonly kind: 'link'; readonly href: string };

const URL_PATTERN = /https?:\/\/[^\s<>"«»]+/g;

/**
 * El texto de un comentario con sus URL separadas, para mostrarlas como enlace: la referencia que
 * deja el ATC suele ser un enlace a la AIP o a un documento. El comentario no se interpreta como
 * markdown ni como HTML: lo escribe una persona en un formulario y se muestra tal cual.
 */
export function linkify(text: string): TextPart[] {
  const parts: TextPart[] = [];
  let last = 0;
  for (const match of text.matchAll(URL_PATTERN)) {
    let href = match[0];
    // El punto o el paréntesis que cierra la frase no es parte del enlace.
    while (/[.,;:!?]$/.test(href) || (href.endsWith(')') && !href.includes('('))) href = href.slice(0, -1);
    const start = match.index;
    if (start > last) parts.push({ kind: 'text', text: text.slice(last, start) });
    parts.push({ kind: 'link', href });
    last = start + href.length;
  }
  if (last < text.length) parts.push({ kind: 'text', text: text.slice(last) });
  return parts;
}

// ----------------------------------------------------------------------------------- markdown

/** Donde viven en GitHub los documentos a los que enlaza el backlog (`REQUISITOS.md`, `PLAN.md`). */
const DOCS_URL = 'https://github.com/brunosilva9/RadarSimSquare/blob/main/docs/';

const markdown = new Marked({
  gfm: true,
  // Un enlace relativo apunta a otro archivo de docs/, que el sitio no publica: se lleva a GitHub.
  walkTokens(token) {
    if (token.type === 'link') {
      const link = token as Tokens.Link;
      if (!/^([a-z][a-z0-9+.-]*:|#)/i.test(link.href)) link.href = new URL(link.href, DOCS_URL).href;
    }
  },
  renderer: {
    // En pestaña nueva: el sitio rutea por el hash, y salir de `#/backlog` es perder lo que se
    // estaba escribiendo.
    link(token) {
      const html = Renderer.prototype.link.call(this, token);
      return html.replace(/^<a /, '<a target="_blank" rel="noopener noreferrer" ');
    },
  },
});

/**
 * El cuerpo de un ítem en HTML. Se inserta sin sanear porque el origen es docs/BACKLOG.md del
 * propio repositorio, fijado en el build: no hay texto de usuarios aquí (los comentarios pasan por
 * `linkify`, nunca por esto).
 */
export function renderBacklogMarkdown(body: string): string {
  return markdown.parse(body, { async: false });
}

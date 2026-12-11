/**
 * `#/backlog` (N-14): «Sugerencias y errores» va primero y se abre al entrar, cada entrada muestra
 * su tipo, el formulario pide elegirlo y los textos están en los dos idiomas.
 */

import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { FEEDBACK_ITEM, parseBacklog, type BacklogComment } from '../src/backlog/backlog.js';
import { i18n } from '../src/i18n/index.js';
import { BacklogView, type CommentsState } from '../src/routes/Backlog.js';

// Backlog.tsx importa el store de la sesión, que importa Firebase: se evita inicializar el SDK.
vi.mock('../src/lib/firebase.js', () => ({ auth: {}, db: {} }));

const ITEMS = parseBacklog(['## Next', '', '### N-13 (M-03) · STCA', '', '**Cubre.** CU-12.', '', '## Maybe', '', '### M-04 · MSAW', '', 'Valor.'].join('\n'));

const entry = (id: string, itemId: string, kind: BacklogComment['kind'], authorUid = 'u1'): BacklogComment => ({
  id,
  itemId,
  kind,
  text: `texto ${id}`,
  authorUid,
  authorEmail: `${authorUid}@example.com`,
  createdAt: 1_765_000_000_000,
  updatedAt: 1_765_000_000_000,
});

const READY: CommentsState = {
  status: 'ready',
  list: [entry('a', FEEDBACK_ITEM, 'error'), entry('b', FEEDBACK_ITEM, 'sugerencia', 'u2'), entry('c', 'N-13', null), entry('d', 'N-01', null)],
};

const noop = async () => {};

function render(selectedId: string, comments: CommentsState = READY): string {
  return renderToStaticMarkup(
    <MemoryRouter>
      <BacklogView items={ITEMS} comments={comments} selectedId={selectedId} onSelect={() => {}} uid="u1" actions={{ add: noop, edit: noop, remove: noop }} />
    </MemoryRouter>,
  );
}

const textOf = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

describe('pantalla Backlog', () => {
  afterEach(async () => {
    await i18n.changeLanguage('es');
  });

  it('«Sugerencias y errores» va antes que Next y Maybe, con sus entradas y su tipo', () => {
    const text = textOf(render(FEEDBACK_ITEM));
    expect(text.indexOf('Sugerencias y errores')).toBeLessThan(text.indexOf('Next'));
    expect(text).toContain('Recomendaciones, sugerencias y errores');
    expect(text).toContain('Error');
    expect(text).toContain('Sugerencia');
    expect(text).toContain('texto a');
  });

  it('el formulario ofrece los tres tipos sin ninguno marcado; editar y borrar, solo en lo propio', () => {
    const html = render(FEEDBACK_ITEM);
    for (const kind of ['recomendacion', 'sugerencia', 'error']) expect(html).toContain(`value="${kind}"`);
    expect(html).not.toContain('checked');
    expect(html).toMatch(/<button type="submit"[^>]*disabled/);
    expect(textOf(html).match(/Editar/g)?.length).toBe(1);
  });

  it('un ítem muestra su cuerpo y sus comentarios, sin selector de tipo', () => {
    const html = render('N-13');
    const text = textOf(html);
    expect(text).toContain('N-13 (M-03)');
    expect(html).toContain('<strong>Cubre.</strong>');
    expect(text).toContain('texto c');
    expect(html).not.toContain('type="radio"');
  });

  it('el comentario de un ítem que ya no está queda en Cerrados, sin formulario', () => {
    const text = textOf(render('N-01'));
    expect(text).toContain('Cerrados');
    expect(text).toContain('Ítem cerrado');
    expect(text).toContain('texto d');
    expect(text).not.toContain('Nuevo comentario');
  });

  it('si las reglas no dejan leer, dice qué falta publicar', () => {
    const text = textOf(render(FEEDBACK_ITEM, { status: 'error', permission: true, message: 'Missing or insufficient permissions.' }));
    expect(text).toContain('radarBacklogComments');
  });

  it('no deja claves sin traducir, en español ni en inglés', async () => {
    for (const language of ['es', 'en']) {
      await i18n.changeLanguage(language);
      for (const id of [FEEDBACK_ITEM, 'N-13', 'N-01']) {
        expect(textOf(render(id)), `${language} ${id}`).not.toMatch(/\bbacklog\.[a-zA-Z]/);
      }
    }
  });

  it('en inglés avisa que el backlog está en español', async () => {
    await i18n.changeLanguage('en');
    const text = textOf(render('N-13'));
    expect(text).toContain('Suggestions and errors');
    expect(text).toContain('The backlog is written in Spanish.');
  });
});

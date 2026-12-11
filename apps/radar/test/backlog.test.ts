/**
 * El backlog en la aplicación (N-14): el archivo separado en ítems, los comentarios agrupados con
 * «Sugerencias y errores» aparte, los enlaces de un comentario y el cuerpo en HTML.
 */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { FEEDBACK_ITEM, feedbackKindOf, groupComments, linkify, parseBacklog, renderBacklogMarkdown, type BacklogComment, type FeedbackKind } from '../src/backlog/backlog.js';

const SAMPLE = [
  '# Backlog',
  '',
  '## Cómo se usa',
  '',
  '### Esto no es un ítem',
  '',
  '## Next',
  '',
  '### N-02 · Primero',
  '',
  '**Cubre.** CU-01.',
  '',
  '### N-13 (M-03) · Promovido',
  '',
  'Cuerpo.',
  '',
  '---',
  '',
  '## Maybe',
  '',
  '### M-04 · Idea',
  '',
  'Valor.',
].join('\r\n');

describe('separar el backlog en ítems', () => {
  const items = parseBacklog(SAMPLE);

  it('toma solo los ítems de Next y Maybe, en orden, con el identificador anterior aparte', () => {
    expect(items.map((i) => [i.id, i.level, i.formerId])).toEqual([
      ['N-02', 'next', null],
      ['N-13', 'next', 'M-03'],
      ['M-04', 'maybe', null],
    ]);
    expect(items[1]!.title).toBe('Promovido');
  });

  it('el cuerpo no lleva el título, los bordes en blanco ni el separador', () => {
    expect(items[1]!.body).toBe('Cuerpo.');
  });

  it('el archivo real se separa entero, sin ítems repetidos ni vacíos', () => {
    const source = readFileSync(fileURLToPath(new URL('../../../docs/BACKLOG.md', import.meta.url)), 'utf8');
    const real = parseBacklog(source);
    const headings = source.match(/^### [NM]-\d+/gm) ?? [];
    expect(real.length).toBe(headings.length);
    expect(new Set(real.map((i) => i.id)).size).toBe(real.length);
    for (const item of real) expect(item.body.trim(), item.id).not.toBe('');
  });
});

const comment = (id: string, itemId: string, createdAt: number, kind: FeedbackKind | null = null): BacklogComment => ({
  id,
  itemId,
  kind,
  text: id,
  authorUid: 'u1',
  authorEmail: 'atc@example.com',
  createdAt,
  updatedAt: createdAt,
});

describe('agrupar los comentarios', () => {
  const grouped = groupComments(
    [
      comment('b', 'N-05', 20),
      comment('a', 'N-05', 10),
      comment('c', 'N-10', 5),
      comment('d', 'N-3', 1),
      comment('f', FEEDBACK_ITEM, 30, 'error'),
      comment('e', FEEDBACK_ITEM, 2, 'recomendacion'),
    ],
    ['N-05', 'N-09'],
  );

  it('por ítem, del más antiguo al más nuevo', () => {
    expect(grouped.byItem.get('N-05')!.map((c) => c.id)).toEqual(['a', 'b']);
    expect(grouped.byItem.has('N-09')).toBe(false);
  });

  it('los de un ítem que ya no está en el archivo quedan aparte, en orden de identificador', () => {
    expect([...grouped.closed.keys()]).toEqual(['N-3', 'N-10']);
  });

  it('«Sugerencias y errores» va aparte, en orden, y nunca como ítem cerrado', () => {
    expect(grouped.feedback.map((c) => c.id)).toEqual(['e', 'f']);
    expect(grouped.closed.has(FEEDBACK_ITEM)).toBe(false);
  });

  it('el tipo guardado se acepta solo si es uno de los tres de las reglas', () => {
    expect(feedbackKindOf('sugerencia')).toBe('sugerencia');
    expect(feedbackKindOf('ERROR')).toBeNull();
    expect(feedbackKindOf(undefined)).toBeNull();
  });
});

describe('enlaces en un comentario', () => {
  it('separa la URL sin el punto ni el paréntesis que cierran la frase', () => {
    expect(linkify('Ver (https://aip.dgac.gob.cl/ad2). Gracias')).toEqual([
      { kind: 'text', text: 'Ver (' },
      { kind: 'link', href: 'https://aip.dgac.gob.cl/ad2' },
      { kind: 'text', text: '). Gracias' },
    ]);
  });

  it('un texto sin URL queda igual', () => {
    expect(linkify('El blanco salta al cambiar de escala.')).toEqual([{ kind: 'text', text: 'El blanco salta al cambiar de escala.' }]);
  });
});

describe('el cuerpo en pantalla', () => {
  it('lleva al repositorio del radar los enlaces relativos y los abre en otra pestaña', () => {
    const html = renderBacklogMarkdown('Ver [los requisitos](REQUISITOS.md) y [el readme](../README.md).');
    expect(html).toContain('href="https://github.com/brunosilva9/RadarSimSquare/blob/main/docs/REQUISITOS.md"');
    expect(html).toContain('href="https://github.com/brunosilva9/RadarSimSquare/blob/main/README.md"');
    expect(html).toContain('target="_blank"');
  });

  it('dibuja las tablas', () => {
    expect(renderBacklogMarkdown('| A | B |\n|---|---|\n| 1 | 2 |')).toContain('<td>1</td>');
  });
});

/**
 * Herramienta de medición: el vector que sale de una pista, las mediciones ancladas entre dos pistas
 * y lo que las borra.
 */

import { describe, expect, it } from 'vitest';
import {
  cancel,
  clearAll,
  clearCurrent,
  EMPTY_MEASURE,
  finish,
  moveEnd,
  prune,
  startDrag,
  startFollowing,
  unpin,
  type MeasureEnd,
} from '../src/index.js';

const track = (trackId: number): MeasureEnd => ({ kind: 'TRACK', trackId });
const point = (x: number, y: number): MeasureEnd => ({ kind: 'POINT', point: { x, y } });

describe('vector que sale de una pista', () => {
  it('sigue al puntero y un clic en otra pista las deja ancladas', () => {
    let state = startFollowing(EMPTY_MEASURE, 1);
    expect(state.following).toBe(true);
    state = moveEnd(state, point(3, 4));
    expect(state.current?.to).toEqual(point(3, 4));
    state = finish(state, track(2));
    expect(state.pinned).toEqual([{ from: 1, to: 2 }]);
    expect(state.current).toBeNull();
    expect(state.following).toBe(false);
  });

  it('un clic en el fondo deja la medición de la pista a ese punto, sin anclarla', () => {
    const state = finish(startFollowing(EMPTY_MEASURE, 1), point(5, 0));
    expect(state.pinned).toEqual([]);
    expect(state.current).toEqual({ from: track(1), to: point(5, 0) });
    expect(state.following).toBe(false);
  });

  it('un clic en la misma pista no lo termina: sigue esperando a la otra', () => {
    const state = startFollowing(EMPTY_MEASURE, 1);
    expect(finish(state, track(1))).toBe(state);
  });

  it('Escape lo cancela sin tocar las ancladas', () => {
    const pinned = finish(startFollowing(EMPTY_MEASURE, 1), track(2));
    const state = cancel(startFollowing(pinned, 3));
    expect(state.current).toBeNull();
    expect(state.following).toBe(false);
    expect(state.pinned).toEqual([{ from: 1, to: 2 }]);
    // Sin nada que cancelar devuelve el mismo estado: la tecla pasa a deseleccionar.
    expect(cancel(state)).toBe(state);
  });
});

describe('arrastre', () => {
  it('de pista a pista queda anclado', () => {
    const state = finish(moveEnd(startDrag(EMPTY_MEASURE, track(4)), track(7)), track(7));
    expect(state.pinned).toEqual([{ from: 4, to: 7 }]);
    expect(state.current).toBeNull();
  });

  it('con un extremo en el fondo queda como medición de trabajo, que reemplaza a la anterior', () => {
    let state = finish(startDrag(EMPTY_MEASURE, point(0, 0)), point(1, 1));
    state = finish(startDrag(state, track(3)), point(2, 2));
    expect(state.current).toEqual({ from: track(3), to: point(2, 2) });
    expect(state.pinned).toEqual([]);
  });

  it('de una pista a sí misma no mide nada', () => {
    expect(finish(startDrag(EMPTY_MEASURE, track(4)), track(4)).current).toBeNull();
  });

  it('no borra las ancladas', () => {
    const pinned = finish(startFollowing(EMPTY_MEASURE, 1), track(2));
    const state = finish(startDrag(pinned, point(0, 0)), point(1, 0));
    expect(state.pinned).toEqual([{ from: 1, to: 2 }]);
  });
});

describe('mediciones ancladas', () => {
  it('una pareja se ancla una sola vez, en cualquier sentido', () => {
    let state = finish(startFollowing(EMPTY_MEASURE, 1), track(2));
    state = finish(startFollowing(state, 2), track(1));
    state = finish(startFollowing(state, 1), track(3));
    expect(state.pinned).toEqual([
      { from: 1, to: 2 },
      { from: 1, to: 3 },
    ]);
  });

  it('se quitan una por una o todas juntas', () => {
    let state = finish(startFollowing(EMPTY_MEASURE, 1), track(2));
    state = finish(startFollowing(state, 3), track(4));
    expect(unpin(state, 0).pinned).toEqual([{ from: 3, to: 4 }]);
    expect(unpin(state, 5)).toBe(state);
    expect(clearAll(state)).toEqual(EMPTY_MEASURE);
    expect(clearAll(EMPTY_MEASURE)).toBe(EMPTY_MEASURE);
  });

  it('el clic en el fondo borra la de trabajo y deja las ancladas', () => {
    let state = finish(startFollowing(EMPTY_MEASURE, 1), track(2));
    state = finish(startDrag(state, point(0, 0)), point(1, 0));
    state = clearCurrent(state);
    expect(state.current).toBeNull();
    expect(state.pinned).toHaveLength(1);
  });
});

describe('pistas que dejan de presentarse', () => {
  it('se llevan sus mediciones ancladas y la de trabajo', () => {
    let state = finish(startFollowing(EMPTY_MEASURE, 1), track(2));
    state = finish(startFollowing(state, 3), track(4));
    state = finish(startFollowing(state, 3), point(9, 9));
    const pruned = prune(state, (id) => id !== 2 && id !== 3);
    expect(pruned.pinned).toEqual([]);
    expect(pruned.current).toBeNull();
  });

  it('sin cambios devuelve el mismo estado', () => {
    const state = finish(startFollowing(EMPTY_MEASURE, 1), track(2));
    expect(prune(state, () => true)).toBe(state);
  });

  it('el vector sigue si desaparece la pista sobre la que pasaba el puntero', () => {
    const state = moveEnd(startFollowing(EMPTY_MEASURE, 1), track(2));
    const pruned = prune(state, (id) => id === 1);
    expect(pruned.following).toBe(true);
    expect(pruned.current).toEqual({ from: track(1), to: track(1) });
  });
});

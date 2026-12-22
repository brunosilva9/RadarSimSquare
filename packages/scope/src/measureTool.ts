/**
 * Estado de la herramienta de medición del scope (BRL, CU-01): qué medición se está trazando y qué
 * parejas de pistas quedaron unidas.
 *
 * Una medición que va de una pista a otra queda anclada: se redibuja con cada barrido, siguiendo a
 * las dos, hasta que el controlador la quita. Las demás —de un punto a otro, o de una pista a un
 * punto— son la medición de trabajo: hay una sola y la reemplaza la siguiente. Las pistas que dejan
 * de presentarse se llevan sus mediciones: una línea hacia donde estuvo un avión no mide nada.
 *
 * Funciones puras: el dibujo (`render/scope.ts`) decide con ellas qué hace cada clic.
 */

import type { ScopePoint } from './frame.js';

/** Un extremo de la medición: un punto fijo del plano o una pista, que se mueve con el barrido. */
export type MeasureEnd =
  | { readonly kind: 'POINT'; readonly point: ScopePoint }
  | { readonly kind: 'TRACK'; readonly trackId: number };

export interface MeasureLine {
  readonly from: MeasureEnd;
  readonly to: MeasureEnd;
}

/** Dos pistas unidas por una medición. El orden importa: el rumbo se da de `from` a `to`. */
export interface PinnedMeasure {
  readonly from: number;
  readonly to: number;
}

export interface MeasureState {
  /** La medición de trabajo: la que se arrastra, la que sigue al puntero o la última que quedó. */
  readonly current: MeasureLine | null;
  /**
   * El vector sale de una pista y sigue al puntero, sin botón apretado, hasta el clic que lo
   * termina: en otra pista la deja anclada; en el fondo, la medición queda de la pista a ese punto.
   */
  readonly following: boolean;
  readonly pinned: readonly PinnedMeasure[];
}

export const EMPTY_MEASURE: MeasureState = { current: null, following: false, pinned: [] };

const sameEnd = (a: MeasureEnd, b: MeasureEnd) =>
  a.kind === 'TRACK' ? b.kind === 'TRACK' && a.trackId === b.trackId : b.kind === 'POINT' && a.point.x === b.point.x && a.point.y === b.point.y;

/** Una pareja se ancla una sola vez, la midan de A a B o de B a A. */
function pin(state: MeasureState, from: number, to: number): MeasureState {
  const exists = state.pinned.some((p) => (p.from === from && p.to === to) || (p.from === to && p.to === from));
  return { current: null, following: false, pinned: exists ? state.pinned : [...state.pinned, { from, to }] };
}

/** Empieza el vector desde una pista: sigue al puntero hasta el clic siguiente. */
export function startFollowing(state: MeasureState, trackId: number): MeasureState {
  const from: MeasureEnd = { kind: 'TRACK', trackId };
  return { ...state, current: { from, to: from }, following: true };
}

/** El puntero se movió: el extremo libre lo sigue, sea un arrastre o un vector que sale de una pista. */
export function moveEnd(state: MeasureState, to: MeasureEnd): MeasureState {
  if (state.current === null || sameEnd(state.current.to, to)) return state;
  return { ...state, current: { from: state.current.from, to } };
}

/**
 * Termina una medición en `to`: el clic que cierra el vector que seguía al puntero o el final de un
 * arrastre. De pista a otra pista queda anclada; si no, queda como medición de trabajo. Un clic sobre
 * la misma pista de la que sale no la termina: el vector sigue esperando a la otra.
 */
export function finish(state: MeasureState, to: MeasureEnd): MeasureState {
  const line = state.current;
  if (line === null) return state;
  if (line.from.kind === 'TRACK' && to.kind === 'TRACK') {
    if (line.from.trackId === to.trackId) return state.following ? state : { ...state, current: null };
    return pin(state, line.from.trackId, to.trackId);
  }
  return { ...state, current: { from: line.from, to }, following: false };
}

/** Empieza un arrastre de medición desde `from`. */
export function startDrag(state: MeasureState, from: MeasureEnd): MeasureState {
  return { ...state, current: { from, to: from }, following: false };
}

/** Quita una medición anclada. */
export function unpin(state: MeasureState, index: number): MeasureState {
  if (index < 0 || index >= state.pinned.length) return state;
  return { ...state, pinned: state.pinned.filter((_, i) => i !== index) };
}

/**
 * Escape: primero el vector que sigue al puntero, después la medición de trabajo. Las ancladas no:
 * quedan hasta que se quitan una por una o con «Borrar mediciones». Devuelve el mismo estado si no
 * había nada que cancelar, para que la tecla pase a deseleccionar.
 */
export function cancel(state: MeasureState): MeasureState {
  if (state.current === null) return state;
  return { ...state, current: null, following: false };
}

/** La medición de trabajo, sin tocar las ancladas: el clic sin arrastre en el fondo la borra. */
export function clearCurrent(state: MeasureState): MeasureState {
  return state.current === null ? state : { ...state, current: null, following: false };
}

/** Se borran todas: la de trabajo y las ancladas. */
export function clearAll(state: MeasureState): MeasureState {
  return state.current === null && state.pinned.length === 0 ? state : EMPTY_MEASURE;
}

/**
 * Llegó un cuadro: se descartan las mediciones con una pista que ya no se presenta. Devuelve el mismo
 * estado si no cambió nada, para no redibujar de más.
 */
export function prune(state: MeasureState, present: (trackId: number) => boolean): MeasureState {
  const alive = (end: MeasureEnd) => end.kind === 'POINT' || present(end.trackId);
  const pinned = state.pinned.filter((p) => present(p.from) && present(p.to));
  let current = state.current;
  if (current !== null && !alive(current.from)) current = null;
  // El vector que sigue al puntero no se pierde porque desapareció la pista sobre la que pasaba.
  else if (current !== null && !alive(current.to)) current = state.following ? { from: current.from, to: current.from } : null;
  if (pinned.length === state.pinned.length && current === state.current) return state;
  return { current, following: current !== null && state.following, pinned };
}

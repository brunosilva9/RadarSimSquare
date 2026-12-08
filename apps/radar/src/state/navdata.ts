/**
 * La base de navegación en memoria, para toda la sesión.
 *
 * Solo guarda lo leído; lo que falta lo calcula `findGaps` en cada pantalla que lo necesita, a
 * partir de esta misma foto.
 */

import { create } from 'zustand';

import { db } from '../lib/firebase.js';
import { loadNavBase } from '../navdata/load.js';
import type { LoadedCollection, NavBase } from '../navdata/types.js';

export type NavdataStatus = 'idle' | 'loading' | 'ready' | 'error';

export interface NavdataState {
  readonly status: NavdataStatus;
  /** Mensaje técnico del error, para mostrarlo debajo del aviso traducido. */
  readonly error: string | null;
  readonly base: NavBase | null;
  readonly loaded: readonly LoadedCollection[];
  readonly load: () => Promise<void>;
}

export const useNavdataStore = create<NavdataState>((set) => ({
  status: 'idle',
  error: null,
  base: null,
  loaded: [],

  load: async () => {
    set({ status: 'loading', error: null });
    try {
      const { base, loaded } = await loadNavBase(db);
      set({ status: 'ready', base, loaded });
    } catch (err) {
      set({ status: 'error', error: err instanceof Error ? err.message : String(err) });
    }
  },
}));

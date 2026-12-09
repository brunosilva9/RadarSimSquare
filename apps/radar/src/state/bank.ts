/**
 * El banco de ejercicios de ATCsimS de la cuenta que inició sesión (N-12). La lectura y las
 * razones para mirar el rol primero están en `lib/bank.ts`.
 */

import { useEffect, useState } from 'react';

import { readRecipeBank, type BankState } from '../lib/bank.js';
import { db } from '../lib/firebase.js';

export type { BankState };

/** El banco de la cuenta `uid`; sin sesión iniciada, ninguno. */
export function useRecipeBank(uid: string | null): BankState {
  const [state, setState] = useState<BankState>({ status: uid === null ? 'NONE' : 'LOADING' });
  useEffect(() => {
    if (uid === null) {
      setState({ status: 'NONE' });
      return;
    }
    let live = true;
    setState({ status: 'LOADING' });
    readRecipeBank(db, uid).then(
      (next) => {
        if (live) setState(next);
      },
      () => {
        if (live) setState({ status: 'ERROR', reason: 'GENERIC' });
      },
    );
    return () => {
      live = false;
    };
  }, [uid]);
  return state;
}

/**
 * El rol de quien inició sesión, leído una vez por cuenta (`lib/role.ts`). La cabecera lo usa para
 * mostrar «Backlog» solo a admin, y la pantalla para no pedir lo que las reglas van a rechazar.
 */

import { useEffect, useState } from 'react';

import { db } from '../lib/firebase.js';
import { readRole } from '../lib/role.js';

export type RoleState = { readonly status: 'loading' } | { readonly status: 'ready'; readonly role: string | null };

export function useRole(uid: string | null): RoleState {
  const [state, setState] = useState<{ readonly uid: string; readonly role: string | null } | null>(null);

  useEffect(() => {
    if (uid === null) return;
    let alive = true;
    void readRole(db, uid).then((role) => {
      if (alive) setState({ uid, role });
    });
    return () => {
      alive = false;
    };
  }, [uid]);

  // Al cambiar de cuenta, el rol leído para la anterior ya no vale.
  if (uid === null) return { status: 'ready', role: null };
  return state !== null && state.uid === uid ? { status: 'ready', role: state.role } : { status: 'loading' };
}

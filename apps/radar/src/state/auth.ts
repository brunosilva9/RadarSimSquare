/**
 * Quién inició sesión, con Firebase Auth (email y contraseña), igual que en ATCsimS.
 *
 * Las cuentas son las de ATCsimS: no hay registro propio. El error se guarda como clave de
 * traducción y no como texto, para que cambie con el idioma.
 */

import {
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
  type User,
} from 'firebase/auth';
import { create } from 'zustand';

import { auth } from '../lib/firebase.js';

export type AuthError = 'invalidEmail' | 'userDisabled' | 'invalidCredential' | 'tooManyRequests' | 'generic';

export interface AuthState {
  readonly user: User | null;
  /** true hasta que Firebase confirma si hay una sesión guardada: evita un parpadeo del login. */
  readonly loading: boolean;
  readonly error: AuthError | null;
  readonly signIn: (email: string, password: string) => Promise<void>;
  readonly signOut: () => Promise<void>;
  readonly resetPassword: (email: string) => Promise<void>;
  readonly clearError: () => void;
}

export function authErrorOf(err: unknown): AuthError {
  const code = err instanceof Object && 'code' in err ? String(err.code) : '';
  switch (code) {
    case 'auth/invalid-email':
      return 'invalidEmail';
    case 'auth/user-disabled':
      return 'userDisabled';
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return 'invalidCredential';
    case 'auth/too-many-requests':
      return 'tooManyRequests';
    default:
      return 'generic';
  }
}

export const useAuthStore = create<AuthState>((set) => {
  onAuthStateChanged(auth, (user) => set({ user, loading: false }));

  return {
    user: null,
    loading: true,
    error: null,

    async signIn(email, password) {
      set({ error: null });
      try {
        await signInWithEmailAndPassword(auth, email, password);
      } catch (err) {
        set({ error: authErrorOf(err) });
        throw err;
      }
    },

    async signOut() {
      await firebaseSignOut(auth);
    },

    async resetPassword(email) {
      set({ error: null });
      try {
        await sendPasswordResetEmail(auth, email);
      } catch (err) {
        set({ error: authErrorOf(err) });
        throw err;
      }
    },

    clearError() {
      set({ error: null });
    },
  };
});

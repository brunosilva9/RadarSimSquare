/**
 * Config del SDK web de Firebase, la misma del proyecto de ATCsimS (ver apps/radar/.env.example).
 *
 * Está separada de `firebase.ts` para poder revisarla sin inicializar Firebase: sin
 * `.env.local`, `getAuth` falla con un error críptico y la pantalla queda en blanco. `main.tsx`
 * revisa primero y, si falta algo, dice qué variable copiar.
 */

const KEYS = {
  apiKey: 'VITE_FIREBASE_API_KEY',
  authDomain: 'VITE_FIREBASE_AUTH_DOMAIN',
  projectId: 'VITE_FIREBASE_PROJECT_ID',
  storageBucket: 'VITE_FIREBASE_STORAGE_BUCKET',
  messagingSenderId: 'VITE_FIREBASE_MESSAGING_SENDER_ID',
  appId: 'VITE_FIREBASE_APP_ID',
} as const;

type FirebaseConfig = Record<keyof typeof KEYS, string>;

/** `import.meta.env` también trae booleanos (`DEV`, `PROD`), así que los valores son `unknown`. */
type Env = Readonly<Record<string, unknown>>;

const valueOf = (env: Env, key: string): string => {
  const value = env[key];
  return typeof value === 'string' ? value.trim() : '';
};

/** Variables `VITE_FIREBASE_*` vacías o ausentes. */
export function missingFirebaseKeys(env: Env): string[] {
  return Object.values(KEYS).filter((key) => valueOf(env, key) === '');
}

export function firebaseConfig(env: Env): FirebaseConfig {
  const entries = Object.entries(KEYS).map(([field, key]) => [field, valueOf(env, key)]);
  return Object.fromEntries(entries) as FirebaseConfig;
}

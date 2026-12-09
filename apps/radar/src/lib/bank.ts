/**
 * Lectura del banco de ejercicios de ATCsimS (`scenarios`) para la preparación del radar (N-12).
 *
 * Solo lo leen las cuentas con rol `instructor` o `admin` en `users/{uid}`, como en ATCsimS: un
 * alumno no debe ver la prueba antes de rendirla. Se mira el rol antes de pedir el banco para no
 * hacerle a un alumno una lectura que las reglas van a rechazar. El radar nunca escribe en
 * `scenarios`: la receta se calcula en memoria.
 *
 * Recibe la base como parámetro, igual que `multi/firestore.ts`, para probarla en el emulador.
 */

import { collection, doc, getDoc, getDocs, type Firestore } from 'firebase/firestore';

import type { BankRecipe } from '../world/atcsims.js';

export type BankState =
  /** La cuenta no es de instructor: la preparación no muestra el banco. */
  | { readonly status: 'NONE' }
  | { readonly status: 'LOADING' }
  | { readonly status: 'READY'; readonly recipes: readonly BankRecipe[] }
  /** `PERMISSION_DENIED`: el rol dice instructor pero las reglas no dejan leer. */
  | { readonly status: 'ERROR'; readonly reason: 'PERMISSION_DENIED' | 'GENERIC' };

export const BANK_COLLECTION = 'scenarios';

const INSTRUCTOR_ROLES: ReadonlySet<unknown> = new Set(['instructor', 'admin']);

/** Sin documento en `users` o sin poder leerlo, la cuenta se trata como de alumno. */
async function isInstructor(db: Firestore, uid: string): Promise<boolean> {
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    return INSTRUCTOR_ROLES.has(snap.data()?.['role']);
  } catch {
    return false;
  }
}

const errorOf = (err: unknown): 'PERMISSION_DENIED' | 'GENERIC' =>
  typeof err === 'object' && err !== null && (err as { code?: unknown }).code === 'permission-denied' ? 'PERMISSION_DENIED' : 'GENERIC';

/** El banco que ve la cuenta `uid`, ordenado por nombre como en ATCsimS. */
export async function readRecipeBank(db: Firestore, uid: string): Promise<BankState> {
  if (!(await isInstructor(db, uid))) return { status: 'NONE' };
  try {
    const snap = await getDocs(collection(db, BANK_COLLECTION));
    const recipes = snap.docs.map((d) => d.data() as BankRecipe).sort((a, b) => String(a.name).localeCompare(String(b.name), 'es'));
    return { status: 'READY', recipes };
  } catch (err) {
    return { status: 'ERROR', reason: errorOf(err) };
  }
}

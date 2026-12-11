/**
 * El rol de la cuenta en ATCsimS (`users/{uid}`, asignado a mano en la consola): `admin`,
 * `instructor`, `pseudopiloto` o ninguno. Cada usuario lee solo su documento.
 *
 * La aplicación lo mira para no ofrecer una pantalla que las reglas van a rechazar (el banco, el
 * backlog); lo que de verdad impide leer o escribir sin rol es el `firestore.rules` de ATCsimS.
 * Recibe la base como parámetro para probarla en el emulador.
 */

import { doc, getDoc, type Firestore } from 'firebase/firestore';

/** Sin documento en `users`, sin campo o sin poder leerlo: null, que se trata como alumno. */
export async function readRole(db: Firestore, uid: string): Promise<string | null> {
  try {
    const role = (await getDoc(doc(db, 'users', uid))).data()?.['role'];
    return typeof role === 'string' ? role : null;
  } catch {
    return null;
  }
}

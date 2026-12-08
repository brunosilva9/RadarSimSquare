/**
 * Inicializa Firebase una sola vez para toda la aplicación.
 *
 * Es el mismo proyecto de ATCsimS: mismas cuentas, mismos roles, misma base de navegación. Como
 * el radar se publica en el mismo origen, la sesión iniciada en una aplicación vale en la otra.
 */

import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';

import { firebaseConfig } from './firebaseConfig.js';

const firebaseApp = initializeApp(firebaseConfig(import.meta.env));

export const auth = getAuth(firebaseApp);
export const db = getFirestore(firebaseApp);

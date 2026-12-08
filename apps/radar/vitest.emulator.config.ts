import { defineConfig, mergeConfig } from 'vitest/config';

import viteConfig from './vite.config.js';

/**
 * La multipuesto contra el emulador de Firestore (N-09). Se corre con `npm run test:emulator`,
 * que levanta el emulador con un proyecto `demo-` (nunca la base real) y define
 * FIRESTORE_EMULATOR_HOST. Requiere firebase-tools y Java.
 */
export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      include: ['test/**/*.emulator.test.ts'],
      environment: 'node',
      // La prueba de las reglas las cambia en el emulador: los archivos no pueden correr a la vez.
      fileParallelism: false,
    },
  }),
);

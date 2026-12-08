/// <reference types="@vitest/browser/providers/playwright" />

import { defineConfig } from 'vitest/config';

/**
 * Los puestos de la multipuesto en Firefox contra el emulador de Firestore (N-09): los Web Workers,
 * `useStation` y la base, juntos. Se corre dentro de `npm run test:emulator`, que levanta el
 * emulador con un proyecto `demo-` (nunca la base real). Requiere firebase-tools, Java y Firefox.
 */
export default defineConfig({
  worker: { format: 'es' },
  test: {
    include: ['test/**/*.stations.test.tsx'],
    browser: {
      enabled: true,
      provider: 'playwright',
      headless: true,
      screenshotFailures: false,
      // Cada cliente de Firestore tiene dos pedidos abiertos al emulador, y aquí una página tiene
      // cinco clientes (en la aplicación, uno por equipo). Con el límite de 6 conexiones por
      // servidor de Firefox, las escrituras se quedan esperando.
      instances: [{ browser: 'firefox', launch: { firefoxUserPrefs: { 'network.http.max-persistent-connections-per-server': 32 } } }],
    },
  },
});

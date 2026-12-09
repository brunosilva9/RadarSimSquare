import { playwright } from '@vitest/browser-playwright';
import { defineConfig } from 'vitest/config';

/**
 * Los puestos de la multipuesto en Firefox contra el emulador de Firestore (N-09): los Web Workers,
 * `useStation` y la base, juntos. Se corre dentro de `npm run test:emulator`, que levanta el
 * emulador con un proyecto `demo-` (nunca la base real). Requiere firebase-tools, Java y Firefox.
 */
export default defineConfig({
  worker: { format: 'es' },
  // Si Vite descubre el runtime de JSX a mitad de la carga, recarga la página y las pruebas que se
  // estaban importando fallan («failed to find the current suite»): se optimiza de entrada.
  optimizeDeps: { include: ['react/jsx-dev-runtime', 'react-dom/client'] },
  test: {
    include: ['test/**/*.stations.test.tsx'],
    browser: {
      enabled: true,
      // Cada cliente de Firestore tiene dos pedidos abiertos al emulador, y aquí una página tiene
      // cinco clientes (en la aplicación, uno por equipo). Con el límite de 6 conexiones por
      // servidor de Firefox, las escrituras se quedan esperando.
      provider: playwright({
        launchOptions: { firefoxUserPrefs: { 'network.http.max-persistent-connections-per-server': 32 } },
      }),
      headless: true,
      screenshotFailures: false,
      instances: [{ browser: 'firefox' }],
    },
  },
});

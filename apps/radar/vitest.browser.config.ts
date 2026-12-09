import { playwright } from '@vitest/browser-playwright';
import { defineConfig } from 'vitest/config';

/**
 * La sesión en un navegador real: el Web Worker de Vite, los mensajes y los cuadros del scope.
 * Corre en tiempo real (unos 10 s). Requiere `npx playwright install firefox` una vez.
 */
export default defineConfig({
  worker: { format: 'es' },
  // Si Vite descubre el runtime de JSX a mitad de la carga, recarga la página y las pruebas que se
  // estaban importando fallan («failed to find the current suite»): se optimiza de entrada.
  optimizeDeps: { include: ['react/jsx-dev-runtime', 'react-dom/client'] },
  test: {
    include: ['test/**/*.browser.test.{ts,tsx}'],
    browser: {
      enabled: true,
      provider: playwright(),
      headless: true,
      screenshotFailures: false,
      instances: [{ browser: 'firefox' }],
    },
  },
});

import { defineConfig } from 'vitest/config';

/**
 * La sesión en un navegador real: el Web Worker de Vite, los mensajes y los cuadros del scope.
 * Corre en tiempo real (unos 10 s). Requiere `npx playwright install firefox` una vez.
 */
export default defineConfig({
  worker: { format: 'es' },
  test: {
    include: ['test/**/*.browser.test.{ts,tsx}'],
    browser: {
      enabled: true,
      provider: 'playwright',
      headless: true,
      screenshotFailures: false,
      instances: [{ browser: 'firefox' }],
    },
  },
});

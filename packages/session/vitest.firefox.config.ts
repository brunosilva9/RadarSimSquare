import { playwright } from '@vitest/browser-playwright';
import { defineConfig } from 'vitest/config';

/**
 * La prueba de referencia en Firefox (RNF-01): el mismo resumen que en Node prueba que el motor no
 * depende de cómo cada navegador redondea. Requiere `npx playwright install firefox` una vez.
 */
export default defineConfig({
  test: {
    include: ['test/reference.test.ts'],
    browser: {
      enabled: true,
      provider: playwright(),
      headless: true,
      // La prueba no dibuja nada: una captura de la falla no ayuda y ensucia el repo.
      screenshotFailures: false,
      instances: [{ browser: 'firefox' }],
    },
  },
});

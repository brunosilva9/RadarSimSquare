import { playwright } from '@vitest/browser-playwright';
import { defineConfig } from 'vitest/config';

/**
 * El dibujo del scope en Firefox: que arranque con los tokens reales, que dibuje 30 pistas con el
 * mapa y cuánto tarda cada dibujo al hacer zoom y desplazar (RNF-03). Deja una captura en
 * `test/__screenshots__/` para revisarla a ojo. Requiere `npx playwright install firefox` una vez.
 */
export default defineConfig({
  test: {
    include: ['test/**/*.browser.test.ts'],
    browser: {
      enabled: true,
      provider: playwright(),
      headless: true,
      screenshotFailures: false,
      instances: [{ browser: 'firefox', viewport: { width: 1366, height: 768 } }],
    },
  },
});

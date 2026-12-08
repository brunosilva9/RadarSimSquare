import { configDefaults, defineConfig } from 'vitest/config';

// Las pruebas del dibujo necesitan un navegador con WebGL: corren con `npm run test:browser`.
export default defineConfig({
  test: {
    exclude: [...configDefaults.exclude, 'test/**/*.browser.test.ts'],
  },
});

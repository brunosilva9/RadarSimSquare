import { configDefaults, defineConfig, mergeConfig } from 'vitest/config';

import viteConfig from './vite.config.js';

// Las pruebas que necesitan un navegador corren con `npm run test:browser`.
export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      exclude: [...configDefaults.exclude, 'test/**/*.browser.test.{ts,tsx}'],
    },
  }),
);

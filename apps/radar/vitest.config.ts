import { configDefaults, defineConfig, mergeConfig } from 'vitest/config';

import viteConfig from './vite.config.js';

// Las pruebas que necesitan un navegador corren con `npm run test:browser`; las del emulador de
// Firestore (en Node y en Firefox), con `npm run test:emulator`.
export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      exclude: [...configDefaults.exclude, 'test/**/*.browser.test.{ts,tsx}', 'test/**/*.emulator.test.ts', 'test/**/*.stations.test.tsx'],
    },
  }),
);

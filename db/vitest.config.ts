import { defineConfig } from 'vitest/config';

// `@originacion/contracts` se resuelve contra su código fuente para no exigir `npm -w contracts run build`
// (el seed importa valores de ahí, como los usuarios de demo).
export default defineConfig({
  resolve: {
    alias: {
      '@originacion/contracts': new URL('../contracts/src/index.ts', import.meta.url).pathname,
    },
  },
});

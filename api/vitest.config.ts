import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

// Los decoradores de Nest necesitan metadata de tipos, que esbuild no emite: se compila con SWC.
// `@originacion/contracts` se resuelve contra su código fuente para no exigir `npm -w contracts run build`.
export default defineConfig({
  plugins: [
    swc.vite({
      module: { type: 'es6' },
      jsc: {
        target: 'es2023',
        parser: { syntax: 'typescript', decorators: true },
        transform: { legacyDecorator: true, decoratorMetadata: true },
      },
    }),
  ],
  resolve: {
    alias: {
      '@originacion/contracts': new URL('../contracts/src/index.ts', import.meta.url).pathname,
    },
  },
  test: {
    include: ['src/**/*.spec.ts'],
  },
});

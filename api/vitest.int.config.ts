import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

// Pruebas de integración contra el emulador de Spanner (`npm run emulador`). Una base temporal por suite.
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
    include: ['test/int/**/*.int.spec.ts'],
    // El emulador solo admite una transacción de escritura a la vez por base y las migraciones son DDL lentos.
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 120_000,
  },
});

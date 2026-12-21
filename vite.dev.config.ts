import { resolve } from 'node:path';
import { defineConfig } from 'vite';

export default defineConfig({
  root: resolve(import.meta.dirname, 'examples/vanilla'),
  publicDir: resolve(import.meta.dirname, 'tests/fixtures/files'),
  resolve: {
    alias: {
      'universal-document-viewer': resolve(import.meta.dirname, 'src/index.ts'),
    },
  },
  server: {
    port: 5173,
    strictPort: false,
  },
  worker: {
    format: 'es',
  },
});

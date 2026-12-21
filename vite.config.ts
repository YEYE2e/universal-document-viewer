import { resolve } from 'node:path';
import { defineConfig } from 'vite';

const externalDeps = [
  'pdfjs-dist',
  'docx-preview',
  'jszip',
  '@e965/xlsx',
  'marked',
  'dompurify',
];

export default defineConfig({
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    target: 'es2022',
    sourcemap: true,
    lib: {
      entry: {
        index: resolve(import.meta.dirname, 'src/index.ts'),
        core: resolve(import.meta.dirname, 'src/core-entry.ts'),
        'providers/gotenberg': resolve(import.meta.dirname, 'src/providers/gotenberg.ts'),
      },
      formats: ['es'],
    },
    rolldownOptions: {
      external: externalDeps,
      output: {
        entryFileNames: '[name].js',
        chunkFileNames: 'chunks/[name]-[hash].js',
        assetFileNames: 'assets/[name]-[hash][extname]',
      },
    },
  },
  worker: {
    format: 'es',
  },
});

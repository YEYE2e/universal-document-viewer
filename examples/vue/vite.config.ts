import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';

export default defineConfig({
  plugins: [
    vue({
      template: {
        compilerOptions: {
          // Treat <document-viewer> as a native Custom Element
          isCustomElement: (tag) => tag === 'document-viewer',
        },
      },
    }),
  ],
});

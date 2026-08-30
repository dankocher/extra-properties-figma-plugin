import { defineConfig } from 'vite';
import { resolve } from 'node:path';

export default defineConfig({
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    minify: false,
    lib: {
      entry: resolve(__dirname, 'src/plugin.ts'),
      name: 'ExtraPropertiesPlugin',
      formats: ['iife'],
      fileName: () => 'code.js',
    },
  },
});

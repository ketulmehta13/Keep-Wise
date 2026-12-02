import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath, URL } from 'node:url';

const r = (p: string) => fileURLToPath(new URL(p, import.meta.url));

// Builds the popup + options pages and the background service worker into dist/,
// which is loaded as an unpacked extension (chrome://extensions → Load unpacked).
export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss()],
  base: './',
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    sourcemap: mode === 'development' ? 'inline' : false,
    minify: mode !== 'development',
    modulePreload: false, // extension pages can't run the preload polyfill's inline script (CSP)
    rollupOptions: {
      input: {
        popup: r('./popup.html'),
        options: r('./options.html'),
        background: r('./src/background.ts'),
      },
      output: {
        // The manifest points at a fixed file name for the service worker.
        entryFileNames: (chunk) => (chunk.name === 'background' ? 'background.js' : 'assets/[name]-[hash].js'),
        chunkFileNames: 'assets/[name]-[hash].js',
        assetFileNames: 'assets/[name]-[hash][extname]',
      },
    },
  },
}));

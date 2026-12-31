import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Use relative base './' so assets resolve identically on both
// GitHub Pages (/echoloop_b/) and Vercel root (/).
export default defineConfig({
  plugins: [react()],
  base: './',
  build: {
    target: 'es2020',
    outDir: 'dist',
    sourcemap: false,
  },
});

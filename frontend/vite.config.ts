import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { fileURLToPath, URL } from 'node:url';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  server: { port: 5173, host: true },
  build: {
    rollupOptions: {
      output: {
        // Long-lived vendor chunks; Recharts is loaded lazily with the first chart.
        manualChunks: {
          react: ['react', 'react-dom', 'zustand', 'immer'],
          map: ['leaflet', 'react-leaflet'],
        },
      },
    },
  },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./src/tests/setupTests.ts'],
    css: false,
    // Playwright specs live in e2e/ and run with `npm run test:e2e`.
    include: ['src/**/*.test.{ts,tsx}'],
  },
});

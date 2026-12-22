/// <reference types="vitest" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Tauri expects a fixed dev port and does not want the screen cleared.
export default defineConfig({
  plugins: [react()],
  clearScreen: false,
  server: { port: 1420, strictPort: true, host: '127.0.0.1' },
  build: {
    target: 'safari15', // macOS 12+ WebKit
    rollupOptions: {
      input: {
        main: 'index.html',
        overlay: 'overlay.html',
        island: 'island.html',
        popover: 'popover.html',
      },
    },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.{ts,tsx}'],
    environmentMatchGlobs: [['src/ui/**', 'jsdom'], ['src/player/**', 'jsdom']],
  },
});

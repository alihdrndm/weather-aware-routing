import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  // maplibre-gl alone is about 1 MB; it and deck.gl load lazily with the map pane.
  build: { chunkSizeWarningLimit: 1100 },
  test: {
    environment: 'jsdom',
    setupFiles: './src/test-setup.ts',
    // A fixed zone, so tests of the clock text do not depend on the machine.
    env: { TZ: 'America/Chicago' },
  },
});

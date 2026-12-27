import { defineConfig } from 'vite';

// `npm run dev` expects `npm run serve` in a second terminal.
const target = `http://127.0.0.1:${process.env.INKMAP_PORT ?? 4747}`;
export default defineConfig({
  server: { host: '127.0.0.1', proxy: { '/api': target, '/vault': target } },
  build: { chunkSizeWarningLimit: 900 },
});

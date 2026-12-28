import { defineConfig } from 'vite';

// `npm run dev` expects `npm run serve` in a second terminal.
const target = `http://127.0.0.1:${process.env.INKMAP_PORT ?? 4747}`;
export default defineConfig({
  server: { host: '127.0.0.1', proxy: { '/plugin-frame': target, '/api': target, '/sound': target, '/export.zip': target, '/vault': target, '/models': target, '/pdfjs': target, '/inkmap.crt': target } },
  worker: { format: 'es' },
  build: { chunkSizeWarningLimit: 1600, target: 'es2024', rolldownOptions: { input: ['index.html', 'capture.html', 'pair.html'] } },
});

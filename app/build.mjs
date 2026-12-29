// Builds the web part of the Android app into dist-app/: InkMap's window as it is, and beside it the service
// worker that stands in for the server, with the vault code inside. Run: node app/build.mjs
import { build } from 'vite';
import path from 'node:path';
import fs from 'node:fs';

const root = path.join(import.meta.dirname, '..'), out = path.join(root, 'dist-app'), at = f => path.join(root, 'app', f);
await build({ root, logLevel: 'warn', define: { __APP__: 'true' }, build: { outDir: out, emptyOutDir: true } });
// The vault is written for Node; inside the worker its few uses of Node are answered by the stand-ins in app/.
await build({
  root, configFile: false, logLevel: 'warn', publicDir: false,
  resolve: { alias: [{ find: /^node:fs$/, replacement: at('fs.ts') }, { find: /^node:path$/, replacement: at('path.ts') }, { find: /^node:crypto$/, replacement: at('crypto.ts') }] },
  build: { outDir: out, emptyOutDir: false, target: 'es2022', minify: true, lib: { entry: at('sw.ts'), formats: ['iife'], name: 'InkMapApp', fileName: () => 'sw.js' } },
});
// These pages belong to InkMap on a computer: pairing a device, and quick notes sent to it.
for (const f of ['pair.html', 'capture.html']) fs.rmSync(path.join(out, f), { force: true });
console.log(`dist-app: ${fs.readdirSync(out).length} entries, worker ${(fs.statSync(path.join(out, 'sw.js')).size / 1024).toFixed(0)} kB`);

import { randomBytes, timingSafeEqual } from 'node:crypto';
import { promises as fs } from 'node:fs';
import http from 'node:http';
import { homedir, networkInterfaces } from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { seed } from './seed.ts';
import { fetchModel, modelFile, modelReady } from './model.ts';
import { Ai } from './ai.ts';
import { Assistant } from './assistant.ts';
import { Backups, zip } from './backup.ts';
import { Idle } from './idle.ts';
import { officeReady, officeToPdf } from './office.ts';
import { frame, Plugins } from './plugins.ts';
import { dataDir, Sync } from './sync.ts';
import { Tools } from './tools.ts';
import { Vault, VaultError } from './vault.ts';

const { values: opt } = parseArgs({ options: {
  vault: { type: 'string', default: process.env.INKMAP_VAULT ?? path.join(homedir(), 'InkMap') },
  port: { type: 'string', default: process.env.INKMAP_PORT ?? '4747' },
  lan: { type: 'boolean', default: false },
  'no-examples': { type: 'boolean', default: false },
} });
const port = Number(opt.port);
const dist = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist');
const vault = new Vault(opt.vault!);
await fs.mkdir(vault.root, { recursive: true });
if (!opt['no-examples'] && (await vault.state()) === 'plain') await seed(vault);
const sync = new Sync(vault);
await sync.load();
const ai = new Ai(), assistant = new Assistant(ai, vault);
const idle = new Idle(vault, () => !!sync.state()?.running || assistant.working);
await idle.load();
const plugins = new Plugins(), backups = new Backups(vault, dataDir());
await backups.load();
// Leave through 'exit', which also ends a model server that InkMap started.
for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) process.on(s, () => process.exit(0));
const pdfjs = path.join(path.dirname(fileURLToPath(import.meta.resolve('pdfjs-dist/package.json'))));

/** With --lan every device needs this key; it changes at each start. */
const key = opt.lan ? randomBytes(16).toString('hex') : '';
const same = (a: string) => a.length === key.length && timingSafeEqual(Buffer.from(a), Buffer.from(key));

const MIME: Record<string, string> = {
  html: 'text/html; charset=utf-8', js: 'text/javascript', mjs: 'text/javascript', wasm: 'application/wasm', pdf: 'application/pdf', css: 'text/css', svg: 'image/svg+xml', json: 'application/json',
  webmanifest: 'application/manifest+json', woff2: 'font/woff2', woff: 'font/woff',
  weba: 'audio/webm', ogg: 'audio/ogg', m4a: 'audio/mp4',
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', avif: 'image/avif',
};
const MAX_BODY = 200 * 1024 * 1024;

async function body(req: http.IncomingMessage): Promise<Buffer> {
  const parts: Buffer[] = [];
  let size = 0;
  for await (const c of req) {
    if ((size += c.length) > MAX_BODY) throw new VaultError(413, 'That is too large (200 MB limit)');
    parts.push(c);
  }
  return Buffer.concat(parts);
}
async function file(res: http.ServerResponse, abs: string, cache: string) {
  const data = await fs.readFile(abs).catch(() => null);
  if (!data) throw new VaultError(404, 'Not found');
  res.writeHead(200, { 'content-type': MIME[path.extname(abs).slice(1).toLowerCase()] ?? 'application/octet-stream', 'cache-control': cache });
  res.end(data);
}

async function api(req: http.IncomingMessage, url: URL): Promise<unknown> {
  const q = (k: string) => url.searchParams.get(k) ?? '';
  const route = `${req.method} ${url.pathname}`;
  // A custom header forces a CORS preflight, so other websites cannot write to the vault.
  if (req.method !== 'GET' && req.headers['x-inkmap'] !== '1') throw new VaultError(403, 'Forbidden');
  await idle.check();
  // The conversation quotes notes, so it must not outlive the lock.
  if (!assistant.empty && (await vault.state()) === 'locked') await assistant.clear();
  // Asking whether the vault is open must not keep it open, nor must work done while nobody is there.
  if (route !== 'GET /api/status' && !req.headers['x-inkmap-background']) idle.touch();
  if (route === 'POST /api/pdftext') { await vault.addPdfText(q('src'), (await body(req)).toString('utf8')); return {}; }
  if (route === 'POST /api/asset') return { src: await vault.addAsset(req.headers['content-type'] ?? '', await body(req), q('name')) };
  if (route === 'POST /api/sound') { await vault.addSound(q('id'), Number(q('n')), await body(req), { path: q('path'), at: Number(q('at')), type: req.headers['content-type'] ?? '' }); return {}; }
  if (route === 'POST /api/print') { await vault.index(); return { src: await vault.addAsset('application/pdf', await officeToPdf(q('name'), await body(req))) }; }
  if (route === 'POST /api/office-html') { await vault.index(); return { html: (await officeToPdf(q('name'), await body(req), 'html')).toString('utf8') }; }
  let b: any = {};
  if (req.method !== 'GET') {
    try { b = JSON.parse((await body(req)).toString('utf8')); }
    catch (e) { if (e instanceof VaultError) throw e; throw new VaultError(400, 'Invalid JSON'); }
    if (b.md !== undefined && typeof b.md !== 'string') throw new VaultError(400, 'Invalid note');
    if (b.board !== undefined && !Array.isArray(b.board?.items)) throw new VaultError(400, 'Invalid canvas');
  }
  switch (route) {
    case 'GET /api/index': return vault.index();
    case 'GET /api/search': return vault.search(q('q'));
    case 'GET /api/note': return vault.read(q('path'));
    case 'POST /api/note': return vault.create(b.path, b.md, b.board, b.unique);
    case 'PUT /api/note': return vault.save(b.path, b.rev ?? {}, b.md, b.board);
    case 'POST /api/note-lock': return vault.lockNote(String(b.path), b.password);
    case 'POST /api/note-open': return vault.openNote(String(b.path), String(b.password));
    case 'PUT /api/note-locked': if (typeof b.md !== 'string' || !b.board) throw new VaultError(400, 'Invalid note'); return vault.saveLocked(String(b.path), String(b.password), b.rev ?? {}, b.md, b.board);
    case 'POST /api/note-unlock': return vault.unlockNote(String(b.path), String(b.password));
    case 'PUT /api/backup':
      if (!/^(::ffff:)?127\.|^::1$/.test(req.socket.remoteAddress ?? '')) throw new VaultError(403, 'Change this on the computer where InkMap runs');
      await backups.set(String(b.dir ?? ''), Number(b.keep)); return backups.state;
    case 'POST /api/rename': return vault.rename(b.from, b.to);
    case 'POST /api/trash': await vault.trash(b.path); return {};
    case 'POST /api/ping': return {};
    case 'POST /api/replace': return vault.replace({ find: String(b.find ?? ''), to: String(b.to ?? ''), kind: b.kind === 'tag' ? 'tag' : 'text', matchCase: b.matchCase === true, word: b.word === true }, Array.isArray(b.paths) ? b.paths : undefined);
    case 'GET /api/plugins': return { dir: plugins.dir, list: await plugins.list() };
    case 'PUT /api/plugin': await plugins.set(String(b.id), b.on === true); return {};
    case 'GET /api/plugin-code': return { code: await plugins.code(q('id')) };
    case 'GET /api/plugin-data': return { data: await vault.pluginData(q('id')) };
    case 'PUT /api/plugin-data': await vault.savePluginData(String(b.id), b.data); return {};
    case 'GET /api/ai': return ai.shown();
    case 'PUT /api/ai': {
      // These settings can start a program, so other devices may not change them.
      if (!/^(::ffff:)?127\.|^::1$/.test(req.socket.remoteAddress ?? '')) throw new VaultError(403, 'Change this on the computer where InkMap runs');
      await ai.save(b); await assistant.clear(); return ai.shown();
    }
    case 'GET /api/ai/models': return ai.listed();
    case 'GET /api/ai/nearby': return ai.nearby();
    case 'POST /api/ai/test': return ai.test();
    case 'GET /api/skills': return (await new Tools(vault).skills()).map(({ name, about, own }) => ({ name, about, own }));
    case 'GET /api/assistant': return assistant.poll(Number(q('since')) || 0);
    case 'POST /api/assistant/ask': await assistant.ask(String(b.text ?? ''), typeof b.note === 'string' ? b.note : ''); return {};
    case 'POST /api/assistant/stop': assistant.stop(); return {};
    case 'POST /api/assistant/clear': await assistant.clear(); return {};
    case 'POST /api/assistant/undo': return assistant.undo();
    case 'POST /api/tool': {
      if (b.vault !== vault.root) throw new VaultError(409, `InkMap has another vault open: ${vault.root}`);
      // Reports a locked vault with its own status.
      await vault.index();
      return new Tools(vault).call(String(b.name), b.args);
    }
    case 'GET /api/clashes': return vault.clashes();
    case 'GET /api/clash': return vault.clashed(q('file'));
    case 'POST /api/settle': return vault.settle(b.file, b.how);
    case 'GET /api/map': return vault.layout();
    case 'GET /api/tasks': return vault.tasks();
    case 'GET /api/shelf': return vault.shelf();
    case 'PUT /api/shelf': return vault.saveShelf(b);
    case 'GET /api/marked': return vault.marked();
    case 'GET /api/sounds': return vault.unfinished();
    case 'POST /api/drop-sound': await vault.dropSound(String(b.id)); return {};
    case 'GET /api/versions': return vault.versions(q('path'));
    case 'GET /api/version': return vault.version(q('path'), Number(q('at')));
    case 'POST /api/revert': return vault.revert(b.path, Number(b.at));
    case 'GET /api/trash': return vault.trashed();
    case 'POST /api/restore': return { path: await vault.restore(b) };
    case 'POST /api/empty-trash': return { count: await vault.emptyTrash() };
    case 'GET /api/status': return { vault: vault.root, state: await vault.state(), model: await modelReady(), office: await officeReady(), backup: backups.state, sync: sync.state(), recovery: !!(await vault.keyFile())?.recovery, autoLock: idle.minutes };
    case 'POST /api/unlock': await vault.unlock(String(b.password)); return {};
    case 'POST /api/lock': vault.forget(); await assistant.clear(); return {};
    case 'POST /api/encrypt': await vault.encrypt(b.password); await sync.forgetBase(); return {};
    case 'POST /api/decrypt': await vault.decrypt(b.password); return {};
    case 'POST /api/password': await vault.changePassword(b.old, b.password); return {};
    case 'POST /api/recovery': return { code: await vault.newRecovery(String(b.password)) };
    case 'POST /api/recover': await vault.recover(String(b.code), b.password); return {};
    case 'PUT /api/autolock': await idle.set(b.minutes); return {};
    case 'POST /api/model': await fetchModel(); return {};
    case 'PUT /api/sync': await sync.configure(b); return {};
    case 'POST /api/sync': return sync.run(b.confirm === true);
    case 'POST /api/sync-off': await sync.disconnect(); return {};
    case 'PUT /api/map': await vault.saveLayout(b); return {};
  }
  throw new VaultError(404, 'Not found');
}

const server = http.createServer(async (req, res) => {
  res.setHeader('x-content-type-options', 'nosniff');
  res.setHeader('referrer-policy', 'no-referrer');
  res.setHeader('content-security-policy', "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'; object-src 'none'; img-src 'self' data: blob: https:; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; font-src 'self' data:; frame-ancestors 'none'; base-uri 'none'");
  try {
    // Refusing unknown host names stops DNS-rebinding pages from reading notes.
    const host = (req.headers.host ?? '').replace(/:\d+$/, '');
    if (!/^(localhost|127\.0\.0\.1|\[::1\])$/.test(host) && !(opt.lan && /^\d+\.\d+\.\d+\.\d+$/.test(host))) throw new VaultError(403, 'Unknown host');
    const url = new URL(req.url ?? '/', 'http://localhost');
    if (key) {
      if (same(url.searchParams.get('key') ?? '')) {
        res.writeHead(302, { 'set-cookie': `inkmap=${key}; HttpOnly; SameSite=Strict; Path=/`, location: '/' }).end();
        return;
      }
      if (!same(/(?:^|; )inkmap=([^;]*)/.exec(req.headers.cookie ?? '')?.[1] ?? '')) throw new VaultError(401, 'Open the link printed in the terminal');
    }
    if (url.pathname.startsWith('/api/')) {
      const out = JSON.stringify(await api(req, url));
      res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(out);
      return;
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') throw new VaultError(405, 'Method not allowed');
    const p = decodeURIComponent(url.pathname);
    if (p === '/plugin-frame') {
      const f = frame();
      res.writeHead(200, { 'content-type': MIME.html, 'content-security-policy': f.csp, 'cache-control': 'no-store' }).end(f.html);
      return;
    }
    if (p.startsWith('/vault/')) {
      const rel = p.slice(7), shown = /\.(png|jpe?g|webp|gif|avif|svg|pdf|weba|ogg|m4a)$/i.exec(p)?.[1].toLowerCase(), ext = shown ?? (/^assets\/[0-9a-f]{16}\.[a-z0-9]{1,8}$/.test(rel) ? 'file' : undefined), data = ext && (await vault.asset(rel));
      if (!data) throw new VaultError(404, 'Not found');
      if (ext === 'svg') res.setHeader('content-security-policy', "default-src 'none'; style-src 'unsafe-inline'");
      // Files of other kinds are only ever saved, never opened inside InkMap.
      if (!shown) res.setHeader('content-disposition', 'attachment');
      // Decrypted files must not end up in the browser's disk cache.
      res.writeHead(200, { 'content-type': MIME[ext!] ?? 'application/octet-stream', 'cache-control': vault.secret ? 'no-store' : 'private, max-age=3600' }).end(data);
      return;
    }
    if (p === '/export.zip') {
      await idle.check(); await vault.index();
      const dir = url.searchParams.get('notebook');
      res.writeHead(200, { 'content-type': 'application/zip', 'content-disposition': 'attachment', 'cache-control': 'no-store' });
      await pipeline(Readable.from(zip(dir === null ? vault.files() : vault.notebook(dir))), res); return;
    }
    if (p.startsWith('/sound/')) { const data = await vault.sound(p.slice(7)); res.writeHead(200, { 'content-type': 'application/octet-stream', 'cache-control': 'no-store' }).end(data); return; }
    if (p.startsWith('/models/')) return await file(res, modelFile(p.slice(8)) ?? '', 'private, max-age=86400');
    if (/^\/pdfjs\/(cmaps|standard_fonts|wasm|iccs)\/[\w.-]+$/.test(p)) return await file(res, path.join(pdfjs, p.slice(7)), 'public, max-age=86400');
    // The visual editor runs in a frame of InkMap's own page, and shows pictures by their place in the vault.
    if (p.startsWith('/wysiwyg/')) res.setHeader('content-security-policy', "default-src 'none'; script-src 'self'; img-src 'self' data: blob: https:; style-src 'self' 'unsafe-inline'; font-src 'self' data:; form-action 'none'; frame-ancestors 'self'; base-uri 'self'");
    const abs = path.join(dist, path.normalize(p === '/' || p === '/clip' ? '/index.html' : p));
    if (!abs.startsWith(dist + path.sep)) throw new VaultError(404, 'Not found');
    await file(res, abs, p.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache');
  } catch (e) {
    const status = e instanceof VaultError ? e.status : e instanceof URIError ? 400 : 500;
    if (status === 500) console.error(e);
    if (!res.headersSent) res.writeHead(status, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ error: status === 500 ? 'The server could not complete that' : (e as Error).message }));
  }
});
// Started by the desktop window: end with it, even if it crashes. Open requests, such as a last save, are finished first.
if (process.env.INKMAP_WINDOW) process.stdin.resume().on('close', () => { server.close(() => process.exit()); server.closeIdleConnections(); setTimeout(() => process.exit(), 5000).unref(); });
server.on('error', (e: NodeJS.ErrnoException) => {
  console.error(e.code === 'EADDRINUSE' ? `Port ${port} is in use. Try: npm start -- --port ${port + 1}` : e);
  process.exit(1);
});
server.listen(port, opt.lan ? '0.0.0.0' : '127.0.0.1', () => {
  const suffix = key ? `/?key=${key}` : '';
  console.log(`InkMap  http://localhost:${port}${suffix}\nVault   ${vault.root}`);
  if (opt.lan) for (const n of Object.values(networkInterfaces()).flat())
    if (n?.family === 'IPv4' && !n.internal) console.log(`Tablet  http://${n.address}:${port}${suffix}`);
});

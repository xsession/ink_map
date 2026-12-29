/**
 * InkMap's server for the Android app: the routes of the notes, answered by the vault itself inside the app. It is
 * the same vault code as on a computer; only where the files lie differs. What needs a computer beside it (the
 * assistant, dictation, sync, paired devices, blog, book, catalogs, discs) is not here, and each such route says so.
 */
import { Buffer } from 'buffer';
import type { Vault } from '../server/vault.ts';
import { zipBytes } from '../src/zipfile.ts';

export interface Ask { method: string; path: string; query: URLSearchParams; type: string; body: Uint8Array }
export interface Answer { status: number; type: string; body: Uint8Array | string; headers?: Record<string, string> }
const MIME: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', avif: 'image/avif', svg: 'image/svg+xml', pdf: 'application/pdf', weba: 'audio/webm', ogg: 'audio/ogg', m4a: 'audio/mp4' };
const json = (o: unknown, status = 200): Answer => ({ status, type: 'application/json', body: JSON.stringify(o ?? {}), headers: { 'cache-control': 'no-store' } });
/** What the parts that are not in the app answer, so that the window shows them as switched off rather than broken. */
const OFF: Record<string, unknown> = {
  'GET /api/ai': { provider: 'off', netUrl: '', netModel: '', ollamaUrl: '', ollamaModel: '', claudeModel: '', context: 0, temperature: 0, maxSteps: 0, instructions: '', mayChange: false, llamaBinary: '', modelsDir: '', llamaModel: '', gpuLayers: null, netKeySaved: false, claudeKeySaved: false, claudeModels: [], log: [] },
  'GET /api/ai/models': [], 'GET /api/ai/nearby': [], 'GET /api/skills': [], 'GET /api/plugins': { dir: '', list: [] },
  'GET /api/speech': { able: false, ready: false, dir: '', size: 0, busy: null, error: '', local: false }, 'GET /api/speech-log': { text: '' },
  'GET /api/assistant': { version: 0, fresh: true, working: false, entries: [], changes: 0, undo: false, on: false },
  'GET /api/clashes': [], 'GET /api/sync': null, 'GET /api/lan': { tools: false, on: false, running: false, forced: false, error: '', port: 0, hosts: [], fingerprint: '', devices: [] },
};
export const NOT_HERE = 'This is not part of the Android app. It needs InkMap on a computer.';

/** Answer one request. Mistakes of the caller come back with their own words; anything else is logged and named plainly. */
export async function handle(vault: Vault, a: Ask): Promise<Answer> {
  try { return await route(vault, a); }
  catch (e) {
    const status = Number((e as { status?: number }).status) || 500;
    if (status === 500) console.error(e);
    return json({ error: status === 500 ? 'Something went wrong inside the app' : (e as Error).message }, status);
  }
}
async function route(vault: Vault, a: Ask): Promise<Answer> {
  const q = (k: string) => a.query.get(k) ?? '', p = a.path, key = `${a.method} ${p}`, raw = Buffer.from(a.body);
  if (p.startsWith('/vault/')) {
    const rel = decodeURIComponent(p.slice(7)), shown = /\.(png|jpe?g|webp|gif|avif|svg|pdf|weba|ogg|m4a)$/i.exec(rel)?.[1].toLowerCase(), ok = shown ?? (/^assets\/[0-9a-f]{16}\.[a-z0-9]{1,8}$/.test(rel) ? 'file' : undefined), data = ok && (await vault.asset(rel));
    if (!data) return json({ error: 'Not found' }, 404);
    return { status: 200, type: MIME[ok!] ?? 'application/octet-stream', body: data, headers: { 'cache-control': 'private, max-age=3600', ...(ok === 'svg' && { 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'" }), ...(!shown && { 'content-disposition': 'attachment' }) } };
  }
  if (p.startsWith('/sound/')) return { status: 200, type: 'application/octet-stream', body: await vault.sound(decodeURIComponent(p.slice(7))), headers: { 'cache-control': 'no-store' } };
  // All notes, or one notebook, as a zip: the way notes leave the app.
  if (key === 'GET /export.zip') { await vault.index(); const dir = a.query.get('notebook'); return { status: 200, type: 'application/zip', body: await zipBytes(dir === null ? vault.files() : vault.notebook(dir)), headers: { 'cache-control': 'no-store', 'content-disposition': 'attachment' } }; }
  if (!p.startsWith('/api/')) return json({ error: 'Not found' }, 404);
  if (key === 'POST /api/pdftext') { await vault.addPdfText(q('src'), raw.toString('utf8')); return json({}); }
  if (key === 'POST /api/asset') return json({ src: await vault.addAsset(a.type, raw, q('name')) });
  if (key === 'POST /api/sound') { await vault.addSound(q('id'), Number(q('n')), raw, { path: q('path'), at: Number(q('at')), type: a.type }); return json({}); }
  let b: any = {};
  if (a.method !== 'GET' && a.body.length) { try { b = JSON.parse(raw.toString('utf8')); } catch { return json({ error: 'Invalid JSON' }, 400); } }
  if (b.md !== undefined && typeof b.md !== 'string') return json({ error: 'Invalid note' }, 400);
  if (b.board !== undefined && !Array.isArray(b.board?.items)) return json({ error: 'Invalid canvas' }, 400);
  switch (key) {
    case 'GET /api/status': return json({ app: true, tools: false, near: true, vault: 'On this device', seat: 'app', folder: { git: null, recent: [], given: true }, state: await vault.state(), model: false, office: false, backup: { dir: '', keep: 0 }, sync: null, recovery: false, autoLock: 0 });
    case 'GET /api/index': return json(await vault.index());
    case 'GET /api/search': return json(await vault.search(q('q')));
    case 'GET /api/note': return json(await vault.read(q('path')));
    case 'POST /api/note': return json(await vault.create(b.path, b.md, b.board, b.unique));
    case 'PUT /api/note': return json(await vault.save(b.path, b.rev ?? {}, b.md, b.board));
    case 'POST /api/rename': return json(await vault.rename(b.from, b.to));
    case 'POST /api/trash': await vault.trash(b.path); return json({});
    case 'POST /api/ping': return json({});
    case 'POST /api/replace': return json(await vault.replace({ find: String(b.find ?? ''), to: String(b.to ?? ''), kind: b.kind === 'tag' ? 'tag' : 'text', matchCase: b.matchCase === true, word: b.word === true }, Array.isArray(b.paths) ? b.paths : undefined));
    case 'GET /api/clash': return json(await vault.clashed(q('file')));
    case 'POST /api/settle': return json(await vault.settle(b.file, b.how));
    case 'GET /api/map': return json(await vault.layout());
    case 'PUT /api/map': await vault.saveLayout(b); return json({});
    case 'GET /api/tasks': return json(await vault.tasks());
    case 'GET /api/shelf': return json(await vault.shelf());
    case 'PUT /api/shelf': return json(await vault.saveShelf(b));
    case 'GET /api/marked': return json(await vault.marked());
    case 'GET /api/sounds': return json(await vault.unfinished());
    case 'POST /api/drop-sound': await vault.dropSound(String(b.id)); return json({});
    case 'GET /api/versions': return json(await vault.versions(q('path')));
    case 'GET /api/version': return json(await vault.version(q('path'), Number(q('at'))));
    case 'POST /api/revert': return json(await vault.revert(b.path, Number(b.at)));
    case 'GET /api/trash': return json(await vault.trashed());
    case 'POST /api/restore': return json({ path: await vault.restore(b) });
    case 'POST /api/empty-trash': return json({ count: await vault.emptyTrash() });
    case 'PUT /api/autolock': return json({});
  }
  if (key in OFF) return json(OFF[key]);
  return json({ error: NOT_HERE }, 501);
}

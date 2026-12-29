import assert from 'node:assert/strict';
import { createHash as nodeHash } from 'node:crypto';
import { promises as nodeFs } from 'node:fs';
import { tmpdir } from 'node:os';
import nodePath from 'node:path';
import { after, test } from 'node:test';
import { createHash, randomBytes, sha256 } from '../app/crypto.ts';
import { promises as fs, setRoot } from '../app/fs.ts';
import path from '../app/path.ts';
import { handle, NOT_HERE, type Ask } from '../app/router.ts';
import { Vault } from '../server/vault.ts';
import { notesIn, unzip } from '../src/zipfile.ts';

const tmp = await nodeFs.mkdtemp(nodePath.join(tmpdir(), 'inkmap-app-'));
after(() => nodeFs.rm(tmp, { recursive: true, force: true }));

/** The private storage of a web view, as far as the app uses it, kept in memory. */
class MemFile { kind = 'file' as const; data = new Uint8Array(0); at = Date.now(); name: string; constructor(name: string) { this.name = name; }
  async getFile() { const d = this.data, t = this.at; return { size: d.length, lastModified: t, arrayBuffer: async () => d.buffer.slice(d.byteOffset, d.byteOffset + d.length) }; }
  async createWritable() { const parts: Uint8Array[] = []; return { write: async (x: string | Uint8Array) => { parts.push(typeof x === 'string' ? new TextEncoder().encode(x) : x); }, close: async () => { this.data = Buffer.concat(parts); this.at = Date.now(); } }; } }
class MemDir { kind = 'directory' as const; kids = new Map<string, MemDir | MemFile>(); name: string; constructor(name: string) { this.name = name; }
  private err(name: string) { return Object.assign(new Error(name), { name }); }
  async getDirectoryHandle(n: string, o?: { create?: boolean }) { const k = this.kids.get(n); if (k instanceof MemFile) throw this.err('TypeMismatchError'); if (k) return k; if (!o?.create) throw this.err('NotFoundError'); const d = new MemDir(n); this.kids.set(n, d); return d; }
  async getFileHandle(n: string, o?: { create?: boolean }) { const k = this.kids.get(n); if (k instanceof MemDir) throw this.err('TypeMismatchError'); if (k) return k; if (!o?.create) throw this.err('NotFoundError'); const f = new MemFile(n); this.kids.set(n, f); return f; }
  async removeEntry(n: string, o?: { recursive?: boolean }) { const k = this.kids.get(n); if (!k) throw this.err('NotFoundError'); if (k instanceof MemDir && k.kids.size && !o?.recursive) throw this.err('InvalidModificationError'); this.kids.delete(n); }
  async *entries() { yield* this.kids.entries(); } }

test('files in the storage of the app behave as the vault expects of a disk', async () => {
  setRoot(new MemDir('') as never);
  await assert.rejects(fs.readFile('/notes/a.md'), (e: { code?: string }) => e.code === 'ENOENT'); await assert.rejects(fs.mkdir('/x/y'), (e: { code?: string }) => e.code === 'ENOENT');
  await fs.mkdir('/notes/deep/er', { recursive: true }); await fs.writeFile('/notes/a.md', 'árvíz'); await fs.writeFile('/notes/deep/er/b.bin', new Uint8Array([1, 2, 3]));
  assert.equal(await fs.readFile('/notes/a.md', 'utf8'), 'árvíz'); assert.deepEqual([...await fs.readFile('/notes/deep/er/b.bin')], [1, 2, 3]); assert.ok(Buffer.isBuffer(await fs.readFile('/notes/a.md')) || (await fs.readFile('/notes/a.md')).toString('utf8') === 'árvíz');
  const st = await fs.stat('/notes/a.md'); assert.ok(st.isFile() && !st.isDirectory() && st.size === 7 && st.mtimeMs > 0); assert.ok((await fs.stat('/notes/deep')).isDirectory());
  assert.deepEqual(await fs.readdir('/notes'), ['a.md', 'deep']); assert.deepEqual((await fs.readdir('/notes', { withFileTypes: true })).map(d => [d.name, d.isDirectory()]), [['a.md', false], ['deep', true]]);
  assert.equal(await fs.realpath('/notes/./deep/../a.md'), '/notes/a.md'); await assert.rejects(fs.realpath('/notes/gone'), (e: { code?: string }) => e.code === 'ENOENT');
  await fs.rename('/notes/a.md', '/notes/deep/c.md'); assert.equal(await fs.readFile('/notes/deep/c.md', 'utf8'), 'árvíz'); await assert.rejects(fs.stat('/notes/a.md'));
  await fs.writeFile('/notes/d.md', 'old'); await fs.rename('/notes/deep/c.md', '/notes/d.md'); assert.equal(await fs.readFile('/notes/d.md', 'utf8'), 'árvíz', 'what was there is replaced');
  await fs.rename('/notes/deep', '/notes/moved'); assert.deepEqual([...await fs.readFile('/notes/moved/er/b.bin')], [1, 2, 3]); await assert.rejects(fs.stat('/notes/deep'));
  await assert.rejects(fs.rmdir('/notes/moved'), (e: { code?: string }) => e.code === 'ENOTEMPTY'); await fs.rm('/notes/moved', { recursive: true }); await fs.rm('/notes/gone', { force: true }); await assert.rejects(fs.rm('/notes/gone'));
  const h = await fs.open('/notes/e.md', 'w'); await h.writeFile('through a handle'); await h.sync(); await h.close(); assert.equal(await fs.readFile('/notes/e.md', 'utf8'), 'through a handle');
  await fs.appendFile('/notes/e.md', '!'); assert.equal(await fs.readFile('/notes/e.md', 'utf8'), 'through a handle!');
});
test('paths and sums are the same as Node gives them', () => {
  for (const [a, b] of [['/a/b', '../c'], ['/a', 'b/./c'], ['/', 'x'], ['/a/b', '']]) assert.equal(path.join(a, b), nodePath.posix.join(a, b), `join ${a} ${b}`);
  for (const p of ['/a/b/c.txt', '/a', 'a', '/a/b/', '/']) { assert.equal(path.dirname(p), nodePath.posix.dirname(p), `dirname ${p}`); assert.equal(path.basename(p), nodePath.posix.basename(p)); assert.equal(path.extname(p), nodePath.posix.extname(p)); }
  assert.equal(path.resolve('/notes', 'a/../b'), '/notes/b'); assert.equal(path.resolve('/x', '/y'), '/y'); assert.equal(path.relative('/a/b', '/a/c/d'), '../c/d'); assert.equal(path.sep, '/'); assert.equal(path.basename('/a/b.md', '.md'), 'b');
  for (const text of ['', 'abc', 'árvíztűrő tükörfúrógép', 'x'.repeat(55), 'x'.repeat(56), 'x'.repeat(64), 'y'.repeat(1000)]) assert.equal(createHash('sha256').update(text).digest('hex'), nodeHash('sha256').update(text).digest('hex'), `sha256 of ${text.length} letters`);
  assert.equal(createHash('sha256').update('a').update(Buffer.from('b')).digest('hex'), nodeHash('sha256').update('ab').digest('hex')); assert.equal(sha256(new Uint8Array(0)).length, 32); assert.throws(() => createHash('md5'), /SHA-256 only/);
  const r = randomBytes(40); assert.equal(r.length, 40); assert.notDeepEqual([...r], [...randomBytes(40)]); assert.equal(r.toString('hex').length, 80);
});
test('the app answers the window as the server does, and says what it does not have', async () => {
  const vault = new Vault(nodePath.join(tmp, 'notes')); await nodeFs.mkdir(vault.root);
  const ask = async (method: string, url: string, body?: unknown, type = 'application/json') => { const u = new URL(url, 'https://localhost'), a: Ask = { method, path: u.pathname, query: u.searchParams, type, body: body === undefined ? new Uint8Array(0) : body instanceof Uint8Array ? body : new TextEncoder().encode(JSON.stringify(body)) }; const r = await handle(vault, a); return { ...r, json: r.type === 'application/json' ? JSON.parse(r.body as string) : null }; };
  const st = (await ask('GET', '/api/status')).json; assert.equal(st.app, true); assert.equal(st.state, 'plain'); assert.equal(st.near, true); assert.equal(st.sync, null);
  const made = await ask('POST', '/api/note', { path: 'Első', md: '# Első\n\n- [ ] tennivaló #címke', board: { version: 1, paper: 'dots', items: [] } }); assert.equal(made.status, 200); assert.equal(made.json.path, 'Első');
  assert.deepEqual((await ask('GET', '/api/index')).json.notes.map((n: { path: string; tags: string[] }) => [n.path, n.tags]), [['Első', ['címke']]]);
  const note = (await ask('GET', '/api/note?path=Els%C5%91')).json; assert.equal(note.md, '# Első\n\n- [ ] tennivaló #címke');
  assert.equal((await ask('PUT', '/api/note', { path: 'Első', rev: note.rev, md: note.md + '\ntöbb' })).status, 200); assert.equal((await ask('GET', '/api/search?q=t%C3%B6bb')).json.length, 1); assert.match((await ask('GET', '/api/tasks')).json[0].text, /^tennivaló/);
  const png = Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64')), up = await ask('POST', '/api/asset?name=dot.png', png, 'image/png');
  assert.match(up.json.src, /^assets\/[0-9a-f]{16}\.png$/); const pic = await ask('GET', '/vault/' + up.json.src); assert.equal(pic.status, 200); assert.equal(pic.type, 'image/png'); assert.deepEqual(new Uint8Array(pic.body as Uint8Array), png);
  assert.equal((await ask('GET', '/vault/Els%C5%91.md')).status, 404, 'notes are not handed out as files'); assert.equal((await ask('GET', '/vault/..%2F..%2Fetc%2Fpasswd.png')).status, 400);
  assert.equal((await ask('POST', '/api/rename', { from: 'Első', to: 'Mappa/Más' })).json.path, 'Mappa/Más'); await ask('POST', '/api/trash', { path: 'Mappa/Más' }); const gone = (await ask('GET', '/api/trash')).json; assert.equal(gone.length, 1);
  assert.equal((await ask('POST', '/api/restore', gone[0])).json.path, 'Mappa/Más'); assert.equal((await ask('GET', '/api/versions?path=Mappa%2FM%C3%A1s')).json.length >= 1, true);
  // Mistakes of the caller come back in words; what the app does not have says so; what is off looks switched off.
  assert.equal((await ask('GET', '/api/note?path=nincs')).status, 404); assert.equal((await ask('POST', '/api/note', { path: 'x', md: 5 })).status, 400); assert.deepEqual((await handle(vault, { method: 'POST', path: '/api/note', query: new URLSearchParams(), type: 'application/json', body: new TextEncoder().encode('{nope') })).status, 400);
  for (const p of ['/api/blog', '/api/book', '/api/katalog', '/api/burn', '/api/folders', '/api/sync-now']) { const r = await ask('GET', p); assert.equal(r.status, 501, p); assert.equal(r.json.error, NOT_HERE); }
  assert.equal((await ask('GET', '/api/ai')).json.provider, 'off'); assert.equal((await ask('GET', '/api/speech')).json.able, false); assert.deepEqual((await ask('GET', '/api/plugins')).json.list, []); assert.equal((await ask('GET', '/api/lan')).json.on, false);
  // All notes leave the app as a zip, with their pictures, and come back from it as notes.
  const out = await ask('GET', '/export.zip'); assert.equal(out.status, 200); assert.equal(out.type, 'application/zip');
  const files = await unzip(out.body as Uint8Array), found = notesIn(files);
  assert.deepEqual(found.notes.map(n => n.path), ['Mappa/Más']); assert.match(found.notes[0].md, /több$/); assert.deepEqual(found.assets.map(f => f.name), [up.json.src]); assert.deepEqual(new Uint8Array(found.assets[0].data), png);
  assert.deepEqual(notesIn(await unzip((await ask('GET', '/export.zip?notebook=Mappa')).body as Uint8Array)).notes.map(n => n.path), ['Mappa/Más']);
  assert.equal((await ask('GET', '/elsewhere')).status, 404);
});

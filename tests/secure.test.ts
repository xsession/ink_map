import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { emptyBoard, type Board, type Item } from '../src/types.ts';
import { mergeBoard, mergeText } from '../server/merge.ts';
import { Sync } from '../server/sync.ts';
import { Vault } from '../server/vault.ts';
import { parseMultistatus, WebDav } from '../server/webdav.ts';

type T = { after(f: () => Promise<void> | void): void };
const tmp = async (t: T) => { const d = await fs.mkdtemp(path.join(tmpdir(), 'inkmap-test-')); t.after(() => fs.rm(d, { recursive: true, force: true })); return d; };
const files = async (d: string): Promise<string[]> => (await fs.readdir(d, { recursive: true, withFileTypes: true })).filter(e => e.isFile()).map(e => path.relative(d, path.join(e.parentPath, e.name))).sort();
const card = (id: string, text = id): Item => ({ id, t: 'card', x: 0, y: 0, w: 1, h: 1, c: 'ink', text });
const board = (...items: Item[]): Board => ({ ...emptyBoard(), items });

test('encrypting hides names and text, and decrypting restores every file', async t => {
  const d = await tmp(t), v = new Vault(d);
  await v.state(); await v.create('Titkos/Napló', 'secretword', board(card('a'))); await v.create('Gone', 'x'); await v.trash('Gone');
  const src = await v.addAsset('image/png', Buffer.from('picture')); await fs.writeFile(path.join(d, 'other.txt'), 'mine');
  const before = await files(d);
  await assert.rejects(v.encrypt('short'), /8 characters/);
  await v.encrypt('correct horse');
  const after = await files(d);
  assert.ok(after.every(f => /^(data\/|\.inkmap\/vault\.json$|other\.txt$)/.test(f)), after.join());
  for (const f of after) assert.ok(!/secretword|Napl/.test((await fs.readFile(path.join(d, f))).toString('latin1')));
  assert.equal((await v.read('Titkos/Napló')).md, 'secretword'); assert.equal((await v.search('naplo')).length, 1);

  const w = new Vault(d);
  assert.equal(await w.state(), 'locked');
  await assert.rejects(w.index(), /locked/); await assert.rejects(w.create('X'), /locked/); await assert.rejects(w.unlock('wrong password'), /Wrong password/);
  await w.changePassword('correct horse', 'new password'); await assert.rejects(w.unlock('correct horse')); await w.unlock('new password');
  await w.rename('Titkos/Napló', 'Titkos/Új'); assert.equal((await w.read('Titkos/Új')).board.items.length, 1);
  assert.equal((await w.asset(src))!.toString(), 'picture');
  w.forget(); await assert.rejects(w.read('Titkos/Új'), /locked/); await w.unlock('new password');
  await w.rename('Titkos/Új', 'Titkos/Napló'); await w.decrypt('new password');
  assert.deepEqual(await files(d), before); assert.equal((await new Vault(d).read('Titkos/Napló')).md, 'secretword');
});
test('tampering, swapping files and a damaged key file are all refused', async t => {
  const d = await tmp(t), v = new Vault(d); await v.create('A', 'one'); await v.create('B', 'two'); await v.encrypt('correct horse');
  const [a, b] = (await files(d)).filter(f => f.startsWith('data/')).map(f => path.join(d, f)), raw = await fs.readFile(a);
  raw[raw.length - 1] ^= 1; await fs.writeFile(a, raw); await fs.copyFile(a, b);
  const w = new Vault(d); await w.unlock('correct horse');
  await assert.rejects((async () => { for (const n of ['A', 'B']) await w.read(n); })());
  await fs.writeFile(path.join(d, '.inkmap/vault.json'), '{'); await assert.rejects(new Vault(d).index(), /key file/);
});
test('history keeps old versions and trash restores', async t => {
  const v = new Vault(await tmp(t)), n = await v.create('N', 'v1', board(card('a')));
  const s = await v.save('N', n.rev, 'v2'); await v.save('N', s.rev, 'v3', board());
  const [old] = await v.versions('N'); assert.equal((await v.version('N', old.at)).md, 'v1');
  await v.rename('N', 'M'); assert.equal((await v.versions('M')).length, 1);
  const r = await v.revert('M', old.at); assert.deepEqual([r.md, r.board.items.length], ['v1', 1]); assert.equal((await v.versions('M')).length, 2);
  await v.trash('M'); const [gone] = await v.trashed(); await v.create('M', 'new');
  assert.equal(await v.restore(gone), 'M 2'); assert.equal((await v.read('M 2')).md, 'v1');
  await assert.rejects(async () => v.restore({ at: 1, path: '../../x' }));
});
test('search ignores accents and forgives recognition errors in ink only', async t => {
  const v = new Vault(await tmp(t)); await v.create('Ink', 'plain bridqe', { ...emptyBoard(), ocr: [{ k: '1', text: 'híd tervezós vázlat', conf: 0.6, x: 0, y: 0, w: 1, h: 1 }] });
  assert.equal((await v.search('HID')).length, 1); assert.equal((await v.search('tervezés'))[0].snippet, 'híd tervezós vázlat');
  assert.equal((await v.search('bridge')).length, 0); assert.equal((await v.search('kerékpár')).length, 0);
});
test('merging', () => {
  assert.equal(mergeText('a\nb\nc\nd', 'A\nb\nc\nd', 'a\nb\nc\nD'), 'A\nb\nc\nD'); assert.equal(mergeText('a', 'b', 'c'), null);
  const m = mergeBoard(board(card('1'), card('2'), card('3')), board(card('1', 'mine'), card('3'), card('4')), board(card('1'), card('2'), card('3', 'theirs'), card('5')));
  assert.deepEqual(m.items.map(i => i.t === 'card' && i.text).sort(), ['4', '5', 'mine', 'theirs']);
});

/** Small WebDAV server with strict conditional requests. */
async function dav(t: T) {
  const store = new Map<string, { data: Buffer; etag: string }>(), dirs = new Set(['/dav/']); let n = 0;
  const s = http.createServer(async (q, r) => {
    const chunks: Buffer[] = []; for await (const c of q) chunks.push(c);
    const p = decodeURIComponent(q.url!), f = store.get(p), end = (c: number, h = {}, b?: string | Buffer) => r.writeHead(c, h).end(b);
    if (q.headers.authorization !== 'Basic ' + Buffer.from('u:p').toString('base64')) return end(401);
    if ((q.headers['if-match'] && f?.etag !== q.headers['if-match']) || (q.headers['if-none-match'] === '*' && f)) return end(412);
    if (q.method === 'PUT') { if (!dirs.has(p.slice(0, p.lastIndexOf('/') + 1))) return end(409); const etag = `"${++n}"`; store.set(p, { data: Buffer.concat(chunks), etag }); return end(201, n % 2 ? { etag } : {}); }
    if (q.method === 'GET') return f ? end(200, { etag: f.etag }, f.data) : end(404);
    if (q.method === 'DELETE') return end(store.delete(p) ? 204 : 404);
    if (q.method === 'MKCOL') { if (dirs.has(p)) return end(405); dirs.add(p); return end(201); }
    if (q.method === 'PROPFIND') {
      if (!f && !dirs.has(p)) return end(404);
      const kids = q.headers.depth === '1' ? [...dirs, ...store.keys()].filter(k => k !== p && k.startsWith(p) && !k.slice(p.length).replace(/\/$/, '').includes('/')) : [];
      return end(207, {}, `<?xml version="1.0"?><D:multistatus xmlns:D="DAV:">${[p, ...kids].map(k => `<D:response><D:href>${k.split('/').map(encodeURIComponent).join('/')}</D:href><D:propstat><D:prop>${k.endsWith('/') ? '<D:resourcetype><D:collection/></D:resourcetype>' : `<D:resourcetype/><D:getetag>${store.get(k)!.etag.replaceAll('"', '&quot;')}</D:getetag>`}</D:prop></D:propstat></D:response>`).join('')}</D:multistatus>`);
    }
    end(405);
  });
  await new Promise<void>(ok => s.listen(0, '127.0.0.1', ok)); t.after(() => { s.closeAllConnections(); s.close(); });
  return { store, url: `http://127.0.0.1:${(s.address() as { port: number }).port}/dav/notes` };
}
const device = async (t: T, url: string) => { const v = new Vault(await tmp(t)), s = new Sync(v, await tmp(t)); await v.state(); await s.configure({ url, user: 'u', pass: 'p', auto: false }); return { v, s }; };

test('two devices sync edits, merges, conflicts, renames and deletions', async t => {
  const { url } = await dav(t), a = await device(t, url), b = await device(t, url);
  await a.v.create('Dir/Jegyzet ő', 'top\n\nmid\n\nend', board(card('1'))); await a.v.create('Del', 'x'); await a.s.run(); await b.s.run();
  let na = await a.v.read('Dir/Jegyzet ő'), nb = await b.v.read('Dir/Jegyzet ő'); assert.equal(nb.md, na.md);
  assert.deepEqual(await b.s.run(), { sent: 0, received: 0, removed: 0, merged: 0, conflicts: [] });
  await a.v.save(na.path, na.rev, 'TOP\n\nmid\n\nend', board(card('1'), card('2'))); await b.v.save(nb.path, nb.rev, 'top\n\nmid\n\nEND', board(card('1'), card('3')));
  await b.v.trash('Del'); await a.s.run(); assert.equal((await b.s.run()).merged, 2); await a.s.run();
  na = await a.v.read(na.path); nb = await b.v.read(nb.path); assert.equal(na.md, 'TOP\n\nmid\n\nEND'); assert.deepEqual(na, nb); assert.equal(na.board.items.length, 3);
  await assert.rejects(a.v.read('Del'));
  await a.v.save(na.path, na.rev, 'A'); await b.v.save(nb.path, nb.rev, 'B'); await a.s.run();
  const r = await b.s.run(); assert.equal(r.conflicts.length, 1); assert.equal((await b.v.read(na.path)).md, 'A'); assert.equal((await b.v.read(r.conflicts[0].slice(0, -3))).md, 'B');
});
test('mass deletion, a missing folder, bad passwords and plain http stop the sync', async t => {
  const { url, store } = await dav(t), a = await device(t, url); for (const n of ['1', '2', '3', '4']) await a.v.create(n, n); await a.s.run();
  for (const n of ['1', '2', '3']) await a.v.trash(n);
  await assert.rejects(a.s.run(), /would delete 0 files on this computer and 3/); assert.equal(store.size, 4); await a.s.run(true); assert.equal(store.size, 1);
  store.clear(); const w = new Vault(await tmp(t)); await assert.rejects(new Sync(w, await tmp(t)).configure({ url, user: 'u', pass: 'no', auto: false }), /refused/);
  assert.throws(() => new WebDav('http://example.com/x', 'u', 'p'), /https/);
});
test('an encrypted vault syncs and merges without the server seeing text', async t => {
  const { url, store } = await dav(t), a = await device(t, url); await a.v.create('Titok', 'one\n\ntwo\n\nthree'); await a.v.encrypt('correct horse'); await a.s.run();
  assert.ok([...store].every(([k, f]) => !/Titok/.test(k) && !f.data.includes('two')));
  const b = await device(t, url); await b.s.run(); assert.equal(await b.v.state(), 'locked'); await b.v.unlock('correct horse');
  const na = await a.v.read('Titok'), nb = await b.v.read('Titok'); await a.v.save('Titok', na.rev, 'ONE\n\ntwo\n\nthree'); await b.v.save('Titok', nb.rev, 'one\n\ntwo\n\nTHREE');
  await a.s.run(); await b.s.run(); await a.s.run(); assert.equal((await a.v.read('Titok')).md, 'ONE\n\ntwo\n\nTHREE');
  const c = await device(t, url); await c.v.create('Plain', 'x'); await assert.rejects(c.s.run(), /not encrypted/);
});
test('multistatus parsing copes with prefixes and entities', () => {
  assert.deepEqual(parseMultistatus('<multistatus xmlns="DAV:"><response><href>/a%20b/&amp;c.md</href><propstat><prop><getetag>&quot;x&quot;</getetag><resourcetype/></prop></propstat></response><response><href>https://h/d/</href><resourcetype><collection/></resourcetype></response></multistatus>'),
    [{ path: '/a b/&c.md', dir: false, etag: '"x"' }, { path: '/d/', dir: true, etag: '' }]);
});

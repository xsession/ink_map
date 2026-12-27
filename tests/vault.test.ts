import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { emptyBoard, type Board } from '../src/types.ts';
import { Vault } from '../server/vault.ts';

async function vault(t: { after(f: () => Promise<void>): void }) {
  const dir = await fs.mkdtemp(path.join(tmpdir(), 'inkmap-test-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  return new Vault(dir);
}
const linked: Board = { ...emptyBoard(), items: [{ id: 'a', t: 'note', x: 0, y: 0, w: 1, h: 1, note: 'Old' }, { id: 'b', t: 'stroke', tool: 'pen', c: 'ink', w: 2, p: [0, 0, 1], link: 'Old', label: 'kézírás' }] };

test('save round trip and stale save keeps both versions', async t => {
  const v = await vault(t), a = await v.create('Dir/Árvíztűrő', 'one');
  const s = await v.save(a.path, a.rev, 'two', linked);
  assert.equal(s.conflict, undefined);
  assert.equal((await v.read(a.path)).board.items.length, 2);
  await fs.writeFile(path.join(v.root, 'Dir/Árvíztűrő.md'), 'outside');
  const c = await v.save(a.path, s.rev, 'three');
  assert.ok(c.conflict);
  assert.equal((await v.read(a.path)).md, 'outside');
  assert.equal((await v.read(c.conflict!)).md, 'three');
  assert.equal((await v.read(c.conflict!)).board.items.length, 2);
});
test('rename moves both files and updates links in pages and ink', async t => {
  const v = await vault(t);
  await v.create('Old', 'self [[Old]]', emptyBoard()); await v.create('B', '[[old|x]] `[[Old]]`', linked);
  assert.deepEqual(await v.rename('Old', 'Dir/New'), { path: 'Dir/New', updated: 2 });
  assert.equal((await v.read('Dir/New')).md, 'self [[New]]');
  const b = await v.read('B');
  assert.equal(b.md, '[[New|x]] `[[Old]]`');
  assert.equal(b.board.items[0].t === 'note' && b.board.items[0].note, 'New'); assert.equal(b.board.items[1].link, 'New');
  await assert.rejects(v.read('Old')); await assert.rejects(v.rename('B', 'Dir/New'), /already exists/);
});
test('paths cannot leave the vault', async t => {
  const v = await vault(t), out = await fs.mkdtemp(path.join(tmpdir(), 'inkmap-out-'));
  t.after(() => fs.rm(out, { recursive: true, force: true }));
  await fs.writeFile(path.join(out, 'secret.md'), 'x'); await fs.symlink(out, path.join(v.root, 'way'));
  for (const p of ['../x', '/etc/passwd', 'a/../../x', '.trash/x', 'a\\b', 'way/secret', '']) await assert.rejects(v.read(p), Error, p);
  await assert.rejects(async () => v.create('a:b')); await assert.rejects(async () => v.create('assets/x')); await assert.rejects(async () => v.create('way/new'));
});
test('a damaged canvas is reported, never replaced', async t => {
  const v = await vault(t); await v.create('A', 'x', linked);
  await fs.writeFile(path.join(v.root, 'A.ink.json'), '{"items":[');
  await assert.rejects(v.read('A'), /damaged/);
  assert.equal((await v.index()).notes.length, 1);
});
test('search finds captions, trash keeps the files', async t => {
  const v = await vault(t); await v.create('A', '- [x] a\n- [ ] b #tag', linked);
  assert.equal((await v.search('KÉZÍRÁS'))[0].path, 'A');
  const n = (await v.index()).notes[0];
  assert.deepEqual([n.done, n.tasks, n.tags, n.strokes], [1, 2, ['tag'], 1]);
  await v.trash('A');
  assert.equal((await v.index()).notes.length, 0);
  const [d] = await fs.readdir(path.join(v.root, '.trash'));
  assert.deepEqual((await fs.readdir(path.join(v.root, '.trash', d))).sort(), ['A.ink.json', 'A.md']);
});

import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { cleanItems } from '../src/plugins.ts';
import { frame, Plugins } from '../server/plugins.ts';
import { Vault } from '../server/vault.ts';

type T = { after(f: () => Promise<void> | void): void };
const tmp = async (t: T) => { const d = await fs.mkdtemp(path.join(tmpdir(), 'inkmap-test-')); t.after(() => fs.rm(d, { recursive: true, force: true })); return d; };

test('a plugin is off until allowed, and again once it asks for more', async t => {
  const d = await tmp(t), own = path.join(d, 'plugins'), put = async (id: string, m: string) => { await fs.mkdir(path.join(own, id), { recursive: true }); await fs.writeFile(path.join(own, id, 'manifest.json'), m); await fs.writeFile(path.join(own, id, 'main.js'), 'x'); };
  await put('one', '{"name":"One","permissions":["read"]}'); await put('bad', '{'); await put('net', '{"permissions":["network"]}'); await put('Bad_Id', '{}'); await put('chart', '{"name":"Fake"}');
  const p = new Plugins(d), get = async (id: string) => (await new Plugins(d).list()).find(x => x.id === id)!;
  assert.equal((await get('one')).on, false); assert.match((await get('bad')).error!, /JSON/); assert.match((await get('net')).error!, /does not know/); assert.equal(await get('Bad_Id'), undefined); assert.equal((await get('chart')).name, 'Bar chart');
  await assert.rejects(p.code('one'), /off/); await assert.rejects(p.set('bad', true)); await assert.rejects(p.set('../one', true), /not found/); await assert.rejects(p.code('constructor'));
  await p.set('one', true); assert.equal(await p.code('one'), 'x'); assert.equal((await get('one')).on, true);
  await put('one', '{"name":"One","permissions":["read","write"]}'); assert.equal((await get('one')).on, false); await assert.rejects(p.code('one'), /off/);
});
test('the plugin frame allows no requests and no origin', () => {
  const f = frame(); assert.match(f.csp, /default-src 'none'/); assert.match(f.csp, /sandbox allow-scripts$/); assert.ok(!/allow-same-origin|connect-src|https?:/.test(f.csp)); assert.notEqual(f.csp, frame().csp);
  assert.doesNotThrow(() => new Function(/<script[^>]*>([\s\S]*)<\/script>/.exec(f.html)![1]));
});
test('items from plugins are rebuilt from known fields only', () => {
  const [c, s] = cleanItems([{ t: 'card', x: 1, y: 2, text: 'a', c: 'javascript', link: 'X', id: 'mine' }, { t: 'stroke', p: [0, 0, 9, 1e12, 0, .5] }]) as any[];
  assert.deepEqual([c.c, c.link, c.id === 'mine', c.w], ['ink', undefined, false, 260]); assert.deepEqual(s.p, [0, 0, 1, 1e6, 0, .5]);
  for (const bad of [null, [{ t: 'image', src: 'x' }], [{ t: 'card', x: NaN, y: 0 }], [{ t: 'stroke', p: [1, 2] }], [{ t: 'shape', kind: 'star', x: 0, y: 0, w: 1, h: 1 }]]) assert.throws(() => cleanItems(bad));
});
test('what a plugin remembers is encrypted with the vault', async t => {
  const d = await tmp(t), v = new Vault(d); await v.savePluginData('flashcards', { q: 'topsecret' }); await v.encrypt('correct horse');
  assert.deepEqual(await v.pluginData('flashcards'), { q: 'topsecret' });
  for (const e of await fs.readdir(d, { recursive: true, withFileTypes: true })) if (e.isFile()) assert.ok(!(await fs.readFile(path.join(e.parentPath, e.name))).includes('topsecret') && e.name !== 'flashcards.json');
  assert.throws(() => v.savePluginData('../x', 1)); assert.equal(await v.pluginData('none'), null);
});

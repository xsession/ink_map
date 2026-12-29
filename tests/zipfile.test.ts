import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { crc32 as nodeCrc, deflateRawSync } from 'node:zlib';
import { zip as serverZip } from '../server/backup.ts';
import { crc32, notesIn, unzip, zipBytes, type ZipEntry } from '../src/zipfile.ts';

const tmp = await fs.mkdtemp(path.join(tmpdir(), 'inkmap-zip-'));
after(() => fs.rm(tmp, { recursive: true, force: true }));
const has = (program: string) => { try { execFileSync('sh', ['-c', `command -v ${program}`], { stdio: 'ignore' }); return true; } catch { return false; } };
const enc = new TextEncoder(), bytes = (n: number, seed: number) => { const b = new Uint8Array(n); let x = seed; for (let i = 0; i < n; i++) { x = (x * 1103515245 + 12345) & 0x7fffffff; b[i] = x >> 16; } return b; };
const FILES: ZipEntry[] = [{ name: 'Jegyzet árvíz.md', data: enc.encode('# Cím\n\n' + 'szöveg, ami jól tömörül. '.repeat(200)), at: Date.UTC(2026, 5, 1, 10, 20, 30) }, { name: 'Mappa/b.ink.json', data: enc.encode('{"version":1,"paper":"dots","items":[]}') }, { name: 'assets/0123456789abcdef.png', data: bytes(5000, 3) }, { name: 'empty.txt', data: new Uint8Array(0) }];

test('a zip that is written comes back whole, and the usual programs read it', async () => {
  for (const d of [new Uint8Array(0), enc.encode('abc'), bytes(70000, 9)]) assert.equal(crc32(d), nodeCrc(d));
  const z = await zipBytes(FILES), back = await unzip(z);
  assert.deepEqual(back.map(f => f.name), FILES.map(f => f.name)); for (let i = 0; i < FILES.length; i++) assert.deepEqual(Buffer.from(back[i].data), Buffer.from(FILES[i].data), FILES[i].name);
  assert.ok(z.length < 4000 + 5000, 'text is packed'); assert.ok(Math.abs(back[0].at! - new Date(2026, 5, 1, new Date(FILES[0].at!).getHours(), 20, 30).getTime()) < 2000);
  if (has('unzip')) {
    const file = path.join(tmp, 'a.zip'), out = path.join(tmp, 'out'); await fs.writeFile(file, z);
    execFileSync('unzip', ['-q', file, '-d', out]); assert.equal(execFileSync('unzip', ['-tq', file], { encoding: 'utf8' }).includes('No errors'), true);
    // unzip writes letters beyond ASCII in its own way on some systems; those names are compared by the reader above.
    for (const f of FILES.filter(x => /^[\x20-\x7e]+$/.test(x.name))) assert.deepEqual(await fs.readFile(path.join(out, f.name)), Buffer.from(f.data), f.name);
  }
});
test('zips from the server and from other programs are read', async () => {
  const parts: Buffer[] = []; for await (const p of serverZip((async function* () { for (const f of FILES) yield { name: f.name, data: Buffer.from(f.data) }; })())) parts.push(p);
  assert.deepEqual((await unzip(Buffer.concat(parts))).map(f => [f.name, f.data.length]), FILES.map(f => [f.name, f.data.length]));
  if (has('zip')) {
    const dir = path.join(tmp, 'src'); await fs.mkdir(path.join(dir, 'Notebook/sub'), { recursive: true }); await fs.writeFile(path.join(dir, 'Notebook/a.md'), 'alpha '.repeat(300)); await fs.writeFile(path.join(dir, 'Notebook/sub/b.md'), 'b');
    execFileSync('zip', ['-qr', path.join(tmp, 'b.zip'), 'Notebook'], { cwd: dir });
    const got = await unzip(await fs.readFile(path.join(tmp, 'b.zip'))); assert.deepEqual(got.map(f => f.name).sort(), ['Notebook/a.md', 'Notebook/sub/b.md']); assert.equal(Buffer.from(got.find(f => f.name.endsWith('a.md'))!.data).toString(), 'alpha '.repeat(300));
  }
});
test('a zip that is damaged, cut short, locked or of the large kind is refused in words', async () => {
  const z = await zipBytes(FILES);
  await assert.rejects(unzip(enc.encode('not a zip at all, just some text that is long enough')), /not a zip file/); await assert.rejects(unzip(z.subarray(0, z.length - 30)), /not a zip file|cut short|damaged/);
  const bad = z.slice(); bad[60] ^= 0xff; await assert.rejects(unzip(bad), /damaged/);
  const locked = z.slice(), v = new DataView(locked.buffer); let at = -1; for (let i = 0; i < locked.length - 4; i++) if (v.getUint32(i, true) === 0x02014b50) { at = i; break; } locked[at + 8] |= 1; await assert.rejects(unzip(locked), /locked with a password/);
  const odd = z.slice(); odd[at + 10] = 12; await assert.rejects(unzip(odd), /packed in a way/);
  const big = z.slice(), end = big.length - 22; new DataView(big.buffer).setUint16(end + 10, 0xffff, true); await assert.rejects(unzip(big), /zip64/);
  await assert.rejects(unzip(z, 2), /more than 2 files/);
  assert.equal(deflateRawSync(Buffer.from('x')).length > 0, true);
});
test('the notes of a zip are found with their canvases, and hidden folders are left out', async () => {
  const board = '{"version":1,"paper":"dots","items":[{"id":"a","t":"card","x":0,"y":0,"w":10,"h":10,"text":"k","c":"ink"}]}';
  const files: ZipEntry[] = [['A.md', '# A'], ['A.ink.json', board], ['Mappa/B.md', 'b'], ['Mappa/B.ink.json', '{broken'], ['assets/00aa.png', 'png'], ['.trash/1/C.md', 'gone'], ['.inkmap/history/x.md', 'old'], ['notes.txt', 'no'], ['Mappa/../evil.md', 'x']].map(([name, text]) => ({ name, data: enc.encode(text) }));
  const r = notesIn(files);
  assert.deepEqual(r.notes.map(n => [n.path, n.md, n.board === undefined ? 0 : (n.board as { items: unknown[] }).items.length]), [['A', '# A', 1], ['Mappa/B', 'b', 0]]); assert.deepEqual(r.assets.map(a => a.name), ['assets/00aa.png']);
  // A zip of one folder.
  const inside = notesIn(files.filter(f => !f.name.startsWith('.') && !f.name.includes('..')).map(f => ({ ...f, name: 'My notebook/' + f.name })));
  assert.deepEqual(inside.notes.map(n => n.path), ['My notebook/A', 'My notebook/Mappa/B'], 'notes keep their folders'); assert.deepEqual(inside.assets.map(a => a.name), ['assets/00aa.png'], 'pictures are found inside the folder too');
  assert.deepEqual(notesIn(await unzip(await zipBytes(files.slice(0, 2)))).notes.map(n => n.path), ['A']);
});

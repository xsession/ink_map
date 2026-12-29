import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { imageSize, readImage, writeImage, type Source } from '../src/iso.ts';

const tmp = await fs.mkdtemp(path.join(tmpdir(), 'inkmap-iso-'));
after(() => fs.rm(tmp, { recursive: true, force: true }));
const has = (program: string) => { try { execFileSync('sh', ['-c', `command -v ${program}`], { stdio: 'ignore' }); return true; } catch { return false; } };
const bytes = (n: number, seed: number) => { const b = new Uint8Array(n); let x = seed; for (let i = 0; i < n; i++) { x = (x * 1103515245 + 12345) & 0x7fffffff; b[i] = x >> 16; } return b; };
const src = (p: string, data: Uint8Array, time = 1_700_000_000): Source => ({ path: p, size: data.length, time, read: (at, len) => data.subarray(at, at + len) });
const CONTENT: Record<string, Uint8Array> = { 'readme.txt': new TextEncoder().encode('hello disc\n'), 'Photos/2024/Nyár a tónál – első.jpg': bytes(70_000, 3), 'Photos/2024/second picture with a rather long name indeed.png': bytes(2048, 4), 'Photos/empty.dat': new Uint8Array(0),
  'docs/a.b.c.tar.gz': bytes(5000, 5), 'docs/A.B.C.TAR.GZ2': bytes(10, 6), 'docs/deep/er/and/deeper/still/file': bytes(4097, 7), 'big.bin': bytes(1_300_000, 8) };
const FILES = Object.entries(CONTENT).map(([p, d]) => src(p, d));
const build = async (files: Source[], label: string) => { const parts: Uint8Array[] = []; for await (const c of writeImage(files, label, 1_750_000_000)) parts.push(c); const all = new Uint8Array(parts.reduce((n, c) => n + c.length, 0)); let at = 0; for (const c of parts) { all.set(c, at); at += c.length; } return all; };
const reader = (img: Uint8Array) => async (at: number, len: number) => img.subarray(at, at + len);

test('an image is made of whole sectors, and read back with every name and every byte', async () => {
  const img = await build(FILES, 'My disc 2026');
  assert.equal(img.length % 2048, 0); assert.equal(img.length, imageSize(FILES)); assert.equal(String.fromCharCode(...img.subarray(16 * 2048 + 1, 16 * 2048 + 6)), 'CD001');
  const r = await readImage(reader(img));
  assert.equal(r.label, 'My disc 2026'); assert.equal(r.more, false);
  assert.deepEqual(r.files.filter(f => !f.dir).map(f => f.path).sort(), Object.keys(CONTENT).map(p => '/' + p).sort());
  assert.deepEqual(r.files.filter(f => f.dir).map(f => f.path), ['/Photos', '/Photos/2024', '/docs', '/docs/deep', '/docs/deep/er', '/docs/deep/er/and', '/docs/deep/er/and/deeper', '/docs/deep/er/and/deeper/still']);
  for (const f of r.files.filter(x => !x.dir)) { assert.deepEqual(img.subarray(f.at, f.at + f.size), CONTENT[f.path.slice(1)], f.path); assert.equal(f.time, 1_700_000_000); }
  // Without the second list of names, the strict one is read: capitals, short, and no two alike.
  const plain = img.slice(); plain[17 * 2048] = 9; const s = await readImage(reader(plain));
  assert.equal(s.label, 'MY_DISC_2026'); assert.ok(s.files.every(f => /^[A-Z0-9_./~]+$/.test(f.path)), s.files.map(f => f.path).join(' ')); assert.equal(new Set(s.files.map(f => f.path)).size, s.files.length);
  assert.ok(s.files.some(f => f.path === '/DOCS/A_B_C_TAR.GZ') && s.files.some(f => f.path === '/DOCS/A_B_C_TAR.GZ2'.slice(0, 18)));
  for (const f of s.files.filter(x => !x.dir && x.size === 70_000)) assert.deepEqual(plain.subarray(f.at, f.at + f.size), CONTENT['Photos/2024/Nyár a tónál – első.jpg']);
});
test('what cannot be on a disc is refused, and an empty image is still an image', async () => {
  const one = (p: string, size = 1) => [{ path: p, size, read: () => new Uint8Array(size) }];
  await assert.rejects(build(one(''), 'x'), /no name/); await assert.rejects(build(one('x'.repeat(104)), 'x'), /too long/);
  await assert.rejects(build([...one('a/b'), ...one('A/B')], 'x'), /Two things/); await assert.rejects(build([...one('a'), ...one('a/b')], 'x'), /both a file and a folder|Two things/);
  assert.throws(() => imageSize([{ path: 'huge', size: 2 ** 32 }]), /4 GiB/);
  assert.equal((await build(one('../../etc/passwd'), 'x')).length > 0, true); assert.deepEqual((await readImage(reader(await build(one('../../etc/passwd'), 'x')))).files.map(f => f.path), ['/etc', '/etc/passwd'], 'a path cannot climb out of the image');
  const empty = await build([], ''); assert.deepEqual(await readImage(reader(empty)), { label: 'INKMAP', files: [], more: false });
  await assert.rejects(readImage(reader(new Uint8Array(100_000))), /not a disc image/);
  // A folder with so many files that its list takes several sectors.
  const many = Array.from({ length: 300 }, (_, i) => src(`lots/file number ${String(i).padStart(3, '0')}.txt`, new TextEncoder().encode(String(i)))), r = await readImage(reader(await build(many, 'many')));
  assert.equal(r.files.filter(f => !f.dir).length, 300); assert.equal(r.files.at(-1)!.path, '/lots/file number 299.txt');
  assert.equal((await readImage(reader(await build(many, 'many')), 10)).more, true);
});
test('the system\'s own program reads the image the same way', { skip: !has('isoinfo') && 'isoinfo is not installed' }, async () => {
  const file = path.join(tmp, 'a.iso'); await fs.writeFile(file, await build(FILES, 'My disc 2026'));
  const info = execFileSync('isoinfo', ['-d', '-i', file], { encoding: 'utf8' });
  assert.match(info, /Volume id: MY_DISC_2026/); assert.match(info, /Joliet with UCS level 3 found/); assert.match(info, new RegExp(`Volume size is: ${imageSize(FILES) / 2048}\\b`)); assert.match(info, /Logical block size is: 2048/);
  const list = (how: string[]) => execFileSync('isoinfo', ['-f', ...how, '-i', file], { encoding: 'utf8' }).split('\n').filter(Boolean).sort();
  // isoinfo prints letters beyond ASCII in its own way, so those names are compared by the reader above only.
  const plainNames = Object.keys(CONTENT).filter(p => /^[\x20-\x7e]+$/.test(p));
  assert.deepEqual(list(['-J']).filter(p => plainNames.includes(p.slice(1))), plainNames.map(p => '/' + p).sort()); assert.equal(list(['-J']).filter(p => p.endsWith('.jpg')).length, 1);
  assert.equal(list([]).filter(p => p.endsWith(';1')).length, Object.keys(CONTENT).length, 'the strict list has every file too');
  for (const p of ['readme.txt', 'Photos/2024/second picture with a rather long name indeed.png', 'docs/deep/er/and/deeper/still/file', 'big.bin']) assert.deepEqual(new Uint8Array(execFileSync('isoinfo', ['-J', '-x', '/' + p, '-i', file], { maxBuffer: 1 << 26 })), CONTENT[p], p);
  assert.deepEqual(new Uint8Array(execFileSync('isoinfo', ['-x', '/README.TXT;1', '-i', file])), CONTENT['readme.txt']);
});

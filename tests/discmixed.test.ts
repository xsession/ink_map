// A disc with files and a picture: the files are read back as they were, and the codes lie outside them.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { DiscWriter } from '../server/disc.ts';
import { look } from '../server/disc-look.ts';
import { BD, bdImageSectors } from '../src/bdimage/index.ts';
import { CD } from '../src/cdimage.ts';
import { CD_GAP, draw, mixed, plan, TRACKS } from '../src/disc.ts';
import { dvdImageSectors } from '../src/dvdimage/index.ts';
import { readImage } from '../src/iso.ts';

const DATA = Buffer.from('InkMap keeps a note on a disc. '.repeat(4)), has = (program: string) => { try { execFileSync('which', [program], { stdio: 'ignore' }); return true; } catch { return false; } };
async function made(kind: 'cd' | 'dvd' | 'bd', sectors: number, fileBytes: number) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'inkmap-mixed-')), w = new DiscWriter(), src = path.join(dir, 'src');
  await fs.mkdir(path.join(src, 'Papers'), { recursive: true });
  const letter = Buffer.from('Kedves Árvíztűrő! This is the letter.\n'), big = Buffer.alloc(fileBytes, 7).map((_, i) => (i * 31 + 5) & 255);
  await fs.writeFile(path.join(src, 'Papers', 'levél.txt'), letter); await fs.writeFile(path.join(src, 'big.bin'), big);
  const out = path.join(dir, 'out'); await fs.mkdir(out);
  await w.begin(DATA, out, 'mix', 'coarse', sectors, kind, [path.join(src, 'Papers'), { path: path.join(src, 'big.bin') }]);
  while (w.state.state === 'working') await new Promise(r => setTimeout(r, 30));
  assert.equal(w.state.state, 'done', w.state.error);
  return { dir, out, w, job: w.state, letter, big };
}
/** The files of an image, read as a computer would read the disc. */
async function filesOf(iso: string) {
  const h = await fs.open(iso, 'r'), read = async (at: number, length: number) => { const b = Buffer.alloc(length), { bytesRead } = await h.read(b, 0, length, at); return b.subarray(0, bytesRead); };
  try { const r = await readImage(read), out = new Map<string, Buffer>(); for (const f of r.files) if (!f.dir) out.set(f.path.replace(/^\//, ''), Buffer.from(await read(f.at, f.size))); return { label: r.label, files: out }; } finally { await h.close(); }
}

test('the figures of the three discs are those of the ported writers', () => {
  assert.equal(TRACKS.cd.sectors, CD.sectors); assert.equal(TRACKS.dvd.sectors, dvdImageSectors()); assert.equal(TRACKS.bd.sectors, bdImageSectors());
  assert.deepEqual([TRACKS.cd.inner, TRACKS.cd.outer, TRACKS.bd.inner, TRACKS.bd.outer], [CD.inner, CD.outer, BD.inner, BD.outer]);
});
test('files take the inner part of the disc, and the picture begins where its kind of disc allows', () => {
  assert.deepEqual(mixed('dvd', 1000), { data: 1008, start: 1008, inner: mixed('dvd', 1008).inner });
  assert.equal(mixed('bd', 1000).start, 1024);
  // A data track of a CD has four seconds or more, and two seconds of nothing follow it.
  assert.deepEqual([mixed('cd', 10).data, mixed('cd', 10).start, mixed('cd', 5000).start], [300, 300 + CD_GAP, 5000 + CD_GAP]);
  // 100 MB on a CD and 1 GB on a DVD: some millimetres of the ring.
  const cd = mixed('cd', 100e6 / 2048).inner, dvd = mixed('dvd', 1e9 / 2048).inner;
  assert.ok(cd > 29 && cd < 33, String(cd)); assert.ok(dvd > 32 && dvd < 36, String(dvd));
  assert.equal(mixed('dvd', TRACKS.dvd.sectors).inner, 58);
});
test('codes keep clear of the part the files take', async () => {
  const free = await plan(new Uint8Array(DATA), 'dvd', 'coarse'), tight = await plan(new Uint8Array(DATA), 'dvd', 'coarse', 34);
  assert.ok(tight!.slots.length < free!.slots.length && tight!.slots.length > 0);
  for (const s of tight!.slots) assert.ok(Math.hypot(s.x, s.y) - tight!.size / 2 >= 34, 'a code reaches into the files');
});
test('a mixed DVD image is a disc of files, and its picture is read back outside them', async () => {
  const { dir, job, letter, big } = await made('dvd', 16 * 900, 2_000_000), f = await filesOf(job.wav!);
  assert.equal(f.label, 'mix'); assert.deepEqual([...f.files.keys()].sort(), ['Papers/levél.txt', 'big.bin'], [...f.files.keys()].join(' | '));
  assert.ok(f.files.get('Papers/levél.txt')!.equals(letter)); assert.ok(f.files.get('big.bin')!.equals(big));
  assert.equal((await fs.stat(job.wav!)).size, 16 * 900 * 2048); assert.equal(job.files, 2); assert.equal(job.start! % 16, 0);
  if (has('isoinfo')) assert.match(execFileSync('isoinfo', ['-J', '-f', '-i', job.wav!], { encoding: 'utf8' }), /\/big\.bin/);
  const size = 240, got = look(job.wav!, 'dvd', size), m = mixed('dvd', job.start!, 16 * 900), p = await plan(new Uint8Array(DATA), 'dvd', 'coarse', m.inner), want = draw(p!, size);
  let dark = 0, right = 0, inside = 0;
  for (let i = 0; i < got.data.length; i++) if (got.data[i] < 64) { dark++; if (want[i] < 128) right++; if (Math.hypot(i % size - size / 2, Math.floor(i / size) - size / 2) / (size / 2) * 60 < m.inner - 0.6) inside++; }
  assert.ok(dark > 300, `${dark} dark points`); assert.ok(right / dark > 0.85, `${right} of ${dark} dark points lie on a code`); assert.equal(inside, 0, 'the picture reaches into the files');
  await fs.rm(dir, { recursive: true });
});
test('a mixed Blu-ray image is a disc of files with the picture after them', async () => {
  const { dir, job, big } = await made('bd', 32 * 200, 300_000), f = await filesOf(job.wav!);
  assert.ok(f.files.get('big.bin')!.equals(big)); assert.equal(job.start! % 32, 0); assert.equal((await fs.stat(job.wav!)).size, 32 * 200 * 2048);
  const got = look(job.wav!, 'bd', 240);
  assert.ok(got.data.includes(0) && got.data.includes(255), 'nothing of the picture was read back');
  await fs.rm(dir, { recursive: true });
});
test('a mixed CD is a data track with the files and a track of sound with the picture', async () => {
  const { dir, out, w, job, letter, big } = await made('cd', 6000, 600_000), f = await filesOf(job.iso!);
  assert.ok(f.files.get('Papers/levél.txt')!.equals(letter)); assert.ok(f.files.get('big.bin')!.equals(big));
  const data = (await fs.stat(job.iso!)).size / 2048;
  assert.equal(job.start, data + CD_GAP); assert.equal((await fs.stat(job.wav!)).size, 44 + (6000 - job.start!) * 2352);
  assert.match(await fs.readFile(job.cue!, 'utf8'), /TRACK 01 MODE1\/2048[\s\S]*TRACK 02 AUDIO\r\n    PREGAP 00:02:00/);
  // cdrdao reads its list, and puts the sound where the picture was worked out for.
  if (has('cdrdao')) {
    const info = execFileSync('cdrdao', ['show-toc', job.toc!], { cwd: out, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    const audio = /Mode AUDIO:[\s\S]*?PREGAP 00:02:00\(\s*150\)\s+START\s+\S+\(\s*(\d+)\)\s+END\s+\S+\(\s*(\d+)\)/.exec(info);
    assert.ok(audio, info); assert.deepEqual([+audio[1], +audio[2]], [job.start, 6000]);
  }
  const size = 720, got = (await w.look(job.wav!)), m = mixed('cd', data, 6000), p = await plan(new Uint8Array(DATA), 'cd', 'coarse', m.inner), want = draw(p!, 2400);
  assert.equal(got.length, 2400 * 2400); void size;
  let same = 0, all = 0;
  for (let i = 0; i < got.length; i += 7) { const v = got[i]; if (v !== 0 && v !== 255) continue; const r = Math.hypot(i % 2400 - 1200, Math.floor(i / 2400) - 1200) / 20; if (r < m.inner + 0.5 || r > 55) continue; all++; if ((v < 128) === (want[i] < 128)) same++; }
  assert.ok(all > 2000, `${all} points painted`); assert.ok(same / all > 0.95, `${same} of ${all} agree`);
  await fs.rm(dir, { recursive: true });
});
test('files that leave no room, or are not there, are refused before anything is written', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'inkmap-mixed-')), w = new DiscWriter(), big = path.join(dir, 'big.bin');
  await fs.writeFile(big, Buffer.alloc(3_000_000));
  await assert.rejects(w.begin(DATA, dir, 'x', 'coarse', 1600, 'dvd', [big]), /no room for the codes|do not fit/);
  await assert.rejects(w.begin(DATA, dir, 'x', 'coarse', 1600, 'dvd', [path.join(dir, 'none')]), /not there/);
  await assert.rejects(w.begin(DATA, dir, 'x', 'coarse', 1600, 'dvd', ['big.bin']), /whole path/);
  assert.deepEqual(await fs.readdir(dir), ['big.bin']);
  const r = await w.room('cd', [big]);
  assert.equal(r.files, 1); assert.equal(r.start, Math.ceil(r.bytes / 2048) + CD_GAP); assert.ok(r.inner > 24.5 && r.inner < 26);
  assert.deepEqual(await w.room('bd', []), { files: 0, bytes: 0, start: 0, inner: 0, sectors: TRACKS.bd.sectors });
  await fs.rm(dir, { recursive: true });
});

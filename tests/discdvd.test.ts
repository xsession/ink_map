import assert from 'node:assert/strict';
import { promises as fs, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { prepareZXingModule, readBarcodes } from 'zxing-wasm/reader';
import { DiscWriter } from '../server/disc.ts';
import { draw, plan, readDisc, toRGBA, type Picture } from '../src/disc.ts';
import { BD, simulate as bdSimulate } from '../src/bdimage/index.ts';
import { simulate } from '../src/dvdimage/index.ts';
import { Pieces } from '../src/paper.ts';

prepareZXingModule({ overrides: { wasmBinary: readFileSync(createRequire(import.meta.url).resolve('zxing-wasm/reader/zxing_reader.wasm')).buffer as ArrayBuffer } });

test('QR codes for a DVD are written as its image and read again from what the disc would show', async () => {
  const dir = await fs.mkdtemp(path.join(tmpdir(), 'inkmap-dvd-')), w = new DiscWriter(), st = () => w.state.state as string, wait = async () => { for (let i = 0; i < 2400 && st() === 'working'; i++) await new Promise(r => setTimeout(r, 50)); };
  // A disc wound far less tightly than a real one, so that the test writes 67 MB and not 4.7 GB.
  const sectors = 32768, data = Buffer.from(Uint8Array.from({ length: 200 }, (_, i) => (i * 97 + (i >> 2) * 13) & 255));
  try {
    await assert.rejects(w.begin(data, dir, 'x', 'coarse', sectors, 'tape'), /CD, a DVD or a Blu-ray/); await assert.rejects(w.begin(Buffer.alloc(9000, 7).map((_, i) => (i * 131 + (i >> 3) * 7) & 255) as Buffer, dir, 'x', 'coarse', sectors, 'dvd'), /does not fit/);
    const job = await w.begin(data, dir, 'On a DVD', 'coarse', sectors, 'dvd');
    assert.equal(job.state, 'working'); assert.equal(job.of, sectors); assert.equal(path.basename(job.wav!), 'On a DVD.iso'); assert.equal(job.cue, undefined);
    await wait(); assert.equal(st(), 'done', w.state.error); assert.equal(w.state.done, sectors);
    const iso = await fs.readFile(job.wav!); assert.equal(iso.length, sectors * 2048);
    await assert.rejects(w.begin(data, dir, 'On a DVD', 'coarse', sectors, 'dvd'), /is there already/);
    const blocks = function* () { for (let at = 0; at < iso.length; at += 32768) yield iso.subarray(at, at + 32768); }, size = 1400;
    const seen = simulate(blocks(), { totalSectors: sectors, sourceImageOuterRadiusMm: 60, previewSize: size, samplesPerSector: 256 });
    const read = async (q: Picture) => (await readBarcodes(q as unknown as ImageData, { formats: ['QRCode'], tryHarder: true, tryInvert: true, maxNumberOfSymbols: 60 })).map(r => r.text);
    const pieces = new Pieces(); await readDisc({ data: toRGBA(seen.data), width: size, height: size }, read, f => { for (const x of f) pieces.add(x); return pieces.done; });
    assert.ok(pieces.done, `${pieces.count} of ${pieces.total} codes`); assert.deepEqual(Buffer.from(await pieces.file()), data);
  } finally { w.cancel(); await wait(); await fs.rm(dir, { recursive: true, force: true }); }
});

test('QR codes for a Blu-ray disc are written as its image, and the disc would show them where they were drawn', async () => {
  const dir = await fs.mkdtemp(path.join(tmpdir(), 'inkmap-bd-')), w = new DiscWriter(), st = () => w.state.state as string, wait = async () => { for (let i = 0; i < 2400 && st() === 'working'; i++) await new Promise(r => setTimeout(r, 50)); };
  // A disc wound far less tightly than a real one: 34 MB and not 25 GB. Its tracks lie so far apart that the stretches
  // of each cluster that hold no picture show as streaks, so the picture is compared point by point, not read as codes.
  const sectors = 16384, data = Buffer.from(Uint8Array.from({ length: 200 }, (_, i) => (i * 97 + (i >> 2) * 13) & 255)), disc = { ...BD, totalSectors: sectors };
  try {
    const job = await w.begin(data, dir, 'On a Blu-ray', 'coarse', sectors, 'bd');
    assert.equal(job.of, sectors); assert.equal(path.basename(job.wav!), 'On a Blu-ray.iso');
    await wait(); assert.equal(st(), 'done', w.state.error); assert.equal(w.state.done, sectors);
    const iso = await fs.readFile(job.wav!); assert.equal(iso.length, sectors * 2048);
    const chunks = function* () { for (let at = 0; at < iso.length; at += 65536) yield iso.subarray(at, at + 65536); }, size = 1000, seen = bdSimulate(chunks(), size, { disc });
    // What was drawn: the same plan, at the size of the simulated picture, whose edge is the outer radius of the disc.
    const p = (await plan(new Uint8Array(data), 'bd', 'coarse'))!, px = 2048, drawn = draw(p, px), c = size / 2, mm = size / (2 * disc.outer);
    let same = 0, mirrored = 0, all = 0;
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const dx = (x + 0.5 - c) / mm, dy = (y + 0.5 - c) / mm, r = Math.hypot(dx, dy);
      if (r < disc.inner + 1 || r > disc.outer - 1) continue;
      const at = (ddx: number) => drawn[Math.floor((dy + 60) * px / 120) * px + Math.floor((ddx + 60) * px / 120)] < 128, got = seen.data[y * size + x] < 128;
      all++; if (got === at(dx)) same++; if (got === at(-dx)) mirrored++;
    }
    assert.ok(same / all > 0.93, `${(100 * same / all).toFixed(1)} % of the ring shows what was drawn`); assert.ok(same / all > mirrored / all + 0.1, 'and not its mirror image');
  } finally { w.cancel(); await wait(); await fs.rm(dir, { recursive: true, force: true }); }
});

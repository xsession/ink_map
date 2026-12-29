import assert from 'node:assert/strict';
import { promises as fs, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { prepareZXingModule, readBarcodes } from 'zxing-wasm/reader';
import { DiscWriter } from '../server/disc.ts';
import { readDisc, toRGBA, type Picture } from '../src/disc.ts';
import { simulate } from '../src/dvdimage/index.ts';
import { Pieces } from '../src/paper.ts';

prepareZXingModule({ overrides: { wasmBinary: readFileSync(createRequire(import.meta.url).resolve('zxing-wasm/reader/zxing_reader.wasm')).buffer as ArrayBuffer } });

test('QR codes for a DVD are written as its image and read again from what the disc would show', async () => {
  const dir = await fs.mkdtemp(path.join(tmpdir(), 'inkmap-dvd-')), w = new DiscWriter(), st = () => w.state.state as string, wait = async () => { for (let i = 0; i < 2400 && st() === 'working'; i++) await new Promise(r => setTimeout(r, 50)); };
  // A disc wound far less tightly than a real one, so that the test writes 67 MB and not 4.7 GB.
  const sectors = 32768, data = Buffer.from(Uint8Array.from({ length: 200 }, (_, i) => (i * 97 + (i >> 2) * 13) & 255));
  try {
    await assert.rejects(w.begin(data, dir, 'x', 'coarse', sectors, 'bd'), /CD or a DVD/); await assert.rejects(w.begin(Buffer.alloc(9000, 7).map((_, i) => (i * 131 + (i >> 3) * 7) & 255) as Buffer, dir, 'x', 'coarse', sectors, 'dvd'), /does not fit/);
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

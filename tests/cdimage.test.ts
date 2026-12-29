import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { prepareZXingModule, readBarcodes } from 'zxing-wasm/reader';
import { adjusted, CD, checkParams, cueSheet, DARK, Interleaver, LIGHT, normalTone, OFFSET, PHOTO, phase, PLAIN, polar, preview, sample, SECTOR, toneByte, track, waveHeader, writtenOuter, type CdParams, type Grey } from '../src/cdimage.ts';
import { draw, plan, toRGBA } from '../src/disc.ts';
import { Pieces } from '../src/paper.ts';

prepareZXingModule({ overrides: { wasmBinary: readFileSync(createRequire(import.meta.url).resolve('zxing-wasm/reader/zxing_reader.wasm')).buffer as ArrayBuffer } });
/** A short disc: the same ring, wound less tightly, so that a test writes megabytes and not the 846 of a whole CD. */
const SMALL: CdParams = { ...CD, sectors: 9000 };
const join = (parts: Iterable<Uint8Array>) => { const all = [...parts], out = new Uint8Array(all.length * SECTOR); all.forEach((s, i) => out.set(s, i * SECTOR)); return out; };

test('the track is a spiral from the inner to the outer radius, turning as a CD does', () => {
  assert.deepEqual(polar(CD, 0), [24.5, 0]);
  const [r, a] = polar(CD, CD.sectors * SECTOR); assert.ok(Math.abs(r - 56.8) < 1e-9);
  // The turns of the whole spiral, times the track pitch of a CD, give the width of the ring.
  const turns = a / (2 * Math.PI), pitch = (56.8 - 24.5) / turns; assert.ok(pitch > 0.0014 && pitch < 0.0018, `track pitch ${pitch} mm`);
  // Equal steps along the track are equal lengths: 1.2 m of track for every second of sound.
  for (const at of [0.1, 0.5, 0.9]) { const b = Math.round(at * CD.sectors) * SECTOR, [r1, a1] = polar(CD, b), [r2, a2] = polar(CD, b + 75 * SECTOR); assert.ok(Math.abs((a2 - a1) * (r1 + r2) / 2 - 1200) < 1, 'one second is 1200 mm'); }
  assert.ok(Math.abs(writtenOuter({ ...CD, usable: Math.round(CD.sectors / 2) }) - Math.sqrt((24.5 ** 2 + 56.8 ** 2) / 2)) < 1e-3);
  for (const bad of [{ sectors: 0 }, { usable: CD.sectors + 1 }, { inner: 0 }, { outer: 20 }, { velocity: 0 }, { start: NaN }, { imageOuter: -1 }]) assert.throws(() => checkParams({ ...CD, ...bad }), RangeError);
});
test('the delay table sends every byte of a frame to a place of its own, later in the track', () => {
  assert.equal(OFFSET.length, 24);
  assert.deepEqual(new Set(OFFSET.map((o, i) => (i + o) % 24)).size, 24, 'no two bytes of a frame share a column');
  assert.ok(OFFSET.every((o, i) => o >= 0 && i + o < 28 * 4 * 24), 'inside the window the player keeps');
});
test('what goes through the interleave is found again where the table says', () => {
  for (const little of [true, false]) {
    const w = new Interleaver(little), n = SECTOR * 4, out: Uint8Array[] = [];
    for (let i = 0; i < n; i++) { const s = w.add(1 + (i % 251)); if (s) out.push(s); }
    const rest = w.flush(); assert.equal(rest, null, 'whole sectors leave nothing to fill up');
    const all = join(out); assert.equal(all.length, n);
    for (let i = 0; i < n - 28 * 4 * 24; i++) assert.equal(all[(i + OFFSET[i % 24]) ^ (little ? 1 : 0)], 1 + (i % 251), `byte ${i}`);
  }
  const part = new Interleaver(true); let got = 0; for (let i = 0; i < 100; i++) if (part.add(7)) got++;
  assert.equal(got, 0); assert.equal(part.flush()!.length, SECTOR, 'the end is filled up to a sector');
});
test('a WAV file of CD sound and its CUE sheet', () => {
  const h = waveHeader(SECTOR * 10), v = new DataView(h.buffer);
  assert.equal(String.fromCharCode(...h.subarray(0, 4)), 'RIFF'); assert.equal(v.getUint32(4, true), SECTOR * 10 + 36); assert.equal(String.fromCharCode(...h.subarray(8, 16)), 'WAVEfmt ');
  assert.deepEqual([v.getUint16(20, true), v.getUint16(22, true), v.getUint32(24, true), v.getUint32(28, true), v.getUint16(32, true), v.getUint16(34, true), v.getUint32(40, true)], [1, 2, 44100, 176400, 4, 16, SECTOR * 10]);
  assert.throws(() => waveHeader(0), RangeError); assert.throws(() => waveHeader(2 ** 32), RangeError);
  assert.equal(cueSheet('disc.wav'), '\ufeffFILE "disc.wav" WAVE\r\n  TRACK 01 AUDIO\r\n    INDEX 01 00:00:00\r\n');
});
test('a picture is written as a track of dark and light bytes, as many sectors as asked for', () => {
  // Left half black, right half white.
  const size = 400, g: Grey = { data: new Uint8Array(size * size).map((_, i) => (i % size < size / 2 ? 0 : 255)), size }, p: CdParams = { ...CD, sectors: 300 };
  const plain = join(track(g, p, true, false)); assert.equal(plain.length, 300 * SECTOR); assert.ok(plain.every(b => b === DARK || b === LIGHT));
  for (const b of [0, 1001, 50000, 300 * SECTOR - 1]) assert.equal(plain[b ^ 1], sample(g, p, b) < 128 ? DARK : LIGHT, `byte ${b}`);
  assert.equal(sample(g, p, 0), 255, 'the track begins to the right of the middle');
  const [, a] = polar(p, 20000); assert.equal(sample(g, p, 20000), Math.cos(a) < 0 ? 0 : 255);
  assert.equal(join(track(g, { ...p, usable: 100 })).length, 100 * SECTOR);
  assert.equal(sample({ data: new Uint8Array(4), size: 2 }, { ...p, imageOuter: 10 }, 0), 255, 'outside the picture is white');
});
test('greys become bytes: hard edges for codes, scattered dots or four steps for photographs', () => {
  assert.equal(toneByte(127, PLAIN, 5), DARK); assert.equal(toneByte(128, PLAIN, 5), LIGHT);
  // The scattering is a fixed pattern: the same place always gives the same number, spread evenly between 0 and 1.
  const ph = Array.from({ length: 20000 }, (_, i) => phase(i)); assert.ok(ph.every(v => v >= 0 && v < 1)); assert.equal(phase(12345), phase(12345)); assert.equal(phase(0), 0);
  assert.ok(Math.abs(ph.reduce((a, b) => a + b, 0) / ph.length - 0.5) < 0.01); assert.ok(new Set(ph.map(v => Math.floor(v * 10))).size === 10);
  // With full scattering a mid grey is light about half of the time, a light grey most of the time.
  const light = (grey: number) => Array.from({ length: 20000 }, (_, i) => toneByte(grey, { dither: 1, levels: 2, brightness: 0 }, i)).filter(b => b === LIGHT).length / 20000;
  assert.ok(Math.abs(light(128) - 0.5) < 0.02, String(light(128))); assert.ok(Math.abs(light(64) - 0.25) < 0.02); assert.ok(Math.abs(light(204) - 0.8) < 0.02); assert.ok(light(0) < 0.001, 'black stays black, but for the one place where the pattern is exactly 0'); assert.equal(light(255), 1);
  const four = (grey: number) => toneByte(grey, { dither: 0, levels: 4, brightness: 0 }, 0); assert.deepEqual([0, 60, 110, 180, 255].map(four), [DARK, 0x10, 0x10, 0x63, LIGHT]);
  assert.equal(adjusted({ ...PLAIN, brightness: 64 }, 200), 255); assert.equal(adjusted({ ...PLAIN, brightness: -64 }, 100), 36); assert.equal(adjusted({ ...PLAIN, srgb: true }, 128), 55); assert.equal(adjusted({ ...PLAIN, srgb: true }, 255), 255);
  assert.deepEqual(normalTone({ dither: 9, levels: 3 as never, brightness: -999 }), { dither: 1, levels: 2, brightness: -64, srgb: false }); assert.deepEqual(normalTone({ dither: NaN, levels: 4, brightness: NaN, srgb: true }), { dither: 0, levels: 4, brightness: 0, srgb: true });
  // A grey picture as a track: without scattering it is all one byte, with it both, in the share of the grey.
  const size = 200, g: Grey = { data: new Uint8Array(size * size).fill(90), size }, p: CdParams = { ...CD, sectors: 120 }, count = (t: typeof PLAIN) => { let n = 0, all = 0; for (const s of track(g, p, true, false, t)) for (const b of s) { all++; if (b === LIGHT) n++; } return n / all; };
  assert.equal(count(PLAIN), 0); const share = count({ ...PHOTO, dither: 1 }); assert.ok(Math.abs(share - 90 / 255) < 0.02, String(share)); assert.ok(count(PHOTO) > 0.2 && count(PHOTO) < share + 0.2);
});
test('QR codes drawn for a disc are read again from the finished track', async () => {
  const bytes = Uint8Array.from({ length: 500 }, (_, i) => (i * 97 + (i >> 2) * 13) & 255), pl = (await plan(bytes, 'cd', 'medium'))!, px = 1500;
  // The picture for Disc Image Studio is 120 mm across; the CD wants the radius it calls the edge of the picture.
  const art: Grey = { data: draw(pl, px), size: px }, p: CdParams = { ...SMALL, imageOuter: 60 };
  const wav = join(track(art, p));
  assert.equal(wav.length, SMALL.sectors * SECTOR);
  const seen = preview(i => (i < wav.length ? wav[i] : -1), wav.length, p, px, 1);
  const pieces = new Pieces(); for (const r of await readBarcodes({ data: toRGBA(seen.data), width: px, height: px } as unknown as ImageData, { formats: ['QRCode'], tryHarder: true, maxNumberOfSymbols: 60 })) pieces.add(r.text);
  assert.ok(pieces.done, `${pieces.count} of ${pieces.total} codes read from the track`); assert.deepEqual(await pieces.file(), bytes);
  // Read without undoing the player's delay, the same track shows no picture: the interleave does matter.
  const wrong = preview(i => (i < wav.length ? wav[i] : -1), wav.length, p, px, 1, true, false), lost = new Pieces();
  for (const r of await readBarcodes({ data: toRGBA(wrong.data), width: px, height: px } as unknown as ImageData, { formats: ['QRCode'], tryHarder: true, maxNumberOfSymbols: 60 })) lost.add(r.text);
  assert.ok(!lost.done);
});

test('the track of a disc is written as a WAV file with its CUE sheet, in the background', async () => {
  const { DiscWriter } = await import('../server/disc.ts'), { promises: fs } = await import('node:fs'), { tmpdir } = await import('node:os'), path = await import('node:path');
  const dir = await fs.mkdtemp(path.join(tmpdir(), 'inkmap-disc-')), w = new DiscWriter(), st = () => w.state.state as string, wait = async () => { for (let i = 0; i < 1200 && st() === 'working'; i++) await new Promise(r => setTimeout(r, 50)); }, data = Buffer.from('a note for a disc, long enough to need a code');
  try {
    assert.equal(st(), 'idle');
    await assert.rejects(w.begin(data, 'relative', 'x', 'medium'), /Choose the folder/); await assert.rejects(w.begin(data, path.join(dir, 'none'), 'x', 'medium'), /no such folder/);
    await assert.rejects(w.begin(data, dir, 'x', 'huge'), /Unknown size/); await assert.rejects(w.begin(Buffer.alloc(0), dir, 'x', 'medium'), /nothing to store/);
    await assert.rejects(w.begin(Buffer.from(Uint8Array.from({ length: 9000 }, (_, i) => (i * 131 + (i >> 3) * 7) & 255)), dir, 'x', 'coarse'), /does not fit/);
    const job = await w.begin(data, dir, 'My: note?', 'medium', 700);
    assert.equal(job.state, 'working'); assert.equal(job.of, 700); assert.equal(path.basename(job.wav!), 'My note.wav');
    await assert.rejects(w.begin(data, dir, 'other', 'medium', 700), /already/);
    await wait();
    assert.equal(st(), 'done', w.state.error); assert.equal(w.state.done, 700);
    const wav = await fs.readFile(job.wav!); assert.equal(wav.length, 44 + 700 * SECTOR); assert.equal(wav.subarray(0, 4).toString(), 'RIFF'); assert.equal(wav.readUInt32LE(40), 700 * SECTOR);
    assert.ok(wav.subarray(44 + 4000).every(b => b === DARK || b === LIGHT || b === 0), 'only dark, light and the silence of the delay');
    assert.equal(await fs.readFile(job.cue!, 'utf8'), cueSheet('My note.wav'));
    await assert.rejects(w.begin(data, dir, 'My note', 'medium', 700), /is there already/);
    // Stopping takes the half-written files away.
    await w.begin(data, dir, 'stopped', 'medium', 60000); w.cancel();
    await wait();
    assert.equal(st(), 'failed'); assert.equal(w.state.error, 'Stopped.'); assert.deepEqual((await fs.readdir(dir)).sort(), ['My note.cue', 'My note.wav']);
  } finally { w.cancel(); await wait(); await fs.rm(dir, { recursive: true, force: true }); }
});

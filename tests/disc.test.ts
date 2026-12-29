import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { prepareZXingModule, readBarcodes } from 'zxing-wasm/reader';
import { crop, DISCS, draw, enhance, GRADES, plan, readDisc, room, spiral, toRGBA, type Picture } from '../src/disc.ts';
import { Pieces } from '../src/paper.ts';

prepareZXingModule({ overrides: { wasmBinary: readFileSync(createRequire(import.meta.url).resolve('zxing-wasm/reader/zxing_reader.wasm')).buffer as ArrayBuffer } });
const read = async (p: Picture) => (await readBarcodes(p as unknown as ImageData, { formats: ['QRCode'], tryHarder: true, tryInvert: true, maxNumberOfSymbols: 80 })).map(r => r.text);
/** Bytes that cannot be packed, so that their number is the number that has to fit. */
const text = (n: number) => { const r = noise(n), b = new Uint8Array(n); for (let i = 0; i < n; i++) b[i] = (r() + 0.5) * 256; return b; };
const noise = (seed: number) => () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff - 0.5; };

/** A photograph as a camera would take it: the disc turned, the picture on it faint, a strong shine across it, a little out of focus. */
function photo(grey: Uint8Array, px: number, o: { turn: number; faint: number; invert?: boolean }): Picture {
  const out = new Float32Array(px * px), cos = Math.cos(o.turn), sin = Math.sin(o.turn), c = px / 2, rnd = noise(5);
  for (let y = 0; y < px; y++) for (let x = 0; x < px; x++) {
    const dx = x - c, dy = y - c, sx = Math.round(c + dx * cos + dy * sin), sy = Math.round(c - dx * sin + dy * cos), r = Math.hypot(dx, dy) / c, a = Math.atan2(dy, dx);
    const on = sx >= 0 && sy >= 0 && sx < px && sy < px ? grey[sy * px + sx] / 255 : 1, disc = r < 1 && r > 0.12;
    // The shine of a disc: bright wedges that turn with the angle, far stronger than what is burnt.
    const shine = disc ? 128 + 85 * Math.sin(a * 2 + 0.7) * (0.4 + 0.6 * r) : 40;
    out[y * px + x] = shine + (disc ? (o.invert ? 0.5 - on : on - 0.5) * 2 * o.faint : 0) + rnd() * 5;
  }
  const data = new Uint8ClampedArray(px * px * 4);
  for (let y = 0; y < px; y++) for (let x = 0; x < px; x++) {
    let s = 0, k = 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const X = x + i, Y = y + j; if (X >= 0 && Y >= 0 && X < px && Y < px) { s += out[Y * px + X]; k++; } }
    const i = (y * px + x) * 4; data[i] = data[i + 1] = data[i + 2] = s / k; data[i + 3] = 255;
  }
  return { data, width: px, height: px };
}

test('the places lie on a spiral inside the ring that can be burnt, and do not touch', () => {
  for (const [size, least] of [[8, 60], [14, 18], [22, 4]] as const) {
    const s = spiral(24, 58, size);
    assert.ok(s.length >= least, `${s.length} places of ${size} mm`);
    const r = s.map(p => Math.hypot(p.x, p.y));
    for (let i = 0; i < s.length; i++) {
      assert.ok(r[i] - size / 2 >= 24 && Math.hypot(r[i] + size / 2, size / 2) <= 58, 'inside the ring');
      if (i) assert.ok(r[i] > r[i - 1], 'ever further out');
      // Squares whose middles are further apart than their diagonal cannot overlap; nearer ones are neighbours along the curve.
      for (let j = 0; j < i; j++) assert.ok(Math.hypot(s[i].x - s[j].x, s[i].y - s[j].y) >= size * 1.02, `places ${j} and ${i} of ${size} mm are apart`);
    }
  }
  assert.deepEqual(spiral(24, 58, 40), [], 'too large for the ring');
});
test('a file is laid out with every code the same size, repeated until the disc is full', async () => {
  const p = (await plan(text(300), 'cd', 'medium'))!;
  assert.equal(room('cd', 'medium') >= 300, true);
  assert.ok(p.fits); assert.ok(p.codes.length >= 2 && p.slots.length > p.codes.length); assert.equal(p.at.length, p.slots.length);
  assert.ok(p.matrices.every(m => m.length === p.side && m[0].length === p.side)); assert.equal(p.size, p.side * GRADES.medium.dot);
  for (let i = 0; i < p.codes.length; i++) assert.ok(p.at.filter(a => a === i).length >= 1);
  assert.ok(p.at.filter(a => a === 0).length >= 2, 'the first code is there more than once');
  const big = (await plan(text(6000), 'cd', 'coarse'))!; assert.equal(big.fits, false); assert.equal((await plan(text(room('cd', 'fine')), 'cd', 'fine'))!.fits, true, 'what is said to fit does');
  for (const k of ['cd', 'dvd', 'bd'] as const) { assert.ok(room(k, 'coarse') > 80 && room(k, 'coarse') < room(k, 'medium') && room(k, 'medium') < room(k, 'fine'), `${k}: ${room(k, 'coarse')} ${room(k, 'medium')} ${room(k, 'fine')}`); assert.ok(DISCS[k].outer <= 58.5); }
});
test('the picture of the disc is read back as it is drawn', async () => {
  const data = text(2000), p = (await plan(data, 'dvd', 'fine'))!, px = 2400, grey = draw(p, px);
  assert.ok(p.fits); assert.equal(grey.length, px * px); assert.equal(grey[0], 255); assert.equal(grey[(px / 2) * px + px / 2], 255, 'the hub stays empty');
  const pieces = new Pieces(); for (const t of await read({ data: toRGBA(grey), width: px, height: px })) pieces.add(t);
  assert.ok(pieces.done, `${pieces.count} of ${pieces.total}`); assert.deepEqual(await pieces.file(), data);
});
test('a faint picture under the shine of the disc is made plain enough to read', async () => {
  const data = text(600), p = (await plan(data, 'cd', 'medium'))!, px = 1700, shot = photo(draw(p, px), px, { turn: 0.4, faint: 9 });
  const bare = new Pieces(); for (const t of await read(shot)) bare.add(t);
  assert.ok(!bare.done, 'as it is photographed it cannot be read whole');
  const pieces = new Pieces(), found = await readDisc(shot, read, f => { for (const t of f) pieces.add(t); return pieces.done; });
  assert.ok(pieces.done, `${pieces.count} of ${pieces.total} codes, ${found.length} texts`); assert.deepEqual(await pieces.file(), data);
  // Burnt parts may be the lighter ones, depending on the disc and the light.
  const inv = new Pieces(); await readDisc(photo(draw(p, px), px, { turn: -1.1, faint: 9, invert: true }), read, f => { for (const t of f) inv.add(t); return inv.done; });
  assert.ok(inv.done, `inverted: ${inv.count} of ${inv.total}`);
});
test('making plain keeps the size, and a part can be cut out enlarged', () => {
  const p: Picture = { data: new Uint8ClampedArray(20 * 10 * 4).map((_, i) => (i % 4 === 3 ? 255 : (i >> 2) % 20 < 10 ? 100 : 108)), width: 20, height: 10 }, e = enhance(p, 9);
  assert.equal(e.width, 20); assert.equal(e.height, 10); assert.ok(e.data[9 * 4] < 100 && e.data[10 * 4] > 156, 'a step of 8 becomes black and white');
  const c = crop(p, 8, 2, 4, 3, 2); assert.equal(c.width, 8); assert.equal(c.height, 6); assert.deepEqual([c.data[0], c.data[4 * 4]], [100, 108]);
});

test('very fine codes hold far more, and a large picture of them is read tile by tile', async () => {
  for (const k of ['cd', 'dvd', 'bd'] as const) assert.ok(room(k, 'veryfine') > 4 * room(k, 'fine'), `${k}: ${room(k, 'veryfine')}`);
  assert.equal(GRADES.veryfine.close, true); assert.equal(GRADES.fine.close, undefined);
  // 4 points for a square of a code, as the read-back of a track gives them.
  const data = text(6000), p = (await plan(data, 'cd', 'veryfine'))!, px = 4800, grey = draw(p, px);
  assert.ok(p.fits && p.codes.length > 40, `${p.codes.length} codes`);
  const found = await readDisc({ data: toRGBA(grey), width: px, height: px }, read, f => f.size >= p.codes.length);
  assert.equal(found.filter(t => p.codes.includes(t)).length, p.codes.length);
});

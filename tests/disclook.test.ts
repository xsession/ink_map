// A written track or image is read back from its file into the picture the disc will show.
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { DiscWriter } from '../server/disc.ts';
import { look } from '../server/disc-look.ts';
import { draw, plan } from '../src/disc.ts';

const DATA = Buffer.from('InkMap keeps a note on a disc. '.repeat(6));
async function written(kind: 'cd' | 'dvd' | 'bd', sectors: number) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'inkmap-look-')), w = new DiscWriter();
  await w.begin(DATA, dir, 'look', 'coarse', sectors, kind);
  while (w.state.state === 'working') await new Promise(r => setTimeout(r, 30));
  assert.equal(w.state.state, 'done', w.state.error);
  return { dir, w, file: w.state.wav! };
}
/** How many of the painted points of `got` agree with the picture that was to be written, both `size` across. */
function agreement(got: Uint8Array, want: Uint8Array, size: number, inner: number, outer: number) {
  let same = 0, all = 0;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const r = Math.hypot(x - size / 2, y - size / 2) / (size / 2) * 60, v = got[y * size + x];
    if (r < inner || r > outer || (v !== 0 && v !== 255)) continue;
    all++; if ((v < 128) === (want[y * size + x] < 128)) same++;
  }
  return { same, all };
}

test('a CD track read back from its file shows the codes where they were drawn', async () => {
  const { dir, file } = await written('cd', 6000), size = 720, got = look(file, 'cd', size), p = await plan(new Uint8Array(DATA), 'cd', 'coarse');
  const { same, all } = agreement(got.data, draw(p!, size), size, 26, 55);
  assert.equal(got.size, size); assert.ok(all > 3000, `${all} points painted`); assert.ok(same / all > 0.9, `${same} of ${all} agree`);
  await fs.rm(dir, { recursive: true });
});
test('a DVD image read back from its file shows the codes where they were drawn', async () => {
  const { dir, file } = await written('dvd', 16 * 600), size = 240, got = look(file, 'dvd', size), p = await plan(new Uint8Array(DATA), 'dvd', 'coarse');
  // Where no sample fell the read-back is white, so only dark points say something here.
  let dark = 0, right = 0; const want = draw(p!, size);
  for (let i = 0; i < got.data.length; i++) if (got.data[i] < 64) { dark++; if (want[i] < 128) right++; }
  assert.ok(dark > 500, `${dark} dark points`); assert.ok(right / dark > 0.85, `${right} of ${dark} dark points lie on a code`);
  await fs.rm(dir, { recursive: true });
});
test('the server reads a file back in a program of its own, and refuses what is no track', async () => {
  const { dir, w, file } = await written('cd', 3000), grey = await w.look(file);
  assert.equal(grey.length, 2400 * 2400); assert.ok(grey.includes(0) && grey.includes(255));
  await assert.rejects(w.look(path.join(dir, 'look.cue')), /\.wav or \.iso/);
  await assert.rejects(w.look(path.join(dir, 'none.iso')), /no such file/);
  await assert.rejects(w.look('look.wav'), /\.wav or \.iso/);
  await fs.writeFile(path.join(dir, 'odd.iso'), 'not an image');
  await assert.rejects(w.look(path.join(dir, 'odd.iso')), /not an image made for a disc/);
  await fs.rm(dir, { recursive: true });
});
test('a disc in a drive is read back like its image: the bytes on it are told, and files longer than them are cut there', async () => {
  const { dir, w, file } = await written('dvd', 16 * 600), size = 240, whole = look(file, 'dvd', size), bytes = (await fs.stat(file)).size;
  // A drive gives no length, and may give more than was written: both read as the image does.
  const long = path.join(dir, 'drive.bin'); await fs.writeFile(long, Buffer.concat([await fs.readFile(file), Buffer.alloc(2048 * 64, 0xff)]));
  assert.deepEqual(look(long, 'dvd', size, 0, bytes).data, whole.data);
  assert.deepEqual(new Uint8Array(await w.look(long, 'dvd', '', { bytes })).length, 2400 * 2400);
  await assert.rejects(w.look(long, 'dvd'), /\.wav or \.iso/);
  await fs.rm(dir, { recursive: true });
});

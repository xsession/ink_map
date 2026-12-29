// The codes on the free rest of a disc that is written in part, a disc of the files only, and the drawing for an engraver.
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { DiscWriter } from '../server/disc.ts';
import { parseCdInfo, parseMediaInfo, steps } from '../src/burnplan.ts';
import { draw, plan, planRing, rest, svg } from '../src/disc.ts';
import { readImage } from '../src/iso.ts';

const DATA = Buffer.from('InkMap keeps a note on a disc. '.repeat(4));
async function done(w: DiscWriter) { while (w.state.state === 'working') await new Promise(r => setTimeout(r, 30)); assert.equal(w.state.state, 'done', w.state.error); return w.state; }
const temp = () => fs.mkdtemp(path.join(os.tmpdir(), 'inkmap-rest-'));
/** Of the dark points read back: how many there are, how many lie on a code, and how many lie inside a radius. */
function darks(got: Buffer, want: Uint8Array, size: number, inner: number) {
  let dark = 0, right = 0, inside = 0;
  for (let i = 0; i < got.length; i += 3) if (got[i] < 64) { dark++; if (want[i] < 128) right++; if (Math.hypot(i % size - size / 2, Math.floor(i / size) - size / 2) / (size / 2) * 60 < inner - 0.6) inside++; }
  return { dark, right, inside };
}

test('the picture for the rest of a disc begins where its kind of disc allows', () => {
  assert.equal(rest('cd', 14829).start, 14829); assert.equal(rest('dvd', 1001).start, 1008); assert.equal(rest('bd', 1001).start, 1024);
  assert.ok(rest('dvd', 600000).inner > 34 && rest('dvd', 600000).inner < 37);
});
test('a DVD picture for the rest of a disc holds only the sectors from there on, and is read back in its place', async () => {
  const dir = await temp(), w = new DiscWriter(), all = 16 * 900, next = 16 * 200 + 5;
  const j = await (await w.begin(DATA, dir, 'r', 'coarse', all, 'dvd', undefined, { rest: next }), done(w));
  assert.equal(j.start, 16 * 201); assert.equal(j.rest, next); assert.equal((await fs.stat(j.wav!)).size, (all - next) * 2048);
  assert.deepEqual(JSON.parse(await fs.readFile(path.join(dir, 'r.disc.json'), 'utf8')), { kind: 'dvd', from: next, start: 16 * 201, sectors: all });
  // Up to the sector where the picture may begin the file is empty.
  const head = Buffer.alloc(11 * 2048), h = await fs.open(j.wav!, 'r'); await h.read(head, 0, head.length, 0); await h.close(); assert.ok(head.every(b => b === 0));
  const got = await w.look(j.wav!, 'dvd'), r = rest('dvd', next, all), p = await plan(new Uint8Array(DATA), 'dvd', 'coarse', r.inner), d = darks(got, draw(p!, 2400), 2400, r.inner);
  assert.ok(d.dark > 1500, `${d.dark} dark points`); assert.ok(d.right / d.dark > 0.85, `${d.right} of ${d.dark} lie on a code`); assert.equal(d.inside, 0);
  await fs.rm(dir, { recursive: true });
});
test('a CD picture for the rest of a disc is one track of sound with a list for cdrdao', async () => {
  const dir = await temp(), w = new DiscWriter(), j = await (await w.begin(DATA, dir, 'r', 'coarse', 6000, 'cd', undefined, { rest: 1500 }), done(w));
  assert.equal((await fs.stat(j.wav!)).size, 44 + 4500 * 2352); assert.equal(await fs.readFile(j.toc!, 'utf8'), 'CD_DA\n\nTRACK AUDIO\nAUDIOFILE "r.wav" 0\n');
  const got = await w.look(j.wav!), r = rest('cd', 1500, 6000), p = await plan(new Uint8Array(DATA), 'cd', 'coarse', r.inner), d = darks(got, draw(p!, 2400), 2400, r.inner);
  assert.ok(d.dark > 2000, `${d.dark} dark points`); assert.ok(d.right / d.dark > 0.9, `${d.right} of ${d.dark} lie on a code`); assert.equal(d.inside, 0);
  await fs.rm(dir, { recursive: true });
});
test('a Blu-ray picture for the rest of a disc is read back although it begins inside a cluster', async () => {
  const dir = await temp(), w = new DiscWriter(), all = 32 * 200, j = await (await w.begin(DATA, dir, 'r', 'coarse', all, 'bd', undefined, { rest: 32 * 40 + 7 }), done(w));
  assert.equal(j.start, 32 * 41); assert.equal((await fs.stat(j.wav!)).size, (all - 32 * 40 - 7) * 2048);
  const got = await w.look(j.wav!, 'bd');
  assert.ok(got.includes(0) && got.includes(255));
  await fs.rm(dir, { recursive: true });
});
test('without the codes only the files are written, and files cannot go on the rest of a disc', async () => {
  const dir = await temp(), w = new DiscWriter(), f = path.join(dir, 'a.txt'); await fs.writeFile(f, 'only a file');
  const j = await (await w.begin(DATA, dir, 'plain', 'coarse', undefined, 'cd', [f], { codes: false }), done(w));
  assert.equal(j.codes, 0); assert.equal(j.files, 1); assert.deepEqual((await fs.readdir(dir)).sort(), ['a.txt', 'plain.iso']);
  const h = await fs.open(j.wav!, 'r'), r = await readImage(async (at, n) => { const b = Buffer.alloc(n), { bytesRead } = await h.read(b, 0, n, at); return b.subarray(0, bytesRead); }); await h.close();
  assert.deepEqual(r.files.filter(x => !x.dir).map(x => x.path.replace(/^\//, '')), ['a.txt']);
  await assert.rejects(w.begin(DATA, dir, 'x', 'coarse', undefined, 'dvd', undefined, { codes: false }), /Add files/);
  await assert.rejects(w.begin(DATA, dir, 'x', 'coarse', undefined, 'dvd', [f], { rest: 160 }), /codes only/);
  await assert.rejects(w.begin(DATA, dir, 'x', 'coarse', undefined, 'dvd', undefined, { rest: -3 }), /not a sector/);
  await assert.rejects(w.begin(DATA, dir, 'x', 'coarse', undefined, 'dvd', undefined, { rest: 2290000 }), /no room/);
  await fs.rm(dir, { recursive: true });
});
test('the drive says where a disc written in part goes on', () => {
  const dvd = parseMediaInfo('INQUIRY: [x]\n Mounted Media:         1Bh, DVD+R\n Disc status:           appendable\n READ TRACK INFORMATION[#1]:\n Next Writable Address: 0*2KB\n READ TRACK INFORMATION[#2]:\n Next Writable Address: 315424*2KB\n Free Blocks:           1979680*2KB\n READ CAPACITY:          313376*2048=641794048\n');
  assert.equal(dvd!.status, 'appendable'); assert.equal(dvd!.next, 315424);
  assert.equal(parseMediaInfo(' Mounted Media:         10h, DVD-ROM\n Disc status:           complete\n Next Writable Address: 5*2KB\n')!.next, undefined);
  const cd = parseCdInfo('CD-RW                : no\nTotal Capacity       : 79:57:72 (359847 blocks, 702/807 MB)\nCD-R empty           : no\nToc Type             : CD-DA or CD-ROM\nAppendable           : yes\nStart of last session: 0 (00:02:00)\nStart of new session : 26129 (05:50:29)\nRemaining Capacity   : 74:07:43 (333568 blocks, 651/748 MB)\n');
  assert.equal(cd!.status, 'appendable'); assert.equal(cd!.next, 26129);
  assert.equal(parseCdInfo('CD-RW                : no\nTotal Capacity       : 79:57:72 (359847 blocks, 702/807 MB)\nCD-R empty           : no\nAppendable           : yes\nRemaining Capacity   : 74:07:43 (333568 blocks, 651/748 MB)\n')!.next, 359847 - 333568);
  assert.equal(parseCdInfo('CD-RW                : no\nCD-R empty           : no\nAppendable           : no\n')!.next, undefined);
});
test('a picture for the rest of a disc is written after what the disc holds', () => {
  assert.deepEqual(steps({ do: 'image', dev: '/dev/sr1', image: '/d/r.iso', family: 'dvd', append: true, open: true })[0].args, ['-M', '/dev/sr1=/d/r.iso']);
  // Unless it is to stay open, the disc is closed with what is written last.
  assert.deepEqual(steps({ do: 'image', dev: '/dev/sr1', image: '/d/r.iso', family: 'dvd', append: true })[0].args, ['-dvd-compat', '-M', '/dev/sr1=/d/r.iso']);
  assert.deepEqual(steps({ do: 'image', dev: '/dev/sr1', image: '/d/r.iso', family: 'bd', append: true, simulate: true, speed: 2 })[0].args, ['-dvd-compat', '-speed=2', '-dry-run', '-M', '/dev/sr1=/d/r.iso']);
  assert.throws(() => steps({ do: 'image', dev: '/dev/sr1', image: '/d/r.iso', family: 'cd', append: true }), /track of sound/);
  assert.throws(() => steps({ do: 'image', dev: 'D:', image: 'C:\\r.iso', family: 'dvd', append: true }, 'windows'), /cannot write onto the rest/);
});
test('the drawing for an engraver has the true sizes, and its squares lie where the picture has them', async () => {
  const p = (await planRing(new Uint8Array(DATA), 'cd', 'coarse', 20, 58))!, usual = (await plan(new Uint8Array(DATA), 'cd', 'coarse'))!;
  assert.ok(p.fits && p.slots.length > usual.slots.length, 'a wider ring has more places');
  const s = svg(p, { outline: true }), px = 2400, grey = draw(p, px);
  assert.match(s, /^<\?xml[^\n]*\n<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" width="120mm" height="120mm" viewBox="0 0 120 120">/); assert.match(s, /<g id="outline"[^>]*><circle cx="60" cy="60" r="60"\/>/);
  const paths = [...s.matchAll(/<path transform="translate\(([\d.-]+) ([\d.-]+)\) rotate\(([\d.-]+)\) translate\(([\d.-]+) ([\d.-]+)\) scale\(([\d.-]+)\)" d="([^"]+)"\/>/g)];
  assert.equal(paths.length, p.slots.length);
  // The middle of every bar of the drawing is a dark point of the picture.
  let bars = 0;
  for (const m of paths.slice(0, 6)) {
    const [tx, ty, deg, ox, oy, k] = m.slice(1, 7).map(Number), a = deg * Math.PI / 180;
    assert.ok(Math.abs(k - 0.45) < 1e-9);
    for (const b of m[7].matchAll(/M(\d+) (\d+)h(\d+)v1/g)) {
      const lx = (Number(b[1]) + Number(b[3]) / 2) * k + ox, ly = (Number(b[2]) + 0.5) * k + oy, x = tx + lx * Math.cos(a) - ly * Math.sin(a), y = ty + lx * Math.sin(a) + ly * Math.cos(a);
      bars++; assert.ok(grey[Math.floor(y / 120 * px) * px + Math.floor(x / 120 * px)] < 128, `a bar at ${x.toFixed(2)}, ${y.toFixed(2)} is not dark in the picture`);
    }
  }
  assert.ok(bars > 500, `${bars} bars`);
  assert.match(svg(p, { mirror: true }), /<g id="codes" fill="#000" transform="translate\(120 0\) scale\(-1 1\)">/); assert.doesNotMatch(svg(p), /outline|scale\(-1/);
});

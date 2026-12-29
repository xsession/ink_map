import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { test } from 'node:test';
import { deflateSync } from 'node:zlib';
import { encode } from 'uqr';
import { prepareZXingModule, readBarcodes } from 'zxing-wasm/reader';
import { DENSE, LARGE, noteFile, pack, Pieces, ranges, restored, unwrap, ZpaqError } from '../src/paper.ts';
import { emptyBoard } from '../src/types.ts';

const bytes = (n: number, seed = 7) => { const b = new Uint8Array(n); let x = seed; for (let i = 0; i < n; i++) { x = (x * 1103515245 + 12345) & 0x7fffffff; b[i] = x >> 16; } return b; };
const text = (n: number) => new TextEncoder().encode('A note with ő and ű, written twice over. '.repeat(Math.ceil(n / 42)).slice(0, n));
const back = async (codes: string[]) => { const p = new Pieces(); for (const c of codes) p.add(c); return p.file(); };

test('a file comes back from its codes, in any order and with repeats', async () => {
  for (const data of [text(5000), bytes(3000), new Uint8Array([1]), text(1)]) {
    const codes = await pack(data);
    assert.ok(codes.every((c, i) => c.startsWith(`R2QR|${codes.length}|${i + 1}|`) && c.length <= DENSE + 20));
    assert.deepEqual(await back([...codes].reverse().concat(codes)), data);
  }
  const big = await pack(bytes(4000), LARGE);
  assert.ok(big.length > (await pack(bytes(4000))).length && big.every(c => c.split('|')[3].length <= LARGE));
});
test('text is packed, and what cannot be packed is stored as it is', async () => {
  const head = async (d: Uint8Array<ArrayBuffer>) => Buffer.from((await pack(d)).map(c => c.split('|')[3]).join(''), 'base64');
  const t = text(4000), a = await head(t), b = await head(bytes(4000));
  assert.equal(a.subarray(0, 4).toString(), 'R2QZ'); assert.equal(a[4], 1); assert.equal(a[5], 2); assert.equal(Number(a.readBigUInt64BE(6)), t.length); assert.ok(a.length < 500);
  assert.equal(b[5], 0); assert.equal(b.length, 4014);
});
test('missing, foreign and damaged codes are told apart', async () => {
  const codes = await pack(bytes(3500)), other = await pack(bytes(900, 3)), p = new Pieces();
  assert.equal(p.add('https://example.org'), 'no'); assert.equal(p.add('R2QR|3|4|AAAA'), 'no'); assert.equal(p.add('R2QR|0|0|AAAA'), 'no');
  assert.equal(p.add(codes[0] + '\n'), 'new'); assert.equal(p.add(codes[0]), 'known'); assert.equal(p.add(other[0]), 'other');
  assert.equal(p.add(codes[0].slice(0, -4) + 'AAAA'), 'other', 'the same number with other content');
  assert.equal(p.add(codes[4]), 'new'); assert.equal(p.count, 2); assert.equal(p.done, false);
  assert.deepEqual(p.missing, [2, 3, 4, 6]); assert.equal(ranges(p.missing), '2–4, 6');
  await assert.rejects(p.file(), /Codes missing: 2–4, 6 of 6/);
  await assert.rejects(new Pieces().file(), /No Repo2QR code/);
  const cut = new Pieces(), packed = await pack(new Uint8Array([...text(3000), ...bytes(600).map(b => b & 15)])); cut.add(`R2QR|1|1|${packed.map(c => c.split('|')[3]).join('').slice(0, 400)}`);
  await assert.rejects(cut.file(), /damaged|read wrongly/);
});
test('pages made by Repo2QR are read: zlib, unpacked, without a header, and zpaq is named', async () => {
  const data = text(2000), head = (algo: number, body: Uint8Array) => { const h = Buffer.alloc(14); h.write('R2QZ'); h[4] = 1; h[5] = algo; h.writeBigUInt64BE(BigInt(data.length), 6); return new Uint8Array(Buffer.concat([h, body])); };
  assert.deepEqual(await unwrap(head(2, deflateSync(data))), data);
  assert.deepEqual(await unwrap(head(0, data)), data);
  assert.deepEqual(await unwrap(data), data);
  await assert.rejects(unwrap(head(1, bytes(50))), (e: unknown) => e instanceof ZpaqError && e.packed.length === 50);
  // URL-safe Base64, as Repo2QR accepts it.
  const p = new Pieces(); p.add('R2QR|1|1|' + Buffer.from(bytes(300)).toString('base64url')); assert.deepEqual(await p.file(), bytes(300));
});
test('a note becomes Markdown, or a bundle when it has a canvas, and is recognised when it returns', async () => {
  const plain = noteFile('Work/Plán', '# Plán\n\nszöveg', emptyBoard());
  assert.equal(plain.name, 'Plán.md'); assert.deepEqual(restored(await back(await pack(plain.data))), { kind: 'text', md: '# Plán\n\nszöveg' });
  const board = { ...emptyBoard(), items: [{ id: 'a', t: 'card' as const, x: 1, y: 2, w: 200, h: 40, text: 'kártya', c: 'ink' }], ocr: [{ k: 'k', text: 't', conf: 1, x: 0, y: 0, w: 1, h: 1 }] };
  const full = noteFile('Work/Plán', 'x', board), r = restored(await back(await pack(full.data)));
  assert.equal(full.name, 'Plán.inkmap.json'); assert.ok(r.kind === 'note' && r.path === 'Work/Plán' && r.md === 'x' && r.board.items.length === 1 && r.board.ocr === undefined);
  assert.equal(restored(bytes(200)).kind, 'file'); assert.equal(restored(new TextEncoder().encode('{"inkmap":1,"path":3}')).kind, 'text');
});
test('a full code, as it is printed, is read back by the scanner', async () => {
  const require = createRequire(import.meta.url);
  prepareZXingModule({ overrides: { wasmBinary: readFileSync(require.resolve('zxing-wasm/reader/zxing_reader.wasm')).buffer as ArrayBuffer } });
  const codes = await pack(bytes(2500)), px = 3;
  // Two codes side by side on one picture, as on a sheet.
  const qr = codes.slice(0, 2).map(c => encode(c, { ecc: 'H', border: 4 })), n = qr[0].size, w = n * px * 2, hgt = n * px, img = new Uint8ClampedArray(w * hgt * 4).fill(255);
  qr.forEach((q, k) => { for (let y = 0; y < hgt; y++) for (let x = 0; x < n * px; x++) if (q.data[Math.floor(y / px)][Math.floor(x / px)]) img.fill(0, (y * w + x + k * n * px) * 4, (y * w + x + k * n * px) * 4 + 3); });
  const found = await readBarcodes({ data: img, width: w, height: hgt, colorSpace: 'srgb' } as ImageData, { formats: ['QRCode'], tryHarder: true, maxNumberOfSymbols: 20 });
  assert.deepEqual(found.map(f => f.text).sort(), codes.slice(0, 2).sort());
});
const repo = path.resolve(import.meta.dirname, '../../repo2qr/qr_package/qr_package');
test('Repo2QR itself rebuilds a file from InkMap\'s codes', { skip: !existsSync(repo) && 'no Repo2QR checkout beside InkMap' }, async () => {
  const data = text(6000), codes = await pack(data);
  // Its decoder is loaded without the package's start file, which wants the QR drawing library.
  const py = `import sys, types, base64\np = types.ModuleType('qr_package'); p.__path__ = [sys.argv[1]]; sys.modules['qr_package'] = p\nfrom qr_package.qr_to_binary import reconstruct_binary_from_segments as r\nsys.stdout.write(base64.b64encode(r(sys.stdin.read().split())).decode())`;
  let out: string;
  try { out = execFileSync('python3', ['-B', '-c', py, repo], { input: [...codes].reverse().join('\n'), encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }); }
  catch (e) { if (/ModuleNotFoundError|ENOENT/.test(String((e as { stderr?: string }).stderr ?? e))) return; throw e; }
  assert.deepEqual(new Uint8Array(Buffer.from(out, 'base64')), data);
});

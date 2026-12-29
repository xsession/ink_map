// The settings of QR copies and of the visual editor, and what they do to a copy.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { encode } from 'uqr';
import { repoLook, repoZip } from '../server/qrrepo.ts';
import { plan, room } from '../src/disc.ts';
import { noteFile, pack, Pieces } from '../src/paper.ts';
import { readPrefs, writePrefs } from '../src/prefs.ts';
import { cleanQr, isOwn, MOST, partsOf, QR_DEFAULT, readQr, skipped, writeQr } from '../src/qrset.ts';
import type { Board } from '../src/types.ts';
import { cleanVisual, readVisual, VISUAL_DEFAULT, writeVisual } from '../src/visualset.ts';
import { unzip } from '../src/zipfile.ts';

const store = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), m }; };

test('settings from anywhere are made whole and kept within what one code holds', () => {
  assert.deepEqual(cleanQr(null), QR_DEFAULT); assert.deepEqual(cleanQr('x'), QR_DEFAULT);
  const c = cleanQr({ ecc: 'H', chunk: 99999, cols: 0, rows: 50, quiet: 1, labels: 'no', maxMb: -4, discEcc: 'X', note: { ink: false }, repo: { skip: ' a/ \n\n*.log\n' } });
  assert.deepEqual([c.chunk, c.cols, c.rows, c.quiet, c.labels, c.maxMb, c.discEcc], [MOST.H, 1, 8, 2, true, 1, 'M']);
  assert.deepEqual(c.note, { props: true, ink: false, things: true }); assert.equal(c.repo.skip, 'a/\n*.log');
  assert.equal(cleanQr({ ecc: 'L', chunk: 2900 }).chunk, 2900);
});
test('the most letters of every error correction really fit into one code', () => {
  for (const e of ['L', 'M', 'Q', 'H'] as const) {
    assert.doesNotThrow(() => encode(`R2QR|9999|9999|${'A'.repeat(MOST[e])}`, { ecc: e, border: 4 }), e);
    // A few letters more do not fit this error correction any more.
    assert.throws(() => encode(`R2QR|9999|9999|${'A'.repeat(MOST[e] + 40)}`, { ecc: e, border: 0, boostEcc: false }), e);
  }
});
test('settings are kept only when they differ from the usual, and travel in the settings file', () => {
  const s = store(); writeQr({ ...QR_DEFAULT, chunk: 500, ecc: 'M' }, s);
  assert.equal(readQr(s).chunk, 500); assert.equal(isOwn(readQr(s)), true); assert.equal(isOwn(QR_DEFAULT), false);
  writeVisual({ ...VISUAL_DEFAULT, em: '_', rows: 5 }, s); assert.deepEqual([readVisual(s).em, readVisual(s).rows], ['_', 5]);
  const file = writePrefs(s), other = store(), loaded = readPrefs(file, other); loaded.apply();
  assert.equal(readQr(other).chunk, 500); assert.equal(readVisual(other).em, '_'); assert.ok(loaded.changes.includes('QR copies'));
  writeQr(QR_DEFAULT, s); writeVisual(VISUAL_DEFAULT, s); assert.equal(s.m.size, 0);
  assert.deepEqual(cleanVisual({ bullet: '?', rows: 99, autoformat: false }), { ...VISUAL_DEFAULT, autoformat: false, rows: 20 });
});
test('a note goes into codes with only the parts that were chosen', () => {
  const board = { version: 1, paper: 'dots', items: [{ id: 'a', t: 'stroke', tool: 'pen', c: 'ink', w: 2, p: [0, 0, 1, 1] }, { id: 'b', t: 'card', x: 0, y: 0, w: 9, h: 9, text: 'card', c: 'yellow' }] } as unknown as Board, md = '---\nstatus: open\n---\n# Page\n';
  assert.deepEqual(partsOf(md, board, { props: true, ink: true, things: true }).board.items.length, 2);
  const noInk = partsOf(md, board, { props: false, ink: false, things: true });
  assert.equal(noInk.md, '# Page\n'); assert.deepEqual(noInk.board.items.map(i => i.t), ['card']);
  // With nothing of the canvas left the copy is plain Markdown, which any program reads.
  const plain = noteFile('Garden/Page', md, board, { props: true, ink: false, things: false });
  assert.equal(plain.name, 'Page.md'); assert.equal(new TextDecoder().decode(plain.data), md);
  assert.equal(noteFile('Garden/Page', md, board).name, 'Page.inkmap.json');
});
test('a file that is not packed still comes back from its codes', async () => {
  const data = new TextEncoder().encode('the same words again and again. '.repeat(200)), packed = await pack(data, 500), plainCodes = await pack(data, 500, false);
  assert.ok(plainCodes.length > packed.length * 3, `${plainCodes.length} against ${packed.length}`);
  const p = new Pieces(); for (const c of [...plainCodes].reverse()) p.add(c);
  assert.ok(p.done); assert.deepEqual(await p.file(), data);
});
test('more error correction on a disc makes the codes larger, so that fewer fit', async () => {
  const data = new TextEncoder().encode('InkMap on a disc. '.repeat(20)), m = (await plan(data, 'cd', 'medium'))!, hi = (await plan(data, 'cd', 'medium', 0, 'H'))!;
  assert.ok(hi.size > m.size && hi.slots.length < m.slots.length); assert.ok(room('cd', 'medium', 0, 'H') < room('cd', 'medium'));
  assert.deepEqual((await plan(data, 'cd', 'medium', 0, 'M'))!.codes, m.codes);
});
test('lines of what is left out name folders, endings, names and paths', () => {
  const skip = 'node_modules/\n*.log\nsecret.txt\ndocs/old\n/build/';
  for (const p of ['node_modules/a/b.js', 'src/node_modules/x.js', 'a.log', 'deep/er/b.log', 'secret.txt', 'x/secret.txt', 'docs/old', 'docs/old/a.md', 'build/out.js']) assert.equal(skipped(p, skip), true, p);
  for (const p of ['src/a.ts', 'logs/a.txt', 'docs/older.md', 'docs/new/a.md', 'node_modules.txt', 'src/build.ts']) assert.equal(skipped(p, skip), false, p);
});
test('a repository becomes one zip file with the files Git knows, less what is left out', async t => {
  try { execFileSync('git', ['--version'], { stdio: 'ignore' }); } catch { t.skip('git is not installed'); return; }
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'inkmap-repo-')), git = (...a: string[]) => execFileSync('git', ['-C', dir, '-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false', ...a], { stdio: 'ignore' });
  await fs.mkdir(path.join(dir, 'src')); await fs.mkdir(path.join(dir, 'node_modules'));
  await fs.writeFile(path.join(dir, 'README.md'), '# Árvíztűrő\n'); await fs.writeFile(path.join(dir, 'src', 'a.ts'), 'export const a = 1;\n'); await fs.writeFile(path.join(dir, 'debug.log'), 'noise'); await fs.writeFile(path.join(dir, 'node_modules', 'x.js'), 'x'); await fs.writeFile(path.join(dir, '.gitignore'), 'node_modules/\n'); await fs.writeFile(path.join(dir, 'untracked.txt'), 'new');
  git('init', '-q'); git('add', 'README.md', 'src', 'debug.log', '.gitignore'); git('commit', '-q', '-m', 'first');
  const tracked = await repoLook(dir, { tracked: true, history: false, skip: '*.log' });
  assert.deepEqual([tracked.git, tracked.files, tracked.name], [true, 3, path.basename(dir)]);
  const names = async (o: object) => (await unzip(await repoZip(dir, o, 1e8) as Uint8Array<ArrayBuffer>)).map(e => e.name).sort();
  assert.deepEqual(await names({ tracked: true, history: false, skip: '*.log' }), ['.gitignore', 'README.md', 'src/a.ts']);
  // Without Git's list all files are taken, but never the history file by file.
  assert.deepEqual(await names({ tracked: false, history: false, skip: 'node_modules/' }), ['.gitignore', 'README.md', 'debug.log', 'src/a.ts', 'untracked.txt']);
  const withHistory = await unzip(await repoZip(dir, { tracked: true, history: true, skip: '' }, 1e8) as Uint8Array<ArrayBuffer>), bundle = withHistory.find(e => e.name.endsWith('.bundle'))!;
  assert.ok(bundle); const b = path.join(dir, 'h.bundle'); await fs.writeFile(b, bundle.data);
  assert.match(execFileSync('git', ['bundle', 'verify', b], { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }) + 'ok', /ok/);
  assert.equal(new TextDecoder().decode(withHistory.find(e => e.name === 'README.md')!.data), '# Árvíztűrő\n');
  await assert.rejects(repoZip(dir, { tracked: true, history: false, skip: '' }, 10), /more than the largest file/);
  await assert.rejects(repoZip(dir, { tracked: true, history: false, skip: 'README.md\nsrc/\n*.log\n.gitignore' }, 1e8), /Nothing is left/);
  await assert.rejects(repoLook('relative', {}), /Choose the folder/); await assert.rejects(repoLook(path.join(dir, 'none'), {}), /no such folder/);
  await fs.rm(dir, { recursive: true });
});

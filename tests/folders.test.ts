// The folder for disc images and the files of a burn, and the look at the room before gigabytes are written.
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

const home = await fs.mkdtemp(path.join(os.tmpdir(), 'inkmap-folders-'));
process.env.XDG_DATA_HOME = home;
const { foldersState, free, loadFolders, need, setWork, workDir } = await import('../server/folders.ts');
const { DiscWriter } = await import('../server/disc.ts');

test('without a choice the files go into InkMap’s own folder, and a choice is kept', async () => {
  await loadFolders();
  assert.equal(workDir(), path.join(home, 'inkmap', 'burn')); assert.equal((await foldersState()).own, false);
  const mine = path.join(home, 'big disk', 'discs'), s = await setWork(mine);
  assert.deepEqual([s.work, s.own], [mine, true]); assert.ok(s.free > 0); assert.ok((await fs.stat(mine)).isDirectory(), 'the folder is made');
  await loadFolders(); assert.equal(workDir(), mine);
  await assert.rejects(setWork('discs'), /whole path/);
  assert.equal((await setWork('')).own, false); assert.equal(workDir(), path.join(home, 'inkmap', 'burn'));
});
test('the room of a disk is told also for a folder that is not there yet', async () => {
  const here = await free(home);
  assert.ok(here > 0); assert.equal(await free(path.join(home, 'not', 'there', 'yet')), here);
});
test('what would not fit is refused before anything is written', async () => {
  await need(home, 1000, 'A small file');
  await assert.rejects(need(home, 1e18, 'The image'), /The image needs 1000000000\.0 GB, and the disk of .* has [\d.]+ (GB|MB) free/);
  // A whole DVD image of 4.7 GB into a folder whose disk is said to be too small: a disc of 10 million GB stands in for that.
  const w = new DiscWriter();
  await assert.rejects(w.begin(Buffer.from('a note'), home, 'x', 'coarse', 5e15, 'dvd'), /needs .* GB, and the disk of/);
  assert.deepEqual((await fs.readdir(home)).filter(f => f.startsWith('x.')), []); assert.equal(w.state.state, 'idle');
});
test.after(() => fs.rm(home, { recursive: true, force: true }));

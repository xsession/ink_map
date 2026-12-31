// Who is named in a note, and what waits for one person.
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { changedFor, means, mentioning, mentionsIn } from '../src/people.ts';
import { Vault } from '../server/vault.ts';
import type { NoteInfo } from '../src/types.ts';

test('names after an @ are found, and dates, repeating tasks and addresses are not', () => {
  assert.deepEqual(mentionsIn('Ask @Anna and @Béla.Kovács, (@zoé) about it. - [ ] pay @2027-01-31 @every month, mail a@b.hu or x@Anna'), ['anna', 'bela.kovacs', 'zoe']);
  assert.deepEqual(mentionsIn('@Anna, @anna and @ANNA'), ['anna']); assert.deepEqual(mentionsIn('no one here @ all'), []);
  assert.ok(means('anna', 'Anna Kovács')); assert.ok(means('anna.kovacs', 'Anna Kovács')); assert.ok(means('annakovacs', 'Anna Kovács')); assert.ok(!means('kovacs', 'Anna Kovács')); assert.ok(!means('ann', 'Anna')); assert.ok(!means('anna', ''));
});
test('what waits for a person: where they are named, and watched notes that changed since they looked', () => {
  const n = (path: string, mtime: number, o: Partial<NoteInfo>): NoteInfo => ({ path, mtime, tags: [], links: [], strokes: 0, items: 0, sound: 0, excerpt: '', done: 0, tasks: 0, ...o });
  const notes = [n('A', 5000, { mentions: ['anna'], watchers: ['Béla'] }), n('B', 9000, { mentions: ['bela', 'anna.kovacs'], watchers: ['anna kovács'] }), n('C', 20000, { watchers: ['Anna Kovács'] }), n('D', 1, {})];
  assert.deepEqual(mentioning(notes, 'Anna Kovács').map(x => x.path), ['B', 'A']); assert.deepEqual(mentioning(notes, 'Zoé'), []);
  assert.deepEqual(changedFor(notes, 'Anna Kovács', { B: 9000, C: 1000 }).map(x => x.path), ['C']); assert.deepEqual(changedFor(notes, 'Anna Kovács', {}).map(x => x.path), ['C', 'B']);
});
test('the list of notes says who is named, who watches and how many comments are open, and comments are found by search', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'inkmap-people-')), v = new Vault(dir);
  const made = await v.create('Plan', 'Ask @Anna about the roof.\n');
  await v.save('Plan', made.rev, undefined, { ...made.board, watchers: ['Béla', '', 7 as unknown as string], comments: [{ id: 'a', who: 'Béla', at: 1, text: 'Seen by @Zoé, the gutter leaks' }, { id: 'b', who: 'Anna', at: 2, text: 'Fixed', done: true }] });
  const info = (await v.index()).notes.find(x => x.path === 'Plan')!;
  assert.deepEqual([info.mentions, info.watchers, info.comments], [['anna', 'zoe'], ['Béla'], 1]);
  assert.deepEqual((await v.search('gutter')).map(x => x.path), ['Plan']);
  await fs.rm(dir, { recursive: true });
});
test('what is written in a shape, on any page of the canvas, is found by search', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'inkmap-pages-')), v = new Vault(dir);
  const made = await v.create('Diagram', '');
  const shape = (id: string, text: string) => ({ id, t: 'shape' as const, kind: 'round' as const, x: 0, y: 0, w: 100, h: 50, c: 'ink', sw: 2, text });
  await v.save('Diagram', made.rev, undefined, { ...made.board, items: [shape('a', 'Zeppelin on the page that is shown')], cur: 'p1', pages: [{ id: 'p1', name: 'One', items: [] }, { id: 'p2', name: 'Two', items: [shape('b', 'Submarine on the other page, see [[Plan]] and @Anna')] }] });
  assert.deepEqual((await v.search('zeppelin')).map(x => x.path), ['Diagram']); assert.deepEqual((await v.search('submarine')).map(x => x.path), ['Diagram']);
  const info = (await v.index()).notes.find(x => x.path === 'Diagram')!; assert.equal(info.items, 2, 'the things of all pages are counted'); assert.deepEqual(info.mentions, ['anna']);
  // A note that is renamed is renamed in the links on every page.
  await v.create('Plan', 'x'); await v.save('Diagram', (await v.read('Diagram')).rev, undefined, { ...(await v.read('Diagram')).board, pages: [{ id: 'p1', name: 'One', items: [] }, { id: 'p2', name: 'Two', items: [{ id: 'c', t: 'card', x: 0, y: 0, w: 200, h: 40, text: 'See [[Plan]]', c: 'ink' }] }] });
  await v.rename('Plan', 'Roadmap');
  assert.equal(((await v.read('Diagram')).board.pages![1].items[0] as { text: string }).text, 'See [[Roadmap]]');
  await fs.rm(dir, { recursive: true });
});

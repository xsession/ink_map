import assert from 'node:assert/strict';
import { test } from 'node:test';
import { boardLinks, parseLinks, parseTags, resolveLink, rewriteBoard, rewriteLinks } from '../src/links.ts';
import type { Board } from '../src/types.ts';

test('links and tags skip code and images', () => {
  const md = 'See [[A]], [[Dir/B#part|bee]] ![[C]] ![[pic.png]] `[[no]] #no`\n```\n[[no]] #no\n```\n#Ötlet #a/b x#no #123\n# Heading';
  assert.deepEqual(parseLinks(md), ['A', 'Dir/B', 'C']);
  assert.deepEqual(parseTags(md), ['ötlet', 'a/b']);
});
test('resolve prefers exact path, then same folder, then shortest', () => {
  const all = ['x/y/Note', 'z/Note', 'Other'];
  assert.equal(resolveLink('note.md', all), 'z/Note');
  assert.equal(resolveLink('Note', all, 'x/y/Me'), 'x/y/Note');
  assert.equal(resolveLink('x/y/note', all), 'x/y/Note');
  assert.equal(resolveLink('ote', all), null);
});
test('rewriting keeps headings, aliases, embeds and code', () => {
  assert.equal(rewriteLinks('[[A#h|x]] ![[A]] `[[A]]` [[B]]', t => (t === 'A' ? 'N' : null)), '[[N#h|x]] ![[N]] `[[A]]` [[B]]');
});
test('board links cover ink, portals and cards', () => {
  const b: Board = { version: 1, paper: 'dots', items: [
    { id: '1', t: 'stroke', tool: 'pen', c: 'ink', w: 2, p: [0, 0, 1], link: 'Ink' }, { id: '2', t: 'note', x: 0, y: 0, w: 1, h: 1, note: 'Portal' },
    { id: '3', t: 'card', x: 0, y: 0, w: 1, h: 1, c: 'ink', text: '[[Card]]' }] };
  assert.deepEqual(boardLinks(b), ['Ink', 'Portal', 'Card']);
  assert.deepEqual(boardLinks(rewriteBoard(b, t => t + '2')), ['Ink2', 'Portal2', 'Card2']);
});

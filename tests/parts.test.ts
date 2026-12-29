import assert from 'node:assert/strict';
import { test } from 'node:test';
import { marked } from 'marked';
import { addPart, blockStarts, cutAt, joinPart, movePart, partsOf, partText, setPart, takePart, withoutMarks } from '../src/parts.ts';

const FRONT = '---\ntags: [a]\n---\n';
const md = `${FRONT}\n# Title\n\nfirst\n\n<!-- note:aaaa1 -->\n## Two\n\nsecond\n\n<!-- note:bbbb2 -->\nthird\n`;
const ids = (s: string) => partsOf(s).map(p => p.id ?? '-').join(' '), texts = (s: string) => partsOf(s).map(p => p.text);

test('a page without marks is one part, and its text is left alone', () => {
  for (const s of ['', 'one line', '# A\n\nb\n', FRONT + 'x\n', '\n\ntext\n\n']) { const p = partsOf(s); assert.equal(p.length, 1); assert.equal(p[0].id, undefined); assert.equal(withoutMarks(s), s); }
  assert.equal(partsOf(FRONT + '\nx\ny\n')[0].text, 'x\ny'); assert.equal(partsOf(FRONT + '\nx\ny\n')[0].from, 4);
});
test('marks divide the page, in the order of the file', () => {
  assert.deepEqual(texts(md), ['# Title\n\nfirst', '## Two\n\nsecond', 'third']); assert.equal(ids(md), '- aaaa1 bbbb2');
  const lines = md.split('\n'); for (const p of partsOf(md)) assert.equal(lines[p.from], p.text.split('\n')[0]);
  assert.equal(partText(md, 'bbbb2'), 'third'); assert.equal(partText(md), '# Title\n\nfirst'); assert.equal(partText(md, 'nope'), '');
  assert.equal(withoutMarks(md), `${FRONT}\n# Title\n\nfirst\n\n## Two\n\nsecond\n\nthird\n`);
});
test('a mark inside a code block, or one that repeats, is text', () => {
  const s = 'a\n\n```\n<!-- note:cccc3 -->\n```\n\n<!-- note:dddd4 -->\nb\n\n<!-- note:dddd4 -->\nc\n';
  assert.equal(ids(s), '- dddd4'); assert.equal(partText(s, 'dddd4'), 'b\n\n<!-- note:dddd4 -->\nc');
  assert.equal(ids('a\n~~~~\n```\n<!-- note:cccc3 -->\n~~~~\n<!-- note:eeee5 -->\nb'), '- eeee5');
});
test('a part is written, added, taken, joined and moved without touching the others', () => {
  const set = setPart(md, 'aaaa1', '\n \nnew text\n\n'); assert.deepEqual(texts(set), ['# Title\n\nfirst', 'new text', 'third']); assert.ok(set.startsWith(FRONT + '\n# Title'));
  assert.deepEqual(texts(setPart(md, undefined, 'top')), ['top', '## Two\n\nsecond', 'third']);
  assert.equal(ids(setPart(md, 'aaaa1', ' \n')), '- bbbb2', 'an emptied part goes'); assert.equal(ids(setPart(md, undefined, '')), '- aaaa1 bbbb2', 'the first one stays, empty');
  assert.equal(setPart(md, 'nope', 'x'), md);
  const add = addPart(md, 'cccc3', 'fourth'); assert.equal(ids(add), '- aaaa1 bbbb2 cccc3'); assert.ok(add.endsWith('<!-- note:cccc3 -->\nfourth\n'));
  assert.equal(ids(addPart(md, 'cccc3', 'x', 'aaaa1')), '- aaaa1 cccc3 bbbb2'); assert.equal(addPart(md, 'aaaa1', 'x'), md); assert.equal(addPart(md, 'cccc3', '  '), md);
  assert.equal(addPart('', 'cccc3', 'only'), '<!-- note:cccc3 -->\nonly\n');
  const took = takePart(md, 'aaaa1')!; assert.equal(took.text, '## Two\n\nsecond'); assert.equal(ids(took.md), '- bbbb2'); assert.equal(takePart(md, 'nope'), null);
  assert.deepEqual(texts(joinPart(md, 'bbbb2')), ['# Title\n\nfirst', '## Two\n\nsecond\n\nthird']); assert.equal(withoutMarks(joinPart(joinPart(md, 'bbbb2'), 'aaaa1')), withoutMarks(md));
  assert.equal(ids(movePart(md, 'bbbb2', -1)), '- bbbb2 aaaa1'); assert.equal(ids(movePart(md, 'aaaa1', 1)), '- bbbb2 aaaa1');
  assert.equal(movePart(md, 'aaaa1', -1), md, 'not before the first part'); assert.equal(movePart(md, 'bbbb2', 1), md);
  // Doing and undoing leaves the file as it was.
  assert.equal(movePart(movePart(md, 'bbbb2', -1), 'bbbb2', 1), md); assert.equal(setPart(md, 'aaaa1', '## Two\n\nsecond'), md);
});
test('a part is cut where a block begins', () => {
  const s = `${FRONT}# T\n\npara one\nstill one\n\n- a\n- b\n\n\`\`\`js\nx\n\ny\n\`\`\`\n\nlast\n`, body = partText(s), starts = blockStarts(body, x => marked.lexer(x));
  assert.deepEqual(starts.map(n => body.split('\n')[n]), ['# T', 'para one', '- a', '```js', 'last']);
  const from = partsOf(s)[0].from, cut = cutAt(s, from + starts[2], 'cccc3')!;
  assert.deepEqual(texts(cut), ['# T\n\npara one\nstill one', '- a\n- b\n\n```js\nx\n\ny\n```\n\nlast']); assert.equal(withoutMarks(cut), s);
  assert.equal(cutAt(s, from, 'cccc3'), null, 'nothing would be left before it'); assert.equal(cutAt(s, from + starts[3] + 2, 'cccc3'), null, 'inside the code');
  assert.equal(cutAt(s, 999, 'cccc3'), null); assert.equal(cutAt(cut, from + 2, 'cccc3'), null, 'the name is taken');
  const twice = cutAt(cut, partsOf(cut)[1].from + 3, 'dddd4')!; assert.equal(ids(twice), '- cccc3 dddd4'); assert.equal(partText(twice, 'cccc3'), '- a\n- b');
});

// Quick ideas: the task lines of the note Ideas, added, ticked and taken out without touching the rest of the note.
import assert from 'node:assert/strict';
import test from 'node:test';
import { addIdea, dropIdea, ideasOf, ideaText, tickIdea } from '../src/ideas.ts';

test('the first idea makes the note, later ones are added at its end', () => {
  const one = addIdea('', '  call   the\nprinter ');
  assert.equal(one, '# Ideas\n\n- [ ] call the printer\n');
  assert.equal(addIdea(one, 'second'), '# Ideas\n\n- [ ] call the printer\n- [ ] second\n');
  assert.equal(addIdea(one, '   '), one);
  assert.equal(ideaText('x'.repeat(400)).length, 300);
});

test('only task lines are ideas, and not those inside a code block', () => {
  const md = '# Ideas\n\nSome words.\n- [ ] first\n- plain item\n* [x] done one\n```\n- [ ] in code\n```\n  - [ ] indented\n';
  assert.deepEqual(ideasOf(md), [{ line: 3, text: 'first', done: false }, { line: 5, text: 'done one', done: true }, { line: 9, text: 'indented', done: false }]);
});

test('ticking and taking out change one line, and nothing when the note has changed under it', () => {
  const md = '# Ideas\n\n- [ ] first\n- [ ] second\n', [first, second] = ideasOf(md);
  assert.equal(tickIdea(md, second, true), '# Ideas\n\n- [ ] first\n- [x] second\n');
  assert.equal(tickIdea(tickIdea(md, second, true), { ...second, done: true }, false), md);
  assert.equal(dropIdea(md, first), '# Ideas\n\n- [ ] second\n');
  const moved = '# Ideas\n\n- [ ] new on top\n- [ ] first\n- [ ] second\n';
  assert.equal(dropIdea(moved, first), moved);   // line 2 now holds another idea: left alone
});

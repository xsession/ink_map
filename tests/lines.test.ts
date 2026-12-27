import assert from 'node:assert/strict';
import { test } from 'node:test';
import { groupLines } from '../src/lines.ts';
import { parseTasks, toggleTask } from '../src/links.ts';
import type { Stroke } from '../src/types.ts';

let n = 0;
const s = (x: number, y: number, w: number, h: number): Stroke => ({ id: String(n++), t: 'stroke', tool: 'pen', c: 'ink', w: 3, p: [x, y, 0.5, x + w, y + h, 0.5] });
test('writing is grouped into lines, with accents joining their own line', () => {
  const one = [s(0, 0, 20, 30), s(30, 5, 20, 25), s(60, -5, 20, 45)], two = [s(0, 80, 20, 30), s(35, 85, 20, 25)], accent = s(40, 72, 5, 3), far = s(600, 0, 20, 30);
  const g = groupLines([...two, far, accent, ...one]);
  assert.deepEqual(g.map(l => l.strokes.length).sort(), [1, 3, 3]);
  assert.ok(g.find(l => l.strokes.includes(two[0]))!.strokes.includes(accent));
  const moved = groupLines(one.map(x => ({ ...x, p: x.p.map((v, i) => (i % 3 === 0 ? v + 50 : v)) })));
  assert.equal(moved[0].k, groupLines(one)[0].k); assert.notEqual(groupLines(one.slice(1))[0].k, moved[0].k);
});
test('tasks are numbered, dated and toggled in order, outside code', () => {
  const md = '- [ ] a @2027-01-31\n```\n- [ ] no\n```\n> 1. [x] b [[L]]\n- [ ]\n\n- [ ] c';
  assert.deepEqual(parseTasks(md, 'P').map(t => [t.n, t.text, t.done, t.due]), [[0, 'a', false, '2027-01-31'], [1, 'b [[L]]', true, undefined], [2, 'c', false, undefined]]);
  assert.equal(toggleTask(md, 1), md.replace('[x]', '[ ]')); assert.equal(toggleTask(md, 2), md.replace(/\[ \] c/, '[x] c'));
});

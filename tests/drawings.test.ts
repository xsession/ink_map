import assert from 'node:assert/strict';
import { test } from 'node:test';
import { blocksIn, swapBlock } from '../src/base.ts';
import { parseLinks, rewriteLinks } from '../src/links.ts';
import { check, fromChsm, parseMachine, readHandler, route, shift, stateOf, toC, toChsm, Trial, writeMachine, type Machine } from '../src/machine.ts';
import { layMap, neighbour, parseMap, wrapText, writeMap } from '../src/mindmap.ts';

const MAP = '- Trip {blue}\n  - Pack {red}\n    - [[Lists/Boots|Boots]]\n    - Tent {shut green}\n      - Pegs\n  - Route {left orange}';
test('a mind map keeps its text, sides, folds and colours', () => {
  const m = parseMap(MAP); assert.equal(writeMap(m), MAP);
  assert.deepEqual([m.kids[0].kids[1].shut, m.kids[1].left, m.kids[1].color], [true, true, 'orange']);
  assert.equal(writeMap(parseMap('# Plan\n## One\n- a\n- b\n## Two')), '- Plan\n  - One\n    - a\n    - b\n  - Two');
  assert.equal(writeMap(parseMap('A\n\tB\n\t\tC\nD')), '- A\n  - B\n    - C\n  - D'); assert.equal(writeMap(parseMap('')), '-'); assert.equal(writeMap(parseMap('-')), '-');
});
test('topics never overlap, and the arrow keys follow what is seen', () => {
  const m = parseMap(MAP), at = layMap(m, { size: () => 12, padX: 8, padY: 4, gapX: 30, gapY: 6, maxW: 200 }, t => t.length * 7), l = [...at.values()];
  assert.equal(l.length, 5, 'what is folded away is not laid out');
  for (const a of l) for (const b of l) if (a !== b) assert.ok(Math.abs(a.x - b.x) >= (a.w + b.w) / 2 || Math.abs(a.y - b.y) >= (a.h + b.h) / 2);
  assert.equal(neighbour(at, m, 'ArrowLeft')?.text, 'Route'); assert.equal(neighbour(at, m.kids[1], 'ArrowRight'), m); assert.equal(neighbour(at, m.kids[0].kids[0], 'ArrowDown')?.text, 'Tent');
  assert.deepEqual(wrapText('aa bbbbbbbb c', 4, t => t.length), ['aa', 'bbbb', 'bbbb', 'c']);
});
test('links in a mind map count and follow a renamed note, other code stays as it is', () => {
  const md = 'See [[One]]\n\n```mindmap\n- A [[Two]]\n  - `x`\n```\n\n```js\n[[Three]]\n```\n[[Four]]';
  assert.deepEqual(parseLinks(md), ['One', 'Two', 'Four']); assert.equal(rewriteLinks(md, t => (t === 'Two' || t === 'Three' ? 'New' : null)), md.replace('Two', 'New'));
  assert.deepEqual(blocksIn(md, 'mindmap'), ['- A [[Two]]\n  - `x`']); assert.ok(swapBlock(md, 'mindmap', 0, '- A [[Two]]\n  - `x`', '- B')?.includes('```mindmap\n- B\n```\n\n```js'));
});

const DOOR = `machine door
[*] / reset() -> closed
state closed
  entry / lock()
  exit / unlock()
  PUSH [is_open(NOW->hour)] -> open
state open
  exit / bell()
  PULL / count(); log() -> closed
  [*] -> wide
  state wide
    entry / light()
    TICK / wait()
    TICK [is_late()] -> narrow
  state narrow
    init / slow()`;
test('a state machine written by hand gets places and keeps its meaning', () => {
  const m = parseMachine(DOOR), text = writeMachine(m); assert.equal(writeMachine(parseMachine(text)), text); assert.deepEqual(check(m), []);
  assert.ok(m.states.every(s => s.box[2] > 0)); const [open, wide] = ['open', 'wide'].map(n => m.states.find(s => s.name === n)!);
  assert.ok(wide.box[0] > open.box[0] && wide.box[0] + wide.box[2] <= open.box[0] + open.box[2] && wide.box[1] + wide.box[3] <= open.box[1] + open.box[3]);
  for (const a of m.arrows) route(m, a).forEach((p, i, l) => assert.ok(!i || p[0] === l[i - 1][0] || p[1] === l[i - 1][1], 'arrows run level or upright'));
  const t = new Trial(m), name = () => stateOf(m, t.now)!.name; assert.deepEqual([name(), t.log[0].actions], ['closed', ['reset()', 'lock()']]);
  assert.deepEqual([t.send('PUSH').actions, name()], [[], 'closed']); t.yes.add('is_open(NOW->hour)');
  assert.deepEqual([t.send('PUSH').actions, name()], [['unlock()', 'light()'], 'wide']); t.yes.add('is_late()');
  assert.deepEqual([t.send('TICK').actions, name()], [['wait()', 'slow()'], 'narrow']); assert.deepEqual([t.send('PULL').actions, name()], [['count()', 'log()', 'bell()', 'lock()'], 'closed']);
});
test('moving a state takes what is inside with it and keeps arrows right-angled', () => {
  const m = parseMachine(writeMachine(parseMachine(DOOR))), id = m.states.find(s => s.name === 'open')!.id, was = m.states.map(s => s.box[0]);
  shift(m, [id], 7, 9); assert.deepEqual(m.states.map((s, i) => s.box[0] - was[i]), [0, 7, 7, 7]);
  for (const a of m.arrows) route(m, a).forEach((p, i, l) => assert.ok(!i || p[0] === l[i - 1][0] || p[1] === l[i - 1][1]));
});
test('mistakes in a state machine are explained', () => {
  const say = (s: string) => check(parseMachine(s)).map(p => p.text).join(' ');
  assert.throws(() => parseMachine('state a\n  X -> b'), /Line 2: there is no state called “b”/); assert.throws(() => parseMachine('state a\nstate a'), /two states called “a”/); assert.throws(() => parseMachine('X / f()'), /belongs to no state/);
  assert.match(say('state a'), /There is no start/); assert.match(say('[*] -> a\nstate a\n  X [f( -> a'), /cannot be read: the bracket \[ is not closed/); assert.match(say('[*] -> a\nstate a\nstate b'), /Nothing leads to b/);
  assert.match(say('[*] -> a\nstate a\n  state b'), /a has states inside but no start/); assert.match(say('[*] -> a\nstate a\n  X -> b\n  X -> c\nstate b\nstate c'), /two arrows for X/);
  assert.deepEqual(readHandler('GO [ok()] / { a(1, 2); b }'), { event: 'GO', guard: 'ok()', actions: ['a(1, 2)', 'b'] });
});
test('C code and files of the CHSM editor', () => {
  const m = parseMachine(DOOR), c = toC(m); assert.deepEqual(c.map(f => f.name), ['door.c', 'door_functions.h', 'door.h', 'door_functions.c']);
  assert.match(c[0].text, /case PULL:\n {12}count\(self, e_pst\);\n {12}log\(self, e_pst\);\n {12}bell\(self, e_pst\);\n {12}lock\(self, e_pst\);\n {12}return chsm_transition\(self, closed\);/); assert.match(c[0].text, /if \(is_open\(self, e_pst, NOW->hour\)\)/);
  const back = (x: Machine) => { const y = fromChsm(`<pre id='chsm-json-data'>\n${JSON.stringify(toChsm(x))}\n</pre>`); y.name = x.name; return y; }, once = back(m);
  assert.equal(writeMachine(back(once)), writeMachine(once)); assert.deepEqual(once.states.map(s => [s.name, s.lines]), m.states.map(s => [s.name, s.lines])); assert.throws(() => fromChsm('<p>hello'), /not a drawing of the CHSM editor/);
});

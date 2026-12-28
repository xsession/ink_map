import assert from 'node:assert/strict';
import { test } from 'node:test';
import { howOf, Tabs } from '../src/tabs.ts';
import { addStep, stepsOf, toggleTask } from '../src/links.ts';
import { clock, offered, span } from '../src/now.ts';
const names = (t: Tabs) => t.list.map(x => x.path + (x.pin ? '*' : '')).join(' ');
const click = (o: object) => howOf({ ctrlKey: false, metaKey: false, shiftKey: false, button: 0, ...o });

test('a plain click reuses the tab, a new one is asked for', () => {
  const t = new Tabs(0);
  t.open('a'); t.open('b'); assert.equal(names(t), 'b');
  t.open('c', true); t.open('b'); t.open('d', true); assert.equal(names(t), 'b d c'); assert.equal(t.at, 'd');
  t.open('c'); assert.equal(names(t), 'b d c'); assert.equal(t.at, 'c');
  assert.deepEqual([click({}), click({ ctrlKey: true }), click({ metaKey: true }), click({ button: 1 }), click({ shiftKey: true })], ['here', 'tab', 'tab', 'tab', 'beside']);
});
test('a pinned tab keeps its note', () => {
  const t = new Tabs(0); t.open('a'); t.pin('a'); t.open('b'); assert.equal(names(t), 'a* b');
  t.open('c', true); t.pin('c'); assert.equal(names(t), 'a* c* b'); t.pin('a'); assert.equal(names(t), 'c* a b');
});
test('over the limit, the longest unused tab is put away and can come back', () => {
  const t = new Tabs(2); t.open('a'); t.open('b', true); t.open('a');
  assert.deepEqual(t.open('c', true), ['b']); assert.equal(names(t), 'a c'); assert.deepEqual(t.away, ['b']);
  assert.deepEqual(t.open('b', true), ['a']); assert.deepEqual(t.away, ['a']);
  t.pin('b'); assert.deepEqual(t.open('a', true), []); assert.equal(t.list.length, 3);
});
test('closing goes back to the note used last and keeps the note at hand', () => {
  const t = new Tabs(0); for (const p of ['a', 'b', 'c']) t.open(p, true);
  t.open('a'); t.open('b'); assert.equal(t.close('b'), 'a'); assert.equal(t.close('a'), 'c'); assert.equal(t.close('c'), null); assert.deepEqual(t.away, ['c', 'a', 'b']);
  for (const p of ['a', 'b', 'c']) t.open(p, true); t.pin('a'); assert.deepEqual(t.others(), ['b']); assert.equal(names(t), 'a* c');
  assert.equal(t.close('c', false), 'a'); assert.ok(!t.away.includes('c'));
});
test('tabs follow renamed notes, forget deleted ones and survive a restart', () => {
  const t = new Tabs(0); t.open('x/a'); t.open('x/a/sub', true); t.open('b', true); t.close('b'); t.renamed('x/a', 'y/a');
  assert.equal(names(t), 'y/a y/a/sub'); assert.equal(t.at, 'y/a/sub');
  const u = new Tabs(0); u.load(t.save()); assert.equal(u.save(), t.save()); assert.equal(u.step(1), 'y/a'); assert.equal(u.step(-1), 'y/a');
  u.prune(p => p === 'y/a'); assert.equal(names(u), 'y/a'); assert.equal(u.at, ''); assert.deepEqual(u.away, []);
  for (const bad of [null, 'x', '{"list":3}', '{"list":[{"path":5},null],"away":[1]}']) { u.load(bad); assert.equal(u.list.length, 0); }
});

test('steps are the tasks indented below a task', () => {
  const md = '- [ ] Move\n  - [x] Boxes\n    - [ ] Tape\n    more about it\n  - [ ] Van\n- [ ] Other\n\nText\n\n  - [ ] Not a step\n';
  assert.deepEqual(stepsOf(md, 0), [{ n: 1, text: 'Boxes', done: true }, { n: 3, text: 'Van', done: false }]); assert.deepEqual(stepsOf(md, 4), []); assert.deepEqual(stepsOf(md, 9), []);
  const next = addStep(md, 0, ' Call  Ann '); assert.ok(next.includes('  - [ ] Van\n  - [ ] Call Ann\n- [ ] Other')); assert.equal(stepsOf(next, 0).length, 3);
  for (const lead of ['- ', '1. ', '> - ', '\t- ']) { const one = addStep(`${lead}[ ] A\n${lead}[ ] B`, 0, 'S'); assert.deepEqual(stepsOf(one, 0).map(s => s.text), ['S'], lead); assert.equal(stepsOf(addStep(one, 0, 'T'), 0).length, 2, lead); assert.ok(toggleTask(one, 1).includes('[x] S'), lead); }
  assert.equal(addStep('none', 0, 'S'), 'none');
});
test('the clock counts up, or down to a time that was set', () => {
  assert.deepEqual([0, 59_999, 60_000, 3_600_000, 5_520_000].map(span), ['0 min', '0 min', '1 min', '1 h', '1 h 32 min']);
  const n = { path: 'a', text: 'b', since: 0 };
  assert.equal(clock(n, 120_000), '2 min'); assert.equal(clock({ ...n, until: 600_000 }, 0), '10 min left'); assert.equal(clock({ ...n, until: 600_000 }, 599_000), '1 min left'); assert.equal(clock({ ...n, until: 600_000 }, 600_000), 'Time is up');
  const t = (path: string, due?: string, done = false) => ({ path, n: 0, text: path, done, ...(due && { due }) });
  assert.deepEqual(offered([t('a'), t('b', '2027-01-02'), t('c', '2027-01-01'), t('d', '2026-01-01', true), t('Templates/x')]).map(x => x.path), ['c', 'b', 'a']);
});

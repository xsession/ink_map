import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { defaults, editBase, evaluate, parseBase, parseExpr, runBase, show, swapBlock, type World } from '../src/base.ts';
import { nextDue, parseTasks, resolveNote, toggleTask } from '../src/links.ts';
import { kindOf, parseAs, propsOf, readProps, setProp } from '../src/props.ts';
import { parseQuery } from '../src/query.ts';
import { dueNow } from '../src/remind.ts';
import type { NoteInfo, PropValue, Task } from '../src/types.ts';
import { Vault } from '../server/vault.ts';

const PAGE = `---
# my own remark
status: "in progress" # keep me
tags:
- a
- b
nested: {x: [1, {y: 2}]}
due: 2027-01-31
note: |
  two
  lines
done: false
---
# Title
status: not a property
`;
test('properties are read in order with their types', () => {
  assert.deepEqual(readProps(PAGE).list.map(p => [p.key, p.value, !!p.deep]), [['status', 'in progress', false], ['tags', ['a', 'b'], false], ['nested', '{"x":[1,{"y":2}]}', true], ['due', '2027-01-31', false], ['note', 'two\nlines\n', false], ['done', false, false]]);
  assert.deepEqual(readProps('no block').list, []); assert.deepEqual(readProps('---\n---\nx').list, []);
  assert.ok(readProps('---\na: [1\n---\nx').bad); assert.ok(readProps('---\na: 1\na: 2\n---\n').bad); assert.ok(readProps('---\njust text\n---\n').bad);
  assert.deepEqual(propsOf('---\nx: yes\ny: 007\nz: 1.5\n---\n'), { x: 'yes', y: 7, z: 1.5 });
});
test('changing one property leaves the rest of the file letter for letter', () => {
  const swap = (a: string, b: string) => PAGE.replace(a, () => b);
  assert.equal(setProp(PAGE, 'status', 'done'), swap('"in progress"', 'done'));
  assert.equal(setProp(PAGE, 'status', 'in progress'), PAGE);
  assert.equal(setProp(PAGE, 'tags', ['x', 'y z', '1, 2']), swap('tags:\n- a\n- b', 'tags: [x, y z, "1, 2"]'));
  assert.equal(setProp(PAGE, 'note', 'one'), swap('note: |\n  two\n  lines', 'note: one'));
  assert.equal(setProp(PAGE, 'done', true), swap('done: false', 'done: true'));
  assert.equal(setProp(PAGE, 'due', undefined), swap('due: 2027-01-31\n', ''));
  assert.equal(setProp(PAGE, 'note', undefined), swap('note: |\n  two\n  lines\n', ''));
  assert.equal(setProp(PAGE, 'due', '2027-01-31', 'deadline'), swap('due:', 'deadline:'));
  assert.equal(setProp(PAGE, 'due', null), swap('due: 2027-01-31', 'due:'));
  assert.equal(setProp(PAGE, 'rating', 4), swap('done: false\n', 'done: false\nrating: 4\n'));
  assert.equal(setProp('---\na:\nb: 1\n---\n', 'a', 'x: y'), '---\na: "x: y"\nb: 1\n---\n');
  assert.throws(() => setProp(PAGE, 'due', 1, 'done'), /already/); assert.throws(() => setProp('---\na: [\n---\n', 'b', 1), /cannot be read/);
});
test('a property block appears with the first property and goes with the last', () => {
  assert.equal(setProp('Text\n', 'a', 'b'), '---\na: b\n---\nText\n'); assert.equal(setProp('---\na: b\n---\nText\n', 'a', undefined), 'Text\n');
  assert.equal(setProp('---\r\na: b\r\n---\r\nText\r\n', 'c', 2), '---\r\na: b\r\nc: 2\r\n---\r\nText\r\n');
  assert.equal(setProp('---\r\na: b\r\nc: 2\r\n---\r\n', 'a', 'z'), '---\r\na: z\r\nc: 2\r\n---\r\n');
  for (const v of ['true', '12', 'null', '- x', '#a', '[[Note]]', 'a: b', ' lead', "it's", '"q"', 'two\nlines', '2027-01-31', '', 'ő=ű', '@home', '*x', '%'] as PropValue[]) assert.deepEqual(propsOf(setProp('T', 'k', v)), { k: v === '' ? null : v }, String(v));
  for (const v of [['a', 'b, c'], [], [1, true, 'x']] as PropValue[]) assert.deepEqual(propsOf(setProp('T', 'k', v)), { k: v });
});
test('kinds follow the choice, the value, then other notes', () => {
  assert.equal(kindOf('a', '2027-01-31', {}), 'date'); assert.equal(kindOf('a', null, {}, [{ props: { a: 3 } }]), 'number'); assert.equal(kindOf('a', null, { a: 'date' }), 'date');
  assert.equal(kindOf('a', 'soon', { a: 'date' }), 'text'); assert.equal(kindOf('constructor', null, {}), 'text');
  assert.equal(parseAs('number', '1,5'), 1.5); assert.throws(() => parseAs('number', 'x')); assert.deepEqual(parseAs('list', 'a, b,'), ['a', 'b']);
});

const note = (p: string, props: Record<string, PropValue> = {}, more: Partial<NoteInfo> = {}): NoteInfo => ({ path: p, mtime: +new Date(2026, 11, 20), tags: [], links: [], strokes: 0, items: 0, sound: 0, excerpt: '', done: 0, tasks: 0, props, ...more });
const NOTES = [note('Work/A', { status: 'open', due: '2027-01-05', price: 10, who: ['Anna', 'Béla'] }, { tags: ['work/roof'], links: ['B'] }), note('Work/B', { status: 'done', price: 3 }), note('Work/Sub/C', { status: 'open', due: '2026-12-30' }, { links: ['Alpha'] }), note('D', {}, { aliases: ['Alpha'] }), note('Templates/T', { status: 'open' })];
const world: World = { notes: NOTES, now: new Date(2026, 11, 28, 10), formulas: { twice: 'price * 2', loop: 'formula.loop' }, links: new Map() };
const ev = (s: string, n = NOTES[0]) => show(evaluate(parseExpr(s), n, world));
test('expressions behave like those of a base', () => {
  for (const [s, want] of [['1 + 2 * 3', '7'], ['(1 + 2) * 3', '9'], ['status == "open" && price > 5', 'true'], ['!status.isEmpty()', 'true'], ['note.price - 1', '9'], ['note["price"]', '10'], ['who.contains("Anna")', 'true'], ['who.containsAny("X", "Béla")', 'true'], ['file.name + "!"', 'A!'],
    ['file.hasTag("work")', 'true'], ['file.hasTag("wor")', 'false'], ['file.inFolder("Work")', 'true'], ['file.inFolder("Wor")', 'false'], ['file.hasLink("B")', 'true'], ['due < today() + "10d"', 'true'], ['due < now()', 'false'], ['(date(due) - today()).days', '8'], ['formula.twice', '20'], ['if(price > 5, "dear", "cheap")', 'dear'],
    ['missing > 3', 'false'], ['missing == null', 'true'], ['(price / 3).toFixed(2)', '3.33'], ['constructor', ''], ['date("2027-01-31") + "1M"', '2027-03-03']] as const) assert.equal(ev(s), want, s);
  assert.equal(ev('file.hasLink("D")', NOTES[2]), 'true');
  for (const s of ['1 +', 'a b', 'foo(1)', 'price.constructor("x")', 'file.size', 'formula.loop', 'a = 1', '(1', '"x']) assert.throws(() => ev(s), Error, s);
});
const CODE = `# a remark
filters:
  and:
    - file.inFolder("Work")
    - not:
        - status == "done"
views:
  - type: table
    name: Open
    order: [file.name, note.due]
    sort:
      - property: note.due
        direction: DESC
  - type: kanban
    name: Board
    groupBy: {property: status, direction: ASC}
    groupOrder: [open, waiting]
    columnSize: 300`;
test('a base filters, sorts and groups; templates stay out', () => {
  const b = parseBase(CODE), t = runBase(b, b.views[0], NOTES);
  assert.deepEqual(b.views[0].order, ['file.name', 'due']); assert.deepEqual(t.rows.map(n => n.path), ['Work/A', 'Work/Sub/C']);
  const all = { ...b, filters: 'file.inFolder("Work")' }, k = runBase(all, b.views[1], NOTES);
  assert.deepEqual(k.groups.map(g => [g.key, g.rows.length]), [['open', 2], ['waiting', 0], ['done', 1]]);
  assert.deepEqual(runBase(all, { ...b.views[0], sort: [{ property: 'due', direction: 'ASC' }] }, NOTES).rows.map(n => n.path), ['Work/Sub/C', 'Work/A', 'Work/B']);
  assert.equal(runBase(all, { ...b.views[0], limit: 1 }, NOTES).total, 3);
  assert.deepEqual(defaults(parseBase('filters:\n  and:\n    - file.inFolder("Work")\n    - status == "open" && file.hasTag("x")\n    - or: [a == 1, b == 2]'), b.views[0]), { folder: 'Work', props: { status: 'open' }, tags: ['x'] });
  assert.throws(() => parseBase('filters: {xor: [a]}'), /xor/); assert.throws(() => runBase({ ...b, filters: 'file.size > 1' }, b.views[0], NOTES), /file\.size/);
  assert.equal(parseBase('').views.length, 1); assert.throws(() => parseBase('just text'));
});
test('changing a base keeps remarks and unknown settings', () => {
  const next = editBase(CODE, d => d.setIn(['views', 1, 'name'], 'Kanban'));
  assert.match(next, /# a remark/); assert.match(next, /columnSize: 300/); assert.match(next, /name: Kanban/); assert.deepEqual(parseBase(next).filters, parseBase(CODE).filters);
  const md = 'x\n````md\n```base\nno\n```\n````\n```base\nviews: 1\n```\n- ```base\n  a\n  ```\n~~~base\nz\n~~~\n';
  assert.equal(swapBlock(md, 'base', 0, 'views: 1', 'new\ntwo'), md.replace('views: 1', 'new\ntwo')); assert.equal(swapBlock(md, 'base', 2, 'z', 'q'), md.replace('\nz\n', '\nq\n'));
  assert.equal(swapBlock(md, 'base', 1, 'a', 'q'), null); assert.equal(swapBlock(md, 'base', 0, 'other', 'q'), null);
});

test('due times and repeating tasks', () => {
  const [a, b, c, d] = parseTasks('- [ ] pay @2027-01-31 14:30 @every month\n- [ ] water 🔁 every 2 weeks 📅 2026-12-01\n- [x] mail me@every.day @every week\n- [ ] range @2026-12-01-05');
  assert.deepEqual([a.text, a.due, a.time, a.repeat], ['pay', '2027-01-31', '14:30', 'every month']); assert.deepEqual([b.text, b.due, b.repeat], ['water', '2026-12-01', 'every 2 weeks']);
  assert.equal(c.repeat, undefined); assert.equal(d.due, undefined);
  for (const [r, due, today, want] of [['every month', '2027-01-31', '2027-01-31', '2027-02-28'], ['every week', '2026-12-01', '2026-12-28', '2026-12-29'], ['every day', '2026-12-28', '2026-12-28', '2026-12-29'], ['every 2 weeks', '2026-12-20', '2026-12-01', '2027-01-03'], ['every weekday', '2027-01-01', '2027-01-01', '2027-01-04'], ['every monday', '2026-12-28', '2026-12-28', '2027-01-04'], ['every year', '2028-02-29', '2028-02-29', '2029-02-28'], ['every week when done', '2026-12-01', '2026-12-28', '2027-01-04'], ['every days', '2026-12-01', '2026-12-01', '2026-12-02']]) assert.equal(nextDue(r, due, today), want, `${r} ${due}`);
  assert.equal(toggleTask('a\n  - [ ] pay @2027-01-31 14:30 @every month\n- [ ] b', 0, '2027-01-31'), 'a\n  - [ ] pay @2027-02-28 14:30 @every month\n  - [x] pay @2027-01-31 14:30 @every month\n- [ ] b');
  assert.equal(toggleTask('- [ ] a @every week', 0), '- [x] a @every week'); assert.equal(toggleTask('- [x] a @2027-01-31 @every week', 0), '- [ ] a @2027-01-31 @every week');
});
test('aliases are found after real names', () => {
  assert.equal(resolveNote('alpha', NOTES), 'D'); assert.equal(resolveNote('B', [...NOTES, note('E', {}, { aliases: ['B'] })]), 'Work/B'); assert.equal(resolveNote('nobody', NOTES), null);
});

test('search understands filters', async t => {
  const d = await fs.mkdtemp(path.join(tmpdir(), 'inkmap-test-')); t.after(() => fs.rm(d, { recursive: true, force: true }));
  const v = new Vault(d), iso = (n: number) => { const x = new Date(); x.setDate(x.getDate() + n); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
  await v.create('Work/Roof', `---\nstatus: open\nrating: 4\naliases: [Tető]\n---\nnew tiles for the roof #house/top\n- [ ] call @${iso(3)}`);
  await v.create('Work/Old/Wall', `---\nstatus: done\nrating: 2\nempty:\n---\nroof and wall, tiles new\n- [ ] late @${iso(-2)}`); await v.create('Plan', 'http://roof.example ![](assets/x.png)');
  const f = async (q: string) => (await v.search(q)).map(h => h.path).sort().join(' ');
  for (const [q, want] of [['roof', 'Plan Work/Old/Wall Work/Roof'], ['"new tiles"', 'Work/Roof'], ['roof -wall', 'Plan Work/Roof'], ['wall OR plan', 'Plan Work/Old/Wall'], ['#house', 'Work/Roof'], ['tag:house/top', 'Work/Roof'], ['-#house', 'Plan Work/Old/Wall'], ['in:work', 'Work/Old/Wall Work/Roof'], ['in:"old" roof', 'Work/Old/Wall'],
    ['has:picture', 'Plan'], ['task:open', 'Work/Old/Wall Work/Roof'], ['task:call', 'Work/Roof'], ['due:7d', 'Work/Roof'], ['due:overdue', 'Work/Old/Wall'], ['changed:today', 'Plan Work/Old/Wall Work/Roof'], ['changed:<2020-01-01', ''], ['[status:open]', 'Work/Roof'], ['[rating:>3]', 'Work/Roof'], ['[rating:2]', 'Work/Old/Wall'], ['[empty]', 'Work/Old/Wall'], ['[empty:empty]', 'Work/Old/Wall'], ['-[status]', 'Plan'],
    ['teto', 'Work/Roof'], ['http://roof', 'Plan'], ['name:wall', 'Work/Old/Wall'], ['', ''], ['OR', ''], ['tag:', '']]) assert.equal(await f(q), want, q);
  assert.deepEqual(parseQuery('a OR OR b').length, 2);
  await v.saveShelf({ searches: [{ name: 'x', q: 'in:work' }, { name: 'bad' } as never], kinds: { due: 'date', x: 'evil' as never } });
  const s = await v.shelf(); assert.deepEqual(s.searches, [{ name: 'x', q: 'in:work' }]); assert.deepEqual(s.kinds, { due: 'date' });
});

test('a reminder comes once, at its time or in the morning', () => {
  const now = new Date(2026, 11, 28, 10).getTime(), t = (text: string, due?: string, time?: string, more = {}) => ({ path: 'A', n: 0, text, done: false, due, time, ...more });
  const all = [t('early', '2026-12-28', '09:59'), t('late', '2026-12-28', '10:01'), t('today', '2026-12-28'), t('old', '2026-12-26'), t('done', '2026-12-28', '09:00', { done: true }), t('none'), t('model', '2026-12-28', undefined, { path: 'Templates/A' })] as Task[];
  const due = dueNow(all, now, new Set()); assert.deepEqual(due.map(d => d.task.text), ['early', 'today']);
  assert.ok(!due[0].id.includes('early')); assert.equal(dueNow(all, now, new Set(due.map(d => d.id))).length, 0);
  assert.equal(dueNow([t('early', '2026-12-29', '09:00')] as Task[], new Date(2026, 11, 29, 9).getTime(), new Set(due.map(d => d.id))).length, 1);
});

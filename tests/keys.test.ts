import assert from 'node:assert/strict';
import { test } from 'node:test';
import { combo, Keys } from '../src/keys.ts';
import { formatTable, tablesIn } from '../src/markdown.ts';

const press = (key: string, mods = '') => ({ key, ctrlKey: mods.includes('c'), metaKey: mods.includes('m'), altKey: mods.includes('a'), shiftKey: mods.includes('s') });
const box = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); } }; };

test('key presses are named the same way on every keyboard', () => {
  assert.equal(combo(press('F', 'cs')), 'Ctrl+Shift+F'); assert.equal(combo(press('k', 'm')), 'Ctrl+K'); assert.equal(combo(press('?', 's')), '?'); assert.equal(combo(press('ű')), 'Ű'); assert.equal(combo(press('Shift', 's')), '');
  assert.equal(combo({ ...press('@', 'ca'), getModifierState: k => k === 'AltGraph' }), '@');
});
test('shortcuts can be changed, freed and reset, and clashes are refused', () => {
  const s = box(), k = new Keys(s);
  assert.equal(k.action(press('p')), 'pen'); assert.equal(k.action(press('P', 's')), 'pen'); assert.equal(k.action(press('p', 'c')), null);
  assert.match(k.set('pen', 'V')!, /already used/); assert.match(k.set('pen', '1')!, /fixed/); assert.match(k.set('map', 'Ctrl+T')!, /browser/); assert.match(k.set('map', 'M')!, /Ctrl or Alt/);
  assert.equal(k.set('pen', 'B'), null); assert.equal(k.action(press('p')), null); assert.equal(new Keys(s).action(press('b')), 'pen');
  assert.equal(k.set('eraser', 'P'), null); assert.equal(k.set('shape', ''), null); assert.equal(k.action(press('s')), null); assert.equal(k.hint('shape'), '');
  k.reset(); assert.equal(k.action(press('e')), 'eraser'); assert.equal(new Keys({ ...s, getItem: () => '{bad' }).get('pen'), 'P');
});
test('tables are found, edited in place and written back safely', () => {
  const raw = '---\r\na: 1\r\n---\r\nText\r\n\r\n| A | B |\r\n|:-:|--:|\r\n| [[N\\|x]] | ő |\r\n\r\nafter\r\n\r\n> | q |\r\n> |---|\r\n\r\n```\n| c |\n|---|\n```\n';
  const { src, tables: [t, ...rest] } = tablesIn(raw);
  assert.equal(rest.length, 0); assert.deepEqual([t.head, t.rows, t.align], [['A', 'B'], [['[[N|x]]', 'ő']], ['center', 'right']]);
  const next = src.slice(0, t.at) + formatTable({ ...t, rows: [...t.rows, ['a|b', '']] }) + src.slice(t.end), again = tablesIn(next).tables[0];
  assert.ok(next.startsWith('---\na: 1\n---\nText\n\n| A ') && next.includes('|\n\nafter\n')); assert.deepEqual(again.rows, [['[[N|x]]', 'ő'], ['a|b', '']]); assert.deepEqual(again.align, t.align);
  assert.equal(formatTable(again), formatTable({ ...t, rows: again.rows })); assert.equal(tablesIn(formatTable({ head: [''], rows: [['']], align: [null] })).tables.length, 1);
});

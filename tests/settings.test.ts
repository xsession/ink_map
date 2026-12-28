import { test } from 'node:test';
import assert from 'node:assert/strict';
import { monthGrid, showStored, showTime, thursday, weekStart } from '../src/dates.ts';
import { readPrefs, writePrefs } from '../src/prefs.ts';
import { addDays, weekName } from '../src/templates.ts';

class Store { m = new Map<string, string>(); getItem(k: string) { return this.m.get(k) ?? null; } setItem(k: string, v: string) { this.m.set(k, v); } removeItem(k: string) { this.m.delete(k); } }
const using = (o: Record<string, string>, f: () => void) => { const s = new Store(); for (const [k, v] of Object.entries(o)) s.setItem('inkmap.' + k, v); const g = globalThis as { localStorage?: unknown }, had = Object.getOwnPropertyDescriptor(g, 'localStorage'); Object.defineProperty(g, 'localStorage', { value: s, configurable: true }); try { f(); } finally { if (had) Object.defineProperty(g, 'localStorage', had); else delete g.localStorage; } };

test('stored dates are shown as chosen, and only whole, real dates', () => {
  using({}, () => { assert.equal(showStored('2026-12-28'), '2026-12-28'); assert.equal(showStored('2026-12-28 14:30'), '2026-12-28 14:30'); assert.equal(weekStart(), 1); });
  for (const [k, v] of [['hu', '2026. 12. 28.'], ['dot', '28.12.2026'], ['eu', '28/12/2026'], ['us', '12/28/2026'], ['iso', '2026-12-28']]) using({ date: k }, () => assert.equal(showStored('2026-12-28'), v));
  using({ date: 'dot', clock: '24' }, () => { assert.equal(showStored('2026-12-28T14:30'), '28.12.2026 14:30'); assert.match(showTime(new Date(2026, 0, 1, 0, 5)), /^00.05$/); });
  using({ date: 'dot' }, () => { for (const s of ['2026-02-30', 'due 2026-12-28', '2026-12', '']) assert.equal(showStored(s), s); });
  using({ date: 'constructor', week: '9' }, () => { assert.equal(showStored('2026-12-28'), '2026-12-28'); assert.equal(weekStart(), 1); });
});
test('a month starts on the chosen day and its rows keep the ISO week number', () => {
  for (const from of [1, 0, 6]) for (let m = 0; m < 48; m++) {
    const y = 2024 + Math.floor(m / 12), { start, weeks } = monthGrid(y, m % 12, from), first = new Date(y, m % 12, 1), last = new Date(y, m % 12 + 1, 0), end = addDays(start, weeks * 7 - 1);
    assert.equal(start.getDay(), from); assert.ok(start <= first && addDays(start, 7) > first); assert.ok(end >= last && addDays(end, -7) < last);
    for (let w = 0; w < weeks; w++) { const row = addDays(start, w * 7), mid = thursday(row, from); assert.equal(mid.getDay(), 4); assert.ok(mid >= row && mid <= addDays(row, 6)); if (from === 1) assert.equal(weekName(mid), weekName(row)); }
  }
});
test('settings travel in a file; what was never changed is set back', () => {
  const a = new Store(), b = new Store();
  for (const [k, v] of Object.entries({ theme: 'dark', size: '125', width: 'full', langs: '["hu","en-GB"]', 'font.read': '=Atkinson Hyperlegible', keys: '{"map":"Alt+U","today":""}', tools: '{"tool":"pen","pen":{"c":"red","w":4,"nib":"brush"},"saved":[{"tool":"pen","c":"#12ab34","w":3}]}', last: 'Secret', 'view:Secret': '{}' })) a.setItem('inkmap.' + k, v);
  a.setItem('inkmap.size', '120'); b.setItem('inkmap.look', 'dense'); b.setItem('inkmap.last', 'Mine');
  const text = writePrefs(a); assert.doesNotMatch(text, /Secret/);
  const r = readPrefs(text, b); assert.equal(b.getItem('inkmap.theme'), null, 'nothing changes before apply');
  assert.deepEqual(r.bad, []); assert.ok(r.changes.includes('Theme') && r.changes.includes('Dense style')); r.apply();
  assert.equal(b.getItem('inkmap.look'), null); assert.equal(b.getItem('inkmap.last'), 'Mine');
  for (const k of ['theme', 'size', 'width', 'langs', 'font.read', 'keys', 'tools']) assert.equal(b.getItem('inkmap.' + k), a.getItem('inkmap.' + k), k);
  assert.deepEqual(readPrefs(text, b).changes, []);
});
test('a settings file with something else in it is refused or cleaned', () => {
  for (const s of ['', '[]', 'null', '{"kind":"other"}', '{"kind":"InkMap settings","version":1}']) assert.throws(() => readPrefs(s, new Store()), /not a settings file/);
  assert.throws(() => readPrefs('{"kind":"InkMap settings","version":2,"settings":{}}', new Store()), /newer/);
  const s = new Store(), r = readPrefs(JSON.stringify({ kind: 'InkMap settings', version: 1, settings: { langs: '["hu","<b>",7]', theme: 'pink', size: 125, last: 'x', 'font.ui': '="";}', keys: '{"map":"Ctrl+W","new":"q","tasks":"Alt+U","nope":"Alt+X"}', tools: '{"pen":{"c":"red;}","w":4},"rub":1e9,"tool":"pen"}' } }), s);
  assert.deepEqual(r.bad, ['Theme', 'Font of the interface', 'Text size']); r.apply();
  assert.deepEqual(Object.fromEntries(s.m), { 'inkmap.langs': '["hu"]', 'inkmap.keys': '{"tasks":"Alt+U"}', 'inkmap.tools': '{"tool":"pen"}' });
});

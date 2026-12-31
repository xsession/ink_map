// Time blocks: where they may stand, how overlapping ones share a day, and what is stored.
import assert from 'node:assert/strict';
import test from 'node:test';
import { addDays, cleanPlan, clock, endAt, fit, hours, lanes, load, moveTo, plannedFor, seenBy, weekOf, type Block } from '../src/planner.ts';

const b = (id: string, from: number, len: number, o: Partial<Block> = {}): Block => ({ id, day: '2027-01-06', from, len, title: id, ...o });
test('a week has its seven days, also across the turn of a year and where it begins on Sunday', () => {
  assert.deepEqual(weekOf('2027-01-01'), ['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03']);
  assert.deepEqual([weekOf('2027-01-04')[0], weekOf('2027-01-10')[0], weekOf('2027-01-10', true)[0], weekOf('2027-01-09', true)[0]], ['2027-01-04', '2027-01-04', '2027-01-10', '2027-01-03']);
  assert.deepEqual([addDays('2027-02-28', 1), addDays('2028-02-28', 1), addDays('2027-03-01', -1)], ['2027-03-01', '2028-02-29', '2027-02-28']);
  assert.deepEqual([clock(545), clock(0), hours(90), hours(120), hours(45)], ['9:05', '0:00', '1 h 30 min', '2 h', '45 min']);
});
test('a block stands on quarters of an hour, inside its day, and is never shorter than one', () => {
  assert.deepEqual([fit(b('a', 547, 52)).from, fit(b('a', 547, 52)).len], [540, 45]); assert.deepEqual([fit(b('a', -30, 3)).from, fit(b('a', -30, 3)).len], [0, 15]);
  assert.deepEqual([fit(b('a', 1430, 60)).from, fit(b('a', 1430, 60)).len], [1380, 60]); assert.equal(fit(b('a', 0, 5000)).len, 1440);
  const moved = moveTo(b('a', 540, 60, { key: 'IM-3' }), '2027-01-08', 611); assert.deepEqual([moved.day, moved.from, moved.len, moved.key], ['2027-01-08', 615, 60, 'IM-3']);
  assert.deepEqual([endAt(b('a', 540, 60), 668).len, endAt(b('a', 540, 60), 500).len, endAt(b('a', 1380, 30), 1500).len], [135, 15, 60]);
});
test('blocks that overlap stand side by side, and those that only touch do not', () => {
  const got = lanes([b('long', 540, 180), b('first', 540, 60), b('second', 600, 60), b('alone', 720, 30), b('later', 900, 60), b('with', 930, 60)]);
  assert.deepEqual(got.map(g => [g.b.id, g.lane, g.lanes]), [['long', 0, 2], ['first', 1, 2], ['second', 1, 2], ['alone', 0, 1], ['later', 0, 2], ['with', 1, 2]]);
  assert.deepEqual(lanes([]), []);
});
test('what is planned is counted by day, by person and by issue, and what is stored is cleaned', () => {
  const all = [b('a', 540, 60, { key: 'IM-3', who: 'Anna' }), b('b', 600, 30, { who: 'Béla' }), b('c', 660, 90, { note: 'Plan' }), b('d', 540, 45, { day: '2027-01-07', key: 'IM-3' })];
  assert.deepEqual(load(all, ['2027-01-06', '2027-01-07', '2027-01-08']), [{ day: '2027-01-06', min: 180, bound: 150 }, { day: '2027-01-07', min: 45, bound: 45 }, { day: '2027-01-08', min: 0, bound: 0 }]);
  assert.deepEqual(seenBy(all, 'bela').map(x => x.id), ['b', 'c', 'd']); assert.equal(seenBy(all, '').length, 4); assert.deepEqual(plannedFor(all), { 'IM-3': 105 });
  const kept = cleanPlan([b('z', 601, 44, { title: '  Call\n Anna ', who: ' Anna ', key: 'IM-3', note: 'Projects/Ink Map/IM-3 x', done: true }), b('z', 0, 60), { id: 'bad day', day: 'soon', from: 0, len: 60 }, { id: 'nan', day: '2027-01-06', from: 'nine', len: 60 },
    b('k', 60, 60, { key: 'not a key', note: '../outside' }), b('early', 30, 60, { day: '2026-12-01', title: '' }), null, 'x']);
  assert.deepEqual(kept, [{ id: 'early', day: '2026-12-01', from: 30, len: 60, title: 'Untitled' }, { id: 'k', day: '2027-01-06', from: 60, len: 60, title: 'k' }, { id: 'z', day: '2027-01-06', from: 600, len: 45, title: 'Call Anna', note: 'Projects/Ink Map/IM-3 x', key: 'IM-3', who: 'Anna', done: true }]);
  assert.deepEqual(cleanPlan(undefined), []);
});

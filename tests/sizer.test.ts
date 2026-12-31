// The lines between the parts of the window: sizes stay within their limits and what is remembered is read safely.
import assert from 'node:assert/strict';
import test from 'node:test';
import { dragged, PARTS, recall, within } from '../src/sizer.ts';

const side = PARTS.find(p => p.key === 'side')!, panel = PARTS.find(p => p.key === 'panel')!;

test('a size stays within the limits of its part, and a drag grows the part on the side the line is on', () => {
  assert.deepEqual([within(100, side), within(9999, side), within(300.4, side), within(NaN, side), within('300', side)], [170, 520, 300, null, null]);
  assert.equal(dragged(248, 40, side), 288);   // line on the right edge: to the right is wider
  assert.equal(dragged(250, 40, panel), 210);  // line on the left edge: to the right is narrower
  assert.equal(dragged(250, -9999, panel), panel.max);
});

test('what is remembered is read whatever stands there', () => {
  assert.deepEqual(recall('{"size":300,"shut":true}', side), { size: 300, shut: true });
  assert.deepEqual(recall('{"size":5}', side), { size: 170, shut: false });
  assert.deepEqual([recall(null, side), recall('nonsense', side), recall('{"size":"x","shut":"yes"}', side)], Array(3).fill({ size: null, shut: false }));
});

test('every part has its own name to be remembered under', () => {
  assert.equal(new Set(PARTS.map(p => p.key)).size, PARTS.length);
  assert.ok(PARTS.every(p => p.min < p.max && p.label));
});

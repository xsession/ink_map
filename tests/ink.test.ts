import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compact, edgeCurve, edgeHeads, eraseStroke, hit, lassoed, outline, pathData, recognize, scale, sideNear, sidePoint, translate } from '../src/ink.ts';
import type { Stroke } from '../src/types.ts';

const line = (...p: number[]): Stroke => ({ id: 's', t: 'stroke', tool: 'pen', c: 'ink', w: 4, p });
const around = (f: (t: number) => [number, number], n = 60) => Array.from({ length: n + 1 }, (_, k) => [...f(k / n), 0.5]).flat();

test('erasing the middle of a two-point stroke splits it', () => {
  const s = line(0, 0, 0.5, 100, 0, 0.5), parts = eraseStroke(s, 50, 0, 8)!;
  assert.equal(parts.length, 2);
  assert.ok(parts[0].p.at(-3)! < 41 && parts[0].p.at(-3)! > 34);
  assert.ok(parts[1].p[0] > 59 && parts[1].p[0] < 66);
  assert.notEqual(parts[0].id, parts[1].id);
});
test('erasing misses, trims an end, or removes a dot', () => {
  assert.equal(eraseStroke(line(0, 0, 1, 100, 0, 1), 50, 40, 8), null);
  assert.equal(eraseStroke(line(0, 0, 1, 100, 0, 1), 0, 0, 8)!.length, 1);
  assert.deepEqual(eraseStroke(line(5, 5, 1), 5, 5, 8), []);
});
test('recognises line, box and circle but not a squiggle', () => {
  assert.equal(recognize(around(t => [t * 200, t * 3]))?.kind, 'line');
  assert.equal(recognize(around(t => [Math.cos(t * 6.28) * 60, Math.sin(t * 6.28) * 40]))?.kind, 'ellipse');
  const box = (t: number): [number, number] => { const s = t * 4, k = Math.min(3, Math.floor(s)), f = s - k; return ([[f, 0], [1, f], [1 - f, 1], [0, 1 - f]][k].map(v => v * 100)) as [number, number]; };
  assert.equal(recognize(around(box))?.kind, 'rect');
  assert.equal(recognize(around(t => [t * 100, Math.sin(t * 20) * 30])), null);
});
test('hit, lasso and transforms', () => {
  const s = line(0, 0, 0.5, 100, 0, 0.5);
  assert.ok(hit(s, 50, 3, 4)); assert.ok(!hit(s, 50, 30, 4));
  assert.ok(lassoed([-10, -10, 110, -10, 110, 10, -10, 10], s)); assert.ok(!lassoed([-10, -10, 20, -10, 20, 10, -10, 10], s));
  assert.deepEqual(translate(s, 5, 6).p, [5, 6, 0.5, 105, 6, 0.5]);
  const b = scale(s, 2, 0, 0); assert.equal(b.w, 8); assert.equal(b.p[3], 200);
});
test('compact keeps the ends; a dot still has an outline', () => {
  assert.deepEqual(compact([0, 0, 1, 0.1, 0, 1, 0.2, 0, 1, 10, 0, 1], 1), [0, 0, 1, 10, 0, 1]);
  assert.match(pathData(outline(line(5, 5, 0.5))), /^M.*Z$/);
});
test('an arrow to a neighbouring column does not run over the card between', () => {
  const at = (x: number, y: number) => ({ x, y, w: 260, h: 52 }), c = edgeCurve(at(0, 80), at(350, 0)).pts, mid = at(350, 80);
  for (let i = 0; i < c.length; i += 2) assert.ok(!(c[i] > mid.x && c[i] < mid.x + mid.w && c[i + 1] > mid.y && c[i + 1] < mid.y + mid.h));
});
test('an arrow can be straight or run in right angles, leave from a chosen side, and carry heads at both ends', () => {
  const a = { x: 0, y: 0, w: 100, h: 40 }, b = { x: 300, y: 200, w: 100, h: 40 };
  // Straight: between the middles, cut at the borders, with the head along the line.
  const s = edgeCurve(a, b, { kind: 'straight' });
  assert.equal(s.pts.length, 4); assert.ok(Math.abs(s.start[1] - 40) < 1e-9 || Math.abs(s.start[0] - 100) < 1e-9); assert.ok(Math.abs(s.end[1] - 200) < 1e-9 || Math.abs(s.end[0] - 300) < 1e-9);
  assert.ok(Math.abs(s.angle - Math.atan2(200, 300)) < 1e-9); assert.ok(Math.abs((s.start[1] - 20) / (s.start[0] - 50) - 200 / 300) < 1e-9);
  // Right angles: every piece is level or upright, from the right side of one to the left side of the other.
  const e = edgeCurve(a, b, { kind: 'elbow', sa: 'r', sb: 'l' });
  for (let k = 0; k + 3 < e.pts.length; k += 2) assert.ok(e.pts[k] === e.pts[k + 2] || e.pts[k + 1] === e.pts[k + 3], 'a slanted piece');
  assert.deepEqual([e.start, e.end], [[100, 20], [300, 220]]); assert.equal(e.pts.length, 8); assert.equal(Math.abs(e.angle), 0);
  assert.deepEqual(e.mid, [200, 120]);
  // A chosen side is kept even where another would be nearer.
  const c = edgeCurve(a, b, { sa: 't', sb: 'b' });
  assert.deepEqual([c.start, c.end], [sidePoint(a, 't'), sidePoint(b, 'b')]); assert.ok(Math.abs(c.angle + Math.PI / 2) < 1e-9, 'it arrives from below, pointing up');
  // Heads: one at the end, two, or none.
  const count = (d: string) => d.split('M').length - 1;
  assert.deepEqual([count(edgeHeads(c)), count(edgeHeads(c, 'both')), count(edgeHeads(c, 'none'))], [1, 2, 0]);
  assert.equal(sideNear(b, 301, 221, 5), 'l'); assert.equal(sideNear(b, 350, 220, 5), undefined);
  // Without anything set an arrow is the curve it always was.
  assert.match(edgeCurve(a, b).d, /^M[\d. ]+C/);
});

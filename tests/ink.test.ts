import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compact, edgeCurve, eraseStroke, hit, lassoed, outline, pathData, recognize, scale, translate } from '../src/ink.ts';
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

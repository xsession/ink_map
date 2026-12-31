/** Putting things in order on the canvas: in a line, evenly apart, and snapping to each other while they are moved. */
import type { Box } from './types.ts';

export type Align = 'left' | 'centre' | 'right' | 'top' | 'middle' | 'bottom';
/** How far each box has to move to stand in a line with the others, at the edge or the middle of them all. */
export function align(boxes: Box[], how: Align): [dx: number, dy: number][] {
  if (!boxes.length) return [];
  const x0 = Math.min(...boxes.map(b => b.x)), x1 = Math.max(...boxes.map(b => b.x + b.w)), y0 = Math.min(...boxes.map(b => b.y)), y1 = Math.max(...boxes.map(b => b.y + b.h));
  return boxes.map(b => how === 'left' ? [x0 - b.x, 0] : how === 'right' ? [x1 - b.x - b.w, 0] : how === 'centre' ? [(x0 + x1) / 2 - b.x - b.w / 2, 0]
    : how === 'top' ? [0, y0 - b.y] : how === 'bottom' ? [0, y1 - b.y - b.h] : [0, (y0 + y1) / 2 - b.y - b.h / 2]);
}
/** How far each box has to move so that the gaps between them are the same; the first and the last stay. */
export function distribute(boxes: Box[], across: boolean): [dx: number, dy: number][] {
  const at = (b: Box) => (across ? b.x : b.y), size = (b: Box) => (across ? b.w : b.h), order = boxes.map((b, k) => ({ b, k })).sort((p, q) => at(p.b) - at(q.b)), out: [number, number][] = boxes.map(() => [0, 0]);
  if (order.length < 3) return out;
  const first = order[0].b, last = order.at(-1)!.b, gap = (at(last) + size(last) - at(first) - order.reduce((s, o) => s + size(o.b), 0)) / (order.length - 1);
  let pos = at(first);
  for (const o of order) { const d = pos - at(o.b); out[o.k] = across ? [d, 0] : [0, d]; pos += size(o.b) + gap; }
  return out;
}
export interface Snap { dx: number; dy: number;
  /** Lines to show where it snapped: an x for an upright one, a y for a level one, each with how far it reaches. */
  guides: { x?: number; y?: number; from: number; to: number }[] }
/**
 * Where a box that is being moved should come to rest: in a line with an edge or the middle of another box if one is
 * within `reach`, else on the grid if there is one. `dx` and `dy` are what to add to the move.
 */
export function snap(moving: Box, others: Box[], reach: number, grid = 0): Snap {
  const xs = [moving.x, moving.x + moving.w / 2, moving.x + moving.w], ys = [moving.y, moving.y + moving.h / 2, moving.y + moving.h];
  let bx: { d: number; at: number; o: Box } | null = null, by: { d: number; at: number; o: Box } | null = null;
  for (const o of others) {
    for (const t of [o.x, o.x + o.w / 2, o.x + o.w]) for (const m of xs) { const d = t - m; if (Math.abs(d) <= reach && (!bx || Math.abs(d) < Math.abs(bx.d))) bx = { d, at: t, o }; }
    for (const t of [o.y, o.y + o.h / 2, o.y + o.h]) for (const m of ys) { const d = t - m; if (Math.abs(d) <= reach && (!by || Math.abs(d) < Math.abs(by.d))) by = { d, at: t, o }; }
  }
  const near = (v: number) => (grid ? Math.round(v / grid) * grid - v : 0);
  const dx = bx ? bx.d : near(moving.x), dy = by ? by.d : near(moving.y), guides: Snap['guides'] = [];
  if (bx) guides.push({ x: bx.at, from: Math.min(moving.y + dy, bx.o.y), to: Math.max(moving.y + dy + moving.h, bx.o.y + bx.o.h) });
  if (by) guides.push({ y: by.at, from: Math.min(moving.x + dx, by.o.x), to: Math.max(moving.x + dx + moving.w, by.o.x + by.o.w) });
  return { dx, dy, guides };
}

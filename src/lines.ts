import { bounds, union } from './ink.ts';
import type { Box, Item, Stroke } from './types.ts';

export interface Line { k: string; strokes: Stroke[]; box: Box }

/** Changes whenever a stroke is added, removed or moved within the line. */
function keyOf(s: Stroke[], b: Box): string {
  let h = 5381;
  for (const c of s.map(x => `${x.id}:${Math.round(bounds(x).x - b.x)}:${Math.round(bounds(x).y - b.y)}`).sort().join()) h = (h * 33 + c.charCodeAt(0)) >>> 0;
  return `${s.length}-${h.toString(36)}`;
}

/** Group pen strokes that sit side by side into lines of writing. */
export function groupLines(items: Item[]): Line[] {
  const all = items.filter((i): i is Stroke => i.t === 'stroke' && i.tool === 'pen' && i.p.length > 0).map(s => ({ s, b: bounds(s) })).filter(x => x.b.h < 260);
  if (!all.length) return [];
  const hs = all.map(x => x.b.h).sort((a, b) => a - b), usual = Math.max(8, hs[Math.floor(hs.length * 0.7)]);
  // Dots, accents and dashes are too small to define a line; they join one later.
  const big = all.filter(x => x.b.h >= usual * 0.35 || x.b.h > 40).sort((a, b) => a.b.x - b.b.x), small = all.filter(x => !big.includes(x));
  const root = big.map((_, i) => i), find = (i: number): number => (root[i] === i ? i : (root[i] = find(root[i])));
  const widest = Math.max(0, ...big.map(x => x.b.w));
  for (let i = 0; i < big.length; i++) for (let j = i + 1; j < big.length; j++) {
    const a = big[i].b, b = big[j].b, tall = Math.max(usual, Math.min(a.h, b.h));
    if (b.x - a.x > widest + tall * 2.2) break;
    const over = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
    if (b.x - (a.x + a.w) < tall * 2.2 && over > Math.min(a.h, b.h) * 0.5) root[find(j)] = find(i);
  }
  const lines = new Map<number, { s: Stroke[]; b: Box }>();
  big.forEach((x, i) => { const r = find(i), l = lines.get(r); if (l) { l.s.push(x.s); l.b = union([l.b, x.b])!; } else lines.set(r, { s: [x.s], b: x.b }); });
  const list = [...lines.values()], core = list.map(l => l.b);
  for (const x of small) {
    const cx = x.b.x + x.b.w / 2, cy = x.b.y + x.b.h / 2;
    let best = -1, near = usual * 1.4;
    core.forEach((b, i) => {
      const dx = Math.max(b.x - cx, 0, cx - b.x - b.w) * 0.6, d = Math.hypot(dx, Math.max(b.y - cy, 0, (cy - b.y - b.h) * 1.5));
      if (d < near) { near = d; best = i; }
    });
    if (best >= 0) { list[best].s.push(x.s); list[best].b = union([list[best].b, x.b])!; }
  }
  return list.map(l => ({ k: keyOf(l.s, l.b), strokes: l.s, box: l.b })).sort((a, b) => a.box.y - b.box.y || a.box.x - b.box.x);
}

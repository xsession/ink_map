import { getStroke } from 'perfect-freehand';
import { uid, type Box, type BoxItem, type Item, type Shape, type Stroke } from './types.ts';

const r1 = (n: number) => Math.round(n * 10) / 10;
const r2 = (n: number) => Math.round(n * 100) / 100;

/** How much each pen swells with pressure or speed. */
const THIN = { ball: 0, pencil: 0.3, brush: 0.85, ink: 0.55 };
export const inkAlpha = (s: Pick<Stroke, 'tool' | 'nib'>) => (s.tool === 'marker' ? 0.38 : s.nib === 'pencil' ? 0.62 : 1);
export function outline(s: Pick<Stroke, 'p' | 'w' | 'tool' | 'sim' | 'nib'>, done = true): number[][] {
  const pts: number[][] = [];
  for (let i = 0; i < s.p.length; i += 3) pts.push([s.p[i], s.p[i + 1], s.p[i + 2]]);
  const pen = s.tool === 'pen';
  return getStroke(pts, {
    size: s.w, thinning: pen ? THIN[s.nib ?? 'ink'] : 0, smoothing: 0.5, streamline: pen ? 0.35 : 0.5,
    simulatePressure: pen && !!s.sim, ...(pen && s.nib === 'brush' && { start: { taper: s.w * 2 }, end: { taper: done ? s.w * 4 : 0 } }), last: done,
  });
}

/** SVG path for a closed outline, smoothed through segment midpoints. */
export function pathData(o: number[][]): string {
  if (o.length < 3) return '';
  let d = `M${r2((o[0][0] + o[1][0]) / 2)} ${r2((o[0][1] + o[1][1]) / 2)}`;
  for (let i = 1; i <= o.length; i++) {
    const a = o[i % o.length], b = o[(i + 1) % o.length];
    d += `Q${r2(a[0])} ${r2(a[1])} ${r2((a[0] + b[0]) / 2)} ${r2((a[1] + b[1]) / 2)}`;
  }
  return d + 'Z';
}

export function shapePath(s: Shape): string {
  const { x, y, w, h } = s;
  if (s.kind === 'rect') return `M${x} ${y}h${w}v${h}h${-w}Z`;
  if (s.kind === 'ellipse') {
    const a = Math.abs(w / 2), b = Math.abs(h / 2), cy = y + h / 2, x0 = Math.min(x, x + w);
    return `M${x0} ${cy}a${a} ${b} 0 1 0 ${2 * a} 0a${a} ${b} 0 1 0 ${-2 * a} 0Z`;
  }
  return `M${x} ${y}L${x + w} ${y + h}` + (s.kind === 'arrow' ? arrowHead(x + w, y + h, Math.atan2(h, w), 8 + s.sw * 3) : '');
}
export function arrowHead(x: number, y: number, a: number, size: number): string {
  const wing = (d: number) => `${r1(x - size * Math.cos(a + d))} ${r1(y - size * Math.sin(a + d))}`;
  return `M${wing(0.45)}L${r1(x)} ${r1(y)}L${wing(-0.45)}`;
}

/** Drop points closer than `min` and round, to keep files small. */
export function compact(p: number[], min: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < p.length; i += 3) {
    const n = out.length, last = i + 3 >= p.length;
    if (n && !last && Math.hypot(p[i] - out[n - 3], p[i + 1] - out[n - 2]) < min) continue;
    out.push(r1(p[i]), r1(p[i + 1]), r2(p[i + 2]));
  }
  return out;
}

export const isBox = (i: Item): i is BoxItem => i.t === 'card' || i.t === 'doc' || i.t === 'image' || i.t === 'note' || i.t === 'pdf' || i.t === 'file';

const strokeBox = new WeakMap<Item, Box>();
export function bounds(i: Item): Box {
  if (i.t === 'edge') return { x: 0, y: 0, w: 0, h: 0 };
  if (isBox(i)) return { x: i.x, y: i.y, w: i.w, h: i.h };
  if (i.t === 'shape') {
    const p = i.sw / 2;
    return { x: Math.min(i.x, i.x + i.w) - p, y: Math.min(i.y, i.y + i.h) - p, w: Math.abs(i.w) + i.sw, h: Math.abs(i.h) + i.sw };
  }
  let b = strokeBox.get(i);
  if (!b) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let k = 0; k < i.p.length; k += 3) {
      x0 = Math.min(x0, i.p[k]); x1 = Math.max(x1, i.p[k]);
      y0 = Math.min(y0, i.p[k + 1]); y1 = Math.max(y1, i.p[k + 1]);
    }
    const p = i.w / 2;
    strokeBox.set(i, (b = { x: x0 - p, y: y0 - p, w: x1 - x0 + i.w, h: y1 - y0 + i.w }));
  }
  return b;
}
export function union(boxes: Box[]): Box | null {
  if (!boxes.length) return null;
  const x = Math.min(...boxes.map(b => b.x)), y = Math.min(...boxes.map(b => b.y));
  return { x, y, w: Math.max(...boxes.map(b => b.x + b.w)) - x, h: Math.max(...boxes.map(b => b.y + b.h)) - y };
}
export const overlaps = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
export const contains = (b: Box, x: number, y: number, pad = 0) => x >= b.x - pad && x <= b.x + b.w + pad && y >= b.y - pad && y <= b.y + b.h + pad;

function segDist(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy;
  const t = l ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l)) : 0;
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}

/** Points along a shape's outline, for hit tests and lasso. */
function shapePoints(s: Shape): number[] {
  const { x, y, w, h } = s;
  if (s.kind === 'line' || s.kind === 'arrow') return [x, y, x + w / 2, y + h / 2, x + w, y + h];
  if (s.kind === 'rect') return [x, y, x + w, y, x + w, y + h, x, y + h, x, y];
  const out: number[] = [];
  for (let k = 0; k <= 32; k++) { const a = (k / 32) * Math.PI * 2; out.push(x + w / 2 + (w / 2) * Math.cos(a), y + h / 2 + (h / 2) * Math.sin(a)); }
  return out;
}

export function hit(i: Item, x: number, y: number, r: number): boolean {
  if (i.t === 'edge' || !contains(bounds(i), x, y, r)) return false;
  if (isBox(i)) return true;
  if (i.t === 'shape' && i.fill && i.kind !== 'line' && i.kind !== 'arrow' && inPolygon(shapePoints(i), x, y)) return true;
  const p = i.t === 'stroke' ? i.p : shapePoints(i), step = i.t === 'stroke' ? 3 : 2, reach = r + (i.t === 'stroke' ? i.w : i.sw) / 2;
  if (p.length === step) return Math.hypot(p[0] - x, p[1] - y) <= reach;
  for (let k = 0; k + step < p.length; k += step) if (segDist(x, y, p[k], p[k + 1], p[k + step], p[k + step + 1]) <= reach) return true;
  return false;
}

/** Rub out the part of a stroke within `r`. Returns null when untouched. */
export function eraseStroke(s: Stroke, x: number, y: number, r: number): Stroke[] | null {
  if (!hit(s, x, y, r)) return null;
  const reach = r + s.w / 2, step = Math.max(1, reach / 3);
  // Resample long segments so a cut lands where the eraser is, not at the nearest sample.
  const d: number[] = [];
  for (let k = 0; k < s.p.length; k += 3) {
    const [ax, ay, ap] = s.p.slice(k, k + 3);
    d.push(ax, ay, ap);
    if (k + 3 >= s.p.length) break;
    const [bx, by, bp] = s.p.slice(k + 3, k + 6);
    if (segDist(x, y, ax, ay, bx, by) > reach) continue;
    const n = Math.ceil(Math.hypot(bx - ax, by - ay) / step);
    for (let j = 1; j < n; j++) { const t = j / n; d.push(r1(ax + (bx - ax) * t), r1(ay + (by - ay) * t), r2(ap + (bp - ap) * t)); }
  }
  const runs: number[][] = [[]];
  for (let k = 0; k < d.length; k += 3) {
    if (Math.hypot(d[k] - x, d[k + 1] - y) <= reach) { if (runs.at(-1)!.length) runs.push([]); }
    else runs.at(-1)!.push(d[k], d[k + 1], d[k + 2]);
  }
  return runs.filter(p => p.length >= 6).map(p => ({ ...s, id: uid(), p }));
}

export function inPolygon(poly: number[], x: number, y: number): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 2; i < poly.length; j = i, i += 2) {
    const [xi, yi, xj, yj] = [poly[i], poly[i + 1], poly[j], poly[j + 1]];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
/** An item counts as circled when most of it lies inside the lasso. */
export function lassoed(poly: number[], i: Item): boolean {
  if (i.t === 'edge') return false;
  if (isBox(i)) return inPolygon(poly, i.x + i.w / 2, i.y + i.h / 2);
  const p = i.t === 'stroke' ? i.p : shapePoints(i), step = i.t === 'stroke' ? 3 : 2;
  let n = 0;
  for (let k = 0; k < p.length; k += step) if (inPolygon(poly, p[k], p[k + 1])) n++;
  return n >= (p.length / step) * 0.6;
}

export function translate<T extends Item>(i: T, dx: number, dy: number): T {
  if (i.t === 'edge') return i;
  if (i.t === 'stroke') return { ...i, p: i.p.map((v, k) => (k % 3 === 0 ? r1(v + dx) : k % 3 === 1 ? r1(v + dy) : v)) };
  return { ...i, x: r1(i.x + dx), y: r1(i.y + dy) };
}
export function scale<T extends Item>(i: T, s: number, ox: number, oy: number): T {
  if (i.t === 'edge') return i;
  if (i.t === 'stroke') return { ...i, w: r2(i.w * s), p: i.p.map((v, k) => (k % 3 === 0 ? r1(ox + (v - ox) * s) : k % 3 === 1 ? r1(oy + (v - oy) * s) : v)) };
  const n = { ...i, x: r1(ox + (i.x - ox) * s), y: r1(oy + (i.y - oy) * s), w: r1(i.w * s), h: r1(i.h * s) };
  if (n.t === 'shape') n.sw = r2(n.sw * s);
  if (n.t === 'card' || n.t === 'doc') n.w = Math.max(120, n.w);
  return n;
}

/** Items a tight zigzag was drawn over, which strikes them out. Ordinary writing never counts. */
export function scratched(p: number[], items: Item[]): Item[] {
  const n = p.length / 3;
  if (n < 12) return [];
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, len = 0;
  for (let k = 0; k < n; k++) { const x = p[k * 3], y = p[k * 3 + 1]; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); if (k) len += Math.hypot(x - p[k * 3 - 3], y - p[k * 3 - 2]); }
  const w = x1 - x0, h = y1 - y0, axis = w >= h ? 0 : 1, wide = Math.max(w, h);
  if (wide < 24 || len < wide * 4.5) return [];
  // Count long strokes back and forth; loops of letters are short compared with the whole width.
  let turns = 0, far = p[axis], dir = 0;
  for (let k = 1; k < n; k++) {
    const v = p[k * 3 + axis], d = v - far;
    if (dir && Math.sign(d) === dir) far = v; else if (Math.abs(d) > wide * 0.45) { if (dir) turns++; dir = Math.sign(d); far = v; } else if (!dir && Math.abs(d) > wide * 0.2) { dir = Math.sign(d); far = v; }
  }
  if (turns < 4) return [];
  const area = { x: x0 - 4, y: y0 - 4, w: w + 8, h: h + 8 };
  return items.filter(i => {
    if (i.fixed || (i.t !== 'stroke' && i.t !== 'shape') || !overlaps(bounds(i), area)) return false;
    const q = i.t === 'stroke' ? i.p : shapePoints(i), step = i.t === 'stroke' ? 3 : 2;
    let inside = 0;
    for (let k = 0; k < q.length; k += step) if (contains(area, q[k], q[k + 1])) inside++;
    return inside >= (q.length / step) * 0.7;
  });
}

/** Turn a rough drawing into a clean line, box or ellipse, if it looks like one. */
export function recognize(p: number[]): Pick<Shape, 'kind' | 'x' | 'y' | 'w' | 'h'> | null {
  const n = p.length / 3;
  if (n < 3) return null;
  const at = (k: number) => [p[k * 3], p[k * 3 + 1]];
  let len = 0;
  for (let k = 1; k < n; k++) len += Math.hypot(at(k)[0] - at(k - 1)[0], at(k)[1] - at(k - 1)[1]);
  const [ax, ay] = at(0), [bx, by] = at(n - 1), chord = Math.hypot(bx - ax, by - ay);
  if (len < 20) return null;
  if (chord / len > 0.94) {
    let w = bx - ax, h = by - ay;
    const a = Math.abs(Math.atan2(h, w)) * 180 / Math.PI;
    if (a < 4 || a > 176) h = 0; else if (Math.abs(a - 90) < 4) w = 0;
    return { kind: 'line', x: r1(ax), y: r1(ay), w: r1(w), h: r1(h) };
  }
  if (chord / len > 0.18) return null;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let k = 0; k < n; k++) { const [x, y] = at(k); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const w = x1 - x0, h = y1 - y0;
  if (Math.min(w, h) < 12) return null;
  let rect = 0, round = 0;
  for (let k = 0; k < n; k++) {
    const u = ((at(k)[0] - x0) / w) * 2 - 1, v = ((at(k)[1] - y0) / h) * 2 - 1;
    rect += Math.abs(1 - Math.max(Math.abs(u), Math.abs(v)));
    round += Math.abs(1 - Math.hypot(u, v));
  }
  const best = Math.min(rect, round) / n;
  if (best > 0.14) return null;
  return { kind: rect < round ? 'rect' : 'ellipse', x: r1(x0), y: r1(y0), w: r1(w), h: r1(h) };
}

/** Curve between two boxes, leaving each from the side with the wider gap, so it does not run over neighbours. */
export function edgeCurve(a: Box, b: Box): { d: string; end: [number, number]; angle: number; pts: number[] } {
  const ca = [a.x + a.w / 2, a.y + a.h / 2], cb = [b.x + b.w / 2, b.y + b.h / 2];
  const dx = cb[0] - ca[0], dy = cb[1] - ca[1];
  const side = Math.abs(dx) - (a.w + b.w) / 2 > Math.abs(dy) - (a.h + b.h) / 2;
  const sx = side ? Math.sign(dx) || 1 : 0, sy = side ? 0 : Math.sign(dy) || 1;
  const p = [ca[0] + (sx * a.w) / 2, ca[1] + (sy * a.h) / 2], q = [cb[0] - (sx * b.w) / 2, cb[1] - (sy * b.h) / 2];
  const k = Math.max(20, Math.hypot(q[0] - p[0], q[1] - p[1]) * 0.4);
  const c1 = [p[0] + sx * k, p[1] + sy * k], c2 = [q[0] - sx * k, q[1] - sy * k];
  const pts: number[] = [];
  for (let i = 0; i <= 16; i++) {
    const t = i / 16, u = 1 - t;
    for (const j of [0, 1]) pts.push(u * u * u * p[j] + 3 * u * u * t * c1[j] + 3 * u * t * t * c2[j] + t * t * t * q[j]);
  }
  return { d: `M${r1(p[0])} ${r1(p[1])}C${r1(c1[0])} ${r1(c1[1])} ${r1(c2[0])} ${r1(c2[1])} ${r1(q[0])} ${r1(q[1])}`, end: [q[0], q[1]], angle: Math.atan2(sy, sx), pts };
}
export function nearCurve(pts: number[], x: number, y: number, r: number): boolean {
  for (let k = 0; k + 3 < pts.length; k += 2) if (segDist(x, y, pts[k], pts[k + 1], pts[k + 2], pts[k + 3]) <= r) return true;
  return false;
}

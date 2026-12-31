import { getStroke } from 'perfect-freehand';
import { closedPath, closedPoints, isClosed } from './shapes.ts';
import { uid, type Box, type BoxItem, type EdgeKind, type Item, type Shape, type Side, type Stroke } from './types.ts';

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
  if (isClosed(s.kind)) return closedPath(s);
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
    if (i.rot) {
      // A turned shape takes the room of the upright box around it.
      const a = (i.rot * Math.PI) / 180, w = Math.abs(i.w), h = Math.abs(i.h), bw = Math.abs(w * Math.cos(a)) + Math.abs(h * Math.sin(a)), bh = Math.abs(w * Math.sin(a)) + Math.abs(h * Math.cos(a));
      return { x: r1(i.x + i.w / 2 - bw / 2 - p), y: r1(i.y + i.h / 2 - bh / 2 - p), w: r1(bw + i.sw), h: r1(bh + i.sw) };
    }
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
export function shapePoints(s: Shape): number[] {
  const { x, y, w, h } = s;
  if (s.kind === 'line' || s.kind === 'arrow') return [x, y, x + w / 2, y + h / 2, x + w, y + h];
  const pts = closedPoints(s);
  if (!s.rot) return pts;
  const a = (s.rot * Math.PI) / 180, cos = Math.cos(a), sin = Math.sin(a), cx = x + w / 2, cy = y + h / 2;
  return pts.map((v, k) => (k % 2 === 0 ? cx + (v - cx) * cos - (pts[k + 1] - cy) * sin : cy + (pts[k - 1] - cx) * sin + (v - cy) * cos));
}

export function hit(i: Item, x: number, y: number, r: number): boolean {
  if (i.t === 'edge' || !contains(bounds(i), x, y, r)) return false;
  if (isBox(i)) return true;
  // A shape that is filled or written in is taken hold of anywhere inside it; an empty one only at its outline, so that what lies in it can be reached.
  if (i.t === 'shape' && (i.fill || i.fc || i.text) && i.kind !== 'line' && i.kind !== 'arrow' && inPolygon(shapePoints(i), x, y)) return true;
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

const NORMAL: Record<Side, [number, number]> = { l: [-1, 0], r: [1, 0], t: [0, -1], b: [0, 1] };
export const SIDES: Side[] = ['l', 'r', 't', 'b'];
/** The middle of a side of a box. */
export function sidePoint(b: Box, s: Side): [number, number] {
  const [nx, ny] = NORMAL[s];
  return [b.x + b.w / 2 + (nx * b.w) / 2, b.y + b.h / 2 + (ny * b.h) / 2];
}
/** The side of `b` whose middle is within `r` of a point, if any. */
export function sideNear(b: Box, x: number, y: number, r: number): Side | undefined {
  return SIDES.find(s => { const [px, py] = sidePoint(b, s); return Math.hypot(px - x, py - y) <= r; });
}
/** Where the line from the middle of a box towards a point leaves the box. */
function leave(b: Box, x: number, y: number, round = false): [number, number] {
  const cx = b.x + b.w / 2, cy = b.y + b.h / 2, dx = x - cx, dy = y - cy;
  if (!dx && !dy) return [cx, cy];
  if (round && b.w && b.h) { const k = Math.min(1, 1 / Math.hypot(dx / (b.w / 2), dy / (b.h / 2))); return [cx + dx * k, cy + dy * k]; }
  const k = Math.min(dx ? b.w / 2 / Math.abs(dx) : Infinity, dy ? b.h / 2 / Math.abs(dy) : Infinity);
  return [cx + dx * Math.min(1, k), cy + dy * Math.min(1, k)];
}
export interface EdgeLine { d: string; start: [number, number]; startAngle: number; end: [number, number]; angle: number; pts: number[]; mid: [number, number] }
/**
 * The line of an arrow between two boxes. It leaves each from the side with the wider gap, so it does not run over
 * neighbours, unless a side is given. A curve bends out of both sides, an elbow goes in right angles, and a straight
 * line without given sides runs between the middles and is cut at the borders, or at the rim of an ellipse. The angles are those of arrow heads
 * that point into the boxes.
 */
export function edgeCurve(a: Box, b: Box, o: { kind?: EdgeKind; sa?: Side; sb?: Side; /** The boxes are those of ellipses. */ ra?: boolean; rb?: boolean; /** Points to pass through. */ via?: [number, number][] } = {}): EdgeLine {
  if (o.via?.length) return through(a, b, o as { kind?: EdgeKind; sa?: Side; sb?: Side; ra?: boolean; rb?: boolean; via: [number, number][] });
  const ca = [a.x + a.w / 2, a.y + a.h / 2], cb = [b.x + b.w / 2, b.y + b.h / 2];
  const dx = cb[0] - ca[0], dy = cb[1] - ca[1];
  const side = Math.abs(dx) - (a.w + b.w) / 2 > Math.abs(dy) - (a.h + b.h) / 2;
  const sa = o.sa ?? (side ? (dx < 0 ? 'l' : 'r') : dy < 0 ? 't' : 'b'), sb = o.sb ?? (side ? (dx < 0 ? 'r' : 'l') : dy < 0 ? 'b' : 't');
  const na = NORMAL[sa], nb = NORMAL[sb];
  let p = sidePoint(a, sa), q = sidePoint(b, sb), pts: number[] = [], d: string, startAngle = Math.atan2(-na[1], -na[0]), angle = Math.atan2(-nb[1], -nb[0]);
  const poly = (v: number[]) => 'M' + Array.from({ length: v.length / 2 }, (_, k) => `${r1(v[k * 2])} ${r1(v[k * 2 + 1])}`).join('L');
  if (o.kind === 'straight') {
    if (!o.sa) p = leave(a, o.sb ? q[0] : cb[0], o.sb ? q[1] : cb[1], o.ra);
    if (!o.sb) q = leave(b, o.sa ? p[0] : ca[0], o.sa ? p[1] : ca[1], o.rb);
    pts = [p[0], p[1], q[0], q[1]]; d = poly(pts);
    if (p[0] !== q[0] || p[1] !== q[1]) { angle = Math.atan2(q[1] - p[1], q[0] - p[0]); startAngle = angle + Math.PI; }
  } else if (o.kind === 'elbow') {
    const g = 18, s = [p[0] + na[0] * g, p[1] + na[1] * g], t = [q[0] + nb[0] * g, q[1] + nb[1] * g], ha = na[1] === 0, hb = nb[1] === 0;
    const between = ha && hb ? [(s[0] + t[0]) / 2, s[1], (s[0] + t[0]) / 2, t[1]] : !ha && !hb ? [s[0], (s[1] + t[1]) / 2, t[0], (s[1] + t[1]) / 2] : ha ? [t[0], s[1]] : [s[0], t[1]];
    const all = [p[0], p[1], s[0], s[1], ...between, t[0], t[1], q[0], q[1]];
    // Points that lie on one line with their neighbours say nothing.
    for (let k = 0; k < all.length; k += 2) {
      const n = pts.length;
      if (n >= 4 && ((pts[n - 4] === pts[n - 2] && pts[n - 2] === all[k]) || (pts[n - 3] === pts[n - 1] && pts[n - 1] === all[k + 1]))) pts.splice(n - 2, 2);
      pts.push(all[k], all[k + 1]);
    }
    d = poly(pts);
  } else {
    const k = Math.max(20, Math.hypot(q[0] - p[0], q[1] - p[1]) * 0.4);
    const c1 = [p[0] + na[0] * k, p[1] + na[1] * k], c2 = [q[0] + nb[0] * k, q[1] + nb[1] * k];
    for (let i = 0; i <= 16; i++) {
      const t = i / 16, u = 1 - t;
      for (const j of [0, 1]) pts.push(u * u * u * p[j] + 3 * u * u * t * c1[j] + 3 * u * t * t * c2[j] + t * t * t * q[j]);
    }
    d = `M${r1(p[0])} ${r1(p[1])}C${r1(c1[0])} ${r1(c1[1])} ${r1(c2[0])} ${r1(c2[1])} ${r1(q[0])} ${r1(q[1])}`;
  }
  // The middle is half way along the line, where a label stands.
  let len = 0; for (let k = 0; k + 3 < pts.length; k += 2) len += Math.hypot(pts[k + 2] - pts[k], pts[k + 3] - pts[k + 1]);
  let mid: [number, number] = [p[0], p[1]], left = len / 2;
  for (let k = 0; k + 3 < pts.length; k += 2) {
    const l = Math.hypot(pts[k + 2] - pts[k], pts[k + 3] - pts[k + 1]);
    if (left <= l) { const f = l ? left / l : 0; mid = [pts[k] + (pts[k + 2] - pts[k]) * f, pts[k + 1] + (pts[k + 3] - pts[k + 1]) * f]; break; }
    left -= l;
  }
  return { d, start: [p[0], p[1]], startAngle, end: [q[0], q[1]], angle, pts, mid };
}
/** A line that passes through given points: straight from one to the next, or as one smooth curve through them all. */
function through(a: Box, b: Box, o: { kind?: EdgeKind; sa?: Side; sb?: Side; ra?: boolean; rb?: boolean; via: [number, number][] }): EdgeLine {
  const first = o.via[0], last = o.via.at(-1)!, p = o.sa ? sidePoint(a, o.sa) : leave(a, first[0], first[1], o.ra), q = o.sb ? sidePoint(b, o.sb) : leave(b, last[0], last[1], o.rb);
  const stops: [number, number][] = [p, ...o.via, q];
  let pts: number[] = [], d: string;
  if (o.kind === 'straight' || o.kind === 'elbow') { pts = stops.flat(); d = 'M' + stops.map(s => `${r1(s[0])} ${r1(s[1])}`).join('L'); }
  else {
    // Through every point, leaving each the way it was come to: the curve of Catmull and Rom, as pieces of Bézier.
    d = `M${r1(p[0])} ${r1(p[1])}`;
    for (let k = 0; k + 1 < stops.length; k++) {
      const p0 = stops[Math.max(0, k - 1)], p1 = stops[k], p2 = stops[k + 1], p3 = stops[Math.min(stops.length - 1, k + 2)];
      const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6], c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
      d += `C${r1(c1[0])} ${r1(c1[1])} ${r1(c2[0])} ${r1(c2[1])} ${r1(p2[0])} ${r1(p2[1])}`;
      for (let i = k ? 1 : 0; i <= 10; i++) { const t = i / 10, u = 1 - t; for (const j of [0, 1]) pts.push(u * u * u * p1[j] + 3 * u * u * t * c1[j] + 3 * u * t * t * c2[j] + t * t * t * p2[j]); }
    }
  }
  const n = pts.length, dir = (x0: number, y0: number, x1: number, y1: number) => Math.atan2(y1 - y0, x1 - x0);
  let len = 0; for (let k = 0; k + 3 < n; k += 2) len += Math.hypot(pts[k + 2] - pts[k], pts[k + 3] - pts[k + 1]);
  let mid: [number, number] = [p[0], p[1]], left = len / 2;
  for (let k = 0; k + 3 < n; k += 2) { const l = Math.hypot(pts[k + 2] - pts[k], pts[k + 3] - pts[k + 1]); if (left <= l) { const f = l ? left / l : 0; mid = [pts[k] + (pts[k + 2] - pts[k]) * f, pts[k + 1] + (pts[k + 3] - pts[k + 1]) * f]; break; } left -= l; }
  return { d, start: [p[0], p[1]], startAngle: dir(pts[2], pts[3], pts[0], pts[1]), end: [q[0], q[1]], angle: dir(pts[n - 4], pts[n - 3], pts[n - 2], pts[n - 1]), pts, mid };
}
/**
 * An arrow to a turned shape reaches the box around it; from there it goes on, straight towards the middle, until it
 * meets the outline. `poly` holds the points around the shape, and `end` says which end of the line is meant.
 */
export function reach(l: EdgeLine, poly: number[], centre: [number, number], end: boolean): EdgeLine {
  const from = end ? l.end : l.start, dx = centre[0] - from[0], dy = centre[1] - from[1];
  let best = Infinity;
  for (let k = 0; k + 3 < poly.length; k += 2) {
    const ex = poly[k + 2] - poly[k], ey = poly[k + 3] - poly[k + 1], den = dx * ey - dy * ex;
    if (Math.abs(den) < 1e-9) continue;
    const t = ((poly[k] - from[0]) * ey - (poly[k + 1] - from[1]) * ex) / den, u = ((poly[k] - from[0]) * dy - (poly[k + 1] - from[1]) * dx) / den;
    if (t >= 0 && t <= 1 && u >= 0 && u <= 1 && t < best) best = t;
  }
  if (!Number.isFinite(best) || best < 0.01) return l;
  const at: [number, number] = [from[0] + dx * best, from[1] + dy * best], a = Math.atan2(dy, dx);
  return end ? { ...l, d: `${l.d}L${r1(at[0])} ${r1(at[1])}`, end: at, angle: a, pts: [...l.pts, at[0], at[1]] }
    : { ...l, d: `M${r1(at[0])} ${r1(at[1])}L${l.d.slice(1)}`, start: at, startAngle: a, pts: [at[0], at[1], ...l.pts] };
}
/** The arrow heads of a line, as one path: at its end, at both ends, or none. */
export function edgeHeads(l: EdgeLine, heads?: 'both' | 'none', size = 11, look?: 'block' | 'diamond' | 'dot'): string {
  const one = (x: number, y: number, a: number) => {
    if (!look) return arrowHead(x, y, a, size);
    const at = (back: number, side: number) => `${r1(x - back * Math.cos(a) + side * Math.sin(a))} ${r1(y - back * Math.sin(a) - side * Math.cos(a))}`;
    if (look === 'block') return `M${at(0, 0)}L${at(size, size * 0.45)}L${at(size, -size * 0.45)}Z`;
    if (look === 'diamond') return `M${at(0, 0)}L${at(size * 0.7, size * 0.4)}L${at(size * 1.4, 0)}L${at(size * 0.7, -size * 0.4)}Z`;
    const r = size * 0.4; return `M${at(0, 0)}A${r1(r)} ${r1(r)} 0 1 0 ${at(2 * r, 0)}A${r1(r)} ${r1(r)} 0 1 0 ${at(0, 0)}Z`;
  };
  return heads === 'none' ? '' : one(l.end[0], l.end[1], l.angle) + (heads === 'both' ? one(l.start[0], l.start[1], l.startAngle) : '');
}
export function nearCurve(pts: number[], x: number, y: number, r: number): boolean {
  for (let k = 0; k + 3 < pts.length; k += 2) if (segDist(x, y, pts[k], pts[k + 1], pts[k + 2], pts[k + 3]) <= r) return true;
  return false;
}

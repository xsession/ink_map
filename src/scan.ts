import type { Box } from './types.ts';

/** Grey picture, 0 black to 255 white. */
export interface Grey { w: number; h: number; d: Uint8Array | Uint8ClampedArray }
export function toGrey(rgba: Uint8ClampedArray, w: number, h: number): Grey {
  const d = new Uint8Array(w * h);
  // Clear parts count as white paper.
  for (let i = 0; i < d.length; i++) { const a = rgba[i * 4 + 3] / 255; d[i] = (rgba[i * 4] * 0.299 + rgba[i * 4 + 1] * 0.587 + rgba[i * 4 + 2] * 0.114) * a + 255 * (1 - a); }
  // Text on a dark background is read as its negative.
  let sum = 0; for (const v of d) sum += v;
  if (sum / d.length < 110) for (let i = 0; i < d.length; i++) d[i] = 255 - d[i];
  return { w, h, d };
}
/** Find lines of print by the white space between them. Meant for screenshots and scans, not for photos of signs. */
export function textLines({ w, h, d }: Grey): Box[] {
  // Compare each point with its surroundings, so shadows on a scan do not count as ink.
  const sum = new Float64Array((w + 1) * (h + 1)), r = Math.max(12, Math.round(Math.min(w, h) / 24)), ink = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0, row = 0; x < w; x++) { row += d[y * w + x]; sum[(y + 1) * (w + 1) + x + 1] = sum[y * (w + 1) + x + 1] + row; }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const x0 = Math.max(0, x - r), y0 = Math.max(0, y - r), x1 = Math.min(w, x + r + 1), y1 = Math.min(h, y + r + 1);
    const mean = (sum[y1 * (w + 1) + x1] - sum[y0 * (w + 1) + x1] - sum[y1 * (w + 1) + x0] + sum[y0 * (w + 1) + x0]) / ((x1 - x0) * (y1 - y0));
    ink[y * w + x] = Number(d[y * w + x] < mean * 0.84 - 4);
  }
  const out: Box[] = [];
  const runs = (n: number, on: (k: number) => boolean) => { const all: [number, number][] = []; for (let k = 0, from = -1; k <= n; k++) { const v = k < n && on(k); if (v && from < 0) from = k; if (!v && from >= 0) { all.push([from, k]); from = -1; } } return all; };
  const cut = (x: number, y: number, bw: number, bh: number, deep: number) => {
    if (deep > 12 || bh < 6 || bw < 6 || out.length > 600) return;
    const row = new Uint32Array(bh), col = new Uint32Array(bw);
    for (let j = 0; j < bh; j++) for (let i = 0; i < bw; i++) if (ink[(y + j) * w + x + i]) { row[j]++; col[i]++; }
    // Dots and accents stand a little above their line and belong to it.
    const rows: [number, number][] = [];
    for (const s of runs(bh, k => row[k] > 0)) { const p = rows.at(-1); if (p && p[1] - p[0] < (s[1] - s[0]) * 0.5 && s[0] - p[1] < (s[1] - s[0]) * 0.35) p[1] = s[1]; else if (p && s[1] - s[0] < (p[1] - p[0]) * 0.3 && s[0] - p[1] < (p[1] - p[0]) * 0.12) p[1] = s[1]; else rows.push([...s]); }
    const cols: [number, number][] = [], tall = rows.length === 1 ? rows[0][1] - rows[0][0] : 0;
    // On one line only a gap much wider than between words separates; over many lines any clear gutter does.
    const gutter = rows.length > 1 ? Math.max(18, bw * 0.02) : Math.max(24, tall * 1.8);
    for (const s of runs(bw, k => col[k] > 0)) { const p = cols.at(-1); if (p && s[0] - p[1] < gutter) p[1] = s[1]; else cols.push([...s]); }
    if (cols.length > 1) { for (const [a, b] of cols) cut(x + a, y, b - a, bh, deep + 1); return; }
    if (rows.length > 1) { for (const [a, b] of rows) cut(x, y + a, bw, b - a, deep + 1); return; }
    if (!rows.length || !cols.length) return;
    const b = { x: x + cols[0][0], y: y + rows[0][0], w: cols[0][1] - cols[0][0], h: tall }, full = row.reduce((a, v) => a + v, 0) / (b.w * b.h);
    if (b.h >= 7 && b.h <= 220 && b.w >= b.h * 0.7 && full > 0.03 && full < 0.72) out.push(b);
  };
  cut(0, 0, w, h, 0);
  return out;
}

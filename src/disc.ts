/**
 * QR codes for the data side of a CD, DVD or Blu-ray disc. The codes hold a file in the Repo2QR format and lie
 * along a spiral from the hub outwards. The picture is given to Disc Image Studio, which turns it into data
 * that shows as a picture once it is burnt. A photograph of the disc gives the file back.
 */
import { encode } from 'uqr';
import { pack } from './paper.ts';

type Bytes = Uint8Array<ArrayBuffer>;
export type DiscKind = 'cd' | 'dvd' | 'bd';
/** Where a picture can be burnt, in millimetres from the middle, as Disc Image Studio assumes for each kind. */
export const DISCS: Record<DiscKind, { name: string; inner: number; outer: number }> = {
  cd: { name: 'CD', inner: 24.5, outer: 57.5 }, dvd: { name: 'DVD', inner: 24, outer: 58 }, bd: { name: 'Blu-ray', inner: 24, outer: 58 },
};
export type Grade = 'coarse' | 'medium' | 'fine' | 'veryfine';
/**
 * How large one square of a code is, and how many Base64 letters a code holds. Coarse is read most easily and holds least.
 * `close` marks a size too small for a photograph by hand: it is read from the disc's own bytes, or from a scan.
 */
export const GRADES: Record<Grade, { name: string; dot: number; chunk: number; close?: true }> = {
  coarse: { name: 'Coarse', dot: 0.45, chunk: 50 }, medium: { name: 'Medium', dot: 0.3, chunk: 94 }, fine: { name: 'Fine', dot: 0.2, chunk: 110 },
  veryfine: { name: 'Very fine', dot: 0.1, chunk: 110, close: true },
};
/** A code is repeated around the disc, so each one carries the middle amount of correction unless more is asked for, which leaves more room for the file. */
export type Ecc = 'L' | 'M' | 'Q' | 'H';
const QUIET = 3, EDGE = 0.6, HALF = Math.SQRT1_2;
export interface Slot { x: number; y: number; /** Turned so that its foot points at the middle of the disc. */ turn: number }
export interface DiscPlan {
  kind: DiscKind; grade: Grade;
  /** The texts of the codes, once each. */
  codes: string[];
  /** Squares along one side of a code, with its white edge. */
  side: number;
  /** One side in millimetres. */
  size: number;
  slots: Slot[];
  /** Which code lies in each slot; codes are repeated until the spiral is full, so that a scratch does not lose one. */
  at: number[];
  /** True when every code has a place. */
  fits: boolean;
  matrices: boolean[][][];
}

/**
 * Places for squares of `size` mm along a spiral between two radii. The spiral widens by one square and a gap
 * with every turn, and the places are one square and a gap apart along it.
 */
export function spiral(inner: number, outer: number, size: number, gap = size * 0.12): Slot[] {
  const half = size / 2, step = size + gap, out: Slot[] = [];
  // A square stands with its foot towards the middle: it reaches half its side inwards, and its outer corners a little further than that outwards.
  let r = inner + EDGE + half, a = -Math.PI / 2;
  while (Math.hypot(r + half, half) <= outer - EDGE && out.length < 2000) {
    out.push({ x: r * Math.cos(a), y: r * Math.sin(a), turn: a + Math.PI / 2 });
    // The next place is one step further along the curve.
    const da = step / r; a += da; r += step * da / (2 * Math.PI);
  }
  return out;
}
const versionFor = (text: string, ecc: Ecc) => encode(text, { ecc, border: 0 }).version;

/** The track of each kind of disc as the ported writers assume it: its sectors, and in how many a picture may begin. */
export const TRACKS: Record<DiscKind, { sectors: number; inner: number; outer: number; step: number }> = {
  cd: { sectors: 359849, inner: 24.5, outer: 56.8, step: 1 }, dvd: { sectors: 2295104, inner: 24, outer: 58, step: 16 }, bd: { sectors: 12219392, inner: 24, outer: 58, step: 32 },
};
/** Between a data track and the sound after it a CD has two seconds of nothing, and a data track has four seconds or more. */
export const CD_GAP = 150, CD_LEAST = 300;
/**
 * A disc with files and a picture: the files lie at the beginning of the track, which is the inner part of the disc,
 * and the picture after them. For files that take `dataSectors` sectors of 2048 bytes this gives the sector at
 * which the picture begins, how many sectors the files are filled up to, and the radius in millimetres from which
 * codes may lie. `sectors` is the size of the disc where it is not the usual one.
 */
export function mixed(kind: DiscKind, dataSectors: number, sectors = TRACKS[kind].sectors): { data: number; start: number; inner: number } {
  const t = TRACKS[kind], data = kind === 'cd' ? Math.max(CD_LEAST, dataSectors) : Math.ceil(dataSectors / t.step) * t.step, start = kind === 'cd' ? data + CD_GAP : data;
  // The track is equally dense everywhere, so the part of it that is used is the part of the ring's area.
  return { data, start, inner: Math.sqrt(t.inner * t.inner + Math.min(1, start / sectors) * (t.outer * t.outer - t.inner * t.inner)) };
}

/**
 * A disc that is written in part and not closed: the picture goes on the rest. `next` is the sector the drive would
 * write next. This gives the sector at which the picture begins (the next one its kind of disc allows) and the
 * radius from which codes may lie.
 */
export function rest(kind: DiscKind, next: number, sectors = TRACKS[kind].sectors): { start: number; inner: number } {
  const t = TRACKS[kind], start = Math.ceil(next / t.step) * t.step;
  return { start, inner: Math.sqrt(t.inner * t.inner + Math.min(1, start / sectors) * (t.outer * t.outer - t.inner * t.inner)) };
}

/** Lay a file out on a disc. Null where even one code has no room. `inner` is the radius from which codes may lie, where files take the inner part of the disc. */
export function plan(data: Bytes, kind: DiscKind, grade: Grade, inner = 0, ecc: Ecc = 'M'): Promise<DiscPlan | null> { return planRing(data, kind, grade, Math.max(DISCS[kind].inner, inner), DISCS[kind].outer, ecc); }
/** Lay a file out on any ring, in millimetres from the middle: for the label side of a disc, which an engraver or a printer reaches from 18 mm outwards. */
export async function planRing(data: Bytes, kind: DiscKind, grade: Grade, from: number, to: number, ecc: Ecc = 'M'): Promise<DiscPlan | null> {
  const g = GRADES[grade], d = { inner: Math.max(8, from), outer: Math.min(60, to) }, codes = await pack(data, g.chunk);
  // Every code gets the size the fullest one needs, so that they fill their places alike.
  const version = Math.max(...codes.map(c => versionFor(c, ecc))), side = 17 + 4 * version + 2 * QUIET, size = side * g.dot, slots = d.outer > d.inner ? spiral(d.inner, d.outer, size) : [];
  if (!slots.length) return null;
  const matrices = codes.map(c => encode(c, { ecc, border: QUIET, minVersion: version, maxVersion: version }).data);
  return { kind, grade, codes, side, size, slots, at: slots.map((_, n) => n % codes.length), fits: codes.length <= slots.length, matrices };
}
/** How many bytes of packed data a disc holds at a grade, roughly: for telling the writer before they try. */
export function room(kind: DiscKind, grade: Grade, inner = 0, ecc: Ecc = 'M'): number {
  const g = GRADES[grade], d = DISCS[kind], sample = `R2QR|99|99|${'A'.repeat(g.chunk)}`, side = 17 + 4 * versionFor(sample, ecc) + 2 * QUIET;
  return Math.max(0, Math.floor(spiral(Math.max(d.inner, inner), d.outer, side * g.dot).length * g.chunk * 3 / 4) - 14);
}

/**
 * The picture for the disc as grey values, `px` wide and high, the whole disc of 120 mm across. White is 255.
 * Outside the codes it is white, which Disc Image Studio leaves as the plain surface.
 */
export function draw(p: DiscPlan, px: number): Uint8Array {
  const out = new Uint8Array(px * px).fill(255), scale = px / 120, half = p.size / 2;
  p.slots.forEach((s, n) => {
    const m = p.matrices[p.at[n]], cos = Math.cos(s.turn), sin = Math.sin(s.turn), reach = p.size * HALF;
    const x0 = Math.max(0, Math.floor((s.x - reach + 60) * scale)), x1 = Math.min(px - 1, Math.ceil((s.x + reach + 60) * scale)), y0 = Math.max(0, Math.floor((s.y - reach + 60) * scale)), y1 = Math.min(px - 1, Math.ceil((s.y + reach + 60) * scale));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      // From the picture into the code's own squares.
      const dx = (x + 0.5) / scale - 60 - s.x, dy = (y + 0.5) / scale - 60 - s.y, u = dx * cos + dy * sin + half, v = -dx * sin + dy * cos + half;
      if (u < 0 || v < 0 || u >= p.size || v >= p.size) continue;
      if (m[Math.floor(v / p.size * p.side)]?.[Math.floor(u / p.size * p.side)]) out[y * px + x] = 0;
    }
  });
  return out;
}
/**
 * The codes as a drawing with true sizes, 120 mm across, for a laser engraver, a cutter or a printer: every dark
 * square is a filled shape, so it stays sharp at any size. `mirror` turns left and right, for a side that is looked
 * at from behind. `outline` adds the edge of the disc and its hole as hair lines in red, which engravers take as
 * lines to follow and which help to lay the disc in place.
 */
export function svg(p: DiscPlan, o: { mirror?: boolean; outline?: boolean } = {}): string {
  const n = (v: number) => String(Math.round(v * 1000) / 1000), dot = p.size / p.side;
  const codes = p.slots.map((s, i) => {
    const m = p.matrices[p.at[i]]; let d = '';
    // Squares that lie side by side in a row become one bar.
    for (let y = 0; y < p.side; y++) for (let x = 0; x < p.side; x++) { if (!m[y]?.[x]) continue; let w = 1; while (m[y][x + w]) w++; d += `M${x} ${y}h${w}v1h-${w}z`; x += w; }
    return `<path transform="translate(${n(s.x + 60)} ${n(s.y + 60)}) rotate(${n(s.turn * 180 / Math.PI)}) translate(${n(-p.size / 2)} ${n(-p.size / 2)}) scale(${n(dot)})" d="${d}"/>`;
  }).join('');
  const outline = o.outline ? '<g id="outline" fill="none" stroke="#f00" stroke-width="0.05"><circle cx="60" cy="60" r="60"/><circle cx="60" cy="60" r="7.5"/></g>' : '';
  return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="120mm" height="120mm" viewBox="0 0 120 120"><title>QR codes for a disc</title>${outline}<g id="codes" fill="#000"${o.mirror ? ' transform="translate(120 0) scale(-1 1)"' : ''}>${codes}</g></svg>\n`;
}
/** Grey values as the red, green, blue and alpha a canvas or a picture file wants. */
export function toRGBA(grey: Uint8Array): Uint8ClampedArray<ArrayBuffer> {
  const out = new Uint8ClampedArray(grey.length * 4);
  for (let i = 0; i < grey.length; i++) { out[i * 4] = out[i * 4 + 1] = out[i * 4 + 2] = grey[i]; out[i * 4 + 3] = 255; }
  return out;
}

export interface Picture { data: Uint8ClampedArray; width: number; height: number }
/**
 * Make faint codes plain. A burnt picture differs from the disc around it only a little, and the shine of the
 * disc is far stronger than that difference. So every point is compared with its surroundings: what is darker
 * than them becomes black, what is lighter white, and the shine, which changes slowly, drops out.
 */
export function enhance(p: Picture, window = Math.max(9, Math.round(Math.min(p.width, p.height) / 28))): Picture {
  const { width: w, height: h } = p, n = w * h, grey = new Float32Array(n);
  for (let i = 0; i < n; i++) grey[i] = 0.299 * p.data[i * 4] + 0.587 * p.data[i * 4 + 1] + 0.114 * p.data[i * 4 + 2];
  // Sums over rectangles, to get the mean and the spread around each point at once.
  const W = w + 1, sum = new Float64Array(W * (h + 1)), sq = new Float64Array(W * (h + 1));
  for (let y = 0; y < h; y++) { let row = 0, row2 = 0; for (let x = 0; x < w; x++) { const v = grey[y * w + x]; row += v; row2 += v * v; sum[(y + 1) * W + x + 1] = sum[y * W + x + 1] + row; sq[(y + 1) * W + x + 1] = sq[y * W + x + 1] + row2; } }
  const out = new Uint8ClampedArray(n * 4), r = window >> 1;
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1), k = (x1 - x0) * (y1 - y0);
      const s = sum[y1 * W + x1] - sum[y0 * W + x1] - sum[y1 * W + x0] + sum[y0 * W + x0], s2 = sq[y1 * W + x1] - sq[y0 * W + x1] - sq[y1 * W + x0] + sq[y0 * W + x0];
      const mean = s / k, spread = Math.sqrt(Math.max(0, s2 / k - mean * mean)), v = 128 + (grey[y * w + x] - mean) / Math.max(1.5, spread) * 70, i = (y * w + x) * 4;
      out[i] = out[i + 1] = out[i + 2] = v; out[i + 3] = 255;
    }
  }
  return { data: out, width: w, height: h };
}
/** A part of a picture, enlarged by whole steps, for codes that are small in a photograph. */
export function crop(p: Picture, x: number, y: number, w: number, h: number, times = 1): Picture {
  const out = new Uint8ClampedArray(w * times * h * times * 4);
  for (let j = 0; j < h * times; j++) for (let i = 0; i < w * times; i++) { const from = ((y + Math.floor(j / times)) * p.width + x + Math.floor(i / times)) * 4, to = (j * w * times + i) * 4; out[to] = p.data[from]; out[to + 1] = p.data[from + 1]; out[to + 2] = p.data[from + 2]; out[to + 3] = 255; }
  return { data: out, width: w * times, height: h * times };
}
/**
 * Read the codes on a photograph of a disc. `read` finds QR codes in one picture. The photograph is tried as it
 * is, then with faint codes made plain, then in overlapping quarters, a large one also in small tiles, and `enough`
 * stops the work early.
 */
export async function readDisc(p: Picture, read: (p: Picture) => Promise<string[]>, enough: (found: Set<string>) => boolean = () => false): Promise<string[]> {
  const found = new Set<string>(), take = async (q: Picture) => { for (const t of await read(q).catch(() => [])) found.add(t); return enough(found); };
  if (await take(p)) return [...found];
  const plain = enhance(p);
  if (await take(plain)) return [...found];
  // A finer comparison finds small codes that the first one smeared.
  if (await take(enhance(p, Math.max(7, Math.round(Math.min(p.width, p.height) / 60))))) return [...found];
  const w = Math.ceil(p.width * 0.6), h = Math.ceil(p.height * 0.6), times = Math.max(w, h) < 1400 ? 2 : 1;
  for (const [x, y] of [[0, 0], [p.width - w, 0], [0, p.height - h], [p.width - w, p.height - h], [(p.width - w) >> 1, (p.height - h) >> 1]]) if (await take(crop(plain, x, y, w, h, times))) return [...found];
  // A large picture with many small codes, as the read-back of a disc gives it: tile by tile, each enlarged, and the tiles overlap by half so that every code lies whole in one of them.
  const tile = 900;
  if (Math.min(p.width, p.height) >= 3000) for (let y = 0; y < p.height - tile / 2; y += tile / 2) for (let x = 0; x < p.width - tile / 2; x += tile / 2) if (await take(crop(p, Math.min(x, p.width - tile), Math.min(y, p.height - tile), tile, tile, 2))) return [...found];
  return [...found];
}

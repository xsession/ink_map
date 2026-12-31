import { partText } from './parts.ts';
import { usedFont } from './fonts.ts';
import { pageText } from './links.ts';
import { isClosed, textBox, wrap } from './shapes.ts';
import { bounds, contains, edgeCurve, edgeHeads, reach, shapePoints, inkAlpha, isBox, outline, overlaps, pathData, shapePath, union } from './ink.ts';
import type { Board, Box, Item, Shape } from './types.ts';

/** Inks are stored by name so drawings stay readable when the theme changes. */
export const INKS: Record<string, [light: string, dark: string]> = {
  ink: ['#17203a', '#e6eaf2'], blue: ['#1f56d8', '#7ea6ff'], red: ['#cc2f3f', '#ff8088'],
  green: ['#0f7f58', '#58cf9f'], orange: ['#c9660a', '#ffab57'], violet: ['#7a3cc4', '#c39bff'],
  yellow: ['#f2c200', '#ffd84a'], pink: ['#e0549b', '#ff90c4'],
};
export const isDark = () => document.documentElement.dataset.theme === 'dark';
/** The colour of the paper of the canvas, in the theme that is on or in the one asked for. */
export const paperColor = (dark = isDark()) => (dark === isDark() && getComputedStyle(document.documentElement).getPropertyValue('--paper').trim()) || (dark ? '#141414' : '#ffffff');
export const inkColor = (c: string, dark = isDark()) => INKS[c]?.[dark ? 1 : 0] ?? (/^#[0-9a-f]{3,8}$/i.test(c) ? c : INKS.ink[dark ? 1 : 0]);

const paths = new WeakMap<Item, Path2D>();
function pathOf(i: Item): Path2D | null {
  let p = paths.get(i);
  if (!p) {
    if (i.t === 'stroke') p = new Path2D(pathData(outline(i)));
    else if (i.t === 'shape') p = new Path2D(shapePath(i));
    else return null;
    paths.set(i, p);
  }
  return p;
}

/** How strongly a colour of its own fills a shape, so that what is written in it stays readable in light and dark. */
export const FILL = 0.3, SHAPE_FONT = '500 14px sans-serif', SHAPE_LINE = 18;
/** The lines of the text of a shape, each with the point its middle stands at. */
export function shapeLines(s: Shape, width: (t: string) => number): { text: string; x: number; y: number }[] {
  if (!s.text) return [];
  const b = textBox(s), lines = wrap(s.text, b.w, width), top = b.y + b.h / 2 - ((lines.length - 1) * SHAPE_LINE) / 2;
  return lines.map((text, k) => ({ text, x: b.x + b.w / 2, y: top + k * SHAPE_LINE }));
}
export function edgesOf(items: Item[]) {
  // What lies in a hidden layer is not there, and neither are the arrows to it.
  const boxes = new Map(items.filter(i => i.t !== 'edge' && !i.off).map(i => [i.id, i]));
  return items.flatMap(e => {
    if (e.t !== 'edge') return [];
    const a = boxes.get(e.from), b = boxes.get(e.to);
    if (!a || !b) return [];
    const round = (i: Item) => i.t === 'shape' && i.kind === 'ellipse', l = edgeCurve(bounds(a), bounds(b), { kind: e.kind, sa: e.sa, sb: e.sb, ra: round(a), rb: round(b), via: e.via });
    // A turned shape is met at its outline, not at the box around it.
    let line = l;
    if (a.t === 'shape' && a.rot) line = reach(line, shapePoints(a), [a.x + a.w / 2, a.y + a.h / 2], false);
    if (b.t === 'shape' && b.rot) line = reach(line, shapePoints(b), [b.x + b.w / 2, b.y + b.h / 2], true);
    return [{ e, ...line, heads: edgeHeads(line, e.heads, 11, e.head) }];
  });
}
export function linkGroups(items: Item[]): { link: string; box: Box }[] {
  const groups = new Map<string, { link: string; boxes: Box[] }>();
  for (const i of items) {
    if (!i.link || i.t === 'edge') continue;
    const k = i.lg ?? i.id, g = groups.get(k);
    if (g) g.boxes.push(bounds(i)); else groups.set(k, { link: i.link, boxes: [bounds(i)] });
  }
  return [...groups.values()].map(g => ({ link: g.link, box: union(g.boxes)! }));
}

/** PDF pages are always white, so ink on them uses the light theme's colours. */
export function themeAt(items: Item[], dark: boolean): (b: Box) => boolean {
  const pages = dark ? items.filter(i => i.t === 'pdf').map(bounds) : [];
  return b => dark && !pages.some(p => contains(p, b.x + b.w / 2, b.y + b.h / 2));
}
/** Draw ink, shapes and connectors in world coordinates. `under` holds the pages they lie on. */
export function drawInk(ctx: CanvasRenderingContext2D, items: Item[], view?: Box, under = items, fade?: (i: Item) => number) {
  const dark = isDark(), at = themeAt(under, dark);
  ctx.lineCap = ctx.lineJoin = 'round';
  // Highlighter goes first so it never covers pen ink.
  for (const pass of ['marker', 'rest']) for (const i of items) {
    if (i.t !== 'stroke' && i.t !== 'shape') continue;
    const marker = i.t === 'stroke' && i.tool === 'marker';
    if (i.off || marker !== (pass === 'marker') || (view && !overlaps(bounds(i), view))) continue;
    const p = pathOf(i)!;
    ctx.globalAlpha = (i.t === 'stroke' ? inkAlpha(i) : 1) * (fade?.(i) ?? 1);
    if (!ctx.globalAlpha) continue;
    const color = inkColor(i.c, at(bounds(i)));
    if (i.t === 'stroke') { ctx.fillStyle = color; ctx.fill(p); }
    else { ctx.strokeStyle = color; ctx.lineWidth = i.sw;
      const turned = i.rot ? (ctx.save(), ctx.translate(i.x + i.w / 2, i.y + i.h / 2), ctx.rotate((i.rot * Math.PI) / 180), ctx.translate(-i.x - i.w / 2, -i.y - i.h / 2), true) : false;
      if (i.fc || i.fill) { const a = ctx.globalAlpha; ctx.fillStyle = i.fc ? inkColor(i.fc, at(bounds(i))) : color; ctx.globalAlpha = a * (i.fc ? FILL : 0.18); ctx.fill(p); ctx.globalAlpha = a; }
      if (i.dash) ctx.setLineDash([8, 6]); ctx.stroke(p); ctx.setLineDash([]);
      if (i.text && isClosed(i.kind)) { ctx.fillStyle = color; ctx.font = SHAPE_FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; for (const l of shapeLines(i, t => ctx.measureText(t).width)) ctx.fillText(l.text, l.x, l.y); ctx.textAlign = 'start'; ctx.textBaseline = 'alphabetic'; }
      if (turned) { const al = ctx.globalAlpha; ctx.restore(); ctx.globalAlpha = al; ctx.lineCap = ctx.lineJoin = 'round'; } if (i.frame && i.label) { const b = bounds(i); ctx.fillStyle = color; ctx.font = '600 13px sans-serif'; ctx.fillText(i.label, b.x + 2, b.y - 7); } }
  }
  ctx.globalAlpha = 1;
  ctx.lineWidth = 2;
  for (const { e, d, heads, mid } of edgesOf(items)) {
    ctx.strokeStyle = inkColor(e.c, dark);
    if (e.dash) ctx.setLineDash([7, 6]);
    ctx.stroke(new Path2D(d)); ctx.setLineDash([]);
    if (heads) { const hp = new Path2D(heads); if (e.head) { ctx.fillStyle = ctx.strokeStyle; ctx.fill(hp); } ctx.stroke(hp); }
    if (e.label) {
      // The label stands on the line, on a patch of the paper's colour so the line does not cross it.
      ctx.font = '500 13px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const w = ctx.measureText(e.label).width + 10;
      ctx.fillStyle = paperColor(dark); ctx.fillRect(mid[0] - w / 2, mid[1] - 10, w, 20);
      ctx.fillStyle = inkColor(e.c, dark); ctx.fillText(e.label, mid[0], mid[1] + 0.5);
    }
  }
  ctx.lineWidth = 2;
  ctx.fillStyle = ctx.strokeStyle = inkColor('blue', dark);
  ctx.font = '17px sans-serif'; ctx.textAlign = 'right'; ctx.textBaseline = 'top';
  for (const i of items) if (i.mark && i.t !== 'edge' && !i.off) { const b = bounds(i); if (!view || overlaps({ x: b.x - 30, y: b.y, w: b.w + 30, h: 24 }, view)) ctx.fillText(i.mark, b.x - 5, b.y - 1); }
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  for (const { box } of linkGroups(items)) {
    const y = box.y + box.h + 5;
    ctx.lineWidth = 1.5;
    ctx.setLineDash([1, 5]);
    ctx.beginPath(); ctx.moveTo(box.x, y); ctx.lineTo(box.x + box.w, y); ctx.stroke();
    ctx.setLineDash([]);
    ctx.stroke(new Path2D(`M${box.x + box.w + 5} ${y}l7 -7m-6 0h6v6`));
  }
}

export const contentBox = (items: Item[]) => union(items.filter(i => i.t !== 'edge').map(bounds));
const plain = (md: string) => md.replace(/!?\[\[([^[\]|\n]+)(?:\|([^[\]\n]+))?\]\]/g, (_, a, b) => b ?? a).replace(/^\s*(?:#{1,6}\s+|[-*+] (?:\[[ xX]\] )?|>\s?)/gm, '').replace(/[*_`~]/g, '');

function lines(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, w: number, h: number, size: number) {
  let ty = y + size;
  for (const para of plain(text).split('\n')) {
    let line = '';
    if (!para.trim()) { ty += size * 0.5; continue; }
    for (const word of para.split(/\s+/)) {
      const next = line ? `${line} ${word}` : word;
      if (line && ctx.measureText(next).width > w) { if (ty > y + h) return; ctx.fillText(line, x, ty); ty += size * 1.4; line = word; }
      else line = next;
    }
    if (ty > y + h) return;
    ctx.fillText(line, x, ty, w);
    ty += size * 1.4;
  }
}

/** Small picture of a note: its canvas if it has one, otherwise its text. */
export function thumbnail(board: Board, text: string, w: number, h: number, pics: Map<string, CanvasImageSource> = new Map(), dpr = 2): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  cv.width = w * dpr; cv.height = h * dpr;
  const ctx = cv.getContext('2d')!, dark = isDark(), first = board.items.find(i => i.t === 'pdf'), box = first ? bounds(first) : contentBox(board.items);
  ctx.scale(dpr, dpr);
  const ink = inkColor('ink', dark);
  if (!box) {
    ctx.fillStyle = ink; ctx.globalAlpha = 0.75;
    ctx.font = `11px ${usedFont('read')}`;
    lines(ctx, pageText(text), 12, 10, w - 24, h - 24, 11);
    return cv;
  }
  const z = Math.min((w - 16) / box.w, (h - 16) / box.h, 1.2);
  ctx.translate(w / 2 - (box.x + box.w / 2) * z, h / 2 - (box.y + box.h / 2) * z);
  ctx.scale(z, z);
  for (const i of board.items) if (isBox(i)) {
    const pic = pics.get(i.id);
    if (pic) { ctx.globalAlpha = 1; ctx.drawImage(pic, i.x, i.y, i.w, i.h); continue; }
    ctx.fillStyle = inkColor(i.t === 'card' ? i.c : 'ink', dark);
    ctx.globalAlpha = 0.1;
    ctx.beginPath(); ctx.roundRect(i.x, i.y, i.w, i.h, 8); ctx.fill();
    ctx.globalAlpha = 0.85; ctx.fillStyle = ink;
    ctx.font = `15px ${usedFont('read')}`;
    const t = i.t === 'card' ? i.text : i.t === 'doc' ? partText(text, i.part) : i.t === 'note' ? i.note : i.t === 'file' ? i.name : '';
    lines(ctx, t, i.x + 14, i.y + 10, i.w - 28, i.h - 24, 15);
  }
  ctx.globalAlpha = 1;
  drawInk(ctx, board.items);
  return cv;
}

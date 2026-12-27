import { arrowHead, bounds, edgeCurve, isBox, outline, overlaps, pathData, shapePath, union } from './ink.ts';
import type { Board, Box, Item } from './types.ts';

/** Inks are stored by name so drawings stay readable when the theme changes. */
export const INKS: Record<string, [light: string, dark: string]> = {
  ink: ['#17203a', '#e6eaf2'], blue: ['#1f56d8', '#7ea6ff'], red: ['#cc2f3f', '#ff8088'],
  green: ['#0f7f58', '#58cf9f'], orange: ['#c9660a', '#ffab57'], violet: ['#7a3cc4', '#c39bff'],
  yellow: ['#f2c200', '#ffd84a'], pink: ['#e0549b', '#ff90c4'],
};
export const isDark = () => document.documentElement.dataset.theme === 'dark';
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

export function edgesOf(items: Item[]) {
  const boxes = new Map(items.filter(i => i.t !== 'edge').map(i => [i.id, i]));
  return items.flatMap(e => {
    if (e.t !== 'edge') return [];
    const a = boxes.get(e.from), b = boxes.get(e.to);
    return a && b ? [{ e, ...edgeCurve(bounds(a), bounds(b)) }] : [];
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

/** Draw ink, shapes and connectors in world coordinates. */
export function drawInk(ctx: CanvasRenderingContext2D, items: Item[], view?: Box, fade?: Set<string>) {
  const dark = isDark();
  ctx.lineCap = ctx.lineJoin = 'round';
  // Highlighter goes first so it never covers pen ink.
  for (const pass of ['marker', 'rest']) for (const i of items) {
    if (i.t !== 'stroke' && i.t !== 'shape') continue;
    const marker = i.t === 'stroke' && i.tool === 'marker';
    if (marker !== (pass === 'marker') || (view && !overlaps(bounds(i), view))) continue;
    const p = pathOf(i)!;
    ctx.globalAlpha = (marker ? 0.38 : 1) * (fade?.has(i.id) ? 0.25 : 1);
    if (i.t === 'stroke') { ctx.fillStyle = inkColor(i.c, dark); ctx.fill(p); }
    else { ctx.strokeStyle = inkColor(i.c, dark); ctx.lineWidth = i.sw; ctx.stroke(p); }
  }
  ctx.globalAlpha = 1;
  ctx.lineWidth = 2;
  for (const { e, d, end, angle } of edgesOf(items)) {
    ctx.strokeStyle = inkColor(e.c, dark);
    ctx.stroke(new Path2D(d + arrowHead(end[0], end[1], angle, 11)));
  }
  ctx.fillStyle = ctx.strokeStyle = inkColor('blue', dark);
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
export function thumbnail(board: Board, text: string, w: number, h: number, dpr = 2): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  cv.width = w * dpr; cv.height = h * dpr;
  const ctx = cv.getContext('2d')!, dark = isDark(), box = contentBox(board.items);
  ctx.scale(dpr, dpr);
  const ink = inkColor('ink', dark);
  if (!box) {
    ctx.fillStyle = ink; ctx.globalAlpha = 0.75;
    ctx.font = '11px "Literata Variable", serif';
    lines(ctx, text, 12, 10, w - 24, h - 24, 11);
    return cv;
  }
  const z = Math.min((w - 16) / box.w, (h - 16) / box.h, 1.2);
  ctx.translate(w / 2 - (box.x + box.w / 2) * z, h / 2 - (box.y + box.h / 2) * z);
  ctx.scale(z, z);
  for (const i of board.items) if (isBox(i)) {
    ctx.fillStyle = inkColor(i.t === 'card' ? i.c : 'ink', dark);
    ctx.globalAlpha = 0.1;
    ctx.beginPath(); ctx.roundRect(i.x, i.y, i.w, i.h, 8); ctx.fill();
    ctx.globalAlpha = 0.85; ctx.fillStyle = ink;
    ctx.font = '15px "Literata Variable", serif';
    const t = i.t === 'card' ? i.text : i.t === 'doc' ? text : i.t === 'note' ? i.note : '';
    lines(ctx, t, i.x + 14, i.y + 10, i.w - 28, i.h - 24, 15);
  }
  ctx.globalAlpha = 1;
  drawInk(ctx, board.items);
  return cv;
}

const esc = (s: string) => s.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
/** Standalone SVG. `html` holds rendered markup for cards, keyed by item id. */
export function toSVG(board: Board, html: Map<string, string>, images: Map<string, string>, css: string): string {
  const box = contentBox(board.items) ?? { x: 0, y: 0, w: 100, h: 100 }, pad = 24, dark = isDark();
  const out: string[] = [];
  for (const i of board.items) if (isBox(i)) {
    if (i.t === 'image') { out.push(`<image x="${i.x}" y="${i.y}" width="${i.w}" height="${i.h}" href="${esc(images.get(i.src) ?? '')}"/>`); continue; }
    out.push(`<rect x="${i.x}" y="${i.y}" width="${i.w}" height="${i.h}" rx="8" fill="${inkColor(i.t === 'card' ? i.c : 'ink', dark)}" fill-opacity=".1"/>`,
      `<foreignObject x="${i.x}" y="${i.y}" width="${i.w}" height="${i.h}">${html.get(i.id) ?? ''}</foreignObject>`);
  }
  for (const marker of [true, false]) for (const i of board.items) {
    if (i.t === 'stroke' && (i.tool === 'marker') === marker) out.push(`<path d="${pathData(outline(i))}" fill="${inkColor(i.c, dark)}"${marker ? ' fill-opacity=".38"' : ''}/>`);
    if (i.t === 'shape' && !marker) out.push(`<path d="${shapePath(i)}" fill="none" stroke="${inkColor(i.c, dark)}" stroke-width="${i.sw}" stroke-linecap="round" stroke-linejoin="round"/>`);
  }
  for (const { e, d, end, angle } of edgesOf(board.items)) out.push(`<path d="${d}${arrowHead(end[0], end[1], angle, 11)}" fill="none" stroke="${inkColor(e.c, dark)}" stroke-width="2" stroke-linecap="round"/>`);
  const [x, y, w, h] = [box.x - pad, box.y - pad, box.w + pad * 2, box.h + pad * 2].map(Math.round);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${x} ${y} ${w} ${h}"><style>${css.replace(/[<&]/g, '')}</style><rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${dark ? '#121722' : '#fbfcfa'}"/>${out.join('')}</svg>`;
}

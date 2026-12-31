import interExt from '@fontsource-variable/inter/files/inter-latin-ext-wght-normal.woff2?url';
import inter from '@fontsource-variable/inter/files/inter-latin-wght-normal.woff2?url';
import literataExt from '@fontsource-variable/literata/files/literata-latin-ext-wght-normal.woff2?url';
import literata from '@fontsource-variable/literata/files/literata-latin-wght-normal.woff2?url';
import { isClosed } from './shapes.ts';
import { bounds, inkAlpha, isBox, outline, overlaps, pathData, shapePath } from './ink.ts';
import { pageMatrix, renderPdf } from './pdf.ts';
import { contentBox, edgesOf, FILL, inkColor, paperColor, SHAPE_FONT, shapeLines, INKS, isDark, themeAt } from './render.ts';
import type { Board, Box, BoxItem, Item, PdfPage } from './types.ts';

/** The width of a piece of the text of a shape, as the canvas measures it. */
const measure = (() => { let g: CanvasRenderingContext2D | null = null; return (t: string) => { g ??= document.createElement('canvas').getContext('2d')!; g.font = SHAPE_FONT; return g.measureText(t).width; }; })();
const esc = (s: string) => s.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
const n = (v: number) => Math.round(v * 100) / 100;

export async function dataURL(url: string): Promise<string> {
  const b = await (await fetch(url)).blob();
  return new Promise((ok, no) => { const f = new FileReader(); f.onload = () => ok(f.result as string); f.onerror = () => no(f.error); f.readAsDataURL(b); });
}

/** Turn laid-out HTML into plain SVG, so any vector editor can open it. */
async function flatten(el: HTMLElement, ox: number, oy: number): Promise<string> {
  const out: string[] = [], o = el.getBoundingClientRect(), g = document.createElement('canvas').getContext('2d')!;
  const X = (v: number) => n(v - o.left + ox), Y = (v: number) => n(v - o.top + oy);
  const text = (s: string, r: DOMRect, css: CSSStyleDeclaration, fit = true) => {
    const size = parseFloat(css.fontSize);
    g.font = `${css.fontStyle} ${css.fontWeight} ${css.fontSize} ${css.fontFamily}`;
    const m = g.measureText('x'), mid = (r.top + r.bottom) / 2, base = mid + (m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2;
    const deco = [css.textDecorationLine.includes('underline') && 'underline', css.textDecorationLine.includes('line-through') && 'line-through'].filter(Boolean).join(' ');
    const family = /^(ui-)?mono/i.test(css.fontFamily) ? 'monospace' : /^["']?instrument/i.test(css.fontFamily) ? 'sans-serif' : /^["']?literata/i.test(css.fontFamily) ? 'Literata, Georgia, serif' : /^["']?inter\b/i.test(css.fontFamily) ? 'Inter, system-ui, sans-serif' : css.fontFamily.replace(/["&<>]/g, c => (c === '"' ? "'" : ''));
    out.push(`<text x="${X(r.left)}" y="${Y(base)}" font-family="${family}" font-size="${n(size)}" font-weight="${css.fontWeight}"${css.fontStyle === 'italic' ? ' font-style="italic"' : ''}${deco ? ` text-decoration="${deco}"` : ''} fill="${css.color}"${fit && s.length > 1 ? ` textLength="${n(r.width)}" lengthAdjust="spacingAndGlyphs"` : ''} xml:space="preserve">${esc(s)}</text>`);
  };
  const walk = async (node: Node): Promise<void> => {
    if (node.nodeType === Node.TEXT_NODE) {
      const css = getComputedStyle(node.parentElement!), s = node.nodeValue!, range = document.createRange();
      // One <text> per visual line: gather characters until the line changes.
      let from = -1, line: DOMRect | null = null;
      const flush = (to: number) => {
        if (from < 0 || !line) return;
        range.setStart(node, from); range.setEnd(node, to);
        const t = s.slice(from, to).replace(/\s+/g, ' ');
        if (t.trim()) text(t.trimEnd(), new DOMRect(line.left, line.top, line.width, line.height), css);
        from = -1; line = null;
      };
      for (let i = 0; i < s.length; i++) {
        range.setStart(node, i); range.setEnd(node, i + 1);
        const r = range.getClientRects()[0];
        if (!r || !r.width) continue;
        if (line && Math.abs(r.top - line.top) > r.height / 2) flush(i);
        if (from < 0) { if (!s[i].trim()) continue; from = i; line = new DOMRect(r.left, r.top, r.width, r.height); }
        else if (s[i].trim()) line!.width = r.right - line!.left;
      }
      flush(s.length);
      return;
    }
    if (node instanceof MathMLElement) {
      const r = node.getBoundingClientRect(), ink = getComputedStyle(node).color;
      if (node.localName === 'mfrac') { const top = node.firstElementChild!.getBoundingClientRect(), low = node.lastElementChild!.getBoundingClientRect(); out.push(`<rect x="${X(r.left)}" y="${Y((top.bottom + low.top) / 2)}" width="${n(r.width)}" height="1" fill="${ink}"/>`); }
      if (node.localName === 'msqrt') out.push(`<path d="M${X(r.left)} ${Y(r.top + r.height * 0.6)}l4 0l4 ${n(r.height * 0.35)}L${X(r.left + 12)} ${Y(r.top + 1)}H${X(r.right)}" fill="none" stroke="${ink}"/>`);
      for (const k of node.childNodes) await walk(k);
      return;
    }
    if (!(node instanceof HTMLElement)) {
      if (node instanceof SVGElement) {
        const r = node.getBoundingClientRect(), css = getComputedStyle(node.parentElement!);
        if (r.width) out.push(`<svg x="${X(r.left)}" y="${Y(r.top)}" width="${n(r.width)}" height="${n(r.height)}" viewBox="${esc(node.getAttribute('viewBox') ?? '0 0 24 24')}" fill="none" stroke="${css.color}" stroke-width="1.7">${[...node.querySelectorAll('path')].map(p => `<path d="${esc(p.getAttribute('d') ?? '')}"/>`).join('')}</svg>`);
      }
      return;
    }
    const r = node.getBoundingClientRect(), css = getComputedStyle(node), at = `x="${X(r.left)}" y="${Y(r.top)}" width="${n(r.width)}" height="${n(r.height)}"`;
    if (css.display === 'none' || css.visibility === 'hidden') return;
    if (node instanceof HTMLInputElement) {
      out.push(`<rect ${at} rx="3" fill="none" stroke="${css.color}" stroke-width="1.3"/>`);
      if (node.checked) out.push(`<path d="M${X(r.left + r.width * 0.22)} ${Y(r.top + r.height * 0.52)}l${n(r.width * 0.2)} ${n(r.height * 0.22)}l${n(r.width * 0.38)} ${n(-r.height * 0.46)}" fill="none" stroke="${css.color}" stroke-width="2"/>`);
      return;
    }
    if (node instanceof HTMLImageElement) {
      const src = node.src.startsWith('data:') ? node.src : new URL(node.src).origin === location.origin ? await dataURL(node.src).catch(() => '') : '';
      if (src && r.width) out.push(`<image ${at} href="${esc(src)}"/>`);
      return;
    }
    if (node !== el && r.width) {
      if (css.backgroundColor !== 'rgba(0, 0, 0, 0)') out.push(`<rect ${at} rx="${parseFloat(css.borderTopLeftRadius) || 0}" fill="${css.backgroundColor}"/>`);
      if (node.matches('td,th')) out.push(`<rect ${at} fill="none" stroke="${css.borderTopColor}"/>`);
      if (node.matches('blockquote')) out.push(`<rect x="${X(r.left)}" y="${Y(r.top)}" width="3" height="${n(r.height)}" fill="${css.borderLeftColor}"/>`);
      if (node.matches('hr')) out.push(`<rect x="${X(r.left)}" y="${Y(r.top)}" width="${n(r.width)}" height="1" fill="${css.color}"/>`);
      if (node.matches('li:not(.task)')) {
        const list = node.parentElement as HTMLOListElement, mark = list.tagName === 'OL' ? `${(list.start || 1) + [...list.children].indexOf(node)}.` : '•';
        const h = parseFloat(css.lineHeight) || 24, size = parseFloat(css.fontSize);
        text(mark, new DOMRect(r.left - size * (mark === '•' ? 0.95 : 0.6 + mark.length * 0.5), r.top, size, h), css, false);
      }
    }
    for (const k of node.childNodes) await walk(k);
  };
  await walk(el);
  return out.join('');
}

/** Lay boxes out off screen at full size, whatever the canvas is showing. */
async function boxes(board: Board, live: Map<string, HTMLElement>, dark: boolean): Promise<string> {
  const host = document.createElement('div'), out: string[] = [];
  host.style.cssText = 'position:fixed;left:-30000px;top:0;visibility:visible';
  if (!dark) {
    for (const [k, v] of Object.entries({ text: '#141414', muted: '#6f6f76', faint: '#a3a3a8', line: '#e3e2e4', hover: '#f0f0f1', raised: '#ffffff', paper: '#ffffff' })) host.style.setProperty(`--${k}`, v);
    for (const [k, v] of Object.entries(INKS)) host.style.setProperty(`--c-${k}`, v[0]);
    host.style.color = '#17203a';
  }
  document.body.append(host);
  try {
    for (const i of board.items) {
      if (!isBox(i)) continue;
      const at = `x="${i.x}" y="${i.y}" width="${i.w}" height="${i.h}"`;
      if (i.t === 'image') { out.push(`<image ${at} preserveAspectRatio="none" href="${esc(await dataURL('/vault/' + i.src).catch(() => ''))}"/>`); continue; }
      if (i.t === 'pdf') { out.push(`<image ${at} href="${(await renderPdf(i.src, i.page, Math.min(2000, i.w * 2))).toDataURL('image/jpeg', 0.9)}"/>`); continue; }
      const from = live.get(i.id);
      if (!from) continue;
      out.push(`<rect ${at} rx="9" fill="${inkColor(tint(i), dark)}" fill-opacity="0.09"/>`);
      const el = from.cloneNode(true) as HTMLElement, pics = from.querySelectorAll('canvas');
      el.querySelectorAll('canvas').forEach((c, k) => { const im = new Image(); im.src = pics[k].toDataURL(); im.style.cssText = 'width:100%;height:100%;object-fit:contain'; c.replaceWith(im); });
      el.style.cssText = `position:relative;box-sizing:border-box;width:${i.w}px;height:${i.t === 'note' ? i.h + 'px' : 'auto'}`;
      host.replaceChildren(el);
      await Promise.all([...el.querySelectorAll('img')].map(im => im.decode().catch(() => {})));
      out.push(await flatten(el, i.x, i.y));
    }
  } finally { host.remove(); }
  return out.join('');
}
const tint = (i: BoxItem) => (i.t === 'card' ? i.c : 'ink');

export async function exportSVG(board: Board, live: Map<string, HTMLElement>, o: { bare?: boolean } = {}): Promise<string> {
  // What lies in a hidden layer is not exported.
  if (board.items.some(i => i.off)) board = { ...board, items: board.items.filter(i => !i.off) };
  const box = contentBox(board.items) ?? { x: 0, y: 0, w: 100, h: 100 }, pad = o.bare ? 0 : 24, dark = !o.bare && isDark();
  const face = (family: string, src: string, range: string) => `@font-face{font-family:${family};font-weight:100 900;src:url(${src}) format('woff2');unicode-range:${range}}`;
  const out = [await boxes(board, live, dark)], at = themeAt(board.items, dark);
  for (const marker of [true, false]) for (const i of board.items) {
    if (i.t === 'stroke' && (i.tool === 'marker') === marker) out.push(`<path d="${pathData(outline(i))}" fill="${inkColor(i.c, at(bounds(i)))}"${inkAlpha(i) < 1 ? ` fill-opacity="${inkAlpha(i)}"` : ''}/>`);
    if (!marker && i.mark && i.t !== 'edge') { const b = bounds(i); out.push(`<text x="${n(b.x - 5)}" y="${n(b.y + 15)}" text-anchor="end" font-family="sans-serif" font-size="17">${esc(i.mark)}</text>`); }
    if (i.t === 'shape' && !marker) {
      const ink = inkColor(i.c, at(bounds(i)));
      if (i.rot) out.push(`<g transform="rotate(${n(i.rot)} ${n(i.x + i.w / 2)} ${n(i.y + i.h / 2)})">`);
      out.push(`<path d="${shapePath(i)}" fill="${i.fc ? inkColor(i.fc, at(bounds(i))) : i.fill ? ink : 'none'}" fill-opacity="${i.fc ? FILL : 0.18}" stroke="${ink}" stroke-width="${i.sw}" stroke-linecap="round" stroke-linejoin="round"${i.dash ? ' stroke-dasharray="8 6"' : ''}/>`);
      if (i.text && isClosed(i.kind)) out.push(`<text text-anchor="middle" font-family="sans-serif" font-size="14" font-weight="500" fill="${ink}">${shapeLines(i, measure).map(l => `<tspan x="${n(l.x)}" y="${n(l.y + 5)}">${esc(l.text)}</tspan>`).join('')}</text>`);
      if (i.rot) out.push('</g>');
    }
  }
  for (const { e, d, heads, mid } of edgesOf(board.items)) {
    const ink = inkColor(e.c, dark);
    out.push(`<path d="${d}" fill="none" stroke="${ink}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"${e.dash ? ' stroke-dasharray="7 6"' : ''}/>`);
    if (heads) out.push(`<path d="${heads}" fill="${e.head ? ink : 'none'}" stroke="${ink}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`);
    if (e.label) out.push(`<text x="${n(mid[0])}" y="${n(mid[1] + 4.5)}" text-anchor="middle" font-family="sans-serif" font-size="13" font-weight="500" fill="${ink}" stroke="${paperColor(dark)}" stroke-width="5" stroke-linejoin="round" paint-order="stroke">${esc(e.label)}</text>`);
  }
  const [x, y, w, h] = [box.x - pad, box.y - pad, box.w + pad * 2, box.h + pad * 2].map(Math.round);
  // The picture carries the fonts its text is written in, so that it looks the same where they are not installed.
  const body = out.join(''), faces: string[] = [];
  for (const [family, a, b] of [['Inter', inter, interExt], ['Literata', literata, literataExt]]) if (body.includes(`font-family="${family},`)) { const [latin, ext] = await Promise.all([dataURL(a), dataURL(b)]); faces.push(face(family, latin, 'U+0-FF,U+2000-206F'), face(family, ext, 'U+100-2AF')); }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${x} ${y} ${w} ${h}"><style>${faces.join('')}</style>${o.bare ? '' : `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${dark ? '#141414' : '#ffffff'}"/>`}${body}</svg>`;
}

export async function svgToPNG(svg: string, scale = 2): Promise<Blob> {
  const im = new Image(); im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg); await im.decode();
  const z = Math.min(scale, 8000 / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement('canvas');
  c.width = im.naturalWidth * z; c.height = im.naturalHeight * z;
  c.getContext('2d')!.drawImage(im, 0, 0, c.width, c.height);
  return new Promise((ok, no) => c.toBlob(b => (b ? ok(b) : no(new Error('PNG export failed'))), 'image/png'));
}

/**
 * PDF with the original pages untouched and ink drawn on top as vectors. Without
 * imported pages the whole canvas becomes one page. Cards are added as pictures.
 */
export const SHEETS: Record<string, [name: string, w: number, h: number]> = { a4: ['A4', 595.28, 841.89], a5: ['A5', 419.53, 595.28], letter: ['US Letter', 612, 792] };
/** Cut a tall drawing into pages, between lines of writing wherever one fits. */
export function pageBreaks(boxes: Box[], top: number, bottom: number, tall: number): number[] {
  const out = [top];
  while (bottom - out.at(-1)! > tall + 0.5) {
    const from = out.at(-1)!, limit = from + tall;
    // The lowest line that crosses nothing, as long as the page stays at least a third full.
    const free = boxes.flatMap(b => [b.y - 2, b.y + b.h + 2]).filter(y => y > from + tall / 3 && y <= limit && !boxes.some(b => b.y < y - 1 && b.y + b.h > y + 1 && b.h < tall));
    out.push(free.length ? Math.max(...free) : limit);
  }
  return [...out, bottom];
}
export async function exportPDF(board: Board, live: Map<string, HTMLElement>, sheet?: string): Promise<Blob> {
  // What lies in a hidden layer is not exported.
  if (board.items.some(i => i.off)) board = { ...board, items: board.items.filter(i => !i.off) };
  const { PDFDocument, concatTransformationMatrix, popGraphicsState, pushGraphicsState, rgb, LineCapStyle } = await import('@cantoo/pdf-lib');
  const out = await PDFDocument.create(), pages = board.items.filter((i): i is PdfPage => i.t === 'pdf'), sources = new Map<string, Awaited<ReturnType<typeof PDFDocument.load>>>();
  const color = (c: string) => { const v = parseInt(inkColor(c, false).slice(1), 16); return rgb((v >> 16) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255); };
  type Page = ReturnType<typeof out.addPage>;
  /** `m` maps canvas points relative to `box` to PDF units. */
  const paint = async (page: Page, items: Item[], box: Box, m: number[]) => {
    const [a, b, c, d] = m, e = m[4] - a * box.x - c * box.y, f = m[5] - b * box.x - d * box.y;
    page.pushOperators(pushGraphicsState(), concatTransformationMatrix(a, b, -c, -d, e, f));
    for (const i of items) if (isBox(i) && i.t !== 'pdf') {
      const png = await out.embedPng(await (await svgToPNG(await exportSVG({ ...board, items: [i] }, live, { bare: true }), 3)).arrayBuffer());
      if (i.t !== 'image') page.drawRectangle({ x: i.x, y: -i.y - i.h, width: i.w, height: i.h, color: rgb(1, 1, 1) });
      page.drawImage(png, { x: i.x, y: -i.y - i.h, width: i.w, height: i.h });
    }
    for (const marker of [true, false]) for (const i of items) {
      if (i.t === 'stroke' && (i.tool === 'marker') === marker) page.drawSvgPath(pathData(outline(i)), { x: 0, y: 0, color: color(i.c), opacity: inkAlpha(i) });
      if (i.t === 'shape' && !marker && i.rot) {
        // A turned shape goes in as a picture of itself.
        const b = bounds(i), png = await out.embedPng(await (await svgToPNG(await exportSVG({ ...board, items: [i] }, live, { bare: true }), 3)).arrayBuffer());
        page.drawImage(png, { x: b.x, y: -b.y - b.h, width: b.w, height: b.h });
      } else if (i.t === 'shape' && !marker) {
        page.drawSvgPath(shapePath(i), { x: 0, y: 0, borderColor: color(i.c), borderWidth: i.sw, borderLineCap: LineCapStyle.Round, ...(i.dash && { borderDashArray: [8, 6] }), ...(i.fc ? { color: color(i.fc), opacity: FILL } : i.fill ? { color: color(i.c), opacity: 0.18 } : {}) });
        // What is written in a shape goes in as a picture, so any script looks as it does on the canvas.
        if (i.text && isClosed(i.kind)) {
          const b = bounds(i), lines = shapeLines(i, measure);
          const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.ceil(b.w)}" height="${Math.ceil(b.h)}" viewBox="${b.x} ${b.y} ${Math.ceil(b.w)} ${Math.ceil(b.h)}"><text text-anchor="middle" font-family="sans-serif" font-size="14" font-weight="500" fill="${inkColor(i.c, false)}">${lines.map(l => `<tspan x="${n(l.x)}" y="${n(l.y + 5)}">${esc(l.text)}</tspan>`).join('')}</text></svg>`;
          page.drawImage(await out.embedPng(await (await svgToPNG(svg, 3)).arrayBuffer()), { x: b.x, y: -b.y - Math.ceil(b.h), width: Math.ceil(b.w), height: Math.ceil(b.h) });
        }
      }
    }
    for (const x of edgesOf(board.items)) if (items.includes(x.e)) {
      page.drawSvgPath(x.d, { x: 0, y: 0, borderColor: color(x.e.c), borderWidth: 2, borderLineCap: LineCapStyle.Round, ...(x.e.dash && { borderDashArray: [7, 6] }) });
      if (x.heads) page.drawSvgPath(x.heads, { x: 0, y: 0, borderColor: color(x.e.c), borderWidth: 2, borderLineCap: LineCapStyle.Round, ...(x.e.head && { color: color(x.e.c) }) });
      // What is written on an arrow goes in as a small picture on white, so any script is kept as it looks on the canvas.
      if (x.e.label) {
        const g = document.createElement('canvas').getContext('2d')!; g.font = '500 13px sans-serif';
        const w = Math.ceil(g.measureText(x.e.label).width) + 10, hh = 20;
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${hh}" viewBox="0 0 ${w} ${hh}"><rect width="${w}" height="${hh}" fill="#ffffff"/><text x="${w / 2}" y="14.5" text-anchor="middle" font-family="sans-serif" font-size="13" font-weight="500" fill="${inkColor(x.e.c, false)}">${esc(x.e.label)}</text></svg>`;
        page.drawImage(await out.embedPng(await (await svgToPNG(svg, 3)).arrayBuffer()), { x: x.mid[0] - w / 2, y: -x.mid[1] - hh / 2, width: w, height: hh });
      }
    }
    page.pushOperators(popGraphicsState());
  };
  // Something lying across two pages is drawn on both.
  const all = board.items.filter(i => i.t !== 'pdf'), rest = new Set(all);
  const edgeBoxes = new Map(edgesOf(board.items).map(x => { const X = x.pts.filter((_, k) => k % 2 === 0), Y = x.pts.filter((_, k) => k % 2); return [x.e.id, { x: Math.min(...X), y: Math.min(...Y), w: Math.max(...X) - Math.min(...X) + 1, h: Math.max(...Y) - Math.min(...Y) + 1 }]; }));
  const boxOf = (i: Item) => (i.t === 'edge' ? edgeBoxes.get(i.id) : bounds(i));
  for (const p of pages) {
    let src = sources.get(p.src);
    if (!src) sources.set(p.src, (src = await PDFDocument.load(await (await fetch('/vault/' + p.src)).arrayBuffer())));
    const [page] = await out.copyPages(src, [p.page - 1]);
    out.addPage(page);
    const on = all.filter(i => { const b = boxOf(i); return b && overlaps(b, p); });
    await paint(page, on, p, await pageMatrix(p.src, p.page, p.w));
    for (const i of on) rest.delete(i);
  }
  const box = contentBox([...rest]);
  if (box && sheet) {
    const [, W, H] = SHEETS[sheet], pad = 34, z = Math.min(0.75, (W - 2 * pad) / box.w), left = [...rest], cuts = pageBreaks(left.flatMap(i => boxOf(i) ?? []), box.y, box.y + box.h, (H - 2 * pad) / z);
    for (let k = 0; k + 1 < cuts.length; k++) {
      const part = { x: box.x, y: cuts[k], w: box.w, h: cuts[k + 1] - cuts[k] };
      await paint(out.addPage([W, H]), left.filter(i => { const b = boxOf(i); return b && b.y < part.y + part.h - 1 && b.y + b.h > part.y + 1; }), part, [z, 0, 0, -z, pad, H - pad]);
    }
  } else if (box) {
    // PDF pages are limited to 14400 units.
    const z = Math.min(0.75, 14000 / (box.w + 48), 14000 / (box.h + 48)), page = out.addPage([(box.w + 48) * z, (box.h + 48) * z]);
    await paint(page, [...rest], box, [z, 0, 0, -z, 24 * z, (box.h + 24) * z]);
  }
  return new Blob([(await out.save()) as BlobPart], { type: 'application/pdf' });
}

/**
 * The canvas as a draw.io file and back (diagrams.net, the mxGraph format). Shapes, text cards and arrows go across
 * with their text, their kind, their colours and what they join. Ink is no part of that format and stays behind.
 */
import { isBox } from './ink.ts';
import { isClosed } from './shapes.ts';
import { uid, type Board, type Edge, type Item, type Shape, type ShapeKind, type Side } from './types.ts';

const esc = (s: string) => s.replace(/[&<>"\n\t]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', '\n': '&#10;', '\t': '&#9;' } as Record<string, string>)[c]);
const KIND: Record<string, string> = { rect: 'rounded=0;', round: 'rounded=1;', ellipse: 'ellipse;', diamond: 'rhombus;', pill: 'rounded=1;arcSize=50;', para: 'shape=parallelogram;perimeter=parallelogramPerimeter;fixedSize=1;',
  hex: 'shape=hexagon;perimeter=hexagonPerimeter2;fixedSize=1;', tri: 'triangle;direction=north;', cyl: 'shape=cylinder3;boundedLbl=1;backgroundOutline=1;size=15;', doc: 'shape=document;boundedLbl=1;', note: 'shape=note;size=20;', cloud: 'ellipse;shape=cloud;' };
const SIDE: Record<Side, [number, number]> = { l: [0, 0.5], r: [1, 0.5], t: [0.5, 0], b: [0.5, 1] };
const ARROW = { open: 'open', block: 'block', diamond: 'diamond', dot: 'oval' };
const num = (n: number) => String(Math.round(n * 10) / 10);

/** The board as the text of a draw.io file. `color` turns a name of a colour into #rrggbb. */
export function toDrawio(board: Board, color: (c: string) => string, name = 'Page-1'): string { return `<mxfile host="InkMap">${diagram(board, color, name)}</mxfile>\n`; }
/** Several pages in one draw.io file. */
export function toDrawioPages(pages: { name: string; items: Item[] }[], color: (c: string) => string): string { return `<mxfile host="InkMap" pages="${pages.length}">${pages.map(p => diagram({ version: 1, paper: 'dots', items: p.items }, color, p.name)).join('')}</mxfile>\n`; }
function diagram(board: Board, color: (c: string) => string, name: string): string {
  const cells: string[] = [], known = new Set<string>();
  const vertex = (id: string, value: string, style: string, x: number, y: number, w: number, h: number) => { known.add(id); cells.push(`<mxCell id="${esc(id)}" value="${esc(value)}" style="${style}whiteSpace=wrap;html=0;" vertex="1" parent="1"><mxGeometry x="${num(x)}" y="${num(y)}" width="${num(w)}" height="${num(h)}" as="geometry"/></mxCell>`); };
  for (const i of board.items) {
    if (i.t === 'shape' && isClosed(i.kind)) {
      const x = Math.min(i.x, i.x + i.w), y = Math.min(i.y, i.y + i.h);
      vertex(i.id, i.text ?? (i.frame ? i.label ?? '' : ''), `${KIND[i.kind]}strokeColor=${color(i.c)};fontColor=${color(i.c)};strokeWidth=${num(i.sw)};fillColor=${i.fc ? color(i.fc) : i.fill ? color(i.c) : 'none'};${i.fc || i.fill ? `fillOpacity=${i.fc ? 30 : 18};` : ''}${i.dash ? 'dashed=1;' : ''}${i.frame ? 'verticalAlign=top;' : ''}${i.rot ? `rotation=${num(i.rot)};` : ''}`, x, y, Math.abs(i.w), Math.abs(i.h));
    } else if (isBox(i)) {
      const text = i.t === 'card' ? i.text : i.t === 'note' ? i.note : i.t === 'file' ? i.name : i.t === 'image' ? 'Picture' : i.t === 'pdf' ? `PDF page ${i.page}` : 'Page';
      vertex(i.id, text, `rounded=1;arcSize=8;strokeColor=#9a9a9f;fillColor=none;align=left;verticalAlign=top;spacing=8;`, i.x, i.y, i.w, i.h);
    }
  }
  for (const i of board.items) {
    if (i.t === 'shape' && !isClosed(i.kind)) {
      cells.push(`<mxCell id="${esc(i.id)}" value="" style="endArrow=${i.kind === 'arrow' ? 'open' : 'none'};html=0;strokeColor=${color(i.c)};strokeWidth=${num(i.sw)};${i.dash ? 'dashed=1;' : ''}" edge="1" parent="1"><mxGeometry relative="1" as="geometry"><mxPoint x="${num(i.x)}" y="${num(i.y)}" as="sourcePoint"/><mxPoint x="${num(i.x + i.w)}" y="${num(i.y + i.h)}" as="targetPoint"/></mxGeometry></mxCell>`);
    } else if (i.t === 'edge' && known.has(i.from) && known.has(i.to)) {
      const look = ARROW[i.head ?? 'open'], fill = i.head ? 1 : 0, at = (s: Side | undefined, how: 'exit' | 'entry') => (s ? `${how}X=${SIDE[s][0]};${how}Y=${SIDE[s][1]};${how}Dx=0;${how}Dy=0;` : '');
      const style = `${i.kind === 'elbow' ? 'edgeStyle=orthogonalEdgeStyle;rounded=0;' : i.kind === 'straight' ? '' : 'curved=1;'}html=0;strokeColor=${color(i.c)};fontColor=${color(i.c)};strokeWidth=2;endArrow=${i.heads === 'none' ? 'none' : look};endFill=${fill};startArrow=${i.heads === 'both' ? look : 'none'};startFill=${fill};${i.dash ? 'dashed=1;' : ''}${at(i.sa, 'exit')}${at(i.sb, 'entry')}`;
      cells.push(`<mxCell id="${esc(i.id)}" value="${esc(i.label ?? '')}" style="${style}" edge="1" parent="1" source="${esc(i.from)}" target="${esc(i.to)}"><mxGeometry relative="1" as="geometry">${i.via?.length ? `<Array as="points">${i.via.map(v => `<mxPoint x="${num(v[0])}" y="${num(v[1])}"/>`).join('')}</Array>` : ''}</mxGeometry></mxCell>`);
    }
  }
  return `<diagram name="${esc(name)}" id="${uid()}"><mxGraphModel grid="1" gridSize="10" guides="1" tooltips="1" connect="1" arrows="1" page="0" math="0" shadow="0"><root><mxCell id="0"/><mxCell id="1" parent="0"/>${cells.join('')}</root></mxGraphModel></diagram>`;
}

const unesc = (s: string) => s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi, (_, e: string) => { const l = e.toLowerCase(); return l === 'amp' ? '&' : l === 'lt' ? '<' : l === 'gt' ? '>' : l === 'quot' ? '"' : l === 'apos' ? "'" : l === 'nbsp' ? ' ' : String.fromCodePoint(l[1] === 'x' ? parseInt(l.slice(2), 16) : Number(l.slice(1))); });
/** A label that draw.io keeps as HTML, as plain text. */
const plain = (v: string, html: boolean) => (html ? unesc(v.replace(/<br\s*\/?>|<\/(p|div|li|h\d)>/gi, '\n').replace(/<[^>]*>/g, '')) : v).replace(/\r/g, '').replace(/[ \t]+\n/g, '\n').trim().slice(0, 4000);
const styleOf = (s: string) => { const m = new Map<string, string>(); for (const part of s.split(';')) { if (!part) continue; const k = part.indexOf('='); if (k < 0) m.set(part, ''); else m.set(part.slice(0, k), part.slice(k + 1)); } return m; };
const hex = (v: string | undefined) => (v && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : undefined);
function kindOf(st: Map<string, string>): ShapeKind {
  const shape = (st.get('shape') ?? '').toLowerCase();
  if (shape === 'cloud') return 'cloud';
  if (st.has('ellipse') || shape === 'ellipse' || shape === 'doubleellipse') return 'ellipse';
  if (st.has('rhombus') || shape === 'rhombus') return 'diamond';
  if (st.has('triangle') || shape === 'triangle') return 'tri';
  if (shape === 'parallelogram' || shape === 'trapezoid' || shape === 'manualinput') return 'para';
  if (shape.startsWith('hexagon')) return 'hex';
  if (shape.startsWith('cylinder') || shape === 'datastore') return 'cyl';
  if (shape === 'document') return 'doc';
  if (shape === 'note' || shape === 'card') return 'note';
  if (st.get('rounded') === '1') return Number(st.get('arcSize')) >= 40 ? 'pill' : 'round';
  return 'rect';
}
interface Cell { points?: [number, number][]; id: string; value: string; style: string; vertex: boolean; edge: boolean; parent: string; source: string; target: string; x: number; y: number; w: number; h: number; from?: [number, number]; to?: [number, number] }
/**
 * The items of the first page of a draw.io file. The text is the XML of the file; a page that draw.io packed has to
 * be unpacked first (see `unpackDrawio`). What the canvas has no likeness for comes in as a box with its text.
 */
export function fromDrawio(xml: string): Item[] {
  const page = /<diagram\b[^>]*>([\s\S]*?)<\/diagram>/.exec(xml)?.[1] ?? xml, cells: Cell[] = [];
  let cur: Cell | null = null, wrap: { id: string; label: string } | null = null, inPoints = false;
  for (const m of page.matchAll(/<(\/?)([\w:]+)((?:\s+[\w:.-]+\s*=\s*"[^"]*")*)\s*(\/?)>/g)) {
    const [, close, tag, raw, self] = m, a: Record<string, string> = {};
    for (const q of raw.matchAll(/([\w:.-]+)\s*=\s*"([^"]*)"/g)) a[q[1]] = unesc(q[2]);
    if (close) { if (tag === 'Array') inPoints = false; if (tag === 'mxCell') cur = null; else if (tag === 'object' || tag === 'UserObject') wrap = null; continue; }
    if (tag === 'object' || tag === 'UserObject') { wrap = { id: a.id ?? '', label: a.label ?? '' }; continue; }
    if (tag === 'mxCell') {
      const c: Cell = { id: a.id ?? wrap?.id ?? '', value: a.value ?? wrap?.label ?? '', style: a.style ?? '', vertex: a.vertex === '1', edge: a.edge === '1', parent: a.parent ?? '', source: a.source ?? '', target: a.target ?? '', x: 0, y: 0, w: 0, h: 0 };
      if (c.id) cells.push(c);
      cur = self ? null : c; continue;
    }
    if (!cur) continue;
    if (tag === 'mxGeometry') { cur.x = Number(a.x) || 0; cur.y = Number(a.y) || 0; cur.w = Number(a.width) || 0; cur.h = Number(a.height) || 0; }
    else if (tag === 'Array') inPoints = a.as === 'points' && !self;
    else if (tag === 'mxPoint' && inPoints) (cur.points ??= []).push([Number(a.x) || 0, Number(a.y) || 0]);
    else if (tag === 'mxPoint' && (a.as === 'sourcePoint' || a.as === 'targetPoint')) { const p: [number, number] = [Number(a.x) || 0, Number(a.y) || 0]; if (a.as === 'sourcePoint') cur.from = p; else cur.to = p; }
  }
  const by = new Map(cells.map(c => [c.id, c])), ids = new Map<string, string>(), out: Item[] = [], edges: Item[] = [];
  // A cell inside a group or a lane is placed from the corner of what holds it.
  const offset = (c: Cell): [number, number] => { let x = 0, y = 0, seen = 0; for (let p = by.get(c.parent); p && p.vertex && seen++ < 20; p = by.get(p.parent)) { x += p.x; y += p.y; } return [x, y]; };
  for (const c of cells) {
    if (!c.vertex || c.w <= 0 || c.h <= 0) continue;
    const st = styleOf(c.style), [ox, oy] = offset(c), id = uid(); ids.set(c.id, id);
    const text = plain(c.value, st.get('html') === '1'), stroke = st.get('strokeColor'), fill = hex(st.get('fillColor'));
    const label = st.has('text') || stroke === 'none';
    const s: Shape = { id, t: 'shape', kind: label ? 'rect' : kindOf(st), x: c.x + ox, y: c.y + oy, w: c.w, h: c.h, c: hex(stroke) ?? hex(st.get('fontColor')) ?? 'ink', sw: label ? 0.01 : Math.max(0.5, Math.min(12, Number(st.get('strokeWidth')) || 1.5)),
      ...(text && { text }), ...(fill && fill !== '#ffffff' && { fc: fill }), ...(st.get('dashed') === '1' && { dash: true as const }), ...(Number(st.get('rotation')) % 360 && { rot: ((Math.round(Number(st.get('rotation'))) + 540) % 360) - 180 }) };
    out.push(s);
  }
  const sideAt = (x?: string, y?: string): Side | undefined => (x === undefined || y === undefined ? undefined : (Object.entries(SIDE) as [Side, [number, number]][]).find(([, p]) => p[0] === Number(x) && p[1] === Number(y))?.[0]);
  for (const c of cells) {
    if (!c.edge) continue;
    const st = styleOf(c.style), end = st.get('endArrow') ?? 'classic', start = st.get('startArrow') ?? 'none', color = hex(st.get('strokeColor')) ?? 'ink', a = ids.get(c.source), b = ids.get(c.target);
    const filled = (v: string, f: string | undefined) => (v === 'none' ? undefined : /diamond/i.test(v) ? 'diamond' : /oval|circle/i.test(v) ? 'dot' : /open|async/i.test(v) || f === '0' ? undefined : 'block') as Edge['head'];
    if (a && b && a !== b) {
      const head = end !== 'none' ? filled(end, st.get('endFill')) : filled(start, st.get('startFill')), label = plain(c.value, st.get('html') === '1');
      const e: Edge = { id: uid(), t: 'edge', from: a, to: b, c: color, ...(st.get('curved') === '1' ? {} : /orthogonal|elbow|entityRelation/i.test(st.get('edgeStyle') ?? '') ? { kind: 'elbow' as const } : { kind: 'straight' as const }),
        ...(end === 'none' && start === 'none' ? { heads: 'none' as const } : start !== 'none' && end !== 'none' ? { heads: 'both' as const } : {}), ...(head && { head }), ...(st.get('dashed') === '1' && { dash: true as const }), ...(label && { label: label.replace(/\n/g, ' ').slice(0, 200) }) };
      // An arrow that only has a head at its start is turned round, so that it points the way it did.
      if (c.points?.length) { const [ox, oy] = offset(c); e.via = c.points.slice(0, 40).map(v => [v[0] + ox, v[1] + oy]); }
      if (end === 'none' && start !== 'none') { e.from = b; e.to = a; delete e.heads; e.via?.reverse(); }
      const sa = sideAt(st.get('exitX'), st.get('exitY')), sb = sideAt(st.get('entryX'), st.get('entryY'));
      if (e.from === a) { if (sa) e.sa = sa; if (sb) e.sb = sb; } else { if (sb) e.sa = sb; if (sa) e.sb = sa; }
      edges.push(e);
    } else if (c.from && c.to) {
      const [ox, oy] = offset(c);
      out.push({ id: uid(), t: 'shape', kind: end === 'none' && start === 'none' ? 'line' : 'arrow', x: c.from[0] + ox, y: c.from[1] + oy, w: c.to[0] - c.from[0], h: c.to[1] - c.from[1], c: color, sw: Math.max(0.5, Math.min(12, Number(st.get('strokeWidth')) || 1.5)), ...(st.get('dashed') === '1' && { dash: true as const }) });
    }
  }
  return [...out, ...edges];
}
/** Every page of a draw.io file, by its name, as items. The file has to be unpacked first (see `unpackDrawio`). */
export function fromDrawioPages(xml: string): { name: string; items: Item[] }[] {
  const out = [...xml.matchAll(/<diagram\b([^>]*)>[\s\S]*?<\/diagram>/g)].map((m, k) => ({ name: unesc(/\bname="([^"]*)"/.exec(m[1])?.[1] ?? '').trim().slice(0, 40) || `Page ${k + 1}`, items: fromDrawio(m[0]) }));
  return out.length ? out : [{ name: 'Page 1', items: fromDrawio(xml) }];
}
/** The pages of a draw.io file as XML: draw.io may store a page packed and coded, which is undone here for each of them. */
export async function unpackDrawio(file: string): Promise<string> {
  let out = '', at = 0;
  for (const m of file.matchAll(/(<diagram\b[^>]*>)([\s\S]*?)(<\/diagram>)/g)) {
    const inner = m[2].trim(); let body = m[2];
    if (inner && !inner.startsWith('<')) {
      const bytes = Uint8Array.from(atob(inner.replace(/\s+/g, '')), c => c.charCodeAt(0));
      body = decodeURIComponent(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text());
    }
    out += file.slice(at, m.index) + m[1] + body + m[3]; at = m.index + m[0].length;
  }
  return out + file.slice(at);
}
/** One entry of a draw.io library as XML: such an entry is either XML already or packed like a page. */
export async function unpackEntry(xml: string): Promise<string> {
  const t = xml.trim();
  if (!t || t.startsWith('<')) return t;
  const bytes = Uint8Array.from(atob(t.replace(/\s+/g, '')), c => c.charCodeAt(0));
  return decodeURIComponent(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text());
}

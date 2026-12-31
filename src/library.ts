/**
 * Components for diagrams: ready pieces that are put on the canvas with a click. Some come with InkMap, in sets by
 * what they are for. The rest are the user's own: anything chosen on the canvas can be kept as a component, in a
 * library with a name, and libraries are read from and written to files that draw.io reads too.
 */
import { fromDrawio, toDrawio } from './drawio.ts';
import { bounds, shapePath, translate, union } from './ink.ts';
import { uid, type Item, type Shape, type ShapeKind } from './types.ts';

/** A piece to put on the canvas: its items, placed so that their box begins at 0, 0, and the size of that box. */
export interface Component { id: string; name: string; items: Item[]; w: number; h: number }
export interface Library { id: string; name: string; parts: Component[] }
const KINDS = new Set(['stroke', 'shape', 'card', 'edge']);

/** Items as a component: copies, moved so that their box begins at the origin, without what belongs to one canvas only. */
export function component(name: string, items: Item[]): Component | null {
  const keep = items.filter(i => KINDS.has(i.t)), box = union(keep.filter(i => i.t !== 'edge').map(bounds));
  if (!box || !keep.some(i => i.t !== 'edge')) return null;
  const ids = new Set(keep.map(i => i.id));
  const parts = keep.filter(i => i.t !== 'edge' || (ids.has(i.from) && ids.has(i.to))).map(i => {
    const n = { ...translate(i, -box.x, -box.y) } as Item & Record<string, unknown>;
    for (const k of ['link', 'lg', 'mark', 'rec', 'at', 'layer', 'off', 'fixed', 'frame', 'grp']) delete n[k];
    if (n.t === 'edge' && n.via) n.via = n.via.map(v => [Math.round((v[0] - box.x) * 10) / 10, Math.round((v[1] - box.y) * 10) / 10] as [number, number]);
    return n as Item;
  });
  return { id: uid(), name: name.replace(/[\p{C}\s]+/gu, ' ').trim().slice(0, 60) || 'Component', items: parts, w: Math.round(box.w), h: Math.round(box.h) };
}
/** The items of a component for the canvas, with ids of their own, their box centred on a point, and as one group if asked. */
export function place(c: Component, x: number, y: number, group: boolean): Item[] {
  const ids = new Map(c.items.map(i => [i.id, uid()])), dx = Math.round(x - c.w / 2), dy = Math.round(y - c.h / 2), grp = group && c.items.filter(i => i.t !== 'edge').length > 1 ? uid() : undefined;
  return c.items.map(i => {
    const n = { ...translate(i, dx, dy), id: ids.get(i.id)! } as Item;
    if (n.t === 'edge') { n.from = ids.get(n.from) ?? ''; n.to = ids.get(n.to) ?? ''; if (n.via) n.via = n.via.map(v => [v[0] + dx, v[1] + dy] as [number, number]); }
    else if (grp) n.grp = grp;
    return n;
  });
}
/** What was stored, with what is no library or no component left out. */
export function cleanLibraries(v: unknown): Library[] {
  const out: Library[] = [], text = (x: unknown, max: number) => (typeof x === 'string' ? x.replace(/[\p{C}\s]+/gu, ' ').trim().slice(0, max) : '');
  for (const l of Array.isArray(v) ? v : []) {
    if (!l || typeof l.id !== 'string' || !l.id || out.some(o => o.id === l.id) || !text(l.name, 60)) continue;
    const parts: Component[] = [];
    for (const c of Array.isArray(l.parts) ? l.parts : []) {
      if (!c || typeof c.id !== 'string' || !Array.isArray(c.items)) continue;
      const items = (c.items as unknown[]).filter((i): i is Item => !!i && typeof i === 'object' && typeof (i as Item).id === 'string' && KINDS.has((i as Item).t)).slice(0, 300);
      if (!items.some(i => i.t !== 'edge') || parts.some(p => p.id === c.id) || JSON.stringify(items).length > 400_000) continue;
      parts.push({ id: c.id.slice(0, 40), name: text(c.name, 60) || 'Component', items, w: Number.isFinite(c.w) && c.w > 0 ? Math.min(20000, Math.round(c.w)) : 100, h: Number.isFinite(c.h) && c.h > 0 ? Math.min(20000, Math.round(c.h)) : 60 });
      if (parts.length >= 200) break;
    }
    out.push({ id: l.id.slice(0, 40), name: text(l.name, 60), parts });
    if (out.length >= 40) break;
  }
  return out;
}

// ---- the sets that come with InkMap ---------------------------------------------------------
let n = 0;
const sh = (kind: ShapeKind, x: number, y: number, w: number, h: number, text?: string, o: Partial<Shape> = {}): Shape => ({ id: `b${n++}`, t: 'shape', kind, x, y, w, h, c: 'ink', sw: 2, ...(text !== undefined && { text }), ...o });
const one = (name: string, ...items: Item[]): Component => component(name, items)!;
const label = (x: number, y: number, w: number, h: number, text: string): Shape => sh('rect', x, y, w, h, text, { sw: 0.01 });
/** The sets that come with InkMap. They are made anew each time, so that nothing can change them. */
export function builtIn(): Library[] {
  n = 0;
  return [
    { id: 'flow', name: 'Flowchart', parts: [one('Start or end', sh('pill', 0, 0, 140, 56, 'Start')), one('Step', sh('round', 0, 0, 140, 64, 'Step')), one('Decision', sh('diamond', 0, 0, 140, 90, 'Yes or no?')),
      one('Input or output', sh('para', 0, 0, 150, 64, 'Input')), one('Document', sh('doc', 0, 0, 140, 76, 'Document')), one('Data store', sh('cyl', 0, 0, 110, 90, 'Data')), one('Preparation', sh('hex', 0, 0, 150, 64, 'Prepare')),
      one('Remark', sh('note', 0, 0, 140, 76, 'Remark', { c: 'orange', fc: 'yellow' })), one('Step and decision', sh('round', 20, 0, 140, 64, 'Step'), sh('diamond', 20, 124, 140, 90, 'OK?'), { id: `b${n++}`, t: 'edge', from: `b${n - 3}`, to: `b${n - 2}`, c: 'ink', kind: 'straight' })] },
    { id: 'uml', name: 'Classes and states', parts: [
      one('Class', sh('rect', 0, 0, 180, 132), sh('line', 0, 34, 180, 0), sh('line', 0, 82, 180, 0), label(4, 4, 172, 26, 'ClassName'), label(4, 38, 172, 40, '+ field: Type'), label(4, 86, 172, 42, '+ method(): Type')),
      one('Interface', sh('rect', 0, 0, 180, 84), sh('line', 0, 44, 180, 0), label(4, 4, 172, 36, '«interface»\nName'), label(4, 48, 172, 32, '+ method(): Type')),
      one('State', sh('round', 0, 0, 140, 60, 'State')), one('Start of a state machine', sh('ellipse', 0, 0, 24, 24, undefined, { fill: true, fc: 'ink' })), one('End of a state machine', sh('ellipse', 0, 0, 30, 30), sh('ellipse', 7, 7, 16, 16, undefined, { fc: 'ink' })),
      one('Package', sh('rect', 0, 0, 70, 22), sh('rect', 0, 22, 190, 100, 'Package')), one('Actor', sh('ellipse', 18, 0, 24, 24), sh('line', 30, 24, 0, 36), sh('line', 6, 36, 48, 0), sh('line', 30, 60, -20, 30), sh('line', 30, 60, 20, 30), label(-10, 92, 80, 22, 'Actor'))] },
    { id: 'arch', name: 'Systems', parts: [one('Service', sh('hex', 0, 0, 150, 70, 'Service', { c: 'blue' })), one('Database', sh('cyl', 0, 0, 110, 96, 'Database', { c: 'green' })), one('Queue', sh('pill', 0, 0, 160, 50, 'Queue', { c: 'orange' })),
      one('Outside system', sh('cloud', 0, 0, 170, 100, 'Outside')), one('Person', sh('ellipse', 30, 0, 40, 40), sh('round', 0, 44, 100, 56, 'Person')), one('Boundary', sh('round', 0, 0, 360, 240, undefined, { dash: true, c: 'violet' }), label(8, 6, 160, 24, 'Boundary')),
      one('Client and server', sh('round', 0, 20, 130, 60, 'Client'), sh('hex', 230, 15, 150, 70, 'Server', { c: 'blue' }), { id: `b${n++}`, t: 'edge', from: `b${n - 3}`, to: `b${n - 2}`, c: 'ink', kind: 'straight', heads: 'both', label: 'request' })] },
  ];
}

const esc = (s: string) => s.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
/** A small drawing of a component, as SVG: its shapes and strokes in the colour of the text around it. */
export function thumb(c: Component): string {
  const out: string[] = [], pad = 3, mid = new Map(c.items.filter(i => i.t !== 'edge').map(i => { const b = bounds(i); return [i.id, [b.x + b.w / 2, b.y + b.h / 2]]; }));
  for (const i of c.items) {
    if (i.t === 'shape') out.push(`<path d="${shapePath(i)}"${i.rot ? ` transform="rotate(${i.rot} ${i.x + i.w / 2} ${i.y + i.h / 2})"` : ''}${i.fc || i.fill ? ' fill="currentColor" fill-opacity="0.16"' : ''}${i.dash ? ' stroke-dasharray="8 6"' : ''}${i.sw < 0.5 ? ' stroke="none"' : ''}/>`);
    else if (i.t === 'card') out.push(`<rect x="${i.x}" y="${i.y}" width="${i.w}" height="${i.h}" rx="6"/>`);
    else if (i.t === 'stroke') { const p: string[] = []; for (let k = 0; k + 2 < i.p.length; k += 3) p.push(`${i.p[k]},${i.p[k + 1]}`); out.push(`<polyline points="${p.join(' ')}"/>`); }
    else if (i.t === 'edge') { const a = mid.get(i.from), b = mid.get(i.to); if (a && b) out.push(`<path d="M${a[0]} ${a[1]}L${b[0]} ${b[1]}" stroke-opacity="0.6"/>`); }
  }
  const s = Math.max(c.w, c.h, 1) / 40;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-pad * s} ${-pad * s} ${c.w + 2 * pad * s} ${c.h + 2 * pad * s}" fill="none" stroke="currentColor" stroke-width="${Math.max(1.5, s * 1.6)}" stroke-linejoin="round" stroke-linecap="round" role="img" aria-label="${esc(c.name)}">${out.join('')}</svg>`;
}
/** Whether a component has to do with what is searched for: its name, or what is written in it. */
export const matches = (c: Component, q: string) => { const f = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase(), want = f(q.trim()); return !want || f(c.name).includes(want) || c.items.some(i => (i.t === 'shape' && f(i.text ?? '').includes(want)) || (i.t === 'card' && f(i.text).includes(want))); };

/**
 * A library as a file: the format of draw.io's libraries, which draw.io opens. Each entry also carries the component
 * as InkMap has it, so that ink and cards come back unchanged when InkMap reads the file again.
 */
export function toFile(l: Library, color: (c: string) => string): string {
  const entries = l.parts.map(c => ({ xml: /<mxGraphModel[\s\S]*<\/mxGraphModel>/.exec(toDrawio({ version: 1, paper: 'dots', items: c.items }, color, c.name))?.[0] ?? '', w: c.w, h: c.h, title: c.name, ink: c.items }));
  return `<mxlibrary title="${esc(l.name)}">${JSON.stringify(entries).replace(/&/g, '&amp;').replace(/</g, '&lt;')}</mxlibrary>\n`;
}
/** The components of a library file: InkMap's own entries as they were, entries of draw.io as their shapes. `unpack` undoes the packing draw.io may use for an entry. */
export async function fromFile(text: string, unpack: (xml: string) => Promise<string> = async x => x): Promise<{ name: string; parts: Component[] }> {
  const m = /<mxlibrary\b([^>]*)>([\s\S]*)<\/mxlibrary>/.exec(text);
  if (!m) throw new Error('This is no library: InkMap reads the library files of draw.io and its own');
  const name = /title="([^"]*)"/.exec(m[1])?.[1] ?? 'Library';
  let list: unknown;
  try { list = JSON.parse(m[2].replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&')); } catch { throw new Error('The list of this library cannot be read'); }
  const parts: Component[] = [];
  for (const e of Array.isArray(list) ? list.slice(0, 400) : []) {
    if (!e || typeof e !== 'object') continue;
    const title = typeof e.title === 'string' && e.title.trim() ? e.title : `Component ${parts.length + 1}`;
    let items: Item[] = Array.isArray(e.ink) ? cleanLibraries([{ id: 'x', name: 'x', parts: [{ id: 'x', items: e.ink }] }])[0]?.parts[0]?.items ?? [] : [];
    if (!items.length && typeof e.xml === 'string') { try { items = fromDrawio(await unpack(e.xml)); } catch { items = []; } }
    const c = component(title, items); if (c) parts.push(c);
  }
  return { name: name.replace(/&amp;/g, '&').replace(/&#(\d+);/g, (_, d: string) => String.fromCharCode(Number(d))), parts };
}

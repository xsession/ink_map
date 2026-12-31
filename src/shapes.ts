/**
 * The shapes of the canvas beyond box, ellipse and line: those a diagram is drawn with. Each has an outline as a path,
 * points along it for telling what lies inside, and may carry a text in its middle.
 */
import type { Shape, ShapeKind } from './types.ts';

export const CLOSED: ShapeKind[] = ['rect', 'round', 'ellipse', 'diamond', 'pill', 'para', 'hex', 'tri', 'cyl', 'doc', 'note', 'cloud'];
export const SHAPE_NAMES: Record<ShapeKind, string> = { rect: 'Box', round: 'Rounded box', ellipse: 'Ellipse', diamond: 'Diamond (decision)', pill: 'Pill (start, end)', para: 'Slanted box (input, output)', hex: 'Hexagon (preparation)',
  tri: 'Triangle', cyl: 'Cylinder (data store)', doc: 'Document', note: 'Note with a folded corner', cloud: 'Cloud', line: 'Line', arrow: 'Arrow' };
export const isClosed = (k: ShapeKind) => k !== 'line' && k !== 'arrow';
const r1 = (n: number) => Math.round(n * 10) / 10;
/** The box of a shape with its corner at the top left, whichever way it was drawn. */
const box = (s: Pick<Shape, 'x' | 'y' | 'w' | 'h'>) => ({ x: Math.min(s.x, s.x + s.w), y: Math.min(s.y, s.y + s.h), w: Math.abs(s.w), h: Math.abs(s.h) });

/** The corners of the shapes that are made of straight sides, or null for the others. */
function corners(kind: ShapeKind, x: number, y: number, w: number, h: number): number[] | null {
  const k = Math.min(w * 0.22, h * 0.6);
  switch (kind) {
    case 'rect': return [x, y, x + w, y, x + w, y + h, x, y + h];
    case 'diamond': return [x + w / 2, y, x + w, y + h / 2, x + w / 2, y + h, x, y + h / 2];
    case 'para': return [x + k, y, x + w, y, x + w - k, y + h, x, y + h];
    case 'hex': return [x + k, y, x + w - k, y, x + w, y + h / 2, x + w - k, y + h, x + k, y + h, x, y + h / 2];
    case 'tri': return [x + w / 2, y, x + w, y + h, x, y + h];
    case 'note': { const f = Math.min(w, h) * 0.28; return [x, y, x + w - f, y, x + w, y + f, x + w, y + h, x, y + h]; }
    default: return null;
  }
}
/** The outline of a closed shape as a path. */
export function closedPath(s: Shape): string {
  const { x, y, w, h } = box(s), c = corners(s.kind, x, y, w, h);
  if (c) {
    let d = 'M' + Array.from({ length: c.length / 2 }, (_, k) => `${r1(c[k * 2])} ${r1(c[k * 2 + 1])}`).join('L') + 'Z';
    if (s.kind === 'note') { const f = Math.min(w, h) * 0.28; d += `M${r1(x + w - f)} ${r1(y)}v${r1(f)}h${r1(f)}`; }
    return d;
  }
  if (s.kind === 'ellipse') { const a = w / 2, b = h / 2; return `M${r1(x)} ${r1(y + b)}a${r1(a)} ${r1(b)} 0 1 0 ${r1(w)} 0a${r1(a)} ${r1(b)} 0 1 0 ${r1(-w)} 0Z`; }
  if (s.kind === 'round' || s.kind === 'pill') {
    const r = s.kind === 'pill' ? Math.min(w, h) / 2 : Math.min(12, w / 2, h / 2);
    return `M${r1(x + r)} ${r1(y)}h${r1(w - 2 * r)}a${r1(r)} ${r1(r)} 0 0 1 ${r1(r)} ${r1(r)}v${r1(h - 2 * r)}a${r1(r)} ${r1(r)} 0 0 1 ${r1(-r)} ${r1(r)}h${r1(2 * r - w)}a${r1(r)} ${r1(r)} 0 0 1 ${r1(-r)} ${r1(-r)}v${r1(2 * r - h)}a${r1(r)} ${r1(r)} 0 0 1 ${r1(r)} ${r1(-r)}Z`;
  }
  if (s.kind === 'cyl') {
    const e = Math.min(h * 0.16, w * 0.25), a = w / 2;
    return `M${r1(x)} ${r1(y + e)}a${r1(a)} ${r1(e)} 0 0 1 ${r1(w)} 0v${r1(h - 2 * e)}a${r1(a)} ${r1(e)} 0 0 1 ${r1(-w)} 0Z M${r1(x)} ${r1(y + e)}a${r1(a)} ${r1(e)} 0 0 0 ${r1(w)} 0`;
  }
  if (s.kind === 'doc') {
    const v = Math.min(h * 0.16, 14);
    return `M${r1(x)} ${r1(y)}h${r1(w)}v${r1(h - v)}q${r1(-w / 4)} ${r1(-v * 1.6)} ${r1(-w / 2)} 0t${r1(-w / 2)} 0Z`;
  }
  // A cloud: bumps around the box.
  const p = (fx: number, fy: number) => `${r1(x + w * fx)} ${r1(y + h * fy)}`;
  return `M${p(0.25, 0.8)}C${p(0.02, 0.85)} ${p(-0.04, 0.5)} ${p(0.16, 0.42)}C${p(0.1, 0.12)} ${p(0.4, 0.02)} ${p(0.5, 0.2)}C${p(0.62, -0.02)} ${p(0.9, 0.1)} ${p(0.84, 0.4)}C${p(1.04, 0.44)} ${p(1.02, 0.82)} ${p(0.78, 0.8)}C${p(0.7, 1.0)} ${p(0.36, 1.0)} ${p(0.25, 0.8)}Z`;
}
/** Points around a closed shape, closed at its first point: for telling whether a point lies inside it. */
export function closedPoints(s: Shape): number[] {
  const { x, y, w, h } = box(s), c = corners(s.kind, x, y, w, h);
  if (c) return [...c, c[0], c[1]];
  if (s.kind === 'ellipse' || s.kind === 'cloud') { const out: number[] = []; for (let k = 0; k <= 32; k++) { const a = (k / 32) * Math.PI * 2; out.push(x + w / 2 + (w / 2) * Math.cos(a), y + h / 2 + (h / 2) * Math.sin(a)); } return out; }
  return [x, y, x + w, y, x + w, y + h, x, y + h, x, y];
}
/** The part of a shape its text is written in. */
export function textBox(s: Shape): { x: number; y: number; w: number; h: number } {
  const { x, y, w, h } = box(s), k = s.kind;
  const pad = k === 'diamond' || k === 'ellipse' || k === 'cloud' ? 0.2 : k === 'tri' ? 0.25 : k === 'hex' || k === 'para' ? 0.16 : 0.04;
  const top = k === 'tri' ? h * 0.4 : k === 'cyl' ? h * 0.24 : h * pad * 0.6;
  return { x: x + w * pad + 6, y: y + top, w: Math.max(10, w * (1 - 2 * pad) - 12), h: Math.max(10, h - top - h * pad * 0.6 - (k === 'doc' ? h * 0.12 : 0)) };
}
/** A text broken into lines no wider than `max`, at spaces where it can; `width` measures a piece. Lines already there are kept. */
export function wrap(text: string, max: number, width: (s: string) => number): string[] {
  const out: string[] = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (const word of para.split(/(\s+)/)) {
      if (!word) continue;
      if (width(line + word) <= max || !line.trim()) {
        line += word;
        // A word longer than the line is cut where it has to be.
        while (width(line) > max && line.length > 1) { let n = line.length - 1; while (n > 1 && width(line.slice(0, n)) > max) n--; out.push(line.slice(0, n)); line = line.slice(n); }
      } else { out.push(line.trimEnd()); line = word.trim() ? word : ''; }
    }
    out.push(line.trimEnd());
  }
  return out;
}
/** A small picture of a shape for a button. */
export function shapeIcon(kind: ShapeKind): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('fill', 'none'); svg.setAttribute('stroke', 'currentColor'); svg.setAttribute('stroke-width', '1.8'); svg.setAttribute('stroke-linejoin', 'round'); svg.setAttribute('stroke-linecap', 'round'); svg.setAttribute('aria-hidden', 'true');
  const s = { id: '', t: 'shape' as const, kind, x: 2.5, y: kind === 'ellipse' || kind === 'tri' || kind === 'cyl' || kind === 'diamond' ? 3 : 5.5, w: 19, h: kind === 'ellipse' || kind === 'tri' || kind === 'cyl' || kind === 'diamond' ? 18 : 13, c: 'ink', sw: 1 };
  p.setAttribute('d', kind === 'line' ? 'M4 19L20 5' : kind === 'arrow' ? 'M4 19L20 5M12 5h8v8' : closedPath(s)); svg.append(p);
  return svg;
}

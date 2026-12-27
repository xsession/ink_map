import { iconBtn } from './dom.ts';
import { h } from './dom.ts';
import { baseName, folderOf, resolveLink } from './links.ts';
import { INKS, inkColor } from './render.ts';
import type { MapLayout, NoteInfo } from './types.ts';

const W = 176, H = 118;
interface Node { n: NoteInfo; x: number; y: number; vx: number; vy: number; pin: boolean; pic?: HTMLCanvasElement | null; asked?: boolean }
interface Opts { open(path: string): void; thumb(path: string): Promise<HTMLCanvasElement | null>; save(l: MapLayout): void }

/** Every note as a picture of its own drawing, joined by links. */
export class MapView {
  el = h('div', { cls: 'map', tabindex: '0', 'aria-label': 'Map of all notes' });
  private cv = h('canvas');
  private legend = h('div', { cls: 'legend' });
  private nodes = new Map<string, Node>();
  private edges: [Node, Node][] = [];
  private view = { x: 0, y: 0, z: 1 };
  private heat = 0; private frame = 0; private hover: Node | null = null; private fitNext = true; private loading = 0;
  private current = ''; private o: Opts;

  constructor(o: Opts) {
    this.o = o;
    this.el.append(this.cv, this.legend, h('div', { cls: 'map-tools' },
      iconBtn('fit', 'Fit everything', () => this.fit()),
      h('button', { type: 'button', cls: 'txt', onclick: () => { for (const n of this.nodes.values()) n.pin = false; o.save({}); this.fitNext = true; this.kick(1); } }, 'Tidy up')));
    new ResizeObserver(() => { const d = devicePixelRatio || 1; this.cv.width = this.el.clientWidth * d; this.cv.height = this.el.clientHeight * d; this.draw(); }).observe(this.el);
    const touch = new Map<number, [number, number]>();
    let drag: Node | null = null, moved = false, last = [0, 0], start = [0, 0];
    this.cv.addEventListener('pointerdown', e => {
      this.cv.setPointerCapture(e.pointerId); touch.set(e.pointerId, [e.clientX, e.clientY]);
      drag = touch.size === 1 ? this.at(e) : null; moved = touch.size > 1; last = start = [e.clientX, e.clientY];
    });
    this.cv.addEventListener('pointermove', e => {
      const t = touch.get(e.pointerId);
      if (!t) { const n = this.at(e); if (n !== this.hover) { this.hover = n; this.cv.style.cursor = n ? 'pointer' : ''; this.draw(); } return; }
      if (touch.size === 2) {
        const b = [...touch].find(([id]) => id !== e.pointerId)![1];
        this.zoom(Math.hypot(e.clientX - b[0], e.clientY - b[1]) / Math.max(1, Math.hypot(t[0] - b[0], t[1] - b[1])), (e.clientX + b[0]) / 2, (e.clientY + b[1]) / 2);
      } else {
        if (Math.hypot(e.clientX - start[0], e.clientY - start[1]) > 5) moved = true;
        const dx = (e.clientX - last[0]) / this.view.z, dy = (e.clientY - last[1]) / this.view.z;
        if (moved && drag) { drag.x += dx; drag.y += dy; drag.pin = true; this.kick(0.3); }
        else if (moved) { this.view.x -= dx; this.view.y -= dy; }
        if (moved) last = [e.clientX, e.clientY];
      }
      touch.set(e.pointerId, [e.clientX, e.clientY]); this.draw();
    });
    const end = (e: PointerEvent) => {
      if (!touch.delete(e.pointerId)) return;
      last = [...touch.values()][0] ?? last;
      if (e.type === 'pointerup' && drag && !moved) o.open(drag.n.path);
      else if (drag && moved) this.persist();
      drag = null;
    };
    this.cv.addEventListener('pointerup', end); this.cv.addEventListener('pointercancel', end);
    this.cv.addEventListener('wheel', e => { e.preventDefault(); this.zoom(Math.exp(-e.deltaY * (e.deltaMode ? 16 : 1) * (e.ctrlKey ? 0.006 : 0.0015)), e.clientX, e.clientY); }, { passive: false });
  }
  private persist() { this.o.save(Object.fromEntries([...this.nodes].filter(([, n]) => n.pin).map(([k, n]) => [k, [Math.round(n.x), Math.round(n.y)]]))); }

  show(notes: NoteInfo[], layout: MapLayout, current: string) {
    const old = this.nodes, paths = notes.map(n => n.path);
    this.current = current; this.nodes = new Map();
    notes.forEach((n, i) => {
      const was = old.get(n.path), at = layout[n.path], a = i * 2.4, r = 130 * Math.sqrt(i + 0.5);
      this.nodes.set(n.path, { n, x: at?.[0] ?? was?.x ?? Math.cos(a) * r * 1.4, y: at?.[1] ?? was?.y ?? Math.sin(a) * r, vx: 0, vy: 0, pin: !!at, pic: was?.n.mtime === n.mtime ? was.pic : undefined });
    });
    const seen = new Set<string>(); this.edges = [];
    for (const n of notes) for (const l of n.links) {
      const to = resolveLink(l, paths, n.path), k = [n.path, to].sort().join('\n');
      if (!to || to === n.path || seen.has(k)) continue;
      seen.add(k); this.edges.push([this.nodes.get(n.path)!, this.nodes.get(to)!]);
    }
    const folders = [...new Set(notes.map(n => folderOf(n.path)))].sort();
    this.legend.replaceChildren(...(folders.length > 1 ? folders.map(f => { const i = h('i'); i.style.background = this.color(f); return h('span', {}, i, f || 'Top level'); }) : []));
    if (!notes.length) this.legend.replaceChildren('Notes you create appear here.');
    this.fitNext = true; this.kick(1);
  }
  retheme() { for (const n of this.nodes.values()) { n.pic = undefined; n.asked = false; } this.draw(); }
  private color(folder: string) {
    if (!folder) return inkColor('ink');
    const names = Object.keys(INKS).slice(1);
    let k = 0; for (const c of folder) k = (k * 31 + c.charCodeAt(0)) >>> 0;
    return inkColor(names[k % names.length]);
  }
  private kick(heat: number) { this.heat = Math.max(this.heat, heat); this.frame ||= requestAnimationFrame(() => this.tick()); }
  private tick() {
    this.frame = 0;
    if (!this.el.isConnected || this.el.hidden) { this.heat = 0; return; }
    const until = performance.now() + 10;
    do this.step(); while ((this.heat *= 0.985) > 0.02 && performance.now() < until);
    if (this.fitNext) this.fit(); else this.draw();
    if (this.heat > 0.02) this.frame = requestAnimationFrame(() => this.tick()); else { this.heat = 0; this.fitNext = false; }
  }
  private step() {
    const a = [...this.nodes.values()];
    for (let i = 0; i < a.length; i++) {
      const p = a[i];
      p.vx -= p.x * 0.006; p.vy -= p.y * 0.01;
      for (let j = i + 1; j < a.length; j++) {
        const q = a[j]; let dx = q.x - p.x, dy = (q.y - p.y) * 1.35; const d2 = dx * dx + dy * dy;
        if (d2 > 640000) continue;
        if (d2 < 1) { dx = 1 + i; dy = j; }
        const f = Math.min(24, 90000 / (d2 + 100)) / Math.sqrt(d2 + 1);
        p.vx -= dx * f; p.vy -= dy * f; q.vx += dx * f; q.vy += dy * f;
      }
    }
    for (const [p, q] of this.edges) {
      const dx = q.x - p.x, dy = q.y - p.y, d = Math.hypot(dx, dy) || 1, f = ((d - 260) / d) * 0.05;
      p.vx += dx * f; p.vy += dy * f; q.vx -= dx * f; q.vy -= dy * f;
    }
    for (const n of a) { if (!n.pin) { n.x += n.vx * this.heat; n.y += n.vy * this.heat; } n.vx *= 0.6; n.vy *= 0.6; }
  }
  private fit() {
    const a = [...this.nodes.values()], w = this.el.clientWidth, hh = this.el.clientHeight;
    if (!a.length || !w) return this.draw();
    const x0 = Math.min(...a.map(n => n.x)) - W, x1 = Math.max(...a.map(n => n.x)) + W, y0 = Math.min(...a.map(n => n.y)) - H, y1 = Math.max(...a.map(n => n.y)) + H;
    const z = Math.min(1.4, w / (x1 - x0), hh / (y1 - y0));
    this.view = { z, x: (x0 + x1) / 2 - w / 2 / z, y: (y0 + y1) / 2 - hh / 2 / z };
    this.draw();
  }
  private zoom(f: number, cx: number, cy: number) {
    const r = this.cv.getBoundingClientRect(), v = this.view, z = Math.max(0.05, Math.min(3, v.z * f)), px = cx - r.left, py = cy - r.top;
    this.fitNext = false;
    this.view = { z, x: v.x + px / v.z - px / z, y: v.y + py / v.z - py / z }; this.draw();
  }
  private at(e: PointerEvent): Node | null {
    const r = this.cv.getBoundingClientRect(), x = (e.clientX - r.left) / this.view.z + this.view.x, y = (e.clientY - r.top) / this.view.z + this.view.y;
    return [...this.nodes.values()].findLast(n => Math.abs(n.x - x) < W / 2 && Math.abs(n.y - y) < H / 2 + 12) ?? null;
  }
  private draw() {
    const g = this.cv.getContext('2d')!, d = devicePixelRatio || 1, { x, y, z } = this.view, css = getComputedStyle(this.el);
    const w = this.el.clientWidth / z, hh = this.el.clientHeight / z;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, this.cv.width, this.cv.height);
    g.setTransform(d * z, 0, 0, d * z, -x * z * d, -y * z * d);
    const near = this.hover && new Set([this.hover, ...this.edges.filter(e => e.includes(this.hover!)).flat()]);
    g.strokeStyle = css.getPropertyValue('--muted'); g.lineWidth = 1.8; g.lineCap = 'round';
    for (const [p, q] of this.edges) {
      g.globalAlpha = near ? (p === this.hover || q === this.hover ? 1 : 0.12) : 0.5;
      // A slight bow keeps links readable, like a pen line rather than a ruler.
      const mx = (p.x + q.x) / 2 + (q.y - p.y) * 0.08, my = (p.y + q.y) / 2 - (q.x - p.x) * 0.08;
      g.beginPath(); g.moveTo(p.x, p.y); g.quadraticCurveTo(mx, my, q.x, q.y); g.stroke();
    }
    g.textAlign = 'center';
    for (const n of this.nodes.values()) {
      if (n.x + W < x || n.x - W > x + w || n.y + H < y || n.y - H > y + hh) continue;
      const l = n.x - W / 2, t = n.y - H / 2 - 8, here = n.n.path === this.current;
      g.globalAlpha = near && !near.has(n) ? 0.3 : 1;
      g.beginPath(); g.roundRect(l, t, W, H, 9); g.fillStyle = css.getPropertyValue('--paper'); g.fill();
      g.strokeStyle = here || n === this.hover ? inkColor('blue') : css.getPropertyValue('--line'); g.lineWidth = here || n === this.hover ? 2.5 : 1.2; g.stroke();
      if (n.pic) g.drawImage(n.pic, l, t, W, H);
      else if (n.pic === undefined && !n.asked && z > 0.2 && this.loading < 6) {
        n.asked = true; this.loading++;
        void this.o.thumb(n.n.path).then(p => { n.pic = p; }).catch(() => { n.pic = null; }).finally(() => { this.loading--; this.draw(); });
      }
      g.font = '600 13px "Instrument Sans Variable", sans-serif'; g.fillStyle = css.getPropertyValue('--text');
      let name = baseName(n.n.path);
      if (g.measureText(name).width > W) { while (name && g.measureText(name + '…').width > W) name = name.slice(0, -1); name += '…'; }
      g.fillText(name, n.x, t + H + 17);
      const tw = g.measureText(name).width;
      g.fillStyle = this.color(folderOf(n.n.path)); g.beginPath(); g.arc(n.x - tw / 2 - 9, t + H + 12.5, 3.5, 0, 7); g.fill();
    }
    g.globalAlpha = 1;
  }
}

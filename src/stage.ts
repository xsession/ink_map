import { h, iconBtn } from './dom.ts';
import { confirmBox } from './settings.ts';

const NS = 'http://www.w3.org/2000/svg';
/** An SVG element. `style` may use InkMap's colours, such as var(--text). */
export function s<K extends keyof SVGElementTagNameMap>(tag: K, props: Record<string, string | number | undefined | false | ((e: any) => void)> = {}, ...kids: (Node | string | null | undefined | false)[]): SVGElementTagNameMap[K] {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(props)) if (typeof v === 'function') el.addEventListener(k.slice(2), v); else if (v !== undefined && v !== false) el.setAttribute(k === 'cls' ? 'class' : k, String(v));
  el.append(...kids.filter((x): x is Node | string => !!x));
  return el;
}
let pen: CanvasRenderingContext2D | null = null;
const known = new Map<string, number>();
export function textWidth(text: string, font: string): number {
  const key = `${font}\n${text}`, had = known.get(key); if (had !== undefined) return had;
  pen ??= document.createElement('canvas').getContext('2d')!; pen.font = font; const w = pen.measureText(text).width;
  if (known.size > 4000) known.clear(); known.set(key, w); return w;
}
export const fontOf = (name: '--ui' | '--mono') => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || (name === '--mono' ? 'ui-monospace, monospace' : 'system-ui, sans-serif');
export const isDense = () => document.documentElement.dataset.look === 'dense';
/** The drawing as a file of its own: the colours of the theme are written into it. */
export function standalone(svg: SVGSVGElement): string {
  const c = svg.cloneNode(true) as SVGSVGElement, css = getComputedStyle(document.documentElement); c.setAttribute('xmlns', NS); c.removeAttribute('class');
  c.querySelectorAll('[data-only=screen]').forEach(x => x.remove());
  const value = (name: string): string => css.getPropertyValue(name).trim().replace(/var\((--[\w-]+)\)/g, (_, n) => value(n)).replace(/"/g, "'");
  return new XMLSerializer().serializeToString(c).replace(/var\((--[\w-]+)(?:,\s*([^()]*))?\)/g, (_, n: string, or?: string) => value(n) || or || (n === '--mono' ? 'monospace' : 'currentColor'));
}
export function asPicture(svg: SVGSVGElement, alt: string): HTMLImageElement {
  const im = document.createElement('img'); im.className = 'diagram'; im.alt = alt.slice(0, 300); im.width = Math.round(Number(svg.getAttribute('width'))); im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(standalone(svg)); return im;
}
export function saveFile(text: string, name: string, type = 'text/plain') { const a = h('a', { href: URL.createObjectURL(new Blob([text], { type })), download: name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10000); }

export interface Box { x: number; y: number; w: number; h: number }
/** A surface that can be moved and zoomed. */
export class Stage {
  readonly world = s('g'); readonly el = s('svg', { cls: 'stage', tabindex: 0 }, this.world);
  /** Called when the view has moved. */
  moved: () => void = () => {};
  x = 0; y = 0; z = 1; private fingers = new Map<number, [number, number]>(); private used = false;
  constructor() {
    this.el.addEventListener('wheel', e => {
      e.preventDefault(); this.used = true;
      if (e.ctrlKey || e.metaKey) this.zoom(Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.002)), e.clientX, e.clientY);
      else { const k = e.deltaMode ? 24 : 1; this.x -= (e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX) * k; this.y -= (e.shiftKey && !e.deltaX ? 0 : e.deltaY) * k; this.apply(); }
    }, { passive: false });
    // Editors set the focus themselves; the browser would take it back from a field opened by the same press.
    this.el.addEventListener('mousedown', e => e.preventDefault());
    // Two fingers move and zoom, whatever one finger does.
    this.el.addEventListener('pointerdown', e => { if (e.pointerType === 'touch') this.fingers.set(e.pointerId, [e.clientX, e.clientY]); }, true);
    addEventListener('pointerup', this.lift, true); addEventListener('pointercancel', this.lift, true);
    this.el.addEventListener('pointermove', e => {
      const was = this.fingers.get(e.pointerId); if (!was) return;
      const other = [...this.fingers].find(([id]) => id !== e.pointerId)?.[1]; this.fingers.set(e.pointerId, [e.clientX, e.clientY]); if (!other) return;
      e.stopPropagation(); const d = (a: [number, number]) => Math.hypot(a[0] - other[0], a[1] - other[1]) || 1;
      this.x += (e.clientX - was[0]) / 2; this.y += (e.clientY - was[1]) / 2; this.zoom(d([e.clientX, e.clientY]) / d(was), (e.clientX + other[0]) / 2, (e.clientY + other[1]) / 2);
    }, true);
    new ResizeObserver(() => { if (!this.used && this.box) this.fit(this.box); }).observe(this.el);
  }
  private lift = (e: PointerEvent) => { this.fingers.delete(e.pointerId); };
  private last = { t: 0, x: 0, y: 0 };
  /** True for the second press of a double click. A press draws everything anew, and then browsers send no dblclick. */
  twice(e: PointerEvent): boolean { const l = this.last, yes = e.button === 0 && e.timeStamp - l.t < 420 && Math.hypot(e.clientX - l.x, e.clientY - l.y) < 8; this.last = { t: yes ? 0 : e.timeStamp, x: e.clientX, y: e.clientY }; return yes; }
  get pinching() { return this.fingers.size > 1; }
  close() { removeEventListener('pointerup', this.lift, true); removeEventListener('pointercancel', this.lift, true); }
  private apply() { this.world.setAttribute('transform', `translate(${this.x} ${this.y}) scale(${this.z})`); this.moved(); }
  at(e: { clientX: number; clientY: number }): [number, number] { const r = this.el.getBoundingClientRect(); return [(e.clientX - r.left - this.x) / this.z, (e.clientY - r.top - this.y) / this.z]; }
  zoom(k: number, cx?: number, cy?: number) {
    const r = this.el.getBoundingClientRect(), px = (cx ?? r.left + r.width / 2) - r.left, py = (cy ?? r.top + r.height / 2) - r.top, z = Math.max(0.15, Math.min(4, this.z * k));
    this.used = true; this.x = px - ((px - this.x) * z) / this.z; this.y = py - ((py - this.y) * z) / this.z; this.z = z; this.apply();
  }
  private box: Box | null = null;
  fit(b: Box) {
    const r = this.el.getBoundingClientRect(); this.box = b; this.used = false; if (!r.width) return;
    this.z = Math.max(0.15, Math.min(1.25, (r.width - 40) / b.w, (r.height - 40) / b.h)); this.x = (r.width - b.w * this.z) / 2 - b.x * this.z; this.y = (r.height - b.h * this.z) / 2 - b.y * this.z; this.apply();
  }
  /** Bring a box into sight without changing the size. */
  reveal(b: Box) {
    const r = this.el.getBoundingClientRect(), l = b.x * this.z + this.x, t = b.y * this.z + this.y, R = l + b.w * this.z, B = t + b.h * this.z, P = 24;
    const dx = l < P ? P - l : R > r.width - P ? Math.max(r.width - P - R, P - l) : 0, dy = t < P ? P - t : B > r.height - P ? Math.max(r.height - P - B, P - t) : 0;
    if (dx || dy) { this.used = true; this.x += dx; this.y += dy; this.apply(); }
  }
  /** Move the view with the pointer that is down. `click` runs if it did not move. */
  pan(e: PointerEvent, click?: () => void) {
    const x0 = e.clientX, y0 = e.clientY, x = this.x, y = this.y; let far = false;
    this.drag(e, m => { if (!far && Math.hypot(m.clientX - x0, m.clientY - y0) < 4) return; far = true; this.used = true; this.x = x + m.clientX - x0; this.y = y + m.clientY - y0; this.apply(); }, () => { if (!far) click?.(); });
  }
  /** Follow a pointer until it is lifted. `end` gets false if the movement was broken off. */
  drag(e: PointerEvent, move: (e: PointerEvent) => void, end: (done: boolean, e: PointerEvent) => void) {
    try { this.el.setPointerCapture(e.pointerId); } catch { /* a made-up event has no pointer to follow */ }
    const on = (m: PointerEvent) => { if (m.pointerId !== e.pointerId) return; if (this.pinching) off(m, false); else move(m); }, up = (m: PointerEvent) => { if (m.pointerId === e.pointerId) off(m, m.type === 'pointerup'); };
    const esc = (k: KeyboardEvent) => { if (k.key === 'Escape') { k.preventDefault(); k.stopPropagation(); off(e, false); } };
    const off = (m: PointerEvent, done: boolean) => { this.el.removeEventListener('pointermove', on); this.el.removeEventListener('pointerup', up); this.el.removeEventListener('pointercancel', up); removeEventListener('keydown', esc, true); end(done, m); };
    this.el.addEventListener('pointermove', on); this.el.addEventListener('pointerup', up); this.el.addEventListener('pointercancel', up); addEventListener('keydown', esc, true);
  }
}

/** Steps back and forth through copies of what is edited. */
export class Steps<T> {
  private back: T[] = []; private on: T[] = []; private now: () => T; private last = '';
  constructor(now: () => T) { this.now = now; }
  /** Remember how things stand, before a change. Changes with the same `kind` in a row, such as typing, are one step. */
  keep(kind = '') { if (kind && kind === this.last) return; this.last = kind; this.back.push(structuredClone(this.now())); if (this.back.length > 200) this.back.shift(); this.on = []; }
  /** Forget the last remembered state if nothing came of it. */
  drop() { this.back.pop(); this.last = ''; }
  pause() { this.last = ''; }
  undo(): T | null { return this.step(this.back, this.on); }
  redo(): T | null { return this.step(this.on, this.back); }
  private step(from: T[], to: T[]) { const v = from.pop(); this.last = ''; if (!v) return null; to.push(structuredClone(this.now())); return v; }
  get can() { return { undo: this.back.length > 0, redo: this.on.length > 0 }; }
}

export interface Shop { say(text: string, bad?: boolean): void; done(): void; el: HTMLDialogElement }
/** A window as large as the screen for editing one drawing. `save` answers why it could not save, or null. */
export function workshop(o: { title: string; stage: Stage; tools: (Node | false)[]; side?: HTMLElement; hint: string; box: () => Box; settle?: () => void; changed: () => boolean; save: () => string | null; key: (e: KeyboardEvent) => void; open?: (shop: Shop) => void }): Promise<void> {
  return new Promise(end => {
    const foot = h('p', { cls: 'shop-foot', role: 'status' }, o.hint); let clear = 0;
    const say = (text: string, bad = false) => { clearTimeout(clear); foot.textContent = text; foot.classList.toggle('bad', bad); clear = window.setTimeout(() => { foot.textContent = o.hint; foot.classList.remove('bad'); }, bad ? 9000 : 5000); };
    const close = () => { clearTimeout(clear); o.stage.close(); d.close(); d.remove(); end(); };
    const done = () => { (document.activeElement as HTMLElement | null)?.blur(); o.settle?.(); if (!o.changed()) { close(); return; } const why = o.save(); if (why) say(why, true); else close(); };
    const leave = async () => { o.settle?.(); if (!o.changed() || (await confirmBox('Leave without saving?', 'The changes to this drawing will be lost.', 'Leave without saving'))) close(); };
    const d = h('dialog', { cls: 'shop', 'aria-label': o.title, oncancel: (e: Event) => { e.preventDefault(); if (e.target === d) void leave(); }, onkeydown: (e: KeyboardEvent) => {
      e.stopPropagation(); const typing = /^(INPUT|TEXTAREA|SELECT)$/.test((e.target as HTMLElement).tagName);
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); done(); } else if (!typing && !e.isComposing) o.key(e);
    } },
      h('header', {}, h('b', {}, o.title), h('div', { cls: 'shop-tools', role: 'toolbar', 'aria-label': 'Tools' }, ...o.tools), h('span', { cls: 'gap' }), iconBtn('fit', 'Show everything', () => o.stage.fit(o.box())), h('button', { type: 'button', cls: 'txt', onclick: () => void leave() }, 'Cancel'), h('button', { type: 'button', cls: 'primary', title: 'Save into the page (Ctrl+Enter)', onclick: done }, 'Done')),
      h('div', { cls: 'shop-body' }, o.stage.el as unknown as HTMLElement, o.side), foot);
    document.body.append(d); d.showModal(); o.stage.fit(o.box()); (o.stage.el as unknown as HTMLElement).focus(); o.open?.({ say, done, el: d });
  });
}
export const isMod = (e: KeyboardEvent) => e.ctrlKey || e.metaKey;
/** A drawing as it stands in the page, with a way to change it. */
export function framed(kind: string, svg: SVGSVGElement, edit: (() => void) | null, foot?: Node | null): HTMLElement {
  const w = Number(svg.getAttribute('width')); svg.style.cssText = `width:${w}px;max-width:100%;min-width:${Math.min(w, Math.round(w * 0.6))}px;height:auto`;
  const el = h('figure', { cls: 'drawn', 'aria-label': kind }, h('div', { cls: 'drawn-scroll' }, svg), foot, edit && h('button', { type: 'button', cls: 'txt drawn-edit', title: `Edit this ${kind}, or double-click it`, onclick: edit }, 'Edit'));
  if (edit) el.addEventListener('dblclick', e => { if (!(e.target as Element).closest('button,a')) edit(); });
  // A click or key inside must not reach the page around it, where it would start editing.
  for (const t of ['click', 'dblclick', 'pointerdown', 'keydown']) el.addEventListener(t, e => { if (!(t === 'keydown' && (e as KeyboardEvent).altKey)) e.stopPropagation(); });
  return el;
}

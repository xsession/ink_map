/**
 * The lines between the parts of the window: each can be dragged to make the part beside it wider or narrower (or
 * taller), and each can fold that part away to nothing and bring it back. One list says which parts have such a line;
 * a part that appears later, such as the list of a view opened for the first time, gets its line then.
 */
import { h } from './dom.ts';

export interface Part {
  /** The part that is sized, and the name its size is remembered under. */
  sel: string; key: string;
  /** The side of the part where the line is. `split` is for two parts in a grid: the line stands between them. */
  edge: 'left' | 'right' | 'top' | 'bottom' | 'split';
  min: number; max: number;
  /** The line is only there while this other part, inside the same parent, is shown too. */
  beside?: string;
  /** What the part is called on the line, for whoever cannot see it. */
  label: string;
}
export const PARTS: Part[] = [
  { sel: '.side', key: 'side', edge: 'right', min: 170, max: 520, label: 'the sidebar' },
  { sel: '.side > .navs', key: 'navs', edge: 'bottom', min: 60, max: 900, label: 'the list of views' },
  { sel: 'main > .page', key: 'page', edge: 'right', min: 240, max: 2400, beside: '.board', label: 'the page' },
  { sel: 'main > .panel', key: 'panel', edge: 'left', min: 190, max: 640, label: 'the links, calendar and comments' },
  { sel: 'main > .plugins', key: 'plugins', edge: 'left', min: 220, max: 720, label: 'the plugin' },
  { sel: 'main > .talk', key: 'talk', edge: 'left', min: 260, max: 820, label: 'the assistant' },
  { sel: '.shop-side', key: 'shop', edge: 'left', min: 200, max: 640, label: 'the details' },
  { sel: '.blog-list', key: 'blog', edge: 'right', min: 180, max: 640, label: 'the list of posts' },
  { sel: '.book-side', key: 'book', edge: 'right', min: 170, max: 640, label: 'the files of the book' },
  { sel: '.burn-tabs', key: 'burn', edge: 'right', min: 150, max: 520, label: 'the tasks' },
  { sel: '.chat-side', key: 'chat', edge: 'right', min: 150, max: 520, label: 'the channels' },
  { sel: '.blog-panes.both', key: 'blogsplit', edge: 'split', min: 15, max: 85, label: 'the text beside its page' },
  { sel: '.book-panes.both', key: 'booksplit', edge: 'split', min: 15, max: 85, label: 'the text beside its pages' },
];

/** A size within its limits, or null for one that is no number: then the part keeps the size its style gives it. */
export const within = (v: unknown, p: Pick<Part, 'min' | 'max'>): number | null => (typeof v === 'number' && Number.isFinite(v) ? Math.round(Math.max(p.min, Math.min(p.max, v))) : null);
/** The size after a drag by `d` pixels: a line on the left or top edge grows its part when it moves the other way. */
export const dragged = (from: number, d: number, p: Part): number => within(from + (p.edge === 'left' || p.edge === 'top' ? -d : d), p)!;
/** What is remembered of a part, read from its stored text. */
export function recall(text: string | null, p: Part): { size: number | null; shut: boolean } {
  try { const o = JSON.parse(text ?? '') as { size?: unknown; shut?: unknown }; return { size: within(o.size, p), shut: o.shut === true }; } catch { return { size: null, shut: false }; }
}

const store = (p: Part) => `inkmap.size.${p.key}`;
const lines = new WeakMap<Element, HTMLElement>();
const tall = (p: Part) => p.edge === 'top' || p.edge === 'bottom';

function apply(el: HTMLElement, line: HTMLElement, p: Part, on: boolean) {
  const { size, shut } = recall(localStorage.getItem(store(p)), p);
  line.classList.toggle('shut', on && shut); line.setAttribute('aria-expanded', String(!shut));
  line.title = shut ? `Show ${p.label}` : `Drag to size ${p.label}; double-click to fold it away`;
  if (p.edge === 'split') {
    const first = el.firstElementChild as HTMLElement | null; el.classList.toggle('split-shut', on && shut);
    el.style.gridTemplateColumns = !on ? '' : shut ? 'minmax(0, 1fr)' : size ? `minmax(0, ${size}%) minmax(0, 1fr)` : '';
    line.style.left = !on || shut ? '0' : `${size ?? 50}%`; if (first) first.classList.toggle('sized-shut', on && shut);
    return;
  }
  el.classList.toggle('sized-shut', on && shut);
  const dim = tall(p) ? 'height' : 'width';
  if (on && size && !shut) { el.style.flex = 'none'; el.style[dim] = `${size}px`; if (tall(p)) el.style.overflow = 'auto'; }
  else { el.style.flex = ''; el.style[dim] = ''; if (tall(p)) el.style.overflow = ''; }
}

function make(el: HTMLElement, p: Part): HTMLElement {
  const line = h('div', { cls: `sizer ${p.edge === 'split' ? 'mid' : tall(p) ? 'flat' : 'up'}`, role: 'separator', tabindex: '0', 'aria-orientation': tall(p) ? 'horizontal' : 'vertical', 'aria-label': `Size of ${p.label}` },
    h('button', { type: 'button', tabindex: '-1', 'aria-label': `Fold ${p.label} away, or show it` }));
  const keep = (o: { size?: number | null; shut?: boolean }) => { const now = recall(localStorage.getItem(store(p)), p); localStorage.setItem(store(p), JSON.stringify({ ...now, ...o })); apply(el, line, p, true); changed(); };
  const fold = () => keep({ shut: !recall(localStorage.getItem(store(p)), p).shut });
  let from = 0, at = 0, moved = false;
  const measure = () => (p.edge === 'split' ? ((el.firstElementChild?.getBoundingClientRect().width ?? 0) / Math.max(1, el.getBoundingClientRect().width)) * 100 : tall(p) ? el.getBoundingClientRect().height : el.getBoundingClientRect().width);
  line.addEventListener('pointerdown', e => {
    if (e.button || recall(localStorage.getItem(store(p)), p).shut) return;
    line.setPointerCapture(e.pointerId); from = measure(); at = tall(p) ? e.clientY : e.clientX; moved = false; document.body.classList.add('sizing'); e.preventDefault(); line.focus();
  });
  line.addEventListener('pointermove', e => {
    if (!line.hasPointerCapture(e.pointerId)) return;
    const d = (tall(p) ? e.clientY : e.clientX) - at; if (Math.abs(d) > 2) moved = true; if (!moved) return;
    keep({ size: p.edge === 'split' ? within(from + (d / Math.max(1, el.getBoundingClientRect().width)) * 100, p) : dragged(from, d, p) });
  });
  line.addEventListener('lostpointercapture', () => document.body.classList.remove('sizing'));
  // The knob folds the part away on a click; pulled, it sizes like the rest of the line.
  line.addEventListener('click', e => { if (moved) { moved = false; return; } if ((e.target as HTMLElement).tagName === 'BUTTON' || recall(localStorage.getItem(store(p)), p).shut) { e.stopPropagation(); fold(); } });
  line.addEventListener('dblclick', e => { if ((e.target as HTMLElement).tagName !== 'BUTTON' && !recall(localStorage.getItem(store(p)), p).shut) fold(); });
  line.addEventListener('keydown', e => {
    const step = p.edge === 'split' ? 5 : 24, back = tall(p) ? 'ArrowUp' : 'ArrowLeft', on = tall(p) ? 'ArrowDown' : 'ArrowRight';
    if (e.key === 'Enter' || e.key === ' ') fold();
    else if (e.key === back || e.key === on) keep({ size: p.edge === 'split' ? within(measure() + (e.key === on ? step : -step), p) : dragged(measure(), e.key === on ? step : -step, p), shut: false });
    else if (e.key === 'Home') keep({ size: null, shut: false });
    else return;
    e.preventDefault();
  });
  return line;
}

let again: () => void = () => {};
/** Whether a part is folded away. */
export const folded = (key: string): boolean => { const p = PARTS.find(x => x.key === key); return !!p && recall(localStorage.getItem(store(p)), p).shut; };
/** Bring a part back that was folded away, at the size it had. */
export function unfold(key: string) {
  const p = PARTS.find(x => x.key === key); if (!p) return;
  const now = recall(localStorage.getItem(store(p)), p); if (!now.shut) return;
  localStorage.setItem(store(p), JSON.stringify({ ...now, shut: false })); again();
}
let changed: () => void = () => {};
/** Give every part of the list that is on the page its line, and show each line only while its part is shown. */
export function sizers(onChange: () => void = () => {}) {
  changed = onChange;
  let due = false;
  const sync = () => {
    due = false;
    for (const p of PARTS) for (const el of document.querySelectorAll<HTMLElement>(p.sel.replace(/\.both$/, ''))) {
      let line = lines.get(el);
      if (!line || !line.isConnected) {
        line = make(el, p); lines.set(el, line);
        if (p.edge === 'split') el.append(line); else if (p.edge === 'left' || p.edge === 'top') el.before(line); else el.after(line);
      }
      const other = p.beside ? el.parentElement?.querySelector<HTMLElement>(`:scope > ${p.beside}`) : null;
      const on = !el.hidden && (p.edge !== 'split' || el.matches(p.sel)) && (!p.beside || (!!other && !other.hidden)) && getComputedStyle(el.parentElement!).display !== 'none' && (el.classList.contains('sized-shut') || getComputedStyle(el).display !== 'none');
      if (line.hidden === on) line.hidden = !on;
      apply(el, line, p, on);
    }
  };
  again = () => { sync(); onChange(); };
  new MutationObserver(() => { if (!due) { due = true; requestAnimationFrame(sync); } }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['hidden', 'class'] });
  addEventListener('resize', sync); sync(); onChange();
}

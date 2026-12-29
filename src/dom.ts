import { ICONS } from './icons.ts';
export type Kid = Node | string | null | undefined | false;
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, unknown> = {}, ...kids: Kid[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v as EventListener);
    else if (k in el && typeof v !== 'string') (el as any)[k] = v;
    else el.setAttribute(k === 'cls' ? 'class' : k, v === true ? '' : String(v));
  }
  el.append(...kids.filter((x): x is Node | string => !!x));
  return el;
}

/** An icon by its name in icons.ts. The drawings are fixed text of InkMap itself, never anything a note or a server gave. */
export function icon(name: string): SVGSVGElement {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'icon'); s.setAttribute('aria-hidden', 'true');
  s.innerHTML = ICONS[name] ?? '';
  return s;
}
export const iconBtn = (name: string, title: string, onclick: (e: MouseEvent) => void, props: Record<string, unknown> = {}) =>
  h('button', { type: 'button', cls: 'ib', title, 'aria-label': title, onclick, ...props }, icon(name));

let toasts: HTMLElement | undefined;
export function toast(msg: string, action?: { label: string; run: () => void }) {
  toasts ??= document.body.appendChild(h('div', { cls: 'toasts', role: 'status' }));
  const t = h('div', { cls: 'toast' }, msg, action && h('button', { type: 'button', onclick: () => { t.remove(); action.run(); } }, action.label));
  toasts.append(t);
  setTimeout(() => t.remove(), 6000);
}

/** Popup menu next to a button. */
export function menu(anchor: HTMLElement, items: { label: string; icon?: string; on?: boolean; run: () => void }[]) {
  document.querySelector('.menu')?.remove();
  const close = () => { m.remove(); removeEventListener('pointerdown', away, true); removeEventListener('keydown', esc, true); };
  const away = (e: Event) => { if (!m.contains(e.target as Node)) close(); };
  const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); close(); anchor.focus(); } };
  const m = h('div', { cls: 'menu', role: 'menu' }, ...items.map(i =>
    h('button', { type: 'button', role: 'menuitem', 'aria-current': i.on ? 'true' : undefined, onclick: () => { close(); i.run(); } }, i.icon && icon(i.icon), i.label)));
  document.body.append(m);
  const a = anchor.getBoundingClientRect(), b = m.getBoundingClientRect();
  m.style.left = `${Math.max(8, Math.min(a.left, innerWidth - b.width - 8))}px`;
  m.style.top = `${a.bottom + b.height + 8 > innerHeight ? Math.max(8, a.top - b.height - 6) : a.bottom + 6}px`;
  addEventListener('pointerdown', away, true); addEventListener('keydown', esc, true);
  m.querySelector('button')?.focus();
}

export interface Choice { label: string; hint?: string; value: string }
/** Modal text prompt with an optional live list. Resolves to null if dismissed. */
export function ask(o: { title: string; value?: string; placeholder?: string; ok?: string; choices?: (q: string) => Choice[] | Promise<Choice[]> }): Promise<string | null> {
  return new Promise(done => {
    let list: Choice[] = [], at = 0, run = 0;
    const finish = (v: string | null) => { d.close(); d.remove(); done(v); };
    const ul = h('div', { cls: 'choices', role: 'listbox' });
    const draw = () => {
      ul.replaceChildren(...list.map((c, i) => h('button', { type: 'button', role: 'option', 'aria-selected': String(i === at), onclick: () => finish(c.value) }, h('span', {}, c.label), c.hint && h('small', {}, c.hint))));
      ul.children[at]?.scrollIntoView({ block: 'nearest' });
    };
    const update = async () => { const id = ++run, got = await o.choices!(input.value.trim()); if (id === run) { list = got; at = 0; draw(); } };
    const input = h('input', { type: 'text', 'aria-label': o.title, placeholder: o.placeholder ?? '', autocomplete: 'off', spellcheck: 'false',
      oninput: () => { if (o.choices) void update(); },
      onkeydown: (e: KeyboardEvent) => {
        if (!o.choices || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp')) return;
        e.preventDefault(); at = Math.max(0, Math.min(list.length - 1, at + (e.key === 'ArrowDown' ? 1 : -1))); draw();
      } });
    input.value = o.value ?? '';
    const d = h('dialog', { cls: 'ask', oncancel: (e: Event) => { e.preventDefault(); finish(null); }, onclick: (e: MouseEvent) => { if (e.target === d) finish(null); } },
      h('form', { onsubmit: (e: Event) => { e.preventDefault(); if (o.choices) { if (list[at]) finish(list[at].value); } else finish(input.value.trim()); } },
        h('h2', {}, o.title), input, o.choices ? ul : h('div', { cls: 'row' }, h('button', { type: 'button', onclick: () => finish(null) }, 'Cancel'), h('button', { cls: 'primary' }, o.ok ?? 'Save'))));
    document.body.append(d);
    d.showModal(); input.focus(); input.select();
    if (o.choices) void update();
  });
}

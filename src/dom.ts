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

const ICONS: Record<string, string> = {
  clip: 'M20 11l-8.500 8.500a5 5 0 01-7-7L13 4a3.300 3.300 0 014.700 4.700l-8.500 8.500a1.700 1.700 0 01-2.400-2.400L14.500 7', star: 'M12 3.500l2.600 5.400 5.900.8-4.300 4.100 1 5.900-5.200-2.800-5.200 2.800 1-5.900-4.300-4.100 5.900-.8z', crop: 'M7 3v14h14 M3 7h14v14', pin: 'M9 4h6l-1 6 3 3v2H7v-2l3-3z M12 15v6',
  laser: 'M4 20l8-8 M14 10l.01 0 M17 3v3 M21 7h-3 M12 4l1.500 2 M20 12l-2-1.500', mic: 'M12 3a3 3 0 013 3v5a3 3 0 01-6 0V6a3 3 0 013-3z M6 11a6 6 0 0012 0 M12 17v4', dictate: 'M8 3a2.500 2.500 0 0 1 2.500 2.500v4a2.500 2.500 0 0 1-5 0v-4A2.500 2.500 0 0 1 8 3z M3 9.500a5 5 0 0 0 10 0 M8 14.500V19 M15.500 6H21 M16.500 11H21 M13 18h8', play: 'M8 5l11 7-11 7z', pause: 'M8 5v14 M16 5v14',
  back10: 'M11 8L7 12l4 4 M18 8l-4 4 4 4', on10: 'M13 8l4 4-4 4 M6 8l4 4-4 4', speak: 'M4 9h4l5-4v14l-5-4H4z M16 9a4 4 0 010 6 M18.500 6.500a8 8 0 010 11', list: 'M8 6h12 M8 12h12 M8 18h12 M4 6h.01 M4 12h.01 M4 18h.01',
  select: 'M5 3l13 8-6 1.5L9 19z', pen: 'M4 20l1-4.5L16 4.5a2.1 2.1 0 013 3L8 18.8z M14 6.5l3 3', marker: 'M9 14l-3-3 9-8 5 5-8 9z M6 11l-2 6 2 2 6-2 M3 21h8',
  eraser: 'M8 20l-5-5L13 4.5l7 7L11.5 20z M8 9.5l7 7 M8 20h13', shape: 'M3 4h10v10H3z M15 9.2A6 6 0 119.2 17', card: 'M4 4h16v11l-5 5H4z M15 20v-5h5 M8 9h8',
  connect: 'M3 4h6v6H3z M15 14h6v6h-6z M9 7h4a3 3 0 013 3v4', image: 'M3 5h18v14H3z M3 16l5-5 5 5 3-3 5 4 M15.5 9h.01', undo: 'M8 5L4 9l4 4 M4 9h10a6 6 0 010 12h-3', redo: 'M16 5l4 4-4 4 M20 9H10a6 6 0 000 12h3',
  fit: 'M4 9V4h5 M15 4h5v5 M20 15v5h-5 M9 20H4v-5', finger: 'M9 12V5a1.8 1.8 0 013.6 0v6l5 1.2a2 2 0 011.5 2.3L18 21h-8l-4.5-6a1.6 1.6 0 012.5-2z', paper: 'M4 4h16v16H4z M4 9.3h16 M4 14.6h16 M9.3 4v16 M14.6 4v16',
  menu: 'M4 6h16 M4 12h16 M4 18h16', plus: 'M12 5v14 M5 12h14', search: 'M10.5 4a6.5 6.5 0 100 13 6.5 6.5 0 000-13z M15.5 15.5L21 21', map: 'M9 4L3 6.5v14L9 18l6 2.500 6-2.500V4l-6 2.500z M9 4v14 M15 6.500v14',
  journal: 'M4 5h16v15H4z M4 10h16 M8 3v4 M16 3v4', theme: 'M12 3a9 9 0 100 18z M12 3a9 9 0 010 18', links: 'M10 14a4 4 0 006 .5l3-3a4 4 0 00-6-6l-1.500 1.500 M14 10a4 4 0 00-6-.500l-3 3a4 4 0 006 6L12.500 17',
  more: 'M5 12h.01 M12 12h.01 M19 12h.01', open: 'M7 17L17 7 M9 7h8v8', trash: 'M4 7h16 M9 7V4h6v3 M6 7l1 13h10l1-13', copy: 'M8 8h12v12H8z M16 8V4H4v12h4', label: 'M4 6h16 M4 12h10 M4 18h7', extract: 'M4 4h7v7H4z M13 13h7v7h-7z M14 5h5v5 M19 5l-6 6',
  text: 'M4 7V4h12v3 M10 4v11 M7 15h6 M15 20h6 M18 13v7 M15.5 13h5', room: 'M4 4h16 M4 20h16 M12 8v8 M9 10.500l3-3 3 3 M9 13.500l3 3 3-3', place: 'M12 21s7-6 7-11.500A7 7 0 005 9.500C5 15 12 21 12 21z M12 7.500a2 2 0 100 4 2 2 0 000-4z', keep: 'M12 4v10 M8 10l4 4 4-4 M5 19h14', fill: 'M4 4h16v16H4z M4 14L14 4 M4 20L20 4 M10 20L20 10', tasks: 'M4 6l1.500 1.500L8 5 M4 13l1.500 1.500L8 12 M11 6.500h9 M11 13.500h9 M11 20h9 M4 20h3', gear: 'M4 7h9 M17 7h3 M15 5v4 M4 17h3 M11 17h9 M9 15v4', history: 'M4 12a8 8 0 108-8 8 8 0 00-7 4 M4 4v4h4 M12 8v4l3 2', lock: 'M6 11h12v9H6z M8.500 11V8a3.500 3.500 0 017 0v3', sync: 'M20 11a8 8 0 00-14-4L4 9 M4 4v5h5 M4 13a8 8 0 0014 4l2-2 M20 20v-5h-5', template: 'M4 4h16v5H4z M4 13h7v7H4z M15 13h5v7h-5z',
  ai: 'M11 4l1.8 5.200L18 11l-5.200 1.800L11 18l-1.800-5.200L4 11l5.200-1.800z M18.500 15l.8 2.200 2.200.8-2.200.8-.8 2.200-.8-2.200-2.200-.8 2.200-.8z', send: 'M12 19V5 M6 11l6-6 6 6', stop: 'M7 7h10v10H7z', close: 'M6 6l12 12 M18 6L6 18',
  filter: 'M4 5h16l-6 7.500V19l-4-2v-4.500z', number: 'M9 4L7 20 M17 4l-2 16 M4 9h16 M4 15h16', bell: 'M6 16V11a6 6 0 0112 0v5l2 2H4z M10 21h4', props: 'M4 6h7 M4 12h7 M4 18h7 M15 6h5 M15 12h5 M15 18h5', views: 'M4 4h16v16H4z M4 9h16 M10 9v11 M15 9v11',
  folder: 'M3 6h6l2 2h10v11H3z', target: 'M12 4a8 8 0 100 16 8 8 0 000-16z M12 9a3 3 0 100 6 3 3 0 000-6z', prev: 'M15 5l-7 7 7 7', next: 'M9 5l7 7-7 7', calendar: 'M4 5h16v15H4z M4 10h16 M8 3v4 M16 3v4 M8 14h.01 M12 14h.01 M16 14h.01 M8 17h.01 M12 17h.01', command: 'M5 7l5 5-5 5 M12 18h7', plugin: 'M9 4h6v4h5v6h-4a2 2 0 100 4h4v2H4V8h5z', tag: 'M4 4h8l8 8-8 8-8-8z M8 8h.01',
  spell: 'M3 15 7 5l4 10M4.4 11.5h5.2M12 17l3 3 6-7',
  mind: 'M9 9.500h6v5H9z M9 12H6 M15 12h3 M6 6v12 M6 6H3 M6 18H3 M18 6v12 M18 6h3 M18 18h3', states: 'M3 4h8v6H3z M13 14h8v6h-8z M11 7h6v5 M15 10l2 2 2-2 M13 17H7v-5 M5 14l2-2 2 2',
  table: 'M3 5h18v14H3z M3 10h18 M3 14.500h18 M9 5v14 M15 5v14', replace: 'M4 8h13 M13 4l4 4-4 4 M20 16H7 M11 12l-4 4 4 4', warn: 'M12 4l9 16H3z M12 10v4 M12 17h.01',
  note: 'M5 3h9l5 5v13H5z M14 3v5h5', doc: 'M5 3h14v18H5z M8.500 8h7 M8.500 12h7 M8.500 16h4', rect: 'M4 6h16v12H4z', ellipse: 'M12 5c5 0 9 3 9 7s-4 7-9 7-9-3-9-7 4-7 9-7z', line: 'M5 19L19 5', arrow: 'M5 19L19 5 M10 5h9v9',
};
export function icon(name: string): SVGSVGElement {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'icon'); s.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS(s.namespaceURI, 'path');
  p.setAttribute('d', ICONS[name] ?? ''); s.append(p);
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

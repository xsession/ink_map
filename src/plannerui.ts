/** The planner as a week: days side by side, hours down, and the work that can be given a time beside them. */
import { ask, h, icon, menu } from './dom.ts';
import { weekStart } from './dates.ts';
import { addDays, clock, dayOf, endAt, fit, hours, lanes, load, moveTo, plannedFor, seenBy, STEP, toDate, weekOf, type Block } from './planner.ts';
import { uid } from './types.ts';

/** Something that can be given a time: an issue or a task. */
export interface Plannable { title: string; note: string; key?: string; who?: string; due?: string; hint?: string }
export interface PlannerHooks {
  blocks(): Block[]; save(b: Block[]): Promise<void>;
  /** What waits to be planned, the most pressing first. */
  items(): Promise<Plannable[]>;
  open(path: string): void; me(): string; people(): string[]; fail(e: unknown): void;
}
const PX = 52, fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

export class PlannerView {
  el = h('div', { cls: 'plan' });
  private k: PlannerHooks;
  private day = dayOf(new Date());
  /** Whose blocks are shown: '' for everyone's. Undefined until chosen: one's own, once a name is known. */
  private who: string | undefined;
  private items: Plannable[] = []; private asked = 0;
  private dragging = false;
  constructor(k: PlannerHooks) { this.k = k; }
  show() { this.draw(); if (Date.now() - this.asked > 20_000) { this.asked = Date.now(); void this.k.items().then(i => { this.items = i; if (!this.dragging) this.draw(); }, () => {}); } }
  private get person() { return this.who ?? this.k.me(); }
  private async save(next: Block[]) { try { await this.k.save(next); } catch (e) { this.k.fail(e); } this.draw(); }
  private change(id: string, f: (b: Block) => Block | null) { return this.save(this.k.blocks().flatMap(b => { if (b.id !== id) return [b]; const n = f(b); return n ? [fit(n)] : []; })); }
  private add(o: Omit<Block, 'id'>) { return this.save([...this.k.blocks(), fit({ id: uid(), ...o })]); }

  private draw() {
    const week = weekOf(this.day, weekStart() === 0), today = dayOf(new Date()), who = this.person, all = this.k.blocks(), mine = seenBy(all, who).filter(b => week.includes(b.day));
    // The hours shown reach from the working day to whatever lies outside it.
    const first = Math.min(7, ...mine.map(b => Math.floor(b.from / 60))), last = Math.max(19, ...mine.map(b => Math.ceil((b.from + b.len) / 60))), start = first * 60, span = last - first;
    const sums = load(mine, week), total = sums.reduce((s, d) => s + d.min, 0), people = [...new Set([this.k.me(), ...this.k.people()].filter(Boolean))];
    const fmt = (d: string, o: Intl.DateTimeFormatOptions) => toDate(d).toLocaleDateString([], o);
    const pick = h('select', { 'aria-label': 'Whose time is shown', title: 'Whose time is shown', onchange: () => { this.who = pick.value; this.draw(); } }, h('option', { value: '', selected: !who }, 'Everyone'), ...people.map(p => h('option', { value: p, selected: fold(p) === fold(who) }, p)));
    const head = h('div', { cls: 'tracker-head' },
      h('button', { type: 'button', cls: 'txt', 'aria-label': 'The week before', onclick: () => { this.day = addDays(this.day, -7); this.draw(); } }, icon('prev')),
      h('button', { type: 'button', cls: 'txt', onclick: () => { this.day = today; this.draw(); } }, 'Today'),
      h('button', { type: 'button', cls: 'txt', 'aria-label': 'The week after', onclick: () => { this.day = addDays(this.day, 7); this.draw(); } }, icon('next')),
      h('b', {}, `${fmt(week[0], { day: 'numeric', month: 'short' })} – ${fmt(week[6], { day: 'numeric', month: 'short', year: 'numeric' })}`), pick,
      h('span', { cls: 'muted' }, total ? `${hours(total)} planned this week` : 'Nothing planned this week'));
    const minuteAt = (col: HTMLElement, y: number) => start + ((y - col.getBoundingClientRect().top) / PX) * 60;
    const cols = week.map((day, n) => {
      const col = h('div', { cls: 'plan-day', 'data-day': day, role: 'group', 'aria-label': fmt(day, { weekday: 'long', day: 'numeric', month: 'long' }),
        ondragover: (e: DragEvent) => { if (e.dataTransfer?.types.includes('text/inkmap-plan')) { e.preventDefault(); col.classList.add('over'); } }, ondragleave: () => col.classList.remove('over'),
        ondrop: (e: DragEvent) => {
          e.preventDefault(); col.classList.remove('over');
          const it = this.items[Number(e.dataTransfer?.getData('text/inkmap-plan'))]; if (!it) return;
          void this.add({ day, from: minuteAt(col, e.clientY) - 15, len: 60, title: it.key ? `${it.key} ${it.title}` : it.title, note: it.note, ...(it.key && { key: it.key }), ...((who || it.who) && { who: who || it.who }) });
        },
        ondblclick: async (e: MouseEvent) => {
          if ((e.target as HTMLElement).closest('.plan-block')) return;
          const from = minuteAt(col, e.clientY), title = (await ask({ title: `${fmt(day, { weekday: 'long' })}, ${clock(Math.round(from / STEP) * STEP)}: what is this time for?`, placeholder: 'For example: Review, Call with Anna', ok: 'Set aside an hour' }))?.trim();
          if (title) void this.add({ day, from, len: 60, title, ...(who && { who }) });
        } });
      col.style.height = `${span * PX}px`;
      for (const { b, lane, lanes: of } of lanes(mine.filter(x => x.day === day))) col.append(this.block(b, lane, of, start, minuteAt));
      if (day === today) { const now = new Date(), m = now.getHours() * 60 + now.getMinutes(); if (m >= start && m <= start + span * 60) { const line = h('i', { cls: 'plan-now' }); line.style.top = `${((m - start) / 60) * PX}px`; col.append(line); } }
      return h('div', { cls: `plan-col${day === today ? ' today' : ''}` }, h('div', { cls: 'plan-head' }, h('b', {}, fmt(day, { weekday: 'short' })), ` ${fmt(day, { day: 'numeric' })}`, sums[n].min ? h('small', {}, hours(sums[n].min)) : null), col);
    });
    const ruler = h('div', { cls: 'plan-hours' }, h('div', { cls: 'plan-head' }), ...Array.from({ length: span }, (_, k) => { const s = h('span', {}, clock((first + k) * 60)); s.style.height = `${PX}px`; return s; }));
    const planned = plannedFor(all), list = this.items.filter(i => !who || !i.who || fold(i.who) === fold(who));
    const side = h('aside', { cls: 'plan-side' }, h('h3', {}, 'To plan', h('small', {}, String(list.length))),
      list.length ? h('ul', {}, ...list.slice(0, 80).map(it => h('li', { draggable: 'true', title: 'Drag onto a day to set time aside for it', ondragstart: (e: DragEvent) => { e.dataTransfer?.setData('text/inkmap-plan', String(this.items.indexOf(it))); e.dataTransfer!.effectAllowed = 'copy'; } },
        h('button', { type: 'button', cls: 'name', onclick: () => this.k.open(it.note) }, it.key ? h('small', {}, it.key) : null, it.title),
        h('span', { cls: 'chips' }, it.hint ? h('span', { cls: 'chip' }, it.hint) : null, it.due ? h('span', { cls: `chip${it.due < today ? ' late' : ''}`, title: 'Due' }, it.due.slice(5)) : null, it.key && planned[it.key] ? h('span', { cls: 'chip time', title: 'Time set aside for it in all' }, hours(planned[it.key])) : null))))
        : h('p', { cls: 'muted' }, who ? `No open issue is given to ${who}, and no task is due.` : 'No open issues, and no task is due.'),
      h('p', { cls: 'muted' }, 'Drag one onto a day. A double click on a free hour sets time aside for anything else. Drag a block to move it, its lower edge to make it longer or shorter, and click it for more.'));
    const grid = h('div', { cls: 'plan-grid' }, ruler, ...cols);
    grid.style.setProperty('--hour', `${PX}px`);
    this.el.replaceChildren(head, h('div', { cls: 'plan-body' }, side, h('div', { cls: 'plan-scroll' }, grid)));
  }
  /** One block on its day. It is moved by dragging, made longer or shorter at its lower edge, and a click offers the rest. */
  private block(b: Block, lane: number, of: number, start: number, minuteAt: (col: HTMLElement, y: number) => number): HTMLElement {
    const grip = h('i', { cls: 'plan-grip', title: 'Drag to make it longer or shorter' });
    const el = h('div', { cls: `plan-block${b.done ? ' done' : ''}${b.key ? ' issue' : ''}`, tabIndex: 0, role: 'button', 'aria-label': `${b.title}, ${clock(b.from)} to ${clock(b.from + b.len)}${b.who ? `, ${b.who}` : ''}` },
      h('b', {}, b.title), h('small', {}, `${clock(b.from)}–${clock(b.from + b.len)}${b.who ? ` · ${b.who}` : ''}`), grip);
    const place = (x: Block) => { el.style.top = `${((x.from - start) / 60) * PX}px`; el.style.height = `${Math.max(14, (x.len / 60) * PX - 2)}px`; };
    place(b); el.style.left = `calc(${(lane / of) * 100}% + 2px)`; el.style.width = `calc(${100 / of}% - 4px)`;
    const more = () => menu(el, [...(b.note ? [{ label: 'Open the note', icon: 'open', run: () => this.k.open(b.note!) }] : []),
      { label: b.done ? 'Not carried out after all' : 'Carried out', icon: 'check', run: () => void this.change(b.id, x => ({ ...x, done: x.done ? undefined : true })) },
      ...[30, 60, 90, 120, 180, 240].map(len => ({ label: hours(len), on: b.len === len, run: () => void this.change(b.id, x => ({ ...x, len })) })),
      { label: 'Rename…', run: async () => { const t = (await ask({ title: 'What is this time for?', value: b.title, ok: 'Rename' }))?.trim(); if (t) void this.change(b.id, x => ({ ...x, title: t })); } },
      { label: 'Remove', icon: 'trash', run: () => void this.change(b.id, () => null) }]);
    el.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); more(); } else if (e.key === 'Delete') void this.change(b.id, () => null); };
    el.onpointerdown = e => {
      if (e.button !== 0) return;
      const resize = e.target === grip, x0 = e.clientX, y0 = e.clientY, home = el.parentElement as HTMLElement, grab = minuteAt(home, e.clientY) - b.from;
      const days = [...(home.closest('.plan-grid')?.querySelectorAll<HTMLElement>('.plan-day') ?? [])];
      let now = b, moved = false;
      e.preventDefault();
      // The whole window is listened to, so the block follows wherever the pointer goes; it stays in its own column and is only shown over another.
      const move = (m: PointerEvent) => {
        if (!moved && Math.hypot(m.clientX - x0, m.clientY - y0) < 5) return;
        moved = true; this.dragging = true; el.classList.add('moving');
        if (resize) now = endAt(b, minuteAt(home, m.clientY));
        else {
          const col = days.find(c => { const r = c.getBoundingClientRect(); return m.clientX >= r.left && m.clientX < r.right; }) ?? days.find(c => c.dataset.day === now.day) ?? home;
          now = moveTo(b, col.dataset.day!, minuteAt(col, m.clientY) - grab);
          const from = home.getBoundingClientRect(), to = col.getBoundingClientRect();
          el.style.left = '2px'; el.style.width = `${to.width - 4}px`; el.style.transform = `translateX(${to.left - from.left}px)`;
        }
        place(now); el.querySelector('small')!.textContent = `${clock(now.from)}–${clock(now.from + now.len)}`;
      };
      const end = (u: PointerEvent) => {
        removeEventListener('pointermove', move, true); removeEventListener('pointerup', end, true); removeEventListener('pointercancel', end, true); this.dragging = false;
        if (u.type === 'pointercancel') { this.draw(); return; }
        if (moved) move(u);
        if (!moved) { more(); return; }
        if (now.day === b.day && now.from === b.from && now.len === b.len) this.draw(); else void this.change(b.id, () => now);
      };
      addEventListener('pointermove', move, true); addEventListener('pointerup', end, true); addEventListener('pointercancel', end, true);
    };
    return el;
  }
}

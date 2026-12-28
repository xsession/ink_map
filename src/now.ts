import { showStored } from './dates.ts';
import { ask, h, iconBtn, menu, toast, type Choice } from './dom.ts';
import { addStep, parseTasks, stepsOf, toggleTask } from './links.ts';
import type { Task } from './types.ts';

/** The one thing being done now. It is a task in a note, found again by its text. */
export interface Now { path: string; text: string; since: number; until?: number }
interface Opts {
  memory(): Storage; tasks(): Promise<Task[]>; read(path: string): Promise<string | null>; edit(path: string, f: (md: string) => string): Promise<void>;
  /** Write a new task down and tell which note has it. */
  jot(text: string): Promise<string>; open(path: string, text: string): void; run(f: () => Promise<unknown>): void; plain(text: string): Node;
}
const KEY = 'inkmap.now';
/** Whole minutes in words. */
export const span = (ms: number): string => { const m = Math.max(0, Math.floor(ms / 60_000)); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`; };
/** What the clock of the bar says. A set time that is over is said once, quietly, and nothing is hidden. */
export const clock = (n: Now, now: number): string => (n.until === undefined ? span(now - n.since) : now >= n.until ? 'Time is up' : `${span(n.until - now + 59_999)} left`);
/** Open tasks in the order they are offered: due first, then as they stand in the notes. Steps are left to their task. */
export const offered = (all: Task[]): Task[] => all.filter(t => !t.done && !t.path.startsWith('Templates/')).sort((a, b) => (a.due ?? '9').localeCompare(b.due ?? '9'));

export class NowBar {
  el = h('div', { cls: 'now-bar', role: 'region', 'aria-label': 'Now', hidden: true });
  private o: Opts; private n: Now | null = null; private time = h('button', { type: 'button', cls: 'txt time', title: 'Set or change the time', onclick: () => this.times() }); private drawn = 0;
  constructor(o: Opts) { this.o = o; setInterval(() => this.tick(), 10_000); }
  get on(): boolean { return !!this.n; }
  load() { try { const n = JSON.parse(this.o.memory().getItem(KEY) ?? 'null') as Now | null; this.n = n && typeof n.path === 'string' && typeof n.text === 'string' && Number.isFinite(n.since) ? n : null; } catch { this.n = null; } void this.draw().catch(() => {}); }
  /** Take it off the screen, as when the vault locks. What was chosen stays stored. */
  hide() { this.n = null; this.drawn++; this.el.hidden = true; this.el.replaceChildren(); }
  private set(n: Now | null) { this.n = n; if (n) this.o.memory().setItem(KEY, JSON.stringify(n)); else this.o.memory().removeItem(KEY); }
  start(t: Pick<Task, 'path' | 'text'>) { this.set({ path: t.path, text: t.text, since: Date.now() }); return this.draw(); }
  renamed(from: string, to: string) { const n = this.n; if (n && (n.path === from || n.path.startsWith(from + '/'))) this.set({ ...n, path: to + n.path.slice(from.length) }); }
  /** Choose from the open tasks, or write what it is. */
  async choose() {
    const all = offered(await this.o.tasks()), pick = (q: string): Choice[] => {
      const list = all.map((t, i) => ({ t, i })).filter(x => !q || x.t.text.toLowerCase().includes(q.toLowerCase())).slice(0, 7).map(({ t, i }) => ({ label: t.text, hint: t.due ? `${showStored(t.due)} · ${t.path}` : t.path, value: String(i) }));
      return q ? [...list, { label: `Start “${q}”`, value: '+' + q }] : list;
    };
    const v = await ask({ title: 'What are you doing now?', placeholder: 'One thing: choose a task or write it', choices: pick });
    if (!v) return;
    await this.start(v[0] === '+' ? { text: v.slice(1), path: await this.o.jot(v.slice(1)) } : all[Number(v)]);
  }
  private tick() { if (this.n && !this.el.hidden) { this.time.textContent = clock(this.n, Date.now()); this.el.classList.toggle('over', this.n.until !== undefined && Date.now() >= this.n.until); } }
  private times() {
    const n = this.n; if (!n) return;
    const until = (min: number) => () => { this.set({ ...n, until: Date.now() + min * 60_000 }); this.tick(); }, over = n.until !== undefined && Date.now() >= n.until;
    menu(this.time, [...(over ? [{ label: '5 more minutes', run: until(5) }] : []), ...[10, 25, 45].map(m => ({ label: `${m} minutes`, run: until(m) })), { label: n.until === undefined ? 'Start counting again' : 'No limit, only count', run: () => { this.set({ path: n.path, text: n.text, since: n.until === undefined ? Date.now() : n.since }); this.tick(); } }]);
  }
  /** Tick, or change in another way, the task as it stands in its note now. */
  private change(f: (md: string, at: number) => string) {
    const n = this.n; if (!n) return;
    this.o.run(async () => {
      let found = false;
      await this.o.edit(n.path, md => { const t = parseTasks(md).find(t => t.text === n.text && !t.done); found = !!t; return t ? f(md, t.n) : md; });
      if (!found) toast('This task is no longer in its note.');
      await this.draw();
    });
  }
  async draw() {
    const n = this.n, id = ++this.drawn;
    if (!n) { this.el.hidden = true; return; }
    const md = await this.o.read(n.path).catch(() => null);
    if (id !== this.drawn) return;
    const task = md === null ? undefined : parseTasks(md).find(t => t.text === n.text && !t.done), steps = task && md !== null ? stepsOf(md, task.n) : [], i = steps.findIndex(s => !s.done), next = steps[i];
    const typing = this.el.contains(document.activeElement) && document.activeElement instanceof HTMLInputElement && document.activeElement.type === 'text';
    if (typing && this.el.dataset.of === n.text) return;
    this.el.dataset.of = n.text;
    const add = h('input', { type: 'text', cls: 'add-step', placeholder: steps.length ? 'Next step' : 'First small step', 'aria-label': 'Add a step', onkeydown: (e: KeyboardEvent) => {
      if (e.key === 'Escape') add.blur();
      if (e.key !== 'Enter' || !add.value.trim()) return;
      const text = add.value; add.value = ''; add.blur(); this.change((md, at) => addStep(md, at, text));
    } });
    const tick = (label: string, go: () => void) => h('input', { type: 'checkbox', 'aria-label': `Done: ${label}`, onchange: go });
    this.el.replaceChildren(h('b', {}, 'Now'), h('label', {}, tick(n.text, () => { this.change((md, at) => toggleTask(md, at)); this.set(null); toast('Done.', { label: 'Choose the next thing', run: () => this.o.run(() => this.choose()) }); }), h('span', {}, this.o.plain(n.text))),
      next ? h('label', { cls: 'step' }, tick(next.text, () => this.change(md => toggleTask(md, next.n))), h('span', {}, this.o.plain(next.text)), h('small', {}, `step ${i + 1} of ${steps.length}`)) : task ? add : '',
      h('span', { cls: 'gap' }), this.time,
      iconBtn('more', 'More about this', e => menu(e.currentTarget as HTMLElement, [{ label: 'Go to its note', icon: 'note', run: () => this.o.open(n.path, n.text) }, ...(next ? [{ label: 'Add a step…', icon: 'plus', run: () => this.o.run(async () => { const t = await ask({ title: 'Add a step', ok: 'Add' }); if (t) this.change((md, at) => addStep(md, at, t)); }) }] : []), { label: 'Do something else…', icon: 'tasks', run: () => this.o.run(() => this.choose()) }, { label: 'Not now', icon: 'close', run: () => { this.set(null); void this.draw(); } }])));
    if (!task) this.el.querySelector('label')!.title = 'This task was ticked, changed or removed in its note.';
    this.el.hidden = false; this.tick();
  }
}

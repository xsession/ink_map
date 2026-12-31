/** Projects: the issues of a project as a board, as a backlog with its sprints, and as a list. */
import { ask, h, icon, menu, toast } from './dom.ts';
import { setProp } from './props.ts';
import { confirmBox, modal } from './settings.ts';
import { backlog, blockers, burndown, byUrgency, columns, completeSprint, daysTo, filterIssues, issuesOf, KEY, keyFrom, REPO, moved, moveRefused, newIssue, newProject, nextNumber, PRIORITIES, progress, rankBetween, tally, TYPES, velocity, type Issue, type IssueFilter, type Project, type Sprint } from './tracker.ts';
import { changedFor, mentioning } from './people.ts';
import { PlannerView } from './plannerui.ts';
import type { Block } from './planner.ts';
import type { NoteInfo, PropValue, Task } from './types.ts';

export interface TrackerHooks {
  notes(): NoteInfo[]; projects(): Project[]; save(p: Project[]): Promise<void>;
  /** Make a note and stay on this screen. */
  create(path: string, md: string): Promise<void>;
  edit(path: string, f: (md: string) => string): Promise<void>;
  open(path: string): void;
  /** The notebooks there are. */
  folders(): string[]; fail(e: unknown): void;
  /** The name of whoever uses this device, '' if not said yet; and when each note was last opened here. */
  me(): string; setMe(name: string): void; seen(): Record<string, number>;
  /** Bring the issues of a project in step with its repository on GitHub. */
  githubSync(key: string): Promise<{ made: number; sent: number; pulled: number; pushed: number; conflicts: number; missing: number; errors: string[] }>;
  /** The time set aside in the planner, and the open tasks of all notes. */
  plan(): Block[]; savePlan(b: Block[]): Promise<void>; tasks(): Promise<Task[]>;
  /** Seconds spent on issues lately, as ActivityWatch recorded them; `on` is false where it is not used. */
  spent(keys: string[]): Promise<{ on: boolean; own: Record<string, number>; other: Record<string, number> }>;
}
type Tab = 'board' | 'backlog' | 'list' | 'reports' | 'pages' | 'plan' | 'me';
const TABS: [Tab, string][] = [['board', 'Board'], ['backlog', 'Backlog'], ['list', 'List'], ['reports', 'Reports'], ['pages', 'Pages'], ['plan', 'Planner'], ['me', 'For me']];
/** Seconds as hours and minutes. */
export const span = (sec: number) => { const m = Math.round(sec / 60); return m < 1 ? 'under a minute' : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`; };
const when = (ms: number) => new Date(ms).toLocaleDateString([], { dateStyle: 'medium' });
const same = (a: string, b: string) => a.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim() === b.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
const field = (label: string, input: HTMLElement) => h('label', { cls: 'field' }, h('span', {}, label), input);
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join('');
const list = (s: string) => [...new Set(s.split(',').map(x => x.trim()).filter(Boolean))];
function select(all: [value: string, text: string][], value: string, on: (v: string) => void, label: string): HTMLSelectElement {
  const s = h('select', { 'aria-label': label, title: label, onchange: () => on(s.value) }, ...all.map(([v, text]) => h('option', { value: v, selected: v === value }, text)));
  return s;
}

export class TrackerView {
  el = h('section', { cls: 'tracker', 'aria-label': 'Projects' });
  private k: TrackerHooks;
  private key = localStorage.getItem('inkmap.project') ?? '';
  private tab: Tab = (localStorage.getItem('inkmap.project.tab') as Tab) || 'board';
  private f: IssueFilter = {};
  /** Which issues the board shows: all of them, those of one sprint, or with '-' those of none. Undefined until chosen: the running sprint. */
  private scope: string | undefined;
  private sort: { by: keyof Issue; up: boolean } = { by: 'n', up: true };
  private busy = false;
  /** Time spent on the issues of the shown project, asked for once a minute. */
  private time: { key: string; at: number; on: boolean; own: Record<string, number>; other: Record<string, number> } = { key: '', at: 0, on: false, own: {}, other: {} };
  private timeOf(i: Issue) { return (this.time.own[i.key] ?? 0) + (this.time.other[i.key] ?? 0); }
  private planner: PlannerView;
  constructor(k: TrackerHooks) {
    this.k = k;
    this.planner = new PlannerView({ blocks: () => k.plan(), save: b => k.savePlan(b), open: p => k.open(p), me: () => k.me(), fail: e => k.fail(e),
      people: () => [...new Set(k.projects().flatMap(p => [...p.people, ...issuesOf(p, k.notes()).map(i => i.assignee)]).filter(Boolean))],
      // Open issues of every project in their order, then the tasks that have a day.
      items: async () => { const notes = k.notes(), tasks = await k.tasks().catch(() => [] as Task[]);
        return [...k.projects().flatMap(p => issuesOf(p, notes).filter(i => !p.done.includes(i.status) && i.type !== 'epic').sort(byUrgency).map(i => ({ title: i.title, note: i.path, key: i.key, who: i.assignee || undefined, due: i.due || undefined, hint: i.status }))),
          ...tasks.filter(t => !t.done && t.due).sort((a, b) => a.due!.localeCompare(b.due!)).slice(0, 60).map(t => ({ title: t.text.replace(/\s@\S+.*$/, '').slice(0, 120) || 'Task', note: t.path, due: t.due!.slice(0, 10), hint: 'Task' }))]; } });
  }
  private get project(): Project | undefined { const all = this.k.projects(); return all.find(p => p.key === this.key) ?? all[0]; }
  show() { this.draw(); }
  /** Notes have changed: show them, unless something is being typed here. */
  refresh() { if (!this.el.hidden && this.el.isConnected && !(this.el.contains(document.activeElement) && document.activeElement instanceof HTMLInputElement && document.activeElement.value)) this.draw(); }

  // ---- changes -------------------------------------------------------------------------------
  private async run(f: () => Promise<void>) {
    if (this.busy) return;
    this.busy = true;
    try { await f(); } catch (e) { this.k.fail(e); } finally { this.busy = false; this.draw(); }
  }
  private github(p: Project) {
    toast(`Looking at ${p.github!.repo} on GitHub…`);
    return this.run(async () => {
      const r = await this.k.githubSync(p.key), n = (k: number, one: string, many: string) => (k ? `${k} ${k === 1 ? one : many}` : '');
      const said = [n(r.made, 'issue came in', 'issues came in'), n(r.sent, 'issue was sent', 'issues were sent'), n(r.pulled, 'change came in', 'changes came in'), n(r.pushed, 'change was sent', 'changes were sent'),
        n(r.conflicts, 'issue was changed on both sides; what is here was kept', 'issues were changed on both sides; what is here was kept'), n(r.missing, 'issue here is no longer on GitHub', 'issues here are no longer on GitHub')].filter(Boolean);
      toast(r.errors.length ? `GitHub: ${r.errors.length} of the steps failed. ${r.errors[0]}` : said.length ? `GitHub: ${said.join(', ')}.` : 'GitHub and this project are in step.');
    });
  }
  private saveProject(p: Project, was = p.key) { return this.k.save(this.k.projects().map(x => (x.key === was ? p : x))); }
  private set(i: Issue, key: string, value: PropValue | undefined) { return this.run(() => this.k.edit(i.path, md => setProp(md, key, value === '' ? undefined : value))); }
  /** Move an issue to a column, if the rules of the project allow it. */
  private move(p: Project, i: Issue, to: string, rank?: number) {
    const no = moveRefused(p, i, to, issuesOf(p, this.k.notes()));
    if (no) { toast(no); this.draw(); return Promise.resolve(); }
    return this.run(() => this.k.edit(i.path, md => { const next = i.status === to ? md : moved(p, md, to); return rank === undefined ? next : setProp(next, 'rank', rank); }));
  }
  /** The rank that puts an issue into a list before another of its issues, or at its end. */
  private rankIn(list: Issue[], i: Issue, before?: Issue): number {
    const rest = list.filter(x => x.path !== i.path).sort(byUrgency), at = before ? rest.findIndex(x => x.path === before.path) : -1;
    return at < 0 ? rankBetween(rest.at(-1)?.rank) : rankBetween(rest[at - 1]?.rank, rest[at].rank);
  }
  /** Add a key to a list property of an issue, or take it out. */
  private link(i: Issue, how: 'blocks' | 'relates', key: string, on: boolean) {
    const next = on ? [...new Set([...i[how], key])] : i[how].filter(k => k !== key);
    return this.run(() => this.k.edit(i.path, md => setProp(md, how, next.length ? next : undefined)));
  }
  private async pick(p: Project, not: Issue, title: string): Promise<Issue | undefined> {
    const all = issuesOf(p, this.k.notes()).filter(x => x.path !== not.path);
    const key = await ask({ title, placeholder: 'Key or words of the issue', ok: 'Choose', choices: q => filterIssues(all, { text: q }).slice(0, 12).map(x => ({ label: `${x.key} ${x.title}`, hint: x.status, value: x.key })) });
    return all.find(x => x.key === key?.trim().toUpperCase());
  }
  private issueMenu(at: HTMLElement, p: Project, i: Issue, list: Issue[]) {
    const all = issuesOf(p, this.k.notes()), by = all.filter(x => x.blocks.includes(i.key)), first = [...list].sort(byUrgency)[0];
    menu(at, [{ label: 'Open', icon: 'open', run: () => this.k.open(i.path) },
      ...(first && first.path !== i.path ? [{ label: 'Move to the top', run: () => void this.run(() => this.k.edit(i.path, md => setProp(md, 'rank', rankBetween(undefined, first.rank)))) }] : []),
      { label: 'Blocks…', run: async () => { const x = await this.pick(p, i, `${i.key} blocks which issue?`); if (x) void this.link(i, 'blocks', x.key, true); } },
      { label: 'Is blocked by…', run: async () => { const x = await this.pick(p, i, `Which issue blocks ${i.key}?`); if (x) void this.link(x, 'blocks', i.key, true); } },
      { label: 'Has to do with…', run: async () => { const x = await this.pick(p, i, `${i.key} has to do with which issue?`); if (x) void this.link(i, 'relates', x.key, true); } },
      ...i.blocks.map(k => ({ label: `No longer blocks ${k}`, run: () => void this.link(i, 'blocks', k, false) })),
      ...by.map(x => ({ label: `No longer blocked by ${x.key}`, run: () => void this.link(x, 'blocks', i.key, false) })),
      ...i.relates.map(k => ({ label: `No longer to do with ${k}`, run: () => void this.link(i, 'relates', k, false) }))]);
  }
  private async add(o: Parameters<typeof newIssue>[2]) {
    const p = this.project; if (!p || !o.title.trim()) return;
    await this.run(async () => {
      const n = nextNumber(p, issuesOf(p, this.k.notes())), made = newIssue(p, n, o);
      // The number is taken before the note is made, so a failure in between leaves a gap and never a key used twice.
      await this.saveProject({ ...p, next: n + 1 });
      await this.k.create(made.path, made.md);
      toast(`${made.key} is made`, { label: 'Open', run: () => this.k.open(made.path) });
    });
  }

  // ---- drawing -------------------------------------------------------------------------------
  private draw() {
    const all = this.k.projects(), p = this.project;
    if (!p) {
      this.el.replaceChildren(h('div', { cls: 'blog-empty' }, h('h1', {}, 'Projects'),
        h('p', {}, 'A project is a notebook whose notes are issues: each has a key such as INK-12, a status, a priority, and someone it is given to. They are shown as a board, as a backlog with sprints and as a list, and stay notes that you write, draw on, link and search like any other.'),
        h('div', { cls: 'row' }, h('button', { type: 'button', cls: 'primary', onclick: () => void this.projectDialog() }, icon('plus'), 'New project…'))));
      return;
    }
    this.key = p.key;
    const issues = issuesOf(p, this.k.notes()), people = [...new Set([...p.people, ...issues.map(i => i.assignee).filter(Boolean)])], epics = issues.filter(i => i.type === 'epic');
    const shown = filterIssues(issues, this.f);
    if (issues.length && (this.time.key !== p.key || Date.now() - this.time.at > 60_000)) {
      this.time = { ...(this.time.key === p.key ? this.time : { on: false, own: {}, other: {} }), key: p.key, at: Date.now() };
      void this.k.spent(issues.map(i => i.key)).then(t => { if (this.time.key !== p.key) return; const had = this.time.on || Object.keys(this.time.own).length + Object.keys(this.time.other).length > 0; this.time = { key: p.key, at: Date.now(), ...t }; if (t.on || had) this.refresh(); }, () => {});
    }
    const search = h('input', { type: 'search', placeholder: 'Find an issue', 'aria-label': 'Find an issue', value: this.f.text ?? '', oninput: () => { this.f.text = search.value; this.drawBody(p, issues, people, epics); } });
    const bar = h('header', { cls: 'blog-bar' }, h('h1', {}, 'Projects'),
      select([...all.map((x): [string, string] => [x.key, `${x.name} (${x.key})`]), ['+', 'New project…']], p.key, v => { if (v === '+') { void this.projectDialog(); this.draw(); } else { this.key = v; localStorage.setItem('inkmap.project', v); this.scope = undefined; this.f = {}; this.draw(); } }, 'Project'),
      h('nav', { cls: 'tracker-tabs', 'aria-label': 'Ways to see the issues' }, ...TABS.map(([t, name]) => h('button', { type: 'button', cls: 'txt', 'aria-pressed': String(this.tab === t), onclick: () => { this.tab = t; localStorage.setItem('inkmap.project.tab', t); this.draw(); } }, name))),
      h('span', { cls: 'grow' }), search,
      select([['', 'Anyone'], ['-', 'No one yet'], ...people.map((x): [string, string] => [x, x])], this.f.assignee ?? '', v => { this.f.assignee = v; this.draw(); }, 'Given to'),
      select([['', 'Every type'], ...TYPES.map((t): [string, string] => [t, cap(t)])], this.f.type ?? '', v => { this.f.type = v; this.draw(); }, 'Type'),
      epics.length ? select([['', 'Every epic'], ...epics.map((e): [string, string] => [e.key, `${e.key} ${e.title}`.slice(0, 40)])], this.f.epic ?? '', v => { this.f.epic = v; this.draw(); }, 'Epic') : null,
      h('button', { type: 'button', cls: 'primary', onclick: () => void this.issueDialog(p, people, epics) }, icon('plus'), 'New issue…'),
      p.github ? h('button', { type: 'button', cls: 'txt', disabled: this.busy, title: `Bring the issues here and those of ${p.github.repo} on GitHub in step`, onclick: () => void this.github(p) }, icon('sync'), 'GitHub') : null,
      h('button', { type: 'button', cls: 'txt', title: 'Name, columns and people of this project', onclick: () => void this.projectDialog(p) }, icon('gear'), 'Project…'));
    this.body = h('div', { cls: 'tracker-body' });
    this.el.replaceChildren(bar, this.body);
    this.drawBody(p, issues, people, epics, shown);
  }
  private body = h('div');
  private drawBody(p: Project, issues: Issue[], people: string[], epics: Issue[], shown = filterIssues(issues, this.f)) {
    if (this.tab === 'pages') { this.body.replaceChildren(...this.pages(p, issues)); return; }
    if (this.tab === 'me') { this.body.replaceChildren(...this.forMe()); return; }
    if (this.tab === 'plan') { this.body.replaceChildren(this.planner.el); this.planner.show(); return; }
    const kids = this.tab === 'board' ? this.board(p, shown, epics, issues) : this.tab === 'backlog' ? this.backlogView(p, shown, epics, issues) : this.tab === 'reports' ? this.reports(p, shown) : this.listView(p, shown, people);
    const none = !issues.length ? h('p', { cls: 'muted tracker-note' }, `No issues yet. “New issue…” makes the first one, ${p.key}-${nextNumber(p, issues)}, as a note in the notebook “${p.folder}”.`) : !shown.length ? h('p', { cls: 'muted tracker-note' }, 'No issue matches what is chosen above.') : null;
    this.body.replaceChildren(...(none ? [none] : []), ...kids);
  }
  /** One issue as a card or a row begins the same way: its type, its key and its name, which opens it. */
  private chips(i: Issue, epics: Issue[], p?: Project, all: Issue[] = []): HTMLElement[] {
    const d = daysTo(i.due), epic = i.epic && epics.find(e => e.key === i.epic), held = p ? blockers(p, i, all) : [];
    return [h('span', { cls: `chip type-${i.type}`, title: `Type: ${i.type}` }, cap(i.type)),
      held.length > 0 && h('span', { cls: 'chip late', title: `Blocked by ${held.map(x => `${x.key} ${x.title}`).join(', ')}` }, `Blocked by ${held.map(x => x.key).join(', ')}`),
      i.blocks.length > 0 && h('span', { cls: 'chip', title: `Blocks ${i.blocks.join(', ')}` }, `Blocks ${i.blocks.join(', ')}`),
      i.relates.length > 0 && h('span', { cls: 'chip', title: `Has to do with ${i.relates.join(', ')}` }, `↔ ${i.relates.join(', ')}`),
      i.priority !== 'medium' && h('span', { cls: `chip pri-${i.priority}`, title: `Priority: ${i.priority}` }, cap(i.priority)),
      epic && h('span', { cls: 'chip epic', title: `Epic: ${epic.key} ${epic.title}` }, epic.title.slice(0, 24)),
      d !== null && h('span', { cls: `chip${d < 0 ? ' late' : d <= 2 ? ' soon' : ''}`, title: `Due ${i.due}` }, d < 0 ? `${-d} d late` : d === 0 ? 'Today' : `In ${d} d`),
      i.estimate > 0 && h('span', { cls: 'chip', title: 'Estimate' }, String(i.estimate)),
      this.timeOf(i) >= 30 && h('span', { cls: 'chip time', title: `Time in the last 30 days, from ActivityWatch: ${span(this.time.own[i.key] ?? 0)} in InkMap, ${span(this.time.other[i.key] ?? 0)} in other windows that name ${i.key}` }, span(this.timeOf(i))),
      i.assignee && h('span', { cls: 'who', title: `Given to ${i.assignee}` }, initials(i.assignee))].filter((x): x is HTMLElement => !!x);
  }
  private board(p: Project, shown: Issue[], epics: Issue[], all: Issue[]): HTMLElement[] {
    const open = p.sprints.filter(s => s.state !== 'done'), scope = this.scope ?? open.find(s => s.state === 'active')?.name ?? '';
    const inScope = shown.filter(i => i.type !== 'epic' && (!scope || (scope === '-' ? !open.some(s => s.name === i.sprint) : i.sprint === scope)));
    const pr = progress(p, inScope);
    const head = h('div', { cls: 'tracker-head' },
      select([['', 'All issues'], ...open.map((s): [string, string] => [s.name, s.state === 'active' ? `${s.name} (running)` : s.name]), ['-', 'In no sprint']], scope, v => { this.scope = v; this.draw(); }, 'Which issues the board shows'),
      h('span', { cls: 'muted' }, pr.all ? `${pr.done} of ${pr.all} done${pr.points ? ` · ${pr.pointsDone} of ${pr.points} points` : ''}` : ''), pr.all ? h('progress', { max: pr.all, value: pr.done }) : null);
    const cols = columns(p, inScope).map(c => {
      const limit = p.limits?.[c.status];
      const add = h('input', { type: 'text', cls: 'quick', placeholder: '+ Add an issue', 'aria-label': `Add an issue to ${c.status}`, onkeydown: (e: KeyboardEvent) => { if (e.key === 'Enter' && add.value.trim()) { const title = add.value; add.value = ''; void this.add({ title, status: c.status, sprint: scope && scope !== '-' ? scope : undefined }); } } });
      const sec = h('section', { 'aria-label': c.status,
        ondragover: (e: DragEvent) => { if (e.dataTransfer?.types.includes('text/inkmap-issue')) { e.preventDefault(); sec.classList.add('over'); } }, ondragleave: () => sec.classList.remove('over'),
        ondrop: (e: DragEvent) => {
          e.preventDefault(); sec.classList.remove('over');
          // Let go on a card to stand before it, elsewhere in the column to stand at its end.
          const i = shown.find(x => x.path === e.dataTransfer?.getData('text/inkmap-issue')), on = (e.target as HTMLElement).closest<HTMLElement>('article')?.dataset.path, before = c.issues.find(x => x.path === on);
          if (i && (i.status !== c.status || before?.path !== i.path)) void this.move(p, i, c.status, this.rankIn(c.issues, i, before));
        } },
        h('h3', {}, c.status, h('small', { cls: limit && c.issues.length > limit ? 'over-limit' : '', title: limit ? `This column should hold ${limit} at most` : '' }, limit ? `${c.issues.length} / ${limit}` : String(c.issues.length))),
        ...c.issues.map(i => { const more = h('button', { type: 'button', cls: 'more', title: 'Order and links', 'aria-label': `More for ${i.key}`, onclick: () => this.issueMenu(more, p, i, c.issues) }, icon('more'));
          return h('article', { draggable: 'true', 'data-path': i.path, cls: c.done ? 'done' : '', ondragstart: (e: DragEvent) => { e.dataTransfer?.setData('text/inkmap-issue', i.path); e.dataTransfer!.effectAllowed = 'move'; }, oncontextmenu: (e: Event) => { e.preventDefault(); this.issueMenu(more, p, i, c.issues); } },
            more, h('button', { type: 'button', cls: 'name', title: 'Open this issue', onclick: () => this.k.open(i.path) }, h('small', {}, i.key), i.title), h('div', { cls: 'chips' }, ...this.chips(i, epics, p, all))); }), add);
      return sec;
    });
    return [head, h('div', { cls: 'tracker-board' }, ...cols)];
  }
  private backlogView(p: Project, shown: Issue[], epics: Issue[], all: Issue[]): HTMLElement[] {
    const parts = backlog(p, shown.filter(i => i.type !== 'epic')).map(part => {
      const s = part.sprint, pr = progress(p, part.issues), dates = s && (s.from || s.to) ? `${s.from ?? '…'} – ${s.to ?? '…'}` : '';
      const drop = (el: HTMLElement) => {
        el.ondragover = e => { if (e.dataTransfer?.types.includes('text/inkmap-issue')) { e.preventDefault(); el.classList.add('over'); } }; el.ondragleave = () => el.classList.remove('over');
        el.ondrop = e => {
          e.preventDefault(); el.classList.remove('over');
          const i = shown.find(x => x.path === e.dataTransfer?.getData('text/inkmap-issue')), on = (e.target as HTMLElement).closest<HTMLElement>('li')?.dataset.path, before = part.issues.find(x => x.path === on);
          if (i && (i.sprint !== (s?.name ?? '') || before?.path !== i.path)) { const rank = this.rankIn(part.issues, i, before), sprint = s?.name; void this.run(() => this.k.edit(i.path, md => setProp(setProp(md, 'sprint', sprint), 'rank', rank))); }
        };
        return el;
      };
      const head = h('h3', {}, s ? s.name : 'Backlog', s?.state === 'active' ? h('span', { cls: 'chip soon' }, 'Running') : null, h('small', {}, [dates, `${part.issues.length} ${part.issues.length === 1 ? 'issue' : 'issues'}`, s && pr.all ? `${pr.done} done` : '', pr.points ? `${pr.points} points` : ''].filter(Boolean).join(' · ')), h('span', { cls: 'grow' }),
        s && s.state === 'planned' && h('button', { type: 'button', cls: 'txt', onclick: () => void this.startSprint(p, s) }, 'Start sprint'),
        s && s.state === 'active' && h('button', { type: 'button', cls: 'txt', onclick: () => void this.endSprint(p, s) }, 'Complete sprint…'),
        s && h('button', { type: 'button', cls: 'txt', onclick: () => void this.sprintDialog(p, s) }, 'Change…'),
        !s && h('button', { type: 'button', cls: 'txt', onclick: () => void this.sprintDialog(p) }, icon('plus'), 'New sprint…'));
      const rows = part.issues.map(i => { const more = h('button', { type: 'button', cls: 'more', title: 'Order and links', 'aria-label': `More for ${i.key}`, onclick: () => this.issueMenu(more, p, i, part.issues) }, icon('more'));
        return h('li', { draggable: 'true', 'data-path': i.path, cls: p.done.includes(i.status) ? 'done' : '', ondragstart: (e: DragEvent) => { e.dataTransfer?.setData('text/inkmap-issue', i.path); e.dataTransfer!.effectAllowed = 'move'; }, oncontextmenu: (e: Event) => { e.preventDefault(); this.issueMenu(more, p, i, part.issues); } },
        h('button', { type: 'button', cls: 'name', title: 'Open this issue', onclick: () => this.k.open(i.path) }, h('small', {}, i.key), i.title), h('span', { cls: 'chips' }, ...this.chips(i, epics, p, all)),
        select(p.statuses.map((x): [string, string] => [x, x]), i.status, v => void this.move(p, i, v), `Status of ${i.key}`),
        select([['', 'Backlog'], ...p.sprints.filter(x => x.state !== 'done').map((x): [string, string] => [x.name, x.name])], p.sprints.some(x => x.name === i.sprint && x.state !== 'done') ? i.sprint : '', v => void this.set(i, 'sprint', v), `Sprint of ${i.key}`), more); });
      return drop(h('section', { cls: 'tracker-part' }, head, rows.length ? h('ul', {}, ...rows) : h('p', { cls: 'muted' }, s ? 'Nothing planned yet. Drag issues here, or choose this sprint in their row.' : 'Nothing waits here.')));
    });
    const past = p.sprints.filter(s => s.state === 'done');
    return [...parts, past.length ? h('p', { cls: 'muted tracker-note' }, `Finished: ${past.map(s => s.name).join(', ')}.`) : null].filter((x): x is HTMLElement => !!x);
  }
  private listView(p: Project, shown: Issue[], people: string[]): HTMLElement[] {
    const { by, up } = this.sort, rows = [...shown].sort((a, b) => { const x = a[by], y = b[by], c = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), undefined, { numeric: true }); return (up ? c : -c) || a.n - b.n; });
    const th = (k: keyof Issue, name: string) => h('th', { 'aria-sort': by === k ? (up ? 'ascending' : 'descending') : 'none' }, h('button', { type: 'button', onclick: () => { this.sort = { by: k, up: by === k ? !up : true }; this.draw(); } }, name, by === k ? (up ? ' ↑' : ' ↓') : ''));
    const sprints = p.sprints.filter(s => s.state !== 'done');
    return [h('div', { cls: 'tracker-list' }, h('table', {}, h('thead', {}, h('tr', {}, th('n', 'Key'), th('title', 'Issue'), th('type', 'Type'), th('status', 'Status'), th('priority', 'Priority'), th('assignee', 'Given to'), th('sprint', 'Sprint'), th('due', 'Due'), th('estimate', 'Estimate'))),
      h('tbody', {}, ...rows.map(i => {
        const due = h('input', { type: 'date', value: i.due, 'aria-label': `Due date of ${i.key}`, onchange: () => void this.set(i, 'due', due.value) });
        const est = h('input', { type: 'number', min: '0', step: '0.5', value: i.estimate ? String(i.estimate) : '', 'aria-label': `Estimate of ${i.key}`, onchange: () => void this.set(i, 'estimate', Number(est.value) > 0 ? Number(est.value) : undefined) });
        return h('tr', { cls: p.done.includes(i.status) ? 'done' : '' }, h('td', {}, i.key), h('td', {}, h('button', { type: 'button', cls: 'name', title: 'Open this issue', onclick: () => this.k.open(i.path) }, i.title)),
          h('td', {}, select(TYPES.map((t): [string, string] => [t, cap(t)]), i.type, v => void this.set(i, 'type', v), `Type of ${i.key}`)),
          h('td', {}, select(p.statuses.map((x): [string, string] => [x, x]), i.status, v => void this.move(p, i, v), `Status of ${i.key}`)),
          h('td', {}, select(PRIORITIES.map((x): [string, string] => [x, cap(x)]), (PRIORITIES as readonly string[]).includes(i.priority) ? i.priority : 'medium', v => void this.set(i, 'priority', v), `Priority of ${i.key}`)),
          h('td', {}, select([['', '—'], ...people.map((x): [string, string] => [x, x])], i.assignee, v => void this.set(i, 'assignee', v), `Who ${i.key} is given to`)),
          h('td', {}, select([['', '—'], ...sprints.map((x): [string, string] => [x.name, x.name]), ...(i.sprint && !sprints.some(x => x.name === i.sprint) ? [[i.sprint, `${i.sprint} (finished)`] as [string, string]] : [])], i.sprint, v => void this.set(i, 'sprint', v), `Sprint of ${i.key}`)),
          h('td', {}, due), h('td', {}, est));
      }))))];
  }

  /** The pages of a project: the notes of its notebook that are not issues, as the tree they are kept in. */
  private pages(p: Project, issues: Issue[]): HTMLElement[] {
    const taken = new Set(issues.map(i => i.path)), notes = this.k.notes().filter(n => n.path.startsWith(p.folder + '/') && !taken.has(n.path)).sort((a, b) => a.path.localeCompare(b.path, undefined, { numeric: true }));
    const row = (n: NoteInfo, depth = 0, full = false) => { const rel = n.path.slice(p.folder.length + 1), b = h('button', { type: 'button', cls: 'name', onclick: () => this.k.open(n.path) }, full ? rel : rel.slice(rel.lastIndexOf('/') + 1)); b.style.paddingLeft = `${depth * 18}px`;
      return h('li', {}, b, n.comments ? h('span', { cls: 'chip soon', title: 'Comments that are not settled' }, `${n.comments} ${n.comments === 1 ? 'comment' : 'comments'}`) : null, h('small', { cls: 'muted' }, when(n.mtime))); };
    const tree: HTMLElement[] = []; let last: string[] = [];
    for (const n of notes) {
      const dirs = n.path.slice(p.folder.length + 1).split('/').slice(0, -1);
      dirs.forEach((d, k) => { if (last[k] !== d || last.slice(0, k).join('/') !== dirs.slice(0, k).join('/')) { const head = h('li', { cls: 'folder' }, icon('folder'), d); head.style.paddingLeft = `${k * 18 + 4}px`; tree.push(head); } });
      last = dirs; tree.push(row(n, dirs.length));
    }
    const add = h('button', { type: 'button', cls: 'txt', onclick: async () => {
      const name = (await ask({ title: `New page in ${p.name}`, placeholder: 'Name; a / puts it in a part, as in Guides/Setting up', ok: 'Create' }))?.replace(/[\\:*?"<>|#^[\]]+/g, ' ').split('/').map(x => x.trim()).filter(Boolean).join('/');
      if (!name) return;
      await this.run(async () => { await this.k.create(`${p.folder}/${name}`, `# ${name.slice(name.lastIndexOf('/') + 1)}\n\n[toc]\n\n`); this.k.open(`${p.folder}/${name}`); });
    } }, icon('plus'), 'New page…');
    const recent = [...notes].sort((a, b) => b.mtime - a.mtime).slice(0, 6);
    return [h('section', { cls: 'tracker-part' }, h('h3', {}, 'Pages', h('small', {}, `${notes.length} in “${p.folder}”`), h('span', { cls: 'grow' }), add),
        notes.length ? h('ul', { cls: 'tracker-pages' }, ...tree) : h('p', { cls: 'muted' }, 'Notes of the project that are not issues are its pages: plans, guides, minutes of meetings. They are written like any note, can be commented on, and are listed here.')),
      notes.length > 6 ? h('section', { cls: 'tracker-part' }, h('h3', {}, 'Changed lately'), h('ul', { cls: 'tracker-pages' }, ...recent.map(n => row(n, 0, true)))) : null].filter((x): x is HTMLElement => !!x);
  }
  /** What waits for whoever uses this device, in every project and note. */
  private forMe(): HTMLElement[] {
    const me = this.k.me(), who = h('button', { type: 'button', cls: 'txt', onclick: async () => { const n = (await ask({ title: 'Your name', value: me, placeholder: 'As it is written where work is given to you', ok: 'Use this name' }))?.trim(); if (n) { this.k.setMe(n); this.draw(); } } }, me ? 'Change the name…' : 'Say who you are…');
    if (!me) return [h('p', { cls: 'muted tracker-note' }, 'Say who you are, and this shows the issues given to you, the notes that name you with an @, and the notes you watch that have changed.'), h('div', { cls: 'row' }, who)];
    const notes = this.k.notes(), mine = this.k.projects().flatMap(p => issuesOf(p, notes).filter(i => same(i.assignee, me) && !p.done.includes(i.status)).map(i => ({ p, i }))).sort((a, b) => (a.i.due || '9').localeCompare(b.i.due || '9') || byUrgency(a.i, b.i));
    const named = mentioning(notes, me), changed = changedFor(notes, me, this.k.seen());
    const part = (title: string, rows: HTMLElement[], none: string) => h('section', { cls: 'tracker-part' }, h('h3', {}, title, h('small', {}, String(rows.length))), rows.length ? h('ul', { cls: 'tracker-pages' }, ...rows) : h('p', { cls: 'muted' }, none));
    const note = (n: NoteInfo) => h('li', {}, h('button', { type: 'button', cls: 'name', onclick: () => this.k.open(n.path) }, n.path.slice(n.path.lastIndexOf('/') + 1), h('small', {}, ` ${n.excerpt.replace(/[#*[\]`>]/g, '').slice(0, 90)}`)), h('small', { cls: 'muted' }, when(n.mtime)));
    return [h('div', { cls: 'tracker-head' }, h('span', {}, `For ${me}`), who),
      part('Given to you', mine.map(({ p, i }) => h('li', {}, h('button', { type: 'button', cls: 'name', onclick: () => this.k.open(i.path) }, h('small', {}, i.key), i.title), h('span', { cls: 'chips' }, ...this.chips(i, [], p, issuesOf(p, notes)).filter(c => !c.classList.contains('who'))), h('small', { cls: 'muted' }, i.status))), 'No open issue is given to you.'),
      part('Where you are named', named.map(note), `No note names you. Writing @${me.split(/\s+/)[0]} in a note or a comment does.`),
      part('Changed since you looked', changed.map(note), 'Nothing you watch has changed. “Watch” at the comments of a note puts it here when it changes.')];
  }
  private report = '';
  private reports(p: Project, shown: Issue[]): HTMLElement[] {
    const work = shown.filter(i => i.type !== 'epic'), dated = p.sprints.filter(s => s.from && s.to), sprint = dated.find(s => s.name === this.report) ?? dated.find(s => s.state === 'active') ?? dated.at(-1);
    const burn = sprint ? burndown(p, sprint, work) : null;
    const bars = (title: string, rows: [string, number][], none: string) => { const top = Math.max(1, ...rows.map(r => r[1])); return h('section', { cls: 'tracker-part' }, h('h3', {}, title), h('div', { cls: 'tracker-bars' }, ...rows.flatMap(([name, n]) => [h('span', {}, name || none), h('span', { cls: 'bar' }, (() => { const b = h('i'); b.style.width = `${(n / top) * 100}%`; return b; })()), h('b', {}, String(n))]))); };
    const vel = velocity(p, work), points = vel.some(v => v.points > 0);
    return [h('section', { cls: 'tracker-part' }, h('h3', {}, 'Burndown', dated.length ? select(dated.map((s): [string, string] => [s.name, s.name]), sprint?.name ?? '', v => { this.report = v; this.draw(); }, 'Sprint') : null,
        burn ? h('small', {}, `${burn.total} ${burn.total === 1 ? burn.unit.slice(0, -1) : burn.unit} in all · ${burn.left.findLast(x => x !== null) ?? burn.total} left`) : null),
      burn ? chart(burn) : h('p', { cls: 'muted' }, sprint ? 'This sprint has no issues yet.' : 'A sprint with a first and a last day shows here how its work goes down. Start one in the backlog.')),
      bars(points ? 'Points finished in each sprint' : 'Issues finished in each sprint', vel.map(v => [v.sprint, points ? v.points : v.issues]), ''), bars('By status', tally(work, 'status', p.statuses), ''),
      bars('By person', tally(work.filter(i => !p.done.includes(i.status)), 'assignee'), 'No one yet'), bars('By type', tally(work, 'type'), ''),
      ...(this.time.on ? [(() => { const timed = shown.map(i => ({ i, t: this.timeOf(i) })).filter(x => x.t >= 30).sort((a, b) => b.t - a.t), top = Math.max(1, ...timed.map(x => x.t)), all = timed.reduce((s2, x) => s2 + x.t, 0);
        return h('section', { cls: 'tracker-part' }, h('h3', {}, 'Time spent, last 30 days', h('small', {}, timed.length ? `${span(all)} in all, from ActivityWatch` : 'from ActivityWatch')),
          timed.length ? h('div', { cls: 'tracker-bars' }, ...timed.slice(0, 15).flatMap(({ i, t }) => [h('span', {}, `${i.key} ${i.title}`.slice(0, 44)), h('span', { cls: 'bar' }, (() => { const b = h('i'); b.style.width = `${(t / top) * 100}%`; return b; })()), h('b', {}, span(t))])) : h('p', { cls: 'muted' }, 'No time is recorded for these issues yet. It is counted while the note of an issue is open in InkMap, and in other windows whose title names its key.')); })()] : [])].filter(x => x.querySelector('.tracker-bars')?.childElementCount !== 0);
  }

  // ---- dialogs -------------------------------------------------------------------------------
  private issueDialog(p: Project, people: string[], epics: Issue[]) {
    const open = p.sprints.filter(s => s.state !== 'done'), scope = this.scope ?? open.find(s => s.state === 'active')?.name ?? '';
    const v = { title: '', type: 'task', priority: 'medium', assignee: '', sprint: scope && scope !== '-' ? scope : '', epic: this.f.epic ?? '', text: '' };
    return modal('New issue', close => {
      const title = h('input', { type: 'text', maxLength: 120, placeholder: 'What is to be done', oninput: () => { v.title = title.value; ok.disabled = !v.title.trim(); } });
      const text = h('textarea', { rows: 5, placeholder: 'What it is about. Markdown and [[links]] work; more can be written in the note later.', oninput: () => { v.text = text.value; } });
      const ok = h('button', { type: 'button', cls: 'primary', disabled: true, onclick: () => { close(); void this.add(v); } }, 'Create');
      title.onkeydown = e => { if (e.key === 'Enter' && v.title.trim()) ok.click(); };
      setTimeout(() => title.focus());
      return [field('Name', title), h('div', { cls: 'tracker-fields' },
        field('Type', select(TYPES.map((t): [string, string] => [t, cap(t)]), v.type, x => { v.type = x; }, 'Type')), field('Priority', select(PRIORITIES.map((x): [string, string] => [x, cap(x)]), v.priority, x => { v.priority = x; }, 'Priority')),
        field('Given to', select([['', 'No one yet'], ...people.map((x): [string, string] => [x, x])], v.assignee, x => { v.assignee = x; }, 'Given to')),
        field('Sprint', select([['', 'Backlog'], ...open.map((s): [string, string] => [s.name, s.name])], v.sprint, x => { v.sprint = x; }, 'Sprint')),
        epics.length ? field('Epic', select([['', 'None'], ...epics.map((e): [string, string] => [e.key, `${e.key} ${e.title}`.slice(0, 40)])], v.epic, x => { v.epic = x; }, 'Epic')) : null),
        field('Description', text), h('div', { cls: 'row' }, h('button', { type: 'button', onclick: close }, 'Cancel'), ok)];
    });
  }
  private projectDialog(old?: Project) {
    const v = old ? { ...old } : newProject('', ''); let keyTouched = !!old, folderTouched = !!old;
    return modal(old ? `Project ${old.key}` : 'New project', close => {
      const error = h('p', { cls: 'error' });
      const key = h('input', { type: 'text', maxLength: 10, value: v.key === 'PR' && !old ? '' : v.key, disabled: !!old, spellcheck: 'false', oninput: () => { keyTouched = true; v.key = key.value = key.value.toUpperCase(); } });
      const folder = h('input', { type: 'text', value: v.folder, disabled: !!old, oninput: () => { folderTouched = true; v.folder = folder.value; } });
      folder.setAttribute('list', 'tracker-folders');
      const name = h('input', { type: 'text', maxLength: 80, value: v.name, placeholder: 'For example: Website', oninput: () => { v.name = name.value; if (!keyTouched) { v.key = key.value = name.value.trim() ? keyFrom(name.value) : ''; } if (!folderTouched) { v.folder = folder.value = name.value.trim() ? `Projects/${name.value.trim().replace(/[\\/:*?"<>|#^[\]]+/g, ' ')}` : ''; } } });
      const statuses = h('input', { type: 'text', value: v.statuses.join(', '), oninput: () => { v.statuses = list(statuses.value); drawDone(); drawRules(); } });
      const doneBox = h('div', { cls: 'tracker-checks' });
      const drawDone = () => doneBox.replaceChildren(...v.statuses.map(s => { const c = h('input', { type: 'checkbox', checked: v.done.includes(s), onchange: () => { v.done = c.checked ? [...v.done, s] : v.done.filter(x => x !== s); } }); return h('label', {}, c, s); }));
      drawDone();
      // The rules: how many issues a column should hold, and where an issue may go from it.
      const rules = h('div', { cls: 'tracker-rules' });
      let limited = !!old?.flow && Object.keys(old.flow).length > 0;
      const drawRules = () => rules.replaceChildren(h('label', { cls: 'tracker-check' }, (() => { const c = h('input', { type: 'checkbox', checked: limited, onchange: () => { limited = c.checked; if (!limited) v.flow = undefined; drawRules(); } }); return c; })(), 'Limit where an issue may move from each column'),
        h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Column'), h('th', {}, 'At most'), limited ? h('th', {}, 'May move to') : null)), h('tbody', {}, ...v.statuses.map(s => {
          const lim = h('input', { type: 'number', min: '1', max: '999', placeholder: '—', 'aria-label': `Most issues in ${s}`, value: v.limits?.[s] ? String(v.limits[s]) : '', onchange: () => { const n = Math.floor(Number(lim.value)); const l = { ...v.limits }; if (n > 0) l[s] = n; else delete l[s]; v.limits = l; } });
          const may = v.flow?.[s] ?? v.statuses.filter(x => x !== s);
          return h('tr', {}, h('td', {}, s), h('td', {}, lim), limited ? h('td', {}, ...v.statuses.filter(x => x !== s).map(x => { const c = h('input', { type: 'checkbox', checked: may.includes(x), onchange: () => { const now = v.flow?.[s] ?? v.statuses.filter(y => y !== s); v.flow = { ...v.flow, [s]: c.checked ? [...now, x] : now.filter(y => y !== x) }; } }); return h('label', {}, c, x); })) : null);
        }))),
        h('label', { cls: 'tracker-check' }, (() => { const c = h('input', { type: 'checkbox', checked: !!v.hold, onchange: () => { v.hold = c.checked ? true : undefined; } }); return c; })(), 'An issue that another open issue blocks cannot be finished'));
      drawRules();
      const people = h('input', { type: 'text', value: v.people.join(', '), placeholder: 'Names, with commas between', oninput: () => { v.people = list(people.value); } });
      const repo = h('input', { type: 'text', value: v.github?.repo ?? '', placeholder: 'owner/name, for example acme/website', spellcheck: 'false', autocomplete: 'off', oninput: () => { const r = repo.value.trim().replace(/^https?:\/\/github\.com\//, '').replace(/\.git$|\/+$/g, ''); v.github = r ? { ...v.github, repo: r } : undefined; } });
      const send = h('input', { type: 'checkbox', checked: !!v.github?.push, onchange: () => { if (v.github) v.github = { ...v.github, push: send.checked ? true : undefined }; } });
      const save = async () => {
        error.textContent = '';
        if (v.github && !REPO.test(v.github.repo)) { error.textContent = 'Name the repository as GitHub does: owner/name, such as acme/website.'; return; }
        if (v.github) v.github = { ...v.github, push: send.checked ? true : undefined };
        if (!v.name.trim()) { error.textContent = 'Give the project a name.'; return; }
        if (!KEY.test(v.key)) { error.textContent = 'The key is two to ten capital letters or digits and begins with a letter, such as INK.'; return; }
        if (!old && this.k.projects().some(p => p.key === v.key)) { error.textContent = `Another project has the key ${v.key} already.`; return; }
        if (!v.folder.trim() || /(^|\/)\.\.?(\/|$)|\\/.test(v.folder)) { error.textContent = 'Name the notebook the issues are kept in.'; return; }
        if (!v.statuses.length) { error.textContent = 'A board needs at least one column.'; return; }
        const done = v.done.filter(s => v.statuses.includes(s)), p = { ...v, name: v.name.trim(), folder: v.folder.trim().replace(/^\/+|\/+$/g, ''), done: done.length ? done : [v.statuses.at(-1)!] };
        try { await this.k.save(old ? this.k.projects().map(x => (x.key === old.key ? p : x)) : [...this.k.projects(), p]); } catch (e) { error.textContent = (e as Error).message; return; }
        this.key = p.key; localStorage.setItem('inkmap.project', p.key); close(); this.draw();
      };
      const drop = old && h('button', { type: 'button', cls: 'danger', onclick: async () => {
        if (!(await confirmBox(`Remove the project ${old.key}?`, 'Its board, backlog and sprints go. The notes of its issues stay in their notebook as they are.', 'Remove the project'))) return;
        try { await this.k.save(this.k.projects().filter(x => x.key !== old.key)); } catch (e) { error.textContent = (e as Error).message; return; }
        close(); this.draw();
      } }, 'Remove the project…');
      return [h('datalist', { id: 'tracker-folders' }, ...this.k.folders().map(f => h('option', { value: f }))),
        field('Name', name), h('div', { cls: 'tracker-fields' }, field('Key', key), field('Notebook for the issues', folder)),
        old ? h('p', { cls: 'muted' }, 'The key and the notebook stay as they are, because every issue carries them.') : h('p', { cls: 'muted' }, 'The key stands before the number of every issue, as in INK-12. The notebook is made with the first issue.'),
        field('Columns of the board, in order, with commas between', statuses), h('div', { cls: 'field' }, h('span', {}, 'Columns that mean “finished”'), doneBox), field('People work can be given to', people), h('div', { cls: 'field' }, h('span', {}, 'Rules'), rules),
        field('Repository on GitHub whose issues are kept in step with this project', repo), h('label', { cls: 'tracker-check' }, send, 'Also send the issues that are made here to GitHub'),
        h('p', { cls: 'muted' }, 'The button “GitHub” on the project then brings both sides in step. The token for it is given once in Settings, Notes, GitHub, on the computer where InkMap runs.'),
        error, h('div', { cls: 'row' }, drop || null, h('span', { cls: 'grow' }), h('button', { type: 'button', onclick: close }, 'Cancel'), h('button', { type: 'button', cls: 'primary', onclick: () => void save() }, old ? 'Save' : 'Create'))];
    });
  }
  private sprintDialog(p: Project, old?: Sprint) {
    const n = p.sprints.length + 1, v: Sprint = old ? { ...old } : { name: `Sprint ${n}`, state: 'planned' };
    return modal(old ? `Sprint “${old.name}”` : 'New sprint', close => {
      const error = h('p', { cls: 'error' });
      const name = h('input', { type: 'text', maxLength: 60, value: v.name, oninput: () => { v.name = name.value; } });
      const from = h('input', { type: 'date', value: v.from ?? '', onchange: () => { v.from = from.value || undefined; } }), to = h('input', { type: 'date', value: v.to ?? '', onchange: () => { v.to = to.value || undefined; } });
      const save = () => {
        const nm = v.name.trim();
        if (!nm) { error.textContent = 'Give the sprint a name.'; return; }
        if (p.sprints.some(s => s.name === nm && s !== old && s.name !== old?.name)) { error.textContent = 'Another sprint has this name.'; return; }
        close();
        void this.run(async () => {
          // The issues carry the name of their sprint, so a new name is written into each of them.
          if (old && old.name !== nm) for (const i of issuesOf(p, this.k.notes()).filter(i => i.sprint === old.name)) await this.k.edit(i.path, md => setProp(md, 'sprint', nm));
          if (this.scope === old?.name) this.scope = nm;
          await this.saveProject({ ...p, sprints: old ? p.sprints.map(s => (s.name === old.name ? { ...v, name: nm } : s)) : [...p.sprints, { ...v, name: nm }] });
        });
      };
      return [field('Name', name), h('div', { cls: 'tracker-fields' }, field('From', from), field('To', to)), error,
        h('div', { cls: 'row' }, old && old.state !== 'active' ? h('button', { type: 'button', cls: 'danger', onclick: () => { close(); void this.run(async () => {
          for (const i of issuesOf(p, this.k.notes()).filter(i => i.sprint === old.name && !p.done.includes(i.status))) await this.k.edit(i.path, md => setProp(md, 'sprint', undefined));
          await this.saveProject({ ...p, sprints: p.sprints.filter(s => s.name !== old.name) });
        }); } }, 'Remove the sprint') : null, h('span', { cls: 'grow' }), h('button', { type: 'button', onclick: close }, 'Cancel'), h('button', { type: 'button', cls: 'primary', onclick: save }, old ? 'Save' : 'Create'))];
    });
  }
  private async startSprint(p: Project, s: Sprint) {
    const running = p.sprints.find(x => x.state === 'active');
    if (running) { toast(`“${running.name}” is running. Complete it before another sprint starts.`); return; }
    const today = new Date(), day = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    await this.run(() => this.saveProject({ ...p, sprints: p.sprints.map(x => (x.name === s.name ? { ...x, state: 'active', from: x.from ?? day(today), to: x.to ?? day(new Date(today.getFullYear(), today.getMonth(), today.getDate() + 14)) } : x)) }));
    this.scope = s.name; this.draw();
  }
  private async endSprint(p: Project, s: Sprint) {
    const end = completeSprint(p, s.name, issuesOf(p, this.k.notes())), n = end.left.length;
    if (!(await confirmBox(`Complete “${s.name}”?`, n ? `${n} ${n === 1 ? 'issue is' : 'issues are'} not finished and ${n === 1 ? 'goes' : 'go'} back to the backlog.` : 'All of its issues are finished.', 'Complete the sprint', false))) return;
    await this.run(async () => { for (const i of end.left) await this.k.edit(i.path, md => setProp(md, 'sprint', undefined)); await this.saveProject(end.project); });
    if (this.scope === s.name) this.scope = undefined; this.draw();
  }
}

/** The burndown as a drawing: what is left day by day, and the straight line it would follow if work went evenly. */
function chart(b: NonNullable<ReturnType<typeof burndown>>): SVGSVGElement {
  const W = 640, H = 220, L = 38, R = 10, T = 10, B = 26, n = b.days.length, top = Math.max(1, b.total, ...b.left.map(x => x ?? 0));
  const x = (k: number) => L + (n > 1 ? (k / (n - 1)) * (W - L - R) : 0), y = (v: number) => T + (1 - v / top) * (H - T - B);
  const el = (tag: string, a: Record<string, string | number>, text?: string) => { const e = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const [k, v] of Object.entries(a)) e.setAttribute(k, String(v)); if (text) e.textContent = text; return e; };
  const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, class: 'tracker-chart', role: 'img', 'aria-label': `Burndown: ${b.left.findLast(v => v !== null) ?? b.total} of ${b.total} ${b.unit} left` }) as SVGSVGElement;
  for (const v of [0, top / 2, top]) svg.append(el('line', { x1: L, x2: W - R, y1: y(v), y2: y(v), class: 'grid' }), el('text', { x: L - 6, y: y(v) + 4, 'text-anchor': 'end' }, String(Math.round(v * 10) / 10)));
  const step = Math.max(1, Math.ceil(n / 8));
  b.days.forEach((d, k) => { if (k % step === 0 || k === n - 1) svg.append(el('text', { x: x(k), y: H - 8, 'text-anchor': k === n - 1 ? 'end' : k ? 'middle' : 'start' }, d.slice(5))); });
  svg.append(el('polyline', { points: b.ideal.map((v, k) => `${x(k)},${y(v)}`).join(' '), class: 'ideal' }));
  const real = b.left.flatMap((v, k) => (v === null ? [] : [`${x(k)},${y(v)}`]));
  if (real.length) { svg.append(el('polyline', { points: real.join(' '), class: 'real' })); const [cx, cy] = real.at(-1)!.split(','); svg.append(el('circle', { cx, cy, r: 4, class: 'now' })); }
  return svg;
}

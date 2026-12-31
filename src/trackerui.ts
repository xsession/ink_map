/** Projects: the issues of a project as a board, as a backlog with its sprints, and as a list. */
import { h, icon, toast } from './dom.ts';
import { setProp } from './props.ts';
import { confirmBox, modal } from './settings.ts';
import { backlog, columns, completeSprint, daysTo, filterIssues, issuesOf, KEY, keyFrom, newIssue, newProject, nextNumber, PRIORITIES, progress, TYPES, type Issue, type IssueFilter, type Project, type Sprint } from './tracker.ts';
import type { NoteInfo, PropValue } from './types.ts';

export interface TrackerHooks {
  notes(): NoteInfo[]; projects(): Project[]; save(p: Project[]): Promise<void>;
  /** Make a note and stay on this screen. */
  create(path: string, md: string): Promise<void>;
  edit(path: string, f: (md: string) => string): Promise<void>;
  open(path: string): void;
  /** The notebooks there are. */
  folders(): string[]; fail(e: unknown): void;
}
type Tab = 'board' | 'backlog' | 'list';
const TABS: [Tab, string][] = [['board', 'Board'], ['backlog', 'Backlog'], ['list', 'List']];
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
  constructor(k: TrackerHooks) { this.k = k; }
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
  private saveProject(p: Project, was = p.key) { return this.k.save(this.k.projects().map(x => (x.key === was ? p : x))); }
  private set(i: Issue, key: string, value: PropValue | undefined) { return this.run(() => this.k.edit(i.path, md => setProp(md, key, value === '' ? undefined : value))); }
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
    const search = h('input', { type: 'search', placeholder: 'Find an issue', 'aria-label': 'Find an issue', value: this.f.text ?? '', oninput: () => { this.f.text = search.value; this.drawBody(p, issues, people, epics); } });
    const bar = h('header', { cls: 'blog-bar' }, h('h1', {}, 'Projects'),
      select([...all.map((x): [string, string] => [x.key, `${x.name} (${x.key})`]), ['+', 'New project…']], p.key, v => { if (v === '+') { void this.projectDialog(); this.draw(); } else { this.key = v; localStorage.setItem('inkmap.project', v); this.scope = undefined; this.f = {}; this.draw(); } }, 'Project'),
      h('nav', { cls: 'tracker-tabs', 'aria-label': 'Ways to see the issues' }, ...TABS.map(([t, name]) => h('button', { type: 'button', cls: 'txt', 'aria-pressed': String(this.tab === t), onclick: () => { this.tab = t; localStorage.setItem('inkmap.project.tab', t); this.draw(); } }, name))),
      h('span', { cls: 'grow' }), search,
      select([['', 'Anyone'], ['-', 'No one yet'], ...people.map((x): [string, string] => [x, x])], this.f.assignee ?? '', v => { this.f.assignee = v; this.draw(); }, 'Given to'),
      select([['', 'Every type'], ...TYPES.map((t): [string, string] => [t, cap(t)])], this.f.type ?? '', v => { this.f.type = v; this.draw(); }, 'Type'),
      epics.length ? select([['', 'Every epic'], ...epics.map((e): [string, string] => [e.key, `${e.key} ${e.title}`.slice(0, 40)])], this.f.epic ?? '', v => { this.f.epic = v; this.draw(); }, 'Epic') : null,
      h('button', { type: 'button', cls: 'primary', onclick: () => void this.issueDialog(p, people, epics) }, icon('plus'), 'New issue…'),
      h('button', { type: 'button', cls: 'txt', title: 'Name, columns and people of this project', onclick: () => void this.projectDialog(p) }, icon('gear'), 'Project…'));
    this.body = h('div', { cls: 'tracker-body' });
    this.el.replaceChildren(bar, this.body);
    this.drawBody(p, issues, people, epics, shown);
  }
  private body = h('div');
  private drawBody(p: Project, issues: Issue[], people: string[], epics: Issue[], shown = filterIssues(issues, this.f)) {
    const kids = this.tab === 'board' ? this.board(p, shown, epics) : this.tab === 'backlog' ? this.backlogView(p, shown, epics) : this.listView(p, shown, people);
    const none = !issues.length ? h('p', { cls: 'muted tracker-note' }, `No issues yet. “New issue…” makes the first one, ${p.key}-${nextNumber(p, issues)}, as a note in the notebook “${p.folder}”.`) : !shown.length ? h('p', { cls: 'muted tracker-note' }, 'No issue matches what is chosen above.') : null;
    this.body.replaceChildren(...(none ? [none] : []), ...kids);
  }
  /** One issue as a card or a row begins the same way: its type, its key and its name, which opens it. */
  private chips(i: Issue, epics: Issue[]): HTMLElement[] {
    const d = daysTo(i.due), epic = i.epic && epics.find(e => e.key === i.epic);
    return [h('span', { cls: `chip type-${i.type}`, title: `Type: ${i.type}` }, cap(i.type)),
      i.priority !== 'medium' && h('span', { cls: `chip pri-${i.priority}`, title: `Priority: ${i.priority}` }, cap(i.priority)),
      epic && h('span', { cls: 'chip epic', title: `Epic: ${epic.key} ${epic.title}` }, epic.title.slice(0, 24)),
      d !== null && h('span', { cls: `chip${d < 0 ? ' late' : d <= 2 ? ' soon' : ''}`, title: `Due ${i.due}` }, d < 0 ? `${-d} d late` : d === 0 ? 'Today' : `In ${d} d`),
      i.estimate > 0 && h('span', { cls: 'chip', title: 'Estimate' }, String(i.estimate)),
      i.assignee && h('span', { cls: 'who', title: `Given to ${i.assignee}` }, initials(i.assignee))].filter((x): x is HTMLElement => !!x);
  }
  private board(p: Project, shown: Issue[], epics: Issue[]): HTMLElement[] {
    const open = p.sprints.filter(s => s.state !== 'done'), scope = this.scope ?? open.find(s => s.state === 'active')?.name ?? '';
    const inScope = shown.filter(i => i.type !== 'epic' && (!scope || (scope === '-' ? !open.some(s => s.name === i.sprint) : i.sprint === scope)));
    const pr = progress(p, inScope);
    const head = h('div', { cls: 'tracker-head' },
      select([['', 'All issues'], ...open.map((s): [string, string] => [s.name, s.state === 'active' ? `${s.name} (running)` : s.name]), ['-', 'In no sprint']], scope, v => { this.scope = v; this.draw(); }, 'Which issues the board shows'),
      h('span', { cls: 'muted' }, pr.all ? `${pr.done} of ${pr.all} done${pr.points ? ` · ${pr.pointsDone} of ${pr.points} points` : ''}` : ''), pr.all ? h('progress', { max: pr.all, value: pr.done }) : null);
    const cols = columns(p, inScope).map(c => {
      const add = h('input', { type: 'text', cls: 'quick', placeholder: '+ Add an issue', 'aria-label': `Add an issue to ${c.status}`, onkeydown: (e: KeyboardEvent) => { if (e.key === 'Enter' && add.value.trim()) { const title = add.value; add.value = ''; void this.add({ title, status: c.status, sprint: scope && scope !== '-' ? scope : undefined }); } } });
      const sec = h('section', { 'aria-label': c.status,
        ondragover: (e: DragEvent) => { if (e.dataTransfer?.types.includes('text/inkmap-issue')) { e.preventDefault(); sec.classList.add('over'); } }, ondragleave: () => sec.classList.remove('over'),
        ondrop: (e: DragEvent) => { e.preventDefault(); sec.classList.remove('over'); const i = shown.find(x => x.path === e.dataTransfer?.getData('text/inkmap-issue')); if (i && i.status !== c.status) void this.set(i, 'status', c.status); } },
        h('h3', {}, c.status, h('small', {}, String(c.issues.length))),
        ...c.issues.map(i => h('article', { draggable: 'true', cls: c.done ? 'done' : '', ondragstart: (e: DragEvent) => { e.dataTransfer?.setData('text/inkmap-issue', i.path); e.dataTransfer!.effectAllowed = 'move'; } },
          h('button', { type: 'button', cls: 'name', title: 'Open this issue', onclick: () => this.k.open(i.path) }, h('small', {}, i.key), i.title), h('div', { cls: 'chips' }, ...this.chips(i, epics)))), add);
      return sec;
    });
    return [head, h('div', { cls: 'tracker-board' }, ...cols)];
  }
  private backlogView(p: Project, shown: Issue[], epics: Issue[]): HTMLElement[] {
    const parts = backlog(p, shown.filter(i => i.type !== 'epic')).map(part => {
      const s = part.sprint, pr = progress(p, part.issues), dates = s && (s.from || s.to) ? `${s.from ?? '…'} – ${s.to ?? '…'}` : '';
      const drop = (el: HTMLElement) => {
        el.ondragover = e => { if (e.dataTransfer?.types.includes('text/inkmap-issue')) { e.preventDefault(); el.classList.add('over'); } }; el.ondragleave = () => el.classList.remove('over');
        el.ondrop = e => { e.preventDefault(); el.classList.remove('over'); const i = shown.find(x => x.path === e.dataTransfer?.getData('text/inkmap-issue')); if (i && i.sprint !== (s?.name ?? '')) void this.set(i, 'sprint', s?.name ?? ''); };
        return el;
      };
      const head = h('h3', {}, s ? s.name : 'Backlog', s?.state === 'active' ? h('span', { cls: 'chip soon' }, 'Running') : null, h('small', {}, [dates, `${part.issues.length} ${part.issues.length === 1 ? 'issue' : 'issues'}`, s && pr.all ? `${pr.done} done` : '', pr.points ? `${pr.points} points` : ''].filter(Boolean).join(' · ')), h('span', { cls: 'grow' }),
        s && s.state === 'planned' && h('button', { type: 'button', cls: 'txt', onclick: () => void this.startSprint(p, s) }, 'Start sprint'),
        s && s.state === 'active' && h('button', { type: 'button', cls: 'txt', onclick: () => void this.endSprint(p, s) }, 'Complete sprint…'),
        s && h('button', { type: 'button', cls: 'txt', onclick: () => void this.sprintDialog(p, s) }, 'Change…'),
        !s && h('button', { type: 'button', cls: 'txt', onclick: () => void this.sprintDialog(p) }, icon('plus'), 'New sprint…'));
      const rows = part.issues.map(i => h('li', { draggable: 'true', cls: p.done.includes(i.status) ? 'done' : '', ondragstart: (e: DragEvent) => { e.dataTransfer?.setData('text/inkmap-issue', i.path); e.dataTransfer!.effectAllowed = 'move'; } },
        h('button', { type: 'button', cls: 'name', title: 'Open this issue', onclick: () => this.k.open(i.path) }, h('small', {}, i.key), i.title), h('span', { cls: 'chips' }, ...this.chips(i, epics)),
        select(p.statuses.map((x): [string, string] => [x, x]), i.status, v => void this.set(i, 'status', v), `Status of ${i.key}`),
        select([['', 'Backlog'], ...p.sprints.filter(x => x.state !== 'done').map((x): [string, string] => [x.name, x.name])], p.sprints.some(x => x.name === i.sprint && x.state !== 'done') ? i.sprint : '', v => void this.set(i, 'sprint', v), `Sprint of ${i.key}`)));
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
          h('td', {}, select(p.statuses.map((x): [string, string] => [x, x]), i.status, v => void this.set(i, 'status', v), `Status of ${i.key}`)),
          h('td', {}, select(PRIORITIES.map((x): [string, string] => [x, cap(x)]), (PRIORITIES as readonly string[]).includes(i.priority) ? i.priority : 'medium', v => void this.set(i, 'priority', v), `Priority of ${i.key}`)),
          h('td', {}, select([['', '—'], ...people.map((x): [string, string] => [x, x])], i.assignee, v => void this.set(i, 'assignee', v), `Who ${i.key} is given to`)),
          h('td', {}, select([['', '—'], ...sprints.map((x): [string, string] => [x.name, x.name]), ...(i.sprint && !sprints.some(x => x.name === i.sprint) ? [[i.sprint, `${i.sprint} (finished)`] as [string, string]] : [])], i.sprint, v => void this.set(i, 'sprint', v), `Sprint of ${i.key}`)),
          h('td', {}, due), h('td', {}, est));
      }))))];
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
      const statuses = h('input', { type: 'text', value: v.statuses.join(', '), oninput: () => { v.statuses = list(statuses.value); drawDone(); } });
      const doneBox = h('div', { cls: 'tracker-checks' });
      const drawDone = () => doneBox.replaceChildren(...v.statuses.map(s => { const c = h('input', { type: 'checkbox', checked: v.done.includes(s), onchange: () => { v.done = c.checked ? [...v.done, s] : v.done.filter(x => x !== s); } }); return h('label', {}, c, s); }));
      drawDone();
      const people = h('input', { type: 'text', value: v.people.join(', '), placeholder: 'Names, with commas between', oninput: () => { v.people = list(people.value); } });
      const save = async () => {
        error.textContent = '';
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
        field('Columns of the board, in order, with commas between', statuses), h('div', { cls: 'field' }, h('span', {}, 'Columns that mean “finished”'), doneBox), field('People work can be given to', people),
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

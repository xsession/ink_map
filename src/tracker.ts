/**
 * Projects and their issues, in the manner of an issue tracker. An issue is a note with properties: `key`, `type`,
 * `status`, `priority`, `assignee`, `sprint`, `epic`, `due` and `estimate`. So an issue is written, drawn on, linked and
 * searched like any other note, and a project is a notebook with a short key and a way of working.
 */
import { setProp } from './props.ts';
import type { NoteInfo, PropValue } from './types.ts';

export interface Sprint { name: string; from?: string; to?: string; state: 'planned' | 'active' | 'done' }
export interface Project {
  /** The letters before the number of each issue, such as INK in INK-12. */
  key: string; name: string;
  /** The notebook the issues are kept in. */
  folder: string;
  /** The columns of the board, in order; those in `done` count as finished. */
  statuses: string[]; done: string[];
  /** The number the next issue gets. */
  next: number; sprints: Sprint[];
  /** Who work can be given to. */
  people: string[];
}
export const TYPES = ['task', 'bug', 'story', 'epic'] as const;
export const PRIORITIES = ['highest', 'high', 'medium', 'low', 'lowest'] as const;
export interface Issue {
  path: string; key: string; n: number; title: string; type: string; status: string; priority: string;
  assignee: string; sprint: string; epic: string; due: string; estimate: number; changed: number;
}
export const KEY = /^[A-Z][A-Z0-9]{1,9}$/;
const text = (v: PropValue | undefined) => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : Array.isArray(v) ? String(v[0] ?? '') : '');
const base = (p: string) => p.slice(p.lastIndexOf('/') + 1);

/** A key made from a name: its first letters, or the start of its one word. */
export function keyFrom(name: string): string {
  const words = name.normalize('NFD').replace(/\p{M}/gu, '').toUpperCase().split(/[^A-Z0-9]+/).map(w => w.replace(/^[0-9]+/, '')).filter(Boolean);
  const k = (words.length > 1 ? words.map(w => w[0]).join('') : (words[0] ?? '')).slice(0, 5);
  return k.length >= 2 ? k : (k + 'PR').slice(0, 2);
}
export function newProject(name: string, folder: string, key = keyFrom(name)): Project {
  return { key, name, folder, statuses: ['To do', 'In progress', 'In review', 'Done'], done: ['Done'], next: 1, sprints: [], people: [] };
}
/** What was stored, with everything that is not a project left out. */
export function cleanProjects(v: unknown): Project[] {
  const texts = (x: unknown, max: number) => (Array.isArray(x) ? [...new Set(x.filter((s): s is string => typeof s === 'string').map(s => s.trim().slice(0, 60)).filter(Boolean))].slice(0, max) : []);
  const out: Project[] = [];
  for (const p of Array.isArray(v) ? v : []) {
    if (!p || typeof p !== 'object' || typeof p.key !== 'string' || !KEY.test(p.key) || out.some(o => o.key === p.key) || typeof p.folder !== 'string' || !p.folder.trim() || /(^|\/)\.\.?(\/|$)|\\|\0/.test(p.folder)) continue;
    const statuses = texts(p.statuses, 12), sprints: Sprint[] = [];
    for (const s of Array.isArray(p.sprints) ? p.sprints : []) {
      if (!s || typeof s.name !== 'string' || !s.name.trim() || sprints.some(x => x.name === s.name.trim())) continue;
      const day = (d: unknown) => (typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : undefined);
      sprints.push({ name: s.name.trim().slice(0, 60), state: s.state === 'active' || s.state === 'done' ? s.state : 'planned', ...(day(s.from) && { from: day(s.from) }), ...(day(s.to) && { to: day(s.to) }) });
    }
    const all = statuses.length ? statuses : ['To do', 'In progress', 'Done'], done = texts(p.done, 12).filter(s => all.includes(s));
    out.push({ key: p.key, name: String(p.name ?? p.key).trim().slice(0, 80) || p.key, folder: p.folder.trim().replace(/^\/+|\/+$/g, ''), statuses: all, done: done.length ? done : [all.at(-1)!],
      next: Number.isInteger(p.next) && p.next > 0 ? p.next : 1, sprints: sprints.slice(0, 200), people: texts(p.people, 100) });
    if (out.length >= 100) break;
  }
  return out;
}

/** The issues of a project: the notes of its notebook that carry one of its keys. */
export function issuesOf(p: Project, notes: Iterable<NoteInfo>): Issue[] {
  const out: Issue[] = [];
  for (const n of notes) {
    if (!n.path.startsWith(p.folder + '/')) continue;
    const key = text(n.props?.key), m = new RegExp(`^${p.key}-(\\d+)$`).exec(key);
    if (!m) continue;
    const name = base(n.path), status = text(n.props?.status), est = n.props?.estimate;
    out.push({ path: n.path, key, n: Number(m[1]), title: name.startsWith(key + ' ') ? name.slice(key.length + 1) : name, type: text(n.props?.type) || 'task',
      status: p.statuses.includes(status) ? status : p.statuses[0], priority: text(n.props?.priority) || 'medium', assignee: text(n.props?.assignee), sprint: text(n.props?.sprint), epic: text(n.props?.epic),
      due: text(n.props?.due).slice(0, 10), estimate: typeof est === 'number' && est > 0 ? est : 0, changed: n.mtime });
  }
  return out.sort((a, b) => a.n - b.n);
}
/** The number the next issue must get so that no key is used twice, even if the stored count fell behind. */
export const nextNumber = (p: Project, issues: Issue[]) => Math.max(p.next, ...issues.map(i => i.n + 1));

const SAFE = /[\\/:*?"<>|#^[\]\x00-\x1f]+/g;
/** The note of a new issue: its path and its text, with the properties at the top. */
export function newIssue(p: Project, n: number, o: { title: string; type?: string; status?: string; priority?: string; assignee?: string; sprint?: string; epic?: string; text?: string }): { path: string; md: string; key: string } {
  const key = `${p.key}-${n}`, title = o.title.replace(SAFE, ' ').replace(/\s+/g, ' ').trim().slice(0, 120).replace(/[. ]+$/, '') || 'Untitled';
  let md = o.text ? o.text.replace(/\s*$/, '\n') : '';
  const props: [string, PropValue | undefined][] = [['key', key], ['type', o.type || 'task'], ['status', o.status && p.statuses.includes(o.status) ? o.status : p.statuses[0]], ['priority', o.priority || 'medium'],
    ['assignee', o.assignee || undefined], ['sprint', o.sprint || undefined], ['epic', o.epic || undefined], ['aliases', [key]]];
  for (const [k, v] of props) if (v !== undefined) md = setProp(md, k, v);
  return { path: `${p.folder}/${key} ${title}`, md, key };
}

export interface IssueFilter { text?: string; assignee?: string; type?: string; epic?: string; priority?: string }
const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
export function filterIssues(issues: Issue[], f: IssueFilter): Issue[] {
  const words = fold(f.text ?? '').split(/\s+/).filter(Boolean);
  return issues.filter(i => (!f.assignee || (f.assignee === '-' ? !i.assignee : i.assignee === f.assignee)) && (!f.type || i.type === f.type) && (!f.epic || i.epic === f.epic || i.key === f.epic) && (!f.priority || i.priority === f.priority)
    && words.every(w => fold(`${i.key} ${i.title} ${i.assignee}`).includes(w)));
}
const rank = (i: Issue) => { const k = (PRIORITIES as readonly string[]).indexOf(i.priority); return k < 0 ? 2 : k; };
/** The most pressing first, and among equals the oldest. */
export const byUrgency = (a: Issue, b: Issue) => rank(a) - rank(b) || a.n - b.n;
/** The board: one column for each status, the most pressing issue on top. */
export function columns(p: Project, issues: Issue[]): { status: string; done: boolean; issues: Issue[] }[] {
  return p.statuses.map(status => ({ status, done: p.done.includes(status), issues: issues.filter(i => i.status === status).sort(byUrgency) }));
}
/** How far a set of issues is: how many are finished, and the same in the points of their estimates. */
export function progress(p: Project, issues: Issue[]): { all: number; done: number; points: number; pointsDone: number } {
  const fin = issues.filter(i => p.done.includes(i.status)), sum = (l: Issue[]) => l.reduce((s, i) => s + i.estimate, 0);
  return { all: issues.length, done: fin.length, points: sum(issues), pointsDone: sum(fin) };
}
/** The backlog in its parts: the sprints that are not over, the running one first, and then what is in no sprint. */
export function backlog(p: Project, issues: Issue[]): { sprint: Sprint | null; issues: Issue[] }[] {
  const open = p.sprints.filter(s => s.state !== 'done').sort((a, b) => Number(b.state === 'active') - Number(a.state === 'active')), names = new Set(open.map(s => s.name));
  // What belongs to a sprint that is over and was never finished is back in the backlog.
  return [...open.map(sprint => ({ sprint, issues: issues.filter(i => i.sprint === sprint.name).sort(byUrgency) })),
    { sprint: null, issues: issues.filter(i => !names.has(i.sprint) && !(p.done.includes(i.status) && i.sprint)).sort(byUrgency) }];
}
/** End a sprint: it is done, and the names of the issues that were not finished, which leave it. */
export function completeSprint(p: Project, name: string, issues: Issue[]): { project: Project; left: Issue[] } {
  return { project: { ...p, sprints: p.sprints.map(s => (s.name === name ? { ...s, state: 'done' } : s)) }, left: issues.filter(i => i.sprint === name && !p.done.includes(i.status)) };
}
/** Days until a date, negative when it is past; null without a date. */
export function daysTo(day: string, now = new Date()): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const [y, m, d] = day.split('-').map(Number);
  return Math.round((new Date(y, m - 1, d).getTime() - new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()) / 86400000);
}

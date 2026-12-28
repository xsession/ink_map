import { underTag } from './links.ts';
import type { NoteInfo, PropValue, Task } from './types.ts';

/** Lower-case and strip accents without changing the length, so positions still match. */
export const fold = (s: string) => Array.from(s.normalize('NFC'), c => { const f = c.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase(); return f.length === c.length ? f : c; }).join('');
export interface Term { not: boolean; kind: 'text' | 'tag' | 'in' | 'name' | 'has' | 'task' | 'due' | 'changed' | 'prop'; value: string; op: '' | '<' | '>' | '<=' | '>='; key?: string }

const NAMES: Record<string, Term['kind'] | undefined> = { tag: 'tag', in: 'in', folder: 'in', path: 'in', name: 'name', file: 'name', title: 'name', has: 'has', task: 'task', due: 'due', changed: 'changed' };
/** Alternatives, each a list of conditions that must all hold. */
export function parseQuery(q: string): Term[][] {
  const out: Term[][] = [[]];
  for (const m of q.matchAll(/(?<no>-?)(?:\[(?<key>[^\]:<>=]+)(?:(?:[:=]\s*(?<op>[<>]=?)?|(?<op2>[<>]=?))\s*(?<val>"[^"]*"|[^\]]*))?\]|(?:(?<name>\p{L}+):(?!\/))?(?<than>[<>]=?(?=\d))?(?:"(?<exact>[^"]*)"?|(?<word>[^\s"]+)))/gu)) {
    const g = m.groups!, not = !!g.no;
    if (g.key !== undefined) { out.at(-1)!.push({ not, kind: 'prop', key: g.key.trim().replace(/^"|"$/g, ''), value: (g.val ?? '').trim().replace(/^"(.*)"$/, '$1'), op: (g.op ?? g.op2 ?? '') as Term['op'] }); continue; }
    if (m[0] === 'OR') { if (out.at(-1)!.length) out.push([]); continue; }
    const kind = g.name ? NAMES[g.name.toLowerCase()] : undefined, body = g.exact ?? g.word ?? '';
    if (kind) { if (body) out.at(-1)!.push({ not, kind, value: kind === 'tag' ? body.replace(/^#/, '') : body, op: (g.than ?? '') as Term['op'] }); continue; }
    const all = `${g.name ? g.name + ':' : ''}${g.than ?? ''}${body}`;
    if (all && all !== '#') out.at(-1)!.push(g.exact === undefined && all.startsWith('#') ? { not, kind: 'tag', value: all.slice(1), op: '' } : { not, kind: 'text', value: all, op: '' });
  }
  return out.filter(g => g.length);
}

const day = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const shift = (now: Date, n: number) => day(new Date(now.getFullYear(), now.getMonth(), now.getDate() + n));
const compare = (a: string | number, op: Term['op'], b: string | number) => (op === '<' ? a < b : op === '>' ? a > b : op === '<=' ? a <= b : op === '>=' ? a >= b : a === b);
/** Compare a day with `today`, `2026-05`, `>2026-01-01` or a number of days such as `7d`, counted in direction `way`. */
function onDay(d: string, t: Term, way: 1 | -1, now: Date): boolean {
  const v = fold(t.value), near = { today: 0, yesterday: -1, tomorrow: 1 }[v], span = /^(\d+)d$/.exec(v);
  if (near !== undefined) return compare(d, t.op, shift(now, near));
  if (span) { const far = shift(now, way * Number(span[1])), today = shift(now, 0); return way > 0 ? d >= today && d <= far : d >= far && d <= today; }
  if (!/^\d{4}(-\d{2}){0,2}$/.test(v)) return false;
  return compare(d.slice(0, v.length), t.op, v);
}
function hasProp(v: PropValue | undefined, t: Term): boolean {
  if (v === undefined) return false;
  if (!t.value && !t.op) return true;
  if (fold(t.value) === 'empty') return v === null || v === '' || (Array.isArray(v) && !v.length);
  return (Array.isArray(v) ? v : [v]).some(x => {
    if (x === null) return false;
    const n = Number(t.value), num = typeof x === 'number' && t.value !== '' && Number.isFinite(n);
    return num ? compare(x, t.op, n) : t.op ? typeof x === 'string' && compare(fold(x), t.op, fold(t.value)) : fold(String(x)).includes(fold(t.value));
  });
}
/** Whether a note meets a condition other than text. */
export function meets(t: Term, n: NoteInfo, tasks: Task[], now = new Date()): boolean {
  const v = fold(t.value);
  switch (t.kind) {
    case 'tag': return n.tags.some(x => underTag(fold(x), v));
    case 'in': { const p = fold(n.path), f = v.replace(/^\/|\/$/g, ''); return p.startsWith(f + '/') || p.includes('/' + f + '/'); }
    case 'name': return fold(n.path.slice(n.path.lastIndexOf('/') + 1)).includes(v);
    case 'has': return ({ ink: !!n.strokes, drawing: !!n.strokes, sound: !!n.sound, recording: !!n.sound, task: !!n.tasks, tasks: !!n.tasks, tag: !!n.tags.length, tags: !!n.tags.length, link: !!n.links.length, links: !!n.links.length, canvas: !!n.items, password: !!n.locked, properties: !!Object.keys(n.props ?? {}).length } as Record<string, boolean>)[v] ?? n.holds?.includes(v) ?? false;
    case 'task': return v === 'open' ? n.done < n.tasks : v === 'done' ? n.done > 0 : tasks.some(x => fold(x.text).includes(v));
    case 'due': return tasks.some(x => !x.done && !!x.due && (v === 'overdue' ? x.due < shift(now, 0) : onDay(x.due, t, 1, now)));
    case 'changed': return onDay(day(new Date(n.mtime)), t, -1, now);
    case 'prop': { const k = Object.keys(n.props ?? {}).find(k => fold(k) === fold(t.key!)); return k !== undefined && hasProp(n.props![k], t); }
    default: return false;
  }
}
/** Filters offered beside the search box. */
export const FILTERS: [insert: string, about: string][] = [['tag:', 'has this tag'], ['in:', 'in this notebook'], ['name:', 'name contains'], ['has:ink', 'also sound, picture, pdf, file, task, link'], ['task:open', 'open tasks; task:word looks in tasks'], ['due:7d', 'task due in 7 days; also today, overdue, <2027-01-31'], ['changed:7d', 'changed in the last 7 days; also >2026-12-01'], ['[status:done]', 'property; also [rating:>3], [status], [status:empty]'], ['"two words"', 'exactly these words'], ['-word', 'without; works before every filter'], ['OR', 'one or the other']];

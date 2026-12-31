import type { Board, Replace, Task } from './types.ts';

// Group 1 swallows code so links and tags inside it are ignored.
// Inside a table the bar before a link's alias is written \|.
const INNER = '```[\\s\\S]*?(?:```|$)|`[^`\\n]*`', CODE = `(${INNER})`;
// A mind map is code to Markdown, but its links are links: only its first and last line are passed over.
const MAP = '(?<=^|\\n)```mindmap(?=\\s)|(?<=(?:^|\\n)```mindmap\\s(?:(?!```)[\\s\\S])*)```';
const wiki = () => new RegExp(`(${MAP}|${INNER})|(!?)\\[\\[([^\\[\\]|#\\\\\\n]+)(#[^\\[\\]|\\\\\\n]*)?(\\\\?\\|[^\\[\\]\\n]*)?\\]\\]`, 'g');
const IMAGE = /\.(png|jpe?g|gif|webp|avif|svg)$/i;

export const isImage = (s: string) => IMAGE.test(s);
export const baseName = (path: string) => path.slice(path.lastIndexOf('/') + 1);
export const folderOf = (path: string) => (path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '');

export function parseLinks(md: string): string[] {
  const out = new Set<string>();
  for (const m of md.matchAll(wiki())) if (m[3] && !isImage(m[3])) out.add(m[3].trim());
  return [...out];
}

/** Properties at the top of a page, between two lines of dashes. */
export const FRONT = /^---\r?\n(?:[\s\S]*?\r?\n)?---[^\S\n]*(?:\r?\n|$)/;
export const pageText = (md: string) => md.replace(FRONT, '');
const property = (key: string) => new RegExp(`^${key}[^\\S\\n]*:(.*(?:\\n[^\\S\\n]*-[^\\S\\n]+.*)*)(?:\\n|$)`, 'im');
/** Read a list property written as `a, b`, `[a, b]` or one `- a` per line. */
export function frontList(md: string, key: string): string[] {
  // Leave the closing dashes out, or they would read as one more entry.
  const v = property(key).exec((FRONT.exec(md)?.[0] ?? '').replace(/---\s*$/, ''))?.[1];
  if (!v) return [];
  const [head, ...more] = v.split('\n'), items = more.length ? more.map(l => l.replace(/^\s*-\s+/, '')) : head.trim().replace(/^\[|\]$/g, '').match(/"(?:\\.|[^"\\])*"|'[^']*'|[^,]+/g) ?? [];
  return items.map(s => { s = s.trim(); if (/^".*"$/.test(s)) try { return String(JSON.parse(s)); } catch { /* keep as written */ } return s.replace(/^'(.*)'$/, '$1'); }).filter(s => s.trim());
}
/** Set a list property; an empty list removes it, and the block too once nothing is left. */
export function setFrontList(md: string, key: string, list: string[]): string {
  const front = FRONT.exec(md)?.[0], body = front ? md.slice(front.length) : md, inner = (front ?? '').replace(/^---\r?\n/, '').replace(/---\s*$/, '');
  const line = list.length ? `${key}: [${list.map(s => (/^[\p{L}\p{N}_/][\p{L}\p{N}_/ -]*$/u.test(s) ? s : JSON.stringify(s))).join(', ')}]\n` : '';
  const next = property(key).test(inner) ? inner.replace(property(key), () => line) : inner + line;
  return (next.trim() ? `---\n${next}---\n` : '') + body;
}
/** Tags kept in a page's properties, so a purely handwritten note can have some. */
export const frontTags = (md: string) => frontList(md, 'tags').flatMap(t => cleanTag(t) ?? []);
/** True if `tag` is `want` or lies below it. */
export const underTag = (tag: string, want: string) => tag === want || tag.startsWith(want + '/');

export function parseTags(md: string): string[] {
  const text = pageText(md).replace(new RegExp(CODE, 'g'), ' ');
  const out = new Set(frontTags(md).map(t => t.toLowerCase()));
  for (const m of text.matchAll(/(?:^|\s)#([\p{L}\p{N}_/-]*\p{L}[\p{L}\p{N}_/-]*)/gu)) out.add(m[1].toLowerCase());
  return [...out];
}

/** Headings of a page outside code, with their line number. */
export function headings(md: string): { level: number; text: string; line: number }[] {
  const out: { level: number; text: string; line: number }[] = [], skip = (FRONT.exec(md)?.[0].split('\n').length ?? 1) - 1;
  let code = false;
  md.split('\n').forEach((l, line) => { if (line < skip) return; if (/^\s*```/.test(l)) { code = !code; return; } const m = !code && /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(l); if (m) out.push({ level: m[1].length, text: m[2].replace(/!?\[\[(?:[^\]|]+\|)?([^\]]+)\]\]/g, '$1').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[*_`~]|==/g, ''), line }); });
  return out;
}

/** Resolve a link the way Obsidian does: full path first, then file name. */
export function resolveLink(target: string, paths: Iterable<string>, from = ''): string | null {
  const want = target.trim().replace(/\.md$/i, '').replace(/^\/+/, '').toLowerCase();
  if (!want) return null;
  const named: string[] = [];
  for (const p of paths) {
    const low = p.toLowerCase();
    if (low === want) return p;
    if (low.endsWith('/' + want)) named.push(p);
  }
  const dir = folderOf(from);
  return named.sort((a, b) =>
    Number(folderOf(b) === dir) - Number(folderOf(a) === dir) || a.length - b.length || a.localeCompare(b))[0] ?? null;
}

/** Resolve a link, also by the other names notes give themselves. */
export function resolveNote(target: string, notes: Iterable<{ path: string; aliases?: string[] }>, from = ''): string | null {
  const all = [...notes], hit = resolveLink(target, all.map(n => n.path), from), want = target.trim().toLowerCase();
  return hit ?? (want ? all.find(n => n.aliases?.some(a => a.toLowerCase() === want))?.path ?? null : null);
}

/** Replace link targets; `map` returns the new target or null to leave it. */
export function rewriteLinks(md: string, map: (target: string) => string | null): string {
  return md.replace(wiki(), (all, code, bang, target, hash = '', alias = '') => {
    if (code !== undefined) return all;
    const next = map(target.trim());
    return next === null ? all : `${bang}[[${next}${hash}${alias}]]`;
  });
}

export function boardLinks(b: Board): string[] {
  const out = new Set<string>();
  for (const i of b.items) {
    if (i.link) out.add(i.link);
    if (i.t === 'note') out.add(i.note);
    if (i.t === 'card') for (const l of parseLinks(i.text)) out.add(l);
  }
  return [...out];
}

export function rewriteBoard(b: Board, map: (target: string) => string | null): Board {
  const one = (i: Board['items'][number]) => {
    const n = { ...i };
    if (n.link) n.link = map(n.link) ?? n.link;
    if (n.t === 'note') n.note = map(n.note) ?? n.note;
    if (n.t === 'card') n.text = rewriteLinks(n.text, map);
    return n;
  };
  // The pages that are not shown hold links too.
  return { ...b, items: b.items.map(one), ...(b.pages && { pages: b.pages.map(p => ({ ...p, items: (p.items ?? []).map(one) })) }) };
}

/** Everything typed on a board: cards and handwriting captions. */
export function boardText(b: Board): string {
  const out = new Set<string>();
  for (const i of b.items) {
    if (i.t === 'card') out.add(i.text);
    // What is written in a shape is found like any other text.
    if (i.t === 'shape' && i.text) out.add(i.text);
    if (i.label) out.add(i.label);
    if (i.t === 'file') out.add(i.name);
  }
  return [...out].join('\n');
}

// Shared with the page view so that task numbers agree everywhere.
const TASK = () => /(```[\s\S]*?(?:```|(?![\s\S])))|^([^\S\n]*(?:>[^\S\n]*)*(?:[-*+]|\d+[.)])[^\S\n]+\[)([ xX])(\][^\S\n]+)(.*)/gm;
// InkMap writes @2027-01-31 14:30 and @every week. The signs are those of Obsidian's Tasks plugin.
const DUE = /(?:^|\s)(?:@|📅\s*)(\d{4}-\d{2}-\d{2})(?:[ T](\d{2}:\d{2}))?(?![\d-])/u;
const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const EVERY = new RegExp(`(?:^|\\s)(?:@|🔁\\s*)(every\\s+(?:(?:\\d+\\s+)?(?:day|weekday|week|month|year)s?|${DAYS.join('|')})(?:\\s+when\\s+done)?)(?![\\p{L}\\p{N}])`, 'iu');
/** Tasks in order. */
export function parseTasks(md: string, path = ''): Task[] {
  const out: Task[] = [];
  for (const m of md.matchAll(TASK())) {
    if (m[1] !== undefined) continue;
    const due = DUE.exec(m[5]), again = EVERY.exec(m[5]);
    out.push({ path, n: out.length, text: m[5].replace(due?.[0] ?? '\0', '').replace(again?.[0] ?? '\0', '').trim(), done: m[3] !== ' ', ...(due && { due: due[1] }), ...(due?.[2] && { time: due[2] }), ...(due && again && { repeat: again[1].toLowerCase().replace(/\s+/g, ' ') }) });
  }
  return out;
}
const iso = (d: Date) => `${String(d.getFullYear()).padStart(4, '0')}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
/** The next day of a repeating task: after `due`, and not in the past. */
export function nextDue(repeat: string, due: string, today: string): string {
  const m = /^every (?:(\d+) )?(\w+?)s?( when done)?$/.exec(repeat)!, whenDone = !!m[3], [y, mo, d] = (whenDone ? today : due).split('-').map(Number), step = Math.max(1, Number(m[1] ?? 1)), unit = m[2], named = DAYS.findIndex(x => x === unit || x === unit + 's');
  for (let k = 1; k < 40000; k++) {
    // The last day of a short month stands in for a day it does not have.
    const months = unit === 'month' ? k * step : unit === 'year' ? 12 * k * step : 0;
    const at = months ? new Date(y, mo - 1 + months, Math.min(d, new Date(y, mo + months, 0).getDate())) : new Date(y, mo - 1, d + (unit === 'day' ? k * step : unit === 'week' ? 7 * k * step : k));
    if (unit === 'weekday' && at.getDay() % 6 === 0) continue;
    if (named >= 0 && at.getDay() !== named) continue;
    if (iso(at) >= today) return iso(at);
  }
  return today;
}
/** Tick a task given its line without the list sign: a repeating one leaves an open copy for next time before it. */
const ticked = (head: string, tail: string, text: string, today: string) => {
  const due = DUE.exec(text), again = EVERY.exec(text), done = `${head}x${tail}${text}`;
  if (!due || !again) return done;
  const next = nextDue(again[1].toLowerCase().replace(/\s+/g, ' '), due[1], today);
  return `${head} ${tail}${text.replace(due[0], due[0].replace(due[1], next))}\n${done}`;
};
/** Flip the nth task. */
export function toggleTask(md: string, n: number, today = iso(new Date())): string {
  let at = -1;
  return md.replace(TASK(), (all, code, head, mark, tail, text) => (code !== undefined || ++at !== n ? all : mark === ' ' ? ticked(head, tail, text, today) : `${head} ${tail}${text}`));
}

const width = (lead: string) => /^[^-*+\d]*/.exec(lead)![0].replace(/\t/g, '    ').length;
/** The tasks written indented below the nth one, as its steps. Only the next level counts. */
export function stepsOf(md: string, n: number): { n: number; text: string; done: boolean }[] {
  const all = parseTasks(md), hits = [...md.matchAll(TASK())].filter(m => m[1] === undefined), me = hits[n], out: { n: number; text: string; done: boolean }[] = [];
  if (!me) return out;
  const mine = width(me[2]); let end = me.index + me[0].length, deep = -1;
  for (let i = n + 1; i < hits.length; i++) {
    const w = width(hits[i][2]);
    // Other text between them ends the list of steps, unless it is indented too.
    if (w <= mine || md.slice(end, hits[i].index).split('\n').some(l => l.trim() && !/^[\s>]/.test(l))) break;
    if (deep < 0) deep = w;
    if (w <= deep) out.push({ n: i, text: all[i].text, done: all[i].done });
    end = hits[i].index + hits[i][0].length;
  }
  return out;
}
/** Write one more step below the nth task. */
export function addStep(md: string, n: number, text: string): string {
  const hits = [...md.matchAll(TASK())].filter(m => m[1] === undefined), me = hits[n], last = hits[stepsOf(md, n).at(-1)?.n ?? n];
  if (!me) return md;
  const lead = last === me ? me[2].replace(/(?:[-*+]|\d+[.)])[^\S\n]+\[$/, s => ' '.repeat(Math.max(2, s.length - 1)) + '- [') : last[2], at = last.index + last[0].length;
  return `${md.slice(0, at)}\n${lead} ] ${text.replace(/\s+/g, ' ').trim()}${md.slice(at)}`;
}

/** Markers in the order of their shortcuts, Alt+1 to Alt+9. A paragraph is marked by starting with one. */
export const MARKS: [icon: string, name: string][] = [['⭐', 'Important'], ['❓', 'Question'], ['💡', 'Idea'], ['📌', 'Remember'], ['📖', 'Definition'], ['❗', 'Urgent'], ['📞', 'Contact'], ['🔗', 'Look up'], ['✅', 'Decided']];
export const isMark = (s: string) => /^\p{Extended_Pictographic}(?:\uFE0F|\p{EMod}|\u200D\p{Extended_Pictographic})*$/u.test(s);
const LEAD = /^[^\S\n]*(?:>[^\S\n]*)*(?:(?:[-*+]|\d+[.)])[^\S\n]+(?:\[[ xX]\][^\S\n]+)?|#{1,6}[^\S\n]+)?/;
const front = (line: string, icons: string[]) => { const lead = LEAD.exec(line)![0], rest = line.slice(lead.length), icon = icons.find(i => rest.startsWith(i)); return { lead, icon, text: icon ? rest.slice(icon.length).replace(/^\uFE0F/, '').trimStart() : rest }; };
/** Marked lines outside code, with their line number. */
export function parseMarks(md: string, icons: string[]): { icon: string; text: string; line: number }[] {
  const out: { icon: string; text: string; line: number }[] = [], skip = (FRONT.exec(md)?.[0].split('\n').length ?? 1) - 1;
  let code = false;
  md.split('\n').forEach((l, line) => {
    if (line < skip) return;
    if (/^\s*```/.test(l)) { code = !code; return; }
    const f = !code && front(l, icons);
    if (f && f.icon) out.push({ icon: f.icon, text: f.text.trim(), line });
  });
  return out;
}
/** Set the marker of a line, or take it off when it has this one or `icon` is empty. */
export function markLine(line: string, icon: string, icons: string[]): string {
  const f = front(line, icons);
  return f.lead + (icon && f.icon !== icon ? icon + ' ' : '') + f.text;
}

const TAG = '\\p{L}\\p{N}_/-';
export const cleanTag = (s: string) => { const t = s.trim().replace(/^#/, ''); return /^[\p{L}\p{N}_/-]*\p{L}[\p{L}\p{N}_/-]*$/u.test(t) ? t : null; };
export interface Replaced { text: string; count: number; at: number; len: number }
/**
 * Build a function that replaces in one text. Note links and addresses are left alone, since
 * changing them would break them. Renaming a tag also renames the tags below it.
 */
export function replacer(o: Replace): (s: string) => Replaced {
  const quote = (s: string) => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
  let re: RegExp, to = o.to, front = (s: string): Replaced => ({ text: s, count: 0, at: -1, len: 0 });
  if (o.kind === 'tag') {
    const from = cleanTag(o.find), next = cleanTag(o.to);
    if (!from || !next) throw new Error('Tags can contain letters, numbers, _, - and /');
    re = new RegExp(`${CODE}|(?<=^|\\s)#${quote(from)}(?=$|/|[^${TAG}])`, 'giu'); to = '#' + next;
    front = s => {
      const all = frontTags(s), low = from.toLowerCase(), hits = all.filter(t => underTag(t.toLowerCase(), low));
      if (!hits.length) return { text: s, count: 0, at: -1, len: 0 };
      const at = s.toLowerCase().indexOf(low);
      return { text: setFrontList(s, 'tags', [...new Set(all.map(t => (hits.includes(t) ? next + t.slice(from.length) : t)))]), count: hits.length, at, len: from.length };
    };
  } else {
    if (!o.find) throw new Error('Type what to find');
    const q = quote(o.find);
    re = new RegExp(`(\\[\\[[^\\[\\]|#\\n]+|\\]\\([^)\\n]*\\))|${o.word ? `(?<![\\p{L}\\p{N}_])${q}(?![\\p{L}\\p{N}_])` : q}`, o.matchCase ? 'gu' : 'giu');
  }
  return s => {
    let { text, count, at, len } = front(s);
    text = text.replace(re, (all: string, kept: string | undefined, pos: number) => {
      if (kept !== undefined) return all;
      if (!count++) { at = pos; len = all.length; }
      return to;
    });
    return { text, count, at, len };
  };
}

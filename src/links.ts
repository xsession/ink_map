import type { Board, Task } from './types.ts';

// Group 1 swallows code so links and tags inside it are ignored.
const CODE = '(```[\\s\\S]*?(?:```|$)|`[^`\\n]*`)';
const wiki = () => new RegExp(`${CODE}|(!?)\\[\\[([^\\[\\]|#\\n]+)(#[^\\[\\]|\\n]*)?(\\|[^\\[\\]\\n]*)?\\]\\]`, 'g');
const IMAGE = /\.(png|jpe?g|gif|webp|avif|svg)$/i;

export const isImage = (s: string) => IMAGE.test(s);
export const baseName = (path: string) => path.slice(path.lastIndexOf('/') + 1);
export const folderOf = (path: string) => (path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '');

export function parseLinks(md: string): string[] {
  const out = new Set<string>();
  for (const m of md.matchAll(wiki())) if (m[3] && !isImage(m[3])) out.add(m[3].trim());
  return [...out];
}

export function parseTags(md: string): string[] {
  const text = md.replace(new RegExp(CODE, 'g'), ' ');
  const out = new Set<string>();
  for (const m of text.matchAll(/(?:^|\s)#([\p{L}\p{N}_/-]*\p{L}[\p{L}\p{N}_/-]*)/gu)) out.add(m[1].toLowerCase());
  return [...out];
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
  return {
    ...b,
    items: b.items.map(i => {
      const n = { ...i };
      if (n.link) n.link = map(n.link) ?? n.link;
      if (n.t === 'note') n.note = map(n.note) ?? n.note;
      if (n.t === 'card') n.text = rewriteLinks(n.text, map);
      return n;
    }),
  };
}

/** Everything typed on a board: cards and handwriting captions. */
export function boardText(b: Board): string {
  const out = new Set<string>();
  for (const i of b.items) {
    if (i.t === 'card') out.add(i.text);
    if (i.label) out.add(i.label);
  }
  return [...out].join('\n');
}

// Shared with the page view so that task numbers agree everywhere.
const TASK = () => /(```[\s\S]*?(?:```|(?![\s\S])))|^([^\S\n]*(?:>[^\S\n]*)*(?:[-*+]|\d+[.)])[^\S\n]+\[)([ xX])(\][^\S\n]+)(.*)/gm;
/** Tasks in order. A date written as @2026-12-31 is the due date. */
export function parseTasks(md: string, path = ''): Task[] {
  const out: Task[] = [];
  for (const m of md.matchAll(TASK())) {
    if (m[1] !== undefined) continue;
    const due = /(?:^|\s)@(\d{4}-\d{2}-\d{2})\b/.exec(m[5]);
    out.push({ path, n: out.length, text: m[5].replace(due?.[0] ?? '\0', '').trim(), done: m[3] !== ' ', ...(due && { due: due[1] }) });
  }
  return out;
}
/** Flip the nth task. */
export function toggleTask(md: string, n: number): string {
  let at = -1;
  return md.replace(TASK(), (all, code, head, mark, tail, text) => (code !== undefined || ++at !== n ? all : head + (mark === ' ' ? 'x' : ' ') + tail + text));
}

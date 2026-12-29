/**
 * A page in parts. Each part is one note on the canvas, and the page shows them one after the other.
 * The first part has no name; every further one begins at a line `<!-- note:id -->`, which a reader of
 * the Markdown file does not see. Their order in the file is their order in the page.
 */
import { pageText } from './links.ts';

export interface Part {
  /** Missing for the first part. */
  id?: string;
  text: string;
  /** Line of the file where its text begins. */
  from: number;
}
const MARK = /^<!--\s*note:([a-z0-9]{4,16})\s*-->\s*$/, FENCE = /^\s{0,3}(`{3,}|~{3,})/;
const mark = (id: string) => `<!-- note:${id} -->`;
const trim = (s: string) => s.replace(/^(?:[^\S\n]*\n)+/, '').replace(/\s+$/, '');

/** What is before the parts: the properties at the top. */
const frontOf = (md: string) => md.slice(0, md.length - pageText(md).length);

export function partsOf(md: string): Part[] {
  const front = frontOf(md), first = front ? front.split('\n').length - 1 : 0, lines = md.slice(front.length).split('\n');
  const out: Part[] = [];
  let id: string | undefined, start = 0, fence = '';
  const close = (end: number) => {
    let a = start; while (a < end && !lines[a].trim()) a++;
    out.push({ ...(id && { id }), text: trim(lines.slice(start, end).join('\n')), from: first + (a < end ? a : start) });
  };
  lines.forEach((l, n) => {
    const f = FENCE.exec(l)?.[1];
    if (f) { if (!fence) fence = f; else if (f[0] === fence[0] && f.length >= fence.length && !l.trim().slice(f.length).trim()) fence = ''; return; }
    const m = !fence && MARK.exec(l);
    if (!m || out.some(p => p.id === m[1]) || id === m[1]) return;
    close(n); id = m[1]; start = n + 1;
  });
  close(lines.length);
  return out;
}
/** The page from its parts. Only empty lines around the marks change. */
function join(md: string, parts: { id?: string; text: string }[]): string {
  const front = frontOf(md), lead = /^\n*/.exec(md.slice(front.length))![0];
  const body = parts.filter((p, n) => !n || p.id).map((p, n) => (n ? mark(p.id!) + '\n' : '') + p.text).join('\n\n').replace(/^\n+/, '');
  return front + lead + body + (body ? '\n' : '');
}
export const partText = (md: string, id?: string) => partsOf(md).find(p => p.id === id)?.text ?? '';
/** The page without the marks, for reading aloud, search and export. */
export const withoutMarks = (md: string) => (md.includes('<!--') ? join(md, [{ text: partsOf(md).map(p => p.text).filter(Boolean).join('\n\n') }]) : md);

/** Write the text of one part. A named part left empty is taken away. */
export function setPart(md: string, id: string | undefined, text: string): string {
  const parts = partsOf(md), at = parts.findIndex(p => p.id === id);
  if (at < 0) return md;
  text = trim(text);
  if (!text && id) parts.splice(at, 1); else parts[at] = { ...parts[at], text };
  return join(md, parts);
}
/** A new part at the end of the page, or after the part `after`. */
export function addPart(md: string, id: string, text: string, after?: string): string {
  const parts = partsOf(md), at = after ? parts.findIndex(p => p.id === after) : -1;
  if (parts.some(p => p.id === id) || !trim(text)) return md;
  parts.splice(at < 0 ? parts.length : at + 1, 0, { id, text: trim(text), from: 0 });
  return join(md, parts);
}
/** Take a part out of the page; its text is handed back. */
export function takePart(md: string, id: string): { md: string; text: string } | null {
  const parts = partsOf(md), at = parts.findIndex(p => p.id === id);
  if (at < 1) return null;
  const [gone] = parts.splice(at, 1);
  return { md: join(md, parts), text: gone.text };
}
/** Let a part run on from the one before it. */
export function joinPart(md: string, id: string): string {
  const parts = partsOf(md), at = parts.findIndex(p => p.id === id);
  if (at < 1) return md;
  parts[at - 1] = { ...parts[at - 1], text: [parts[at - 1].text, parts[at].text].filter(Boolean).join('\n\n') };
  parts.splice(at, 1);
  return join(md, parts);
}
/** Earlier (-1) or later (1) in the page. The first part stays first. */
export function movePart(md: string, id: string, by: -1 | 1): string {
  const parts = partsOf(md), at = parts.findIndex(p => p.id === id), to = at + by;
  if (at < 1 || to < 1 || to >= parts.length) return md;
  [parts[at], parts[to]] = [parts[to], parts[at]];
  return join(md, parts);
}
/** Begin a new part at this line of the file. Null where that would leave a part empty, or inside a code block. */
export function cutAt(md: string, line: number, id: string): string | null {
  const parts = partsOf(md), lines = md.split('\n');
  if (line <= 0 || line >= lines.length || parts.some(p => p.id === id)) return null;
  const next = [...lines.slice(0, line), mark(id), ...lines.slice(line)].join('\n'), cut = partsOf(next);
  if (cut.length !== parts.length + 1 || cut.some(p => !p.text)) return null;
  return join(next, cut);
}
/** Lines, counted inside a text, where its blocks begin. `lex` splits Markdown into blocks. */
export function blockStarts(text: string, lex: (s: string) => { type: string; raw: string }[]): number[] {
  const out: number[] = [];
  let at = 0;
  for (const t of lex(text)) {
    if (t.type !== 'space') { const lead = /^\n*/.exec(t.raw)![0].length; out.push(text.slice(0, at + lead).split('\n').length - 1); }
    at += t.raw.length;
  }
  return out;
}

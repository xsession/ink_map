/* Checking spelling and grammar with a model, one correction at a time. The way single corrections are worked out from a
   corrected text comes from Chrono (MIT); here it also knows Markdown, and long pages are checked in parts. */
import type { AiShown } from './types.ts';
export interface Correction { start: number; end: number; before: string; after: string; kind: 'spelling' | 'grammar' | 'punctuation' }
export interface Part { at: number; text: string }

const SIZE = 2500;
/** The written text of a page, in parts a small model can handle. Properties, code, formulas and HTML are left out. */
export function partsOf(md: string, size = SIZE, /** One part for each paragraph. */ each = false): Part[] {
  const out: Part[] = []; let from = -1, to = 0, at = 0, fence = '', math = false;
  const end = () => {
    if (from >= 0) for (let s = from; s < to;) {
      let e = to;
      // A very long paragraph is cut after a sentence or, failing that, a word.
      if (e - s > size) { const t = md.slice(s, s + size), cut = Math.max(t.lastIndexOf('\n'), t.lastIndexOf('. ') + 1, t.lastIndexOf('? ') + 1, t.lastIndexOf('! ') + 1); e = s + (cut > size / 4 ? cut : t.lastIndexOf(' ') > 0 ? t.lastIndexOf(' ') : size); }
      const raw = md.slice(s, e), text = raw.trimEnd(), lead = /^(?:[^\S\n]*\r?\n)*/.exec(text)![0].length;
      if (/\p{L}{2}/u.test(text)) out.push({ at: s + lead, text: text.slice(lead) });
      s = e;
    }
    from = -1;
  };
  const head = /^---\r?\n[\s\S]*?\n(?:---|\.\.\.)[^\S\n]*(?:\r?\n|$)/.exec(md)?.[0].length ?? 0;
  for (const l of md.split(/(?<=\n)/)) {
    const start = at, line = l.trim(); at += l.length;
    if (start < head) continue;
    const f = /^(?:>\s*|[-*+]\s+|\d+[.)]\s+)*(`{3,}|~{3,})/.exec(line)?.[1];
    if (fence) { if (f && f[0] === fence[0] && f.length >= fence.length) fence = ''; continue; }
    if (f) { end(); fence = f; continue; }
    if (math) { if (line.endsWith('$$')) math = false; continue; }
    if (line.startsWith('$$')) { end(); math = line === '$$' || !line.endsWith('$$'); continue; }
    if (/^<[/!a-z]/i.test(line)) { end(); continue; }
    if (!line) { if (from >= 0 && (each || start - from > size * .6)) end(); continue; }
    if (from >= 0 && at - from > size) end();
    if (from < 0) from = start;
    to = at;
  }
  end();
  return out;
}

interface Token { text: string; start: number; fixed: boolean }
/** What a model must not touch in a line, whatever it did with it. */
const SPAN = String.raw`\x60+[^\x60\n]*\x60+|!?\[\[[^\]\n]*\]\]|\]\([^)\n]*\)|\[\^[^\]\n]*\]|\[![\w-]+\][-+]?|<[^>\n]*>|\$[^$\s][^$\n]*\$|\{\{[^}\n]*\}\}|https?:\/\/[^\s)]+|@\d{4}-\d\d-\d\d(?:[ T]\d\d:\d\d)?|@every [^\n]*`;
const PIECE = new RegExp(`(${SPAN})|\\r?\\n|[^\\S\\n]+|(?:(?!${SPAN})\\S)+`, 'g');
const PREFIX = /^\s*(?:(?:[-*+]\s+(?:\[[^\]\n]\]\s+)?|\d+[.)]\s+|>\s?|#{1,6}\s+)\s*)*/, RULE = /^[\s|:*_-]+$/, SIGN = /[*_~=|[\]\\#`<>]/;
/** Digits, signs, camelCase and all-capitals are names, not words. */
const NAME = /[\p{N}@#\\/_=<>{}$|~^*+]|[\p{L}\p{N}][.:][\p{L}\p{N}]|\p{Ll}\p{Lu}|^\p{Lu}{2,}$|^--?\p{L}|^\.\p{L}/u;
function tokens(text: string): Token[] {
  const out: Token[] = []; let at = 0;
  for (const line of text.split(/(?<=\n)/)) {
    const lead = RULE.test(line.trim()) ? line.length : PREFIX.exec(line)![0].length;
    for (const m of line.matchAll(PIECE)) {
      const add = (t: string, off: number, fixed: boolean) => { if (t) out.push({ text: t, start: at + m.index + off, fixed: fixed || m.index + off < lead }); };
      // Two spaces at the end of a line break it; tabs hold things in place.
      if (/^\s/.test(m[0])) { const last = m.index + m[0].length >= line.trimEnd().length; add(m[0].endsWith('\n') ? '\n' : m[0], 0, last || m[0].includes('\t')); continue; }
      if (m[1]) { add(m[0], 0, true); continue; }
      // Signs around a word are tokens of their own, so that only they are replaced.
      const [, open, word, close] = /^([("'“„«‘¿¡[*_~=|]*)(.*?)([)"'”“»’\].,;:!?…*_~=|]*)$/u.exec(m[0]) ?? ['', '', m[0], ''];
      [...open].forEach((c, i) => add(c, i, SIGN.test(c))); add(word, open.length, NAME.test(word)); [...close].forEach((c, i) => add(c, open.length + word.length + i, SIGN.test(c)));
    }
    at += line.length;
  }
  return out;
}
/** The steps from one list to another: 0 for the same, -1 for left out, 1 for added. */
function steps(a: string[], b: string[]): number[] {
  let s = 0, e = 0; while (s < a.length && s < b.length && a[s] === b[s]) s++;
  while (e < a.length - s && e < b.length - s && a[a.length - 1 - e] === b[b.length - 1 - e]) e++;
  const n = a.length - s - e, m = b.length - s - e, w = m + 1, t = new Uint16Array((n + 1) * w), out: number[] = Array(s).fill(0);
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) t[i * w + j] = a[s + i] === b[s + j] ? t[(i + 1) * w + j + 1] + 1 : Math.max(t[(i + 1) * w + j], t[i * w + j + 1]);
  for (let i = 0, j = 0; i < n || j < m;) if (i < n && j < m && a[s + i] === b[s + j]) { out.push(0); i++; j++; } else if (j >= m || (i < n && t[(i + 1) * w + j] >= t[i * w + j + 1])) { out.push(-1); i++; } else { out.push(1); j++; }
  return [...out, ...Array(e).fill(0)];
}
function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) { const next = [i]; for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); row = next; }
  return row[b.length];
}
function kindOf(before: string, after: string): Correction['kind'] {
  const letters = (s: string) => s.replace(/[^\p{L}\p{M}\p{N}]/gu, '');
  if (letters(before) === letters(after) && /\s/.test(before) === /\s/.test(after)) return 'punctuation';
  return !/\s/.test(before + after) && distance(before.toLowerCase(), after.toLowerCase()) <= Math.max(2, before.length / 3) ? 'spelling' : 'grammar';
}
/** The corrections that turn `text` into `fixed`, in order. Null if the answer is another text instead of a corrected one. */
export function corrections(text: string, fixed: string): Correction[] | null {
  // Models add and drop blank lines. With as many lines of text on both sides, each is compared with its own.
  const full = (s: string) => s.split(/\r?\n/).filter(l => l.trim()), theirs = full(fixed);
  if (theirs.length === full(text).length) { let n = 0; fixed = text.split(/\r?\n/).map(l => (l.trim() ? theirs[n++] : l)).join('\n'); }
  const a = tokens(text), b = tokens(fixed), isWord = (t: Token) => /[\p{L}\p{N}]/u.test(t.text), out: Correction[] = [], same = new Set<number>();
  const ops = steps(a.map(t => t.text), b.map(t => t.text));
  const src = (from: number, to: number) => (from >= to ? '' : text.slice(a[from].start, a[to - 1].start + a[to - 1].text.length));
  let i = 0, j = 0, free = 0;
  for (let k = 0; k < ops.length;) {
    if (!ops[k]) { same.add(i); i++; j++; k++; continue; }
    let from = i, added = ''; while (k < ops.length && ops[k]) { if (ops[k++] > 0) added += b[j++].text; else i++; }
    let to = i;
    // Signs of Markdown may be neither changed nor brought in.
    if (a.slice(from, to).some(t => t.fixed) || SIGN.test(added)) continue;
    let before = src(from, to);
    if (before.includes('\n') || added.includes('\n')) continue;
    // Something only added or only left out is shown with the word beside it.
    if (!before.trim() || !added.trim()) {
      let first = from; while (first > free && !a[first - 1].fixed && a[first - 1].text !== '\n') { first--; if (isWord(a[first])) break; }
      if (first < from && isWord(a[first])) { const lead = src(first, from); from = first; before = lead + before; added = lead + added; }
      else {
        let last = to; while (last < a.length && !a[last].fixed && a[last].text !== '\n' && ops[k + last - to] === 0) { last++; if (isWord(a[last - 1])) break; }
        const tail = src(to, last), n = last - to; to = last; before += tail; added += tail; k += n; i += n; j += n;
      }
    }
    if (from === to || before === added) continue;
    free = to;
    let start = a[from].start;
    while (before.length > 1 && added.length > 1 && /\s/.test(before[0]) && before[0] === added[0]) { before = before.slice(1); added = added.slice(1); start++; }
    while (before.length > 1 && added.length > 1 && /\s$/.test(before) && before.at(-1) === added.at(-1)) { before = before.slice(0, -1); added = added.slice(0, -1); }
    out.push({ start, end: start + before.length, before, after: added, kind: kindOf(before, added) });
  }
  const counts = (t: Token) => isWord(t) && !t.fixed, words = a.filter(counts).length, kept = [...same].filter(n => a[n] && counts(a[n])).length;
  return words >= 6 && kept < words * .4 ? null : out;
}
/** Corrections worth showing while somebody writes: a line without an end sign is a note or not finished, not a mistake. */
export function tidy(text: string, list: Correction[]): Correction[] {
  if (!/[\p{L}\p{N}]$/u.test(text)) return list;
  return list.map(c => (c.end === text.length ? { ...c, after: c.after.replace(/[.!?…;:,]+$/, '') } : c)).filter(c => c.after !== c.before);
}
const near = (url: string) => { try { return /^(localhost|127\.\d+\.\d+\.\d+|\[::1\])$/.test(new URL(url).hostname); } catch { return false; } };
/** Who gets to see the text. */
export function reader(a: Pick<AiShown, 'provider' | 'ollamaUrl' | 'netUrl'>): string {
  if (a.provider === 'claude') return 'It is sent to Claude (Anthropic).';
  const url = a.provider === 'llamacpp' ? '' : a.provider === 'ollama' ? a.ollamaUrl : a.netUrl;
  return !url || near(url) ? 'It stays on the computer InkMap runs on.' : `It is sent to ${url}.`;
}
/** Take over some corrections. The others, in `rest`, move to where they are in the new text. */
export function take(md: string, list: Correction[], rest: Correction[] = []): { md: string; rest: Correction[] } {
  const all = [...list].sort((x, y) => x.start - y.start); let out = md;
  for (const c of [...all].reverse()) out = out.slice(0, c.start) + c.after + out.slice(c.end);
  return { md: out, rest: rest.map(r => { const by = all.filter(c => c.end <= r.start).reduce((n, c) => n + c.after.length - c.before.length, 0); return { ...r, start: r.start + by, end: r.end + by }; }) };
}

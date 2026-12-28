import { FRONT } from './links.ts';
import { formatTable, lex, plainHtml, tablesIn } from './markdown.ts';

/** The visual editor knows less Markdown than InkMap and rewrites all of it on every change.
 *  Here its text is put back together with the original: blocks nobody edited stay letter for letter as they were,
 *  and blocks it could not hold are shown to it as code named "inkmap", with their text as written. */

interface Block { raw: string; type: string; gap: string }
interface Kept extends Block { norm: string[] }
export interface Loaded { src: string; front: string; lead: string; blocks: Kept[]; kept: Set<string>; text: string }

/** Top-level parts of a page. `raw` has no line ends around it; they are in `gap`. */
export function split(src: string): { lead: string; blocks: Block[] } {
  const blocks: Block[] = []; let lead = '', at = 0;
  for (const t of lex(src)) {
    // If the parser changed the text, places can no longer be trusted: treat the page as one part.
    if (!src.startsWith(t.raw, at)) return { lead: '', blocks: [{ raw: src.trimEnd(), type: 'html', gap: src.slice(src.trimEnd().length) }] };
    at += t.raw.length;
    const raw = t.raw.replace(/^(?:[ \t]*\n)+/, '').trimEnd(), start = t.raw.indexOf(raw), before = t.raw.slice(0, start), gap = t.raw.slice(start + raw.length);
    if (blocks.length) blocks.at(-1)!.gap += before; else lead += before;
    if (raw && t.type !== 'space') blocks.push({ raw, type: t.type, gap }); else if (blocks.length) blocks.at(-1)!.gap += raw + gap; else lead += raw + gap;
  }
  return { lead, blocks };
}

// Code comes first, so nothing inside it is taken for something else.
const CODE = /(^[ \t]*(?:>[ \t]?)*(`{3,}|~{3,})[^\n]*\n[\s\S]*?^[ \t]*(?:>[ \t]?)*\2[`~]*[ \t]*$)|((?<![\\`])(`+)(?!`)[\s\S]*?(?<!`)\4(?!`))/gm;
const outside = (s: string, f: (s: string) => string) => { let out = '', at = 0; for (const m of s.matchAll(CODE)) { out += f(s.slice(at, m.index)) + m[0]; at = m.index + m[0].length; } return out + f(s.slice(at)); };
const escape = (s: string) => s.replace(/[!-/:-@[-`{-~]/g, '\\$&'), plain = (s: string) => s.replace(/\\([!-/:-@[-`{-~])/g, '$1');
// Escaped signs, links between notes, maths, footnotes, reference links and HTML that the editor would drop.
const OWN = /\\[$<#=[\]]|!?\[\[[^[\]\n]*\]\]|\$\$[^\n]+?\$\$|\$(?![\s$])(?:\\.|[^$\n\\])+?(?<!\s)\$(?!\d)|\[\^[^\]\n]+\]|(?<!!)\[[^[\]\n]+\]\[[^[\]\n]*\]|<!--[^\n]*?-->|<\/?(?!(?:u|sub|sup|br)\b)[a-z][^<>\n]*>/gi;

function opaque(raw: string) { const f = '`'.repeat(Math.max(3, ...[...raw.matchAll(/`+/g)].map(m => m[0].length + 1))); return `${f}inkmap\n${raw}\n${f}`; }

/** Undo what the editor does to InkMap's own signs in a block it wrote. */
export function restore(raw: string, kept: Set<string>): string {
  const own = [...kept].sort((a, b) => b.length - a.length).map(k => [...k].map(c => (/[!-/:-@[-`{-~]/.test(c) ? '\\\\?\\' + c : c)).join(''));
  const known = own.length ? new RegExp(own.join('|'), 'g') : null, back = new Map([...kept].map(k => [plain(k), k]));
  return outside(raw, s => {
    s = s.replace(/^((?:[ \t]|>)*)\*(?: {3}|$)/gm, '$1- ').replace(/^((?:[ \t]|>)*\d+\.) {2}(?=\S)/gm, '$1 ').replace(/ {2}\n/g, '\n');
    if (known) s = s.replace(known, m => back.get(plain(m)) ?? back.get(plain(plain(m))) ?? m);
    // Signs that mean nothing where they stand need no backslash.
    s = s.replace(/(?<=[\p{L}\p{N}])\\_(?=[\p{L}\p{N}])/gu, '_').replace(/(?<=\S )\\\*(?= )/g, '*');
    return s.replace(/(!?)\\\[\\\[((?:\\.|[^\\\n])+?)\\\]\\\]/g, (_, e, t) => `${e}[[${plain(t)}]]`)
      .replace(/(?<![\\$])(\$\$?)(?![\s$])((?:\\.|[^$\n\\])+?)(?<!\s)\1(?![\d$])/g, (m, d, t) => (kept.has(m) ? m : d + t.replace(/\\([\\*_[\]`<])/g, '$1') + d))
      .replace(/\\\[(\^[^\]\n\\]+)\\\]/g, '[$1]').replace(/^((?:>[ \t]?)+)\\\[(!\w+)\\\]/gm, '$1[$2]')
      .replace(/(?<=^|\s)#[\p{L}\p{N}_/\\-]*\p{L}[\p{L}\p{N}_/\\-]*/gu, plain).replace(/\\==/g, m => (kept.has('\\=') ? m : '=='));
  });
}
const same = (s: string) => plainHtml(s).replace(/<\/?p>| align="\w+"|\s+/g, '');
const OPAQUE = new Set(['html', 'mathBlock', 'def']);

/** Get a page ready for the editor. `trip` gives back what the editor makes of a piece of Markdown. */
export function load(md: string, trip: (md: string) => string): Loaded {
  const src = md.replace(/\r\n?/g, '\n'), front = FRONT.exec(src)?.[0] ?? '', { lead, blocks } = split(src.slice(front.length)), kept = new Set<string>(), out: string[] = [];
  const refs = blocks.filter(b => b.type === 'def').map(b => /^ {0,3}\[([^\]]+)\]/.exec(b.raw)?.[1]).filter(r => r !== undefined);
  const all = blocks.map((b, i): Kept => {
    const code = b.type === 'code' && /^\s*(?:`{3,}|~{3,})([^\n]*)/.exec(b.raw)?.[1].trim();
    // Two lists in a row would become one.
    let shut = OPAQUE.has(b.type) || /^\[\^[^\]]+\]:/.test(b.raw) || (!!code && (!/^[\w+#.-]+$/.test(code) || code === 'inkmap')) || (b.type === 'list' && blocks[i - 1]?.type === 'list'), text = '', norm = '';
    if (!shut) {
      const mine = new Set<string>(), keep = (s: string) => { mine.add(s); return escape(s); };
      text = b.type === 'code' ? b.raw : outside(b.raw, s => { s = s.replace(OWN, keep); for (const r of refs) s = s.replaceAll(new RegExp(`(?<![\\\\\\]])\\[${escape(r).replace(/\\(?=[<>"'@,;:&%~\`#=!])/g, '')}\\](?![[(:])`, 'g'), keep); return s; });
      norm = trip(text);
      // Whatever does not survive the way there and back is shown as it is written.
      if (same(split(norm).blocks.map(x => finish(x, mine)).join('\n\n')) === same(b.raw)) for (const m of mine) kept.add(m); else shut = true;
    }
    if (shut) { text = opaque(b.raw); norm = trip(text); }
    out.push(text);
    return { ...b, norm: split(norm).blocks.map(x => x.raw) };
  });
  return { src: md, front, lead, blocks: all, kept, text: out.join('\n\n') };
}
/** Markdown for one block the editor wrote. */
function finish(b: Block, kept: Set<string>): string {
  if (b.type !== 'code') return restore(b.raw, kept);
  const m = /^(`{3,}|~{3,})inkmap\n([\s\S]*?)\n?\1$/.exec(b.raw);
  return m ? m[2] : b.raw;
}
/** Pairs of equal entries, in order, as many as possible. */
function pairs(a: string[], b: string[]): Map<number, number> {
  const out = new Map<number, number>(); let s = 0, x = a.length, y = b.length;
  while (s < x && s < y && a[s] === b[s]) { out.set(s, s); s++; }
  while (x > s && y > s && a[x - 1] === b[y - 1]) out.set(--x, --y);
  const w = y - s + 1;
  if ((x - s) * w > 4e6) return out;
  const t = new Uint32Array((x - s + 1) * w);
  for (let i = x - 1; i >= s; i--) for (let j = y - 1; j >= s; j--) t[(i - s) * w + j - s] = a[i] === b[j] ? t[(i - s + 1) * w + j - s + 1] + 1 : Math.max(t[(i - s + 1) * w + j - s], t[(i - s) * w + j - s + 1]);
  for (let i = s, j = s; i < x && j < y;) if (a[i] === b[j]) out.set(i++, j++); else if (t[(i - s + 1) * w + j - s] >= t[(i - s) * w + j - s + 1]) i++; else j++;
  return out;
}
/** The page after an edit: `data` is all the text the editor now holds. */
export function merge(l: Loaded, data: string): string {
  const now = split(data).blocks, match = pairs(l.blocks.flatMap(b => b.norm), now.map(b => b.raw)), at = new Map<number, number>(), gone: Kept[] = [];
  let k = 0;
  l.blocks.forEach((b, i) => { const first = match.get(k); if (b.norm.length && first !== undefined && b.norm.every((_, n) => match.get(k + n) === first + n)) at.set(first, i); else gone.push(b); k += b.norm.length; });
  if (!gone.length && at.size === l.blocks.length && now.length === k) return l.src;
  let out = '', prev = -2;
  for (let j = 0; j < now.length;) {
    const i = at.get(j), join = !out ? l.lead : prev >= 0 && ((i !== undefined && i === prev + 1) || /\n[ \t]*\n/.test(l.blocks[prev].gap)) ? l.blocks[prev].gap : '\n\n';
    if (i !== undefined) { out += join + l.blocks[i].raw; prev = i; j += l.blocks[i].norm.length; continue; }
    let text = finish(now[j], l.kept);
    if (now[j].type === 'table') {
      // The editor does not keep how columns are aligned.
      const t = tablesIn(text).tables[0], was = t && gone.findIndex(g => g.type === 'table' && tablesIn(g.raw).tables[0]?.align.length === t.align.length);
      if (t) text = formatTable(was! >= 0 ? { ...t, align: tablesIn(gone.splice(was!, 1)[0].raw).tables[0].align } : t);
    }
    if (text.trim()) { out += join + text; prev = -2; }
    j++;
  }
  const end = l.blocks.at(-1)?.gap;
  return l.front + out + (out ? end || '\n' : '');
}

import DOMPurify from 'dompurify';
import { Marked, type Token, type Tokens } from 'marked';
import temml from 'temml';
import { FRONT, isImage, pageText } from './links.ts';

const esc = (s: string) => s.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const md = new Marked({ gfm: true, breaks: true });
const math = (tex: string, displayMode: boolean) => temml.renderToString(tex, { displayMode, throwOnError: false });
md.use({
  extensions: [{
    name: 'mathBlock', level: 'block',
    start: (s: string) => { const i = s.indexOf('$$'); return i < 0 ? undefined : i; },
    tokenizer(s: string) { const m = /^\$\$([\s\S]+?)\$\$[^\S\n]*(?:\n|$)/.exec(s); return m ? { type: 'mathBlock', raw: m[0], tex: m[1].trim() } : undefined; },
    renderer: (t: Tokens.Generic) => `<p>${math(t.tex, true)}</p>`,
  }, {
    name: 'math', level: 'inline',
    start: (s: string) => { const i = s.indexOf('$'); return i < 0 ? undefined : i; },
    // "$5 and $6" is money: no space inside the signs and no digit after them.
    tokenizer(s: string) { const m = /^\$(?![\s$])((?:\\.|[^$\n\\])+?)(?<!\s)\$(?!\d)/.exec(s); return m ? { type: 'math', raw: m[0], tex: m[1] } : undefined; },
    renderer: (t: Tokens.Generic) => math(t.tex, false),
  }, {
    name: 'wiki', level: 'inline',
    start: (s: string) => { const i = s.search(/!?\[\[/); return i < 0 ? undefined : i; },
    tokenizer(s: string) {
      const m = /^(!?)\[\[([^[\]|#\n]+)(#[^[\]|\n]*)?(?:\|([^[\]\n]*))?\]\]/.exec(s);
      return m ? { type: 'wiki', raw: m[0], embed: !!m[1], target: m[2].trim(), text: m[4] || m[2].trim() + (m[3] ?? '') } : undefined;
    },
    renderer: (t: Tokens.Generic) => t.embed && isImage(t.target) ? `<img src="${esc(t.target)}" alt="">`
      : t.embed ? `<span class="embed" data-embed="${esc(t.target)}"></span>` : `<a href="#" class="wiki" data-note="${esc(t.target)}">${esc(t.text)}</a>`,
  }, {
    name: 'tag', level: 'inline',
    start: (s: string) => { const m = /(^|\s)#[\p{L}\p{N}_]/u.exec(s); return m ? m.index + m[1].length : undefined; },
    tokenizer(this: { lexer: { state: unknown } }, s: string, before: Token[]) {
      const m = /^#[\p{L}\p{N}_/-]*\p{L}[\p{L}\p{N}_/-]*/u.exec(s), prev = before.at(-1)?.raw;
      return m && (!prev || /\s$/.test(prev)) ? { type: 'tag', raw: m[0] } : undefined;
    },
    renderer: (t: Tokens.Generic) => `<a href="#" class="tag" data-tag="${esc(t.raw.slice(1).toLowerCase())}">${esc(t.raw)}</a>`,
  }],
});

export interface Table { head: string[]; rows: string[][]; align: (string | null)[] }
/** Tables that are not inside a list or quote, with their place in `src` (line ends made uniform). */
export function tablesIn(raw: string): { src: string; tables: (Table & { at: number; end: number })[] } {
  const src = raw.replace(/\r\n?/g, '\n'), tables: (Table & { at: number; end: number })[] = [];
  let at = FRONT.exec(src)?.[0].length ?? 0;
  for (const t of md.lexer(src.slice(at))) {
    // If the parser changed the text, places can no longer be trusted.
    if (!src.startsWith(t.raw, at)) return { src, tables: [] };
    if (t.type === 'table') { const x = t as Tokens.Table; tables.push({ at, end: at + t.raw.trimEnd().length, head: x.header.map(c => c.text), rows: x.rows.map(r => r.map(c => c.text)), align: x.align }); }
    at += t.raw.length;
  }
  return { src, tables };
}
export function formatTable(t: Table): string {
  const cell = (s: string) => s.trim().replace(/\n/g, '<br>').replace(/\\?\|/g, '\\|'), rows = [t.head, ...t.rows].map(r => t.align.map((_, i) => cell(r[i] ?? '')));
  const wide = t.align.map((_, i) => Math.min(40, Math.max(3, ...rows.map(r => [...r[i]].length))));
  const line = (r: string[]) => `| ${r.map((s, i) => s + ' '.repeat(Math.max(0, wide[i] - [...s].length))).join(' | ')} |`;
  const rule = t.align.map((a, i) => (a === 'left' || a === 'center' ? ':' : '-') + '-'.repeat(wide[i] - 2) + (a === 'right' || a === 'center' ? ':' : '-'));
  return [line(rows[0]), line(rule), ...rows.slice(1).map(line)].join('\n');
}

export interface RenderHooks {
  exists(target: string): boolean;
  open(target: string): void;
  tag(tag: string): void;
  embed(target: string): Promise<HTMLElement | null>;
  /** Called with the position of the clicked checkbox among all checkboxes. */
  check?(n: number): void;
  resized?(): void;
  /** Called with the position of a table among the note's tables. */
  table?(n: number): void;
  /** A picture for a code block with this name, or null to show the code. */
  block?(lang: string, code: string): Promise<HTMLElement> | null;
  /** Text nobody has looked at yet, such as a model's answer: nothing in it may load anything. */
  closed?: boolean;
}

export function renderMarkdown(src: string, k: RenderHooks): HTMLElement {
  const el = document.createElement('div');
  el.className = 'md';
  el.innerHTML = DOMPurify.sanitize(md.parse(pageText(src)) as string, { FORBID_TAGS: ['style', 'form', 'iframe', ...(k.closed ? ['img', 'picture', 'source', 'video', 'audio', 'svg'] : [])], FORBID_ATTR: ['style', 'id', ...(k.closed ? ['src', 'srcset', 'background', 'poster'] : [])] });
  for (const a of el.querySelectorAll('a')) {
    const { note, tag } = a.dataset;
    if (note) { a.classList.toggle('missing', !k.exists(note)); a.onclick = e => { e.preventDefault(); k.open(note); }; }
    else if (tag) a.onclick = e => { e.preventDefault(); k.tag(tag); };
    else { a.target = '_blank'; a.rel = 'noopener noreferrer'; }
  }
  for (const im of el.querySelectorAll('img')) {
    const s = im.getAttribute('src') ?? '';
    if (s && !/^(https?:|data:|\/)/i.test(s)) im.src = '/vault/' + s;
    im.addEventListener('load', () => k.resized?.());
  }
  for (const e of el.querySelectorAll<HTMLElement>('[data-embed]')) {
    const to = e.dataset.embed!;
    void k.embed(to).then(x => { e.replaceChildren(x ?? `Missing note: ${to}`); k.resized?.(); });
    e.onclick = () => k.open(to);
  }
  for (const c of k.block ? el.querySelectorAll<HTMLElement>('pre > code[class*=language-]') : []) {
    const lang = /language-(\S+)/.exec(c.className)![1], pre = c.parentElement!;
    k.block!(lang, c.textContent ?? '')?.then(x => { x.addEventListener('load', () => k.resized?.()); pre.replaceWith(x); }, e => { const p = document.createElement('p'); p.className = 'error'; p.textContent = String(e.message); pre.after(p); });
  }
  el.querySelectorAll<HTMLInputElement>('input[type=checkbox]').forEach((c, n) => {
    c.closest('li')?.classList.add('task');
    if (k.check) { c.disabled = false; c.onclick = e => { e.preventDefault(); k.check!(n); }; }
  });
  if (k.table) {
    const shown = [...el.querySelectorAll<HTMLElement>(':scope > table')];
    // HTML tables cannot be edited as a grid; if there are any, the counts differ.
    const known = shown.length === tablesIn(src).tables.length;
    shown.forEach((t, n) => {
      const box = document.createElement('div'); box.className = 'table'; t.replaceWith(box); box.append(t);
      if (!known) return;
      const b = document.createElement('button'); b.type = 'button'; b.className = 'txt'; b.textContent = 'Edit table'; b.onclick = () => k.table!(n);
      box.append(b);
    });
  }
  return el;
}

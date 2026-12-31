import DOMPurify from 'dompurify';
import { Marked, type Token, type Tokens } from 'marked';
import temml from 'temml';
import { icon } from './dom.ts';
import { FRONT, isImage, pageText } from './links.ts';

const esc = (s: string) => s.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const md = new Marked({ gfm: true, breaks: true });
const math = (tex: string, displayMode: boolean) => temml.renderToString(tex, { displayMode, throwOnError: false });
md.use({
  extensions: [{
    name: 'highlight', level: 'inline',
    start: (s: string) => { const i = s.indexOf('=='); return i < 0 ? undefined : i; },
    tokenizer(this: { lexer: { inlineTokens(s: string): Token[] } }, s: string) { const m = /^==(?![\s=])([^\n]+?)(?<![\s=])==(?!=)/.exec(s); return m ? { type: 'highlight', raw: m[0], tokens: this.lexer.inlineTokens(m[1]) } : undefined; },
    renderer(this: { parser: { parseInline(t: Token[]): string } }, t: Tokens.Generic) { return `<mark>${this.parser.parseInline(t.tokens ?? [])}</mark>`; },
  }, {
    name: 'mathBlock', level: 'block',
    start: (s: string) => { const i = s.indexOf('$$'); return i < 0 ? undefined : i; },
    tokenizer(s: string) { const m = /^\$\$([\s\S]+?)\$\$[^\S\n]*(?:\n|$)/.exec(s); return m ? { type: 'mathBlock', raw: m[0], tex: m[1].trim() } : undefined; },
    renderer: (t: Tokens.Generic) => `<p>${math(t.tex, true)}</p>`,
  }, {
    name: 'footnote', level: 'block',
    start: (s: string) => { const m = /(?:^|\n)\[\^[^\]\s]+\]:/.exec(s); return m ? m.index + (m[0][0] === '\n' ? 1 : 0) : undefined; },
    tokenizer(this: { lexer: { blockTokens(s: string, t: Token[]): Token[] } }, s: string) { const m = /^\[\^([^\]\s]+)\]:[^\S\n]*([^\n]*(?:\n(?:[^\S\n]*\n)*(?:\t| {2,})[^\n]*\S[^\n]*)*)(?:\n|$)/.exec(s); return m ? { type: 'footnote', raw: m[0], id: m[1], tokens: this.lexer.blockTokens(m[2].replace(/^(?:\t| {2,4})/gm, ''), []) } : undefined; },
    renderer(this: { parser: { parse(t: Token[]): string } }, t: Tokens.Generic) { return `<div class="fn-def" data-fn="${esc(t.id)}">${this.parser.parse(t.tokens ?? [])}</div>`; },
  }, {
    name: 'footref', level: 'inline',
    start: (s: string) => { const i = s.indexOf('[^'); return i < 0 ? undefined : i; },
    tokenizer(s: string) { const m = /^\[\^([^\]\s]+)\]/.exec(s); return m ? { type: 'footref', raw: m[0], id: m[1] } : undefined; },
    renderer: (t: Tokens.Generic) => `<sup class="fn" data-fn="${esc(t.id)}">${esc(t.raw)}</sup>`,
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
      const m = /^(!?)\[\[([^[\]|#\n]*)(#[^[\]|\n]*)?(?:\|([^[\]\n]*))?\]\]/.exec(s);
      return m && (m[2].trim() || (m[3] && (!m[1] || m[3].startsWith('#^')))) ? { type: 'wiki', raw: m[0], embed: !!m[1], target: m[2].trim(), head: m[3]?.slice(1).trim() ?? '', text: m[4] || (m[2].trim() ? m[2].trim() + (m[3]?.startsWith('#^') ? '' : m[3] ?? '') : m[3].slice(1)) } : undefined;
    },
    renderer: (t: Tokens.Generic) => t.embed && isImage(t.target) ? `<img src="${esc(t.target)}" alt="">`
      : t.embed ? `<span class="embed" data-embed="${esc(t.target)}" data-head="${esc(t.head)}"></span>` : `<a href="#" class="wiki" data-note="${esc(t.target)}" data-head="${esc(t.head)}">${esc(t.text)}</a>`,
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

/** The parts of a page as InkMap reads them. */
export const lex = (src: string): Token[] => md.lexer(src);
/** HTML of a page, only for comparing two texts; it is not cleaned. */
export const plainHtml = (src: string): string => md.parse(src) as string;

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
  /** With an empty target the heading is on the same page. */
  open(target: string, heading?: string): void;
  tag(tag: string): void;
  /** `head` is what follows `#`, such as `^id` for a frame on the canvas. */
  embed(target: string, head: string): Promise<HTMLElement | null>;
  /** Called with the position of the clicked checkbox among all checkboxes. */
  check?(n: number): void;
  resized?(): void;
  /** Called with the position of a table among the note's tables. */
  table?(n: number): void;
  /** A picture for a code block with this name, or null to show the code. */
  block?(lang: string, code: string): Promise<HTMLElement> | null;
  /** A table, board or calendar over notes; `n` counts such blocks. */
  base?(code: string, n: number): HTMLElement;
  /** A drawing kept as text in a code block, such as a mind map; `n` counts the blocks with this name. */
  drawing?(lang: string, code: string, n: number): HTMLElement;
  /** Let headings fold what is under them; remembers by heading text. */
  folded?: Set<string>;
  /** Text nobody has looked at yet, such as a model's answer: nothing in it may load anything. */
  closed?: boolean;
}

/** Names of code blocks that hold a drawing with an editor of its own. */
export const DRAWINGS = ['mindmap', 'statemachine'] as const;
const COLOURS: Record<string, string> = { note: 'blue', info: 'blue', todo: 'blue', abstract: 'blue', summary: 'blue', tldr: 'blue', tip: 'green', hint: 'green', important: 'violet', success: 'green', check: 'green', done: 'green', question: 'orange', help: 'orange', faq: 'orange', warning: 'orange', caution: 'orange', attention: 'orange', danger: 'red', error: 'red', bug: 'red', failure: 'red', fail: 'red', missing: 'red', example: 'violet', quote: 'ink', cite: 'ink' };
const SIGNS: Record<string, string> = { blue: 'note', green: 'star', orange: 'warn', red: 'warn', violet: 'list', ink: 'text' };
/** `> [!note] Title` becomes a coloured box; with - or + after the bracket it folds. */
function callouts(el: HTMLElement) {
  for (const q of [...el.querySelectorAll('blockquote')].reverse()) {
    const p = q.firstElementChild, first = p?.firstChild, m = p?.tagName === 'P' && first?.nodeType === 3 ? /^\[!([\p{L}\p{N}_-]+)\]([+-]?)[^\S\n]*/u.exec(first.textContent!) : null;
    if (!p || !first || !m) continue;
    const kind = m[1].toLowerCase(), colour = COLOURS[kind] ?? 'blue', box = document.createElement(m[2] ? 'details' : 'div'), title = document.createElement(m[2] ? 'summary' : 'div');
    if (m[2] === '+') box.setAttribute('open', '');
    first.textContent = first.textContent!.slice(m[0].length);
    title.append(icon(SIGNS[colour])); const text = document.createElement('span');
    while (p.firstChild && p.firstChild.nodeName !== 'BR') text.append(p.firstChild);
    p.firstChild?.remove(); if (!p.textContent!.trim() && !p.children.length) p.remove();
    if (!text.textContent!.trim() && !text.children.length) text.textContent = kind[0].toUpperCase() + kind.slice(1);
    title.className = 'callout-title'; title.append(text); box.className = 'callout'; box.dataset.kind = kind; box.style.setProperty('--tint', `var(--c-${colour})`);
    box.append(title, ...q.childNodes); q.replaceWith(box);
  }
}
/** Number the footnotes in the order they are mentioned and collect them at the end. */
function footnotes(el: HTMLElement) {
  const defs = new Map<string, HTMLElement>(); for (const d of el.querySelectorAll<HTMLElement>('.fn-def')) { d.remove(); if (!defs.has(d.dataset.fn!)) defs.set(d.dataset.fn!, d); }
  if (!defs.size) return;
  const list = document.createElement('ol'), at = new Map<string, HTMLElement>(); list.className = 'footnotes';
  const jump = (to: HTMLElement) => (e: Event) => { e.preventDefault(); to.scrollIntoView({ block: 'center' }); to.classList.add('flash'); setTimeout(() => to.classList.remove('flash'), 1800); };
  const item = (id: string, from?: HTMLElement) => { const li = document.createElement('li'); li.append(...defs.get(id)!.childNodes); at.set(id, li); list.append(li); if (from) { const b = document.createElement('a'); b.href = '#'; b.textContent = '↩'; b.className = 'fn-back'; b.setAttribute('aria-label', 'Back to the text'); b.onclick = jump(from); (li.lastElementChild ?? li).append(' ', b); } return li; };
  // Footnotes may mention others, so look again after each one is added.
  const link = (root: HTMLElement) => { for (const s of root.querySelectorAll<HTMLElement>('sup.fn')) { const id = s.dataset.fn!; if (!defs.has(id)) continue; const li = at.get(id) ?? item(id, s), a = document.createElement('a'); a.href = '#'; a.textContent = String([...list.children].indexOf(li) + 1); a.title = (li.textContent ?? '').replace(/\s*↩$/, '').trim(); a.onclick = jump(li); s.replaceChildren(a); } };
  link(el); for (let i = 0; i < list.children.length; i++) link(list.children[i] as HTMLElement);
  for (const id of defs.keys()) if (!at.has(id)) item(id);
  el.append(list);
}
/** A paragraph that holds only `[toc]` becomes the list of the headings of the page; a click goes to the heading. */
function contents(el: HTMLElement) {
  const marks = [...el.querySelectorAll(':scope > p')].filter(p => /^\[toc\]$/i.test(p.textContent!.trim()) && !p.children.length);
  if (!marks.length) return;
  const heads = [...el.querySelectorAll<HTMLElement>(':scope > :is(h1,h2,h3,h4)')], top = Math.min(...heads.map(x => Number(x.tagName[1])));
  for (const m of marks) {
    const nav = document.createElement('nav'); nav.className = 'toc'; nav.setAttribute('aria-label', 'Contents');
    for (const x of heads) {
      const b = document.createElement('button'); b.type = 'button'; b.textContent = x.textContent; b.style.paddingLeft = `${(Number(x.tagName[1]) - top) * 16 + 8}px`;
      b.onclick = () => x.scrollIntoView({ behavior: 'smooth', block: 'start' }); nav.append(b);
    }
    if (!heads.length) { nav.textContent = 'This page has no headings yet.'; nav.classList.add('muted'); }
    m.replaceWith(nav);
  }
}
/** Hide the ids of paragraphs, such as ^a1b2, and keep them for links. */
function blockIds(el: HTMLElement) {
  for (const x of el.querySelectorAll<HTMLElement>('p,li,h1,h2,h3,h4,h5,h6')) for (const t of x.childNodes) {
    if (t.nodeType !== 3 || (t.nextSibling && !/^(UL|OL|P)$/.test(t.nextSibling.nodeName))) continue;
    const m = /(?:^|\s)\^([\p{L}\p{N}-]+)\s*$/u.exec(t.textContent!); if (m) { t.textContent = t.textContent!.slice(0, m.index); x.dataset.block = m[1]; }
  }
}

export function renderMarkdown(src: string, k: RenderHooks): HTMLElement {
  const el = document.createElement('div');
  el.className = 'md';
  el.innerHTML = DOMPurify.sanitize(md.parse(pageText(src)) as string, { FORBID_TAGS: ['style', 'form', 'iframe', ...(k.closed ? ['img', 'picture', 'source', 'video', 'audio', 'svg'] : [])], FORBID_ATTR: ['style', 'id', ...(k.closed ? ['src', 'srcset', 'background', 'poster'] : [])] });
  callouts(el); blockIds(el); contents(el);
  for (const a of el.querySelectorAll('a')) {
    const { note, tag } = a.dataset;
    if (note !== undefined) { a.classList.toggle('missing', !!note && !k.exists(note)); a.onclick = e => { e.preventDefault(); k.open(note, a.dataset.head); }; }
    else if (tag) a.onclick = e => { e.preventDefault(); k.tag(tag); };
    else if (/^assets\//.test(a.getAttribute('href') ?? '')) { a.download = a.textContent ?? ''; a.href = '/vault/' + a.getAttribute('href'); a.classList.add('attached'); }
    else { a.target = '_blank'; a.rel = 'noopener noreferrer'; }
  }
  for (const im of el.querySelectorAll('img')) {
    const s = im.getAttribute('src') ?? '';
    if (s && !/^(https?:|data:|\/)/i.test(s)) im.src = '/vault/' + s;
    im.addEventListener('load', () => k.resized?.());
  }
  for (const e of el.querySelectorAll<HTMLElement>('[data-embed]')) {
    const to = e.dataset.embed!, head = e.dataset.head ?? '';
    void k.embed(to, head).then(x => { e.replaceChildren(x ?? (head.startsWith('^') ? 'This frame is no longer on the canvas.' : `Missing note: ${to}`)); k.resized?.(); });
    e.onclick = () => k.open(to, head || undefined);
  }
  footnotes(el);
  if (k.base) [...el.querySelectorAll<HTMLElement>('pre > code.language-base')].forEach((c, n) => c.parentElement!.replaceWith(k.base!((c.textContent ?? '').replace(/\n$/, ''), n)));
  if (k.drawing) for (const lang of DRAWINGS) [...el.querySelectorAll<HTMLElement>(`pre > code.language-${lang}`)].forEach((c, n) => c.parentElement!.replaceWith(k.drawing!(lang, (c.textContent ?? '').replace(/\n$/, ''), n)));
  for (const c of k.block ? el.querySelectorAll<HTMLElement>('pre > code[class*=language-]') : []) {
    const lang = /language-(\S+)/.exec(c.className)![1], pre = c.parentElement!;
    k.block!(lang, c.textContent ?? '')?.then(x => { x.addEventListener('load', () => k.resized?.()); pre.replaceWith(x); }, e => { const p = document.createElement('p'); p.className = 'error'; p.textContent = String(e.message); pre.after(p); });
  }
  el.querySelectorAll<HTMLInputElement>('input[type=checkbox]').forEach((c, n) => {
    c.closest('li')?.classList.add('task');
    if (k.check) { c.disabled = false; c.onclick = e => { e.preventDefault(); k.check!(n); }; }
  });
  if (k.folded) {
    const heads = [...el.children].filter(x => /^H[1-6]$/.test(x.tagName)) as HTMLElement[], hide = () => {
      // Hidden while any heading above that covers the block is folded.
      const shut: number[] = [];
      for (const x of el.children as Iterable<HTMLElement>) {
        const level = /^H([1-6])$/.exec(x.tagName)?.[1];
        if (level) { while (shut.length && shut.at(-1)! >= Number(level)) shut.pop(); }
        x.hidden = shut.length > 0;
        if (level && k.folded!.has(key(x))) shut.push(Number(level));
      }
    };
    const key = (x: HTMLElement) => x.dataset.head!;
    for (const x of heads) {
      x.dataset.head = (x.textContent ?? '').trim();
      const b = document.createElement('button'); b.type = 'button'; b.className = 'fold'; b.title = 'Fold or unfold'; b.setAttribute('aria-label', `Fold “${x.dataset.head}”`); b.setAttribute('aria-expanded', String(!k.folded.has(key(x))));
      b.onclick = () => { if (!k.folded!.delete(key(x))) k.folded!.add(key(x)); b.setAttribute('aria-expanded', String(!k.folded!.has(key(x)))); hide(); };
      x.prepend(b);
    }
    hide();
  }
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

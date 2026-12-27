import DOMPurify from 'dompurify';
import { Marked, type Token, type Tokens } from 'marked';
import temml from 'temml';
import { isImage } from './links.ts';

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

export interface RenderHooks {
  exists(target: string): boolean;
  open(target: string): void;
  tag(tag: string): void;
  embed(target: string): Promise<HTMLElement | null>;
  /** Called with the position of the clicked checkbox among all checkboxes. */
  check?(n: number): void;
  resized?(): void;
}

export function renderMarkdown(src: string, k: RenderHooks): HTMLElement {
  const el = document.createElement('div');
  el.className = 'md';
  el.innerHTML = DOMPurify.sanitize(md.parse(src.replace(/^---\n[\s\S]*?\n---\n/, '')) as string, { FORBID_TAGS: ['style', 'form', 'iframe'], FORBID_ATTR: ['style', 'id'] });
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
  el.querySelectorAll<HTMLInputElement>('input[type=checkbox]').forEach((c, n) => {
    c.closest('li')?.classList.add('task');
    if (k.check) { c.disabled = false; c.onclick = e => { e.preventDefault(); k.check!(n); }; }
  });
  return el;
}

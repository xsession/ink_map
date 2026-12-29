/** A book in Typst: its files on the left, the one being written in the middle, the compiled pages on the right. */
import { indentWithTab } from '@codemirror/commands';
import { HighlightStyle, StreamLanguage, syntaxHighlighting } from '@codemirror/language';
import { EditorState } from '@codemirror/state';
import { EditorView, keymap } from '@codemirror/view';
import { tags as t } from '@lezer/highlight';
import { basicSetup } from 'codemirror';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { api, ApiError } from './api.ts';
import { ask, h, icon, menu, toast } from './dom.ts';
import { pdfjs } from './pdf.ts';
import { browse, confirmBox } from './settings.ts';
import { tree, typstMode, type Branch } from './typst.ts';
import type { BookProblem, BookResult, BookState } from './types.ts';

export interface BookHooks { fail(e: unknown): void; save(file: Blob, name: string): void }
interface Open { path: string; mtime: number; dirty: boolean; stuck: boolean }
type Show = 'write' | 'both' | 'read';

const look = HighlightStyle.define([
  { tag: t.heading, fontWeight: '650', color: 'var(--text)' }, { tag: t.comment, color: 'var(--faint)', fontStyle: 'italic' }, { tag: t.string, color: 'var(--c-green)' }, { tag: t.keyword, color: 'var(--c-violet)' },
  { tag: t.variableName, color: 'var(--link)' }, { tag: t.atom, color: 'var(--c-orange)' }, { tag: t.monospace, color: 'var(--muted)' }, { tag: [t.labelName, t.link], color: 'var(--c-pink)' },
  { tag: t.strong, fontWeight: '700' }, { tag: t.emphasis, fontStyle: 'italic' }, { tag: t.escape, color: 'var(--faint)' },
]);
/** The pages of a PDF one under the other, each drawn when it comes into view. */
class Pages {
  el = h('div', { cls: 'book-pages', tabindex: '0', 'aria-label': 'Compiled pages' });
  outline: { title: string; level: number; page: number }[] = [];
  private doc: PDFDocumentProxy | null = null;
  private seen: IntersectionObserver | null = null;
  private run = 0;
  async show(url: string): Promise<void> {
    const id = ++this.run, lib = await pdfjs();
    const doc = await lib.getDocument({ url, cMapUrl: '/pdfjs/cmaps/', cMapPacked: true, standardFontDataUrl: '/pdfjs/standard_fonts/', wasmUrl: '/pdfjs/wasm/', iccUrl: '/pdfjs/iccs/' }).promise;
    if (id !== this.run) { void doc.loadingTask.destroy(); return; }
    const old = this.doc, top = this.el.scrollTop, first = (await doc.getPage(1)).getViewport({ scale: 1 });
    this.seen?.disconnect();
    const slots = Array.from({ length: doc.numPages }, (_, n) => { const s = h('div', { cls: 'book-page', 'data-n': String(n + 1), 'aria-label': `Page ${n + 1}` }); s.style.aspectRatio = `${first.width} / ${first.height}`; return s; });
    this.seen = new IntersectionObserver(found => { for (const f of found) if (f.isIntersecting) { this.seen?.unobserve(f.target); void this.draw(doc, f.target as HTMLElement, id); } }, { root: this.el, rootMargin: '600px 0px' });
    this.el.replaceChildren(...slots); this.el.scrollTop = top;
    for (const s of slots) this.seen.observe(s);
    this.doc = doc; if (old) void old.loadingTask.destroy();
    this.outline = [];
    const walk = async (items: Awaited<ReturnType<PDFDocumentProxy['getOutline']>>, level: number) => {
      for (const i of items ?? []) {
        try { const dest = typeof i.dest === 'string' ? await doc.getDestination(i.dest) : i.dest; if (dest?.[0]) this.outline.push({ title: i.title, level, page: (await doc.getPageIndex(dest[0])) + 1 }); } catch { /* a heading without a place */ }
        if (level < 3) await walk(i.items, level + 1);
      }
    };
    await walk(await doc.getOutline().catch(() => []), 1);
  }
  private async draw(doc: PDFDocumentProxy, slot: HTMLElement, id: number) {
    try {
      const page = await doc.getPage(Number(slot.dataset.n)), base = page.getViewport({ scale: 1 }), width = Math.min(2200, Math.max(400, slot.clientWidth * (devicePixelRatio || 1))), viewport = page.getViewport({ scale: width / base.width });
      const canvas = h('canvas', { width: Math.round(viewport.width), height: Math.round(viewport.height) });
      slot.style.aspectRatio = `${base.width} / ${base.height}`;
      await page.render({ canvas, viewport }).promise;
      if (id === this.run) slot.replaceChildren(canvas);
      page.cleanup();
    } catch { /* the book was compiled again meanwhile */ }
  }
  go(page: number) { this.el.querySelector(`[data-n="${page}"]`)?.scrollIntoView({ block: 'start' }); }
  clear() { this.run++; this.seen?.disconnect(); this.el.replaceChildren(); this.outline = []; if (this.doc) void this.doc.loadingTask.destroy(); this.doc = null; }
}

export class BookView {
  el = h('section', { cls: 'book', 'aria-label': 'Book' });
  private k: BookHooks;
  private state: BookState | null = null;
  private open: Open | null = null;
  private view: EditorView;
  private pages = new Pages();
  private result: BookResult | null = null;
  private status = h('span', { cls: 'muted book-status', role: 'status' });
  private made = h('span', { cls: 'muted book-made', role: 'status' });
  private problems = h('div', { cls: 'book-problems' });
  private side = h('aside', { cls: 'book-side' });
  private timer = 0; private run = 0; private loading = false;
  private compiling = false; private again = false;
  private show: Show = (localStorage.getItem('inkmap.book.show') as Show) || 'both';
  private auto = localStorage.getItem('inkmap.book.auto') !== '0';
  private tab: 'files' | 'contents' = 'files';
  private shut = new Set<string>(JSON.parse(localStorage.getItem('inkmap.book.shut') ?? '[]') as string[]);
  constructor(k: BookHooks) {
    this.k = k;
    this.view = new EditorView({ state: this.fresh('') });
    this.el.addEventListener('keydown', e => {
      if (!(e.ctrlKey || e.metaKey)) return;
      if (e.key.toLowerCase() === 's') { e.preventDefault(); void this.save().then(ok => { if (ok && !this.auto) void this.compile(); }); }
      else if (e.key === 'Enter') { e.preventDefault(); void this.save().then(() => this.compile()); }
    });
  }
  private fresh(text: string) {
    return EditorState.create({ doc: text, extensions: [basicSetup, keymap.of([indentWithTab]), EditorView.lineWrapping, StreamLanguage.define(typstMode as never), syntaxHighlighting(look),
      EditorView.updateListener.of(u => { if (u.docChanged && !this.loading) this.changed(); })] });
  }
  async load() {
    try { this.state = await api.book(); } catch (e) { this.state = null; this.el.replaceChildren(h('div', { cls: 'blog-empty' }, h('h1', {}, 'Book'), h('p', {}, e instanceof ApiError && e.status === 403 ? 'The book is written on the computer where InkMap runs. Open InkMap there.' : (e as Error).message))); return; }
    this.draw();
    if (this.state.dir && !this.open && this.state.main) await this.openFile(this.state.main);
    if (this.state.dir && this.state.able && !this.result) void this.compile();
  }
  async leave(): Promise<boolean> { clearTimeout(this.timer); return !this.open?.dirty || this.save(); }

  // ---- the whole view ------------------------------------------------------
  private draw() {
    const s = this.state; if (!s) return;
    if (!s.dir) {
      this.el.replaceChildren(h('div', { cls: 'blog-empty' }, icon('book'), h('h1', {}, 'Write a book in Typst'), h('p', {}, 'Choose the folder of the book: its .typ files, with one main file that brings the chapters together. InkMap shows the files, compiles the book as you write and shows its pages beside the text.'),
        h('button', { type: 'button', cls: 'primary', onclick: () => void this.choose() }, icon('folder'), 'Browse…')));
      return;
    }
    const seg = h('div', { cls: 'blog-show', role: 'group', 'aria-label': 'What is shown' }, ...([['write', 'Write'], ['both', 'Both'], ['read', 'Pages']] as [Show, string][]).map(([v, label]) => h('button', { type: 'button', 'aria-pressed': String(this.show === v), onclick: () => { this.show = v; localStorage.setItem('inkmap.book.show', v); this.draw(); } }, label)));
    const auto = h('input', { type: 'checkbox', checked: this.auto, onchange: () => { this.auto = auto.checked; localStorage.setItem('inkmap.book.auto', this.auto ? '1' : '0'); if (this.auto) void this.compile(); } });
    const tools = h('div', { cls: 'blog-tools book-tools' }, seg, h('b', { cls: 'book-file' }, this.open?.path ?? ''), this.status, h('span', { cls: 'grow' }), this.made,
      h('label', { cls: 'check', title: 'Compile a moment after each change is saved' }, auto, 'Compile as I write'), h('button', { type: 'button', cls: 'txt', title: 'Save and compile now (Ctrl+Enter)', disabled: !s.able, onclick: () => void this.save().then(() => this.compile()) }, icon('play'), 'Compile'));
    const panes = h('div', { cls: `blog-panes book-panes ${this.show}` }, this.show !== 'read' && h('div', { cls: 'book-write' }, this.view.dom, this.problems), this.show !== 'write' && this.pages.el);
    this.el.replaceChildren(this.bar(), h('div', { cls: 'blog-body' }, this.side, h('div', { cls: 'blog-post' }, tools, panes)));
    this.drawSide(); this.drawResult();
  }
  private bar(): HTMLElement {
    const s = this.state!, g = s.git, n = g?.posts.length ?? 0;
    return h('header', { cls: 'blog-bar' }, h('h1', {}, s.title || 'Book'), h('button', { type: 'button', cls: 'txt blog-dir', title: `${s.dir}\nChoose another folder`, onclick: () => void this.choose() }, icon('folder'), h('span', {}, s.dir.split(/[\\/]/).pop()!)),
      h('span', { cls: 'grow' }),
      g ? h('span', { cls: 'muted blog-git' }, g.error ?? `${g.branch || 'no branch'} · ${n ? `${n} ${n === 1 ? 'file' : 'files'} changed` : 'nothing to commit'}${g.ahead ? ` · ${g.ahead} to send` : ''}`) : h('span', { cls: 'muted blog-git' }, 'Not a Git repository'),
      h('button', { type: 'button', cls: 'txt', disabled: !this.result?.made, onclick: (e: MouseEvent) => menu(e.currentTarget as HTMLElement, [{ label: 'Save the PDF…', icon: 'keep', run: () => void this.download() }, { label: `Write ${s.main.replace(/\.typ$/i, '.pdf')} into the folder of the book`, icon: 'doc', run: () => void this.keepPdf() }]) }, icon('keep'), 'PDF'),
      g && h('button', { type: 'button', cls: 'txt', disabled: !n, title: 'Record what changed in the book in Git', onclick: () => void this.commit() }, 'Commit…'),
      g?.remote && h('button', { type: 'button', cls: 'txt', disabled: !g.ahead, title: 'Send the commits to where the repository comes from', onclick: () => void this.push() }, 'Send…'),
      h('button', { type: 'button', cls: 'primary', onclick: () => void this.create() }, icon('plus'), 'New file'));
  }
  private drawSide() {
    const s = this.state; if (!s) return;
    const changed = new Set(s.git?.posts ?? []), tabs = h('div', { cls: 'blog-chips', role: 'group', 'aria-label': 'What the list shows' }, ...([['files', 'Files'], ['contents', 'Contents']] as const).map(([v, label]) => h('button', { type: 'button', 'aria-pressed': String(this.tab === v), onclick: () => { this.tab = v; this.drawSide(); } }, label)));
    const leaf = (b: Branch) => h('button', { type: 'button', cls: `book-leaf${b.path === s.main ? ' main' : ''}`, disabled: !b.text, 'aria-current': this.open?.path === b.path ? 'true' : undefined, title: b.text ? (b.path === s.main ? 'The book begins with this file' : b.path) : 'Not a text file',
      onclick: () => void this.openFile(b.path), oncontextmenu: (e: MouseEvent) => { if (!/\.typ$/i.test(b.path) || b.path === s.main) return; e.preventDefault(); menu(e.currentTarget as HTMLElement, [{ label: 'Begin the book with this file', icon: 'star', run: () => void this.setMain(b.path) }]); } },
      icon(b.path === s.main ? 'book' : b.text ? 'doc' : 'clip'), h('span', {}, b.name), changed.has(b.path) && h('i', { title: 'Changed since the last commit' }));
    const branch = (b: Branch): HTMLElement => {
      if (!b.kids) return leaf(b);
      const d = h('details', { open: !this.shut.has(b.path), ontoggle: () => { if (d.open) this.shut.delete(b.path); else this.shut.add(b.path); localStorage.setItem('inkmap.book.shut', JSON.stringify([...this.shut].slice(-300))); } }, h('summary', {}, icon('folder'), h('span', {}, b.name)), ...b.kids.map(branch));
      return d;
    };
    const list = this.tab === 'files' ? h('nav', { cls: 'book-tree', 'aria-label': 'Files of the book' }, ...tree(s.files).map(branch))
      : h('nav', { cls: 'book-contents', 'aria-label': 'Contents' }, ...(this.pages.outline.length ? this.pages.outline.map(o => { const b = h('button', { type: 'button', onclick: () => { if (this.show === 'write') { this.show = 'both'; this.draw(); } this.pages.go(o.page); } }, h('span', {}, o.title), h('small', {}, String(o.page))); b.style.paddingLeft = `${8 + (o.level - 1) * 14}px`; return b; }) : [h('p', { cls: 'muted' }, this.result?.made ? 'The book has no headings yet.' : 'Compile the book to see its contents.')]));
    this.side.replaceChildren(tabs, list);
  }
  private drawResult() {
    const r = this.result, s = this.state;
    this.made.classList.toggle('error', !!r && !r.ok);
    this.made.textContent = !s?.able ? 'The Typst compiler is not installed with this InkMap' : this.compiling ? 'Compiling…' : !r ? '' : r.ok ? `${r.pages} ${r.pages === 1 ? 'page' : 'pages'} · ${r.ms < 1000 ? `${r.ms} ms` : `${(r.ms / 1000).toFixed(1)} s`}` : `${r.problems.filter(p => p.error).length || 1} ${r.problems.filter(p => p.error).length === 1 ? 'mistake stops' : 'mistakes stop'} the book`;
    const row = (p: BookProblem) => h('button', { type: 'button', cls: p.error ? 'bad' : '', onclick: () => void this.goTo(p) }, icon('warn'), h('span', {}, p.message), h('small', {}, p.file ? `${p.file}:${p.line}` : ''));
    this.problems.replaceChildren(...(r?.problems.length ? r.problems.slice(0, 30).map(row) : []));
    this.problems.hidden = !r?.problems.length;
  }
  private async goTo(p: BookProblem) {
    if (p.file && p.file !== this.open?.path) await this.openFile(p.file);
    if (this.open?.path !== p.file && p.file) return;
    if (this.show === 'read') { this.show = 'both'; this.draw(); }
    const doc = this.view.state.doc, line = doc.line(Math.max(1, Math.min(doc.lines, p.line))), at = Math.min(line.to, line.from + p.col - 1);
    this.view.dispatch({ selection: { anchor: at }, effects: EditorView.scrollIntoView(at, { y: 'center' }) }); this.view.focus();
  }

  // ---- one file ------------------------------------------------------------
  private async openFile(path: string) {
    if (this.open?.path === path) return;
    if (!(await this.leave())) return;
    const id = ++this.run;
    try {
      const { text, mtime } = await api.bookFile(path);
      if (id !== this.run) return;
      this.open = { path, mtime, dirty: false, stuck: false };
      this.loading = true; this.view.setState(this.fresh(text)); this.loading = false;
      this.status.textContent = ''; this.status.classList.remove('error'); this.draw();
    } catch (e) { this.k.fail(e); }
  }
  private changed() {
    const o = this.open; if (!o) return;
    o.dirty = true; if (!o.stuck) this.status.textContent = 'Not saved yet';
    clearTimeout(this.timer); if (!o.stuck) this.timer = window.setTimeout(() => void this.save().then(ok => { if (ok && this.auto) void this.compile(); }), 1200);
  }
  private async save(): Promise<boolean> {
    const o = this.open; clearTimeout(this.timer);
    if (!o || !o.dirty) return true;
    const text = this.view.state.doc.toString(); o.dirty = false; this.status.textContent = 'Saving…';
    try {
      o.mtime = (await api.bookSave(o.path, text, o.mtime)).mtime; o.stuck = false;
      if (this.open === o && !o.dirty) { this.status.textContent = 'Saved'; this.status.classList.remove('error'); }
      return true;
    } catch (e) {
      o.dirty = true; o.stuck = true;
      if (this.open === o) { this.status.textContent = `Not saved: ${(e as Error).message}`; this.status.classList.add('error'); }
      return false;
    }
  }
  /** Compile, and once more afterwards if the text changed meanwhile. */
  private async compile() {
    if (!this.state?.able || !this.state.dir) return;
    if (this.compiling) { this.again = true; return; }
    this.compiling = true; this.drawResult();
    try {
      const r = await api.bookCompile();
      this.result = r.ok || !this.result ? r : { ...r, made: this.result.made };
      if (r.ok) { await this.pages.show(`/book.pdf?at=${r.made}`).catch(e => this.k.fail(e)); if (this.tab === 'contents') this.drawSide(); }
    } catch (e) { this.result = { ok: false, pages: 0, ms: 0, made: this.result?.made ?? 0, problems: [{ file: '', line: 1, col: 1, message: (e as Error).message, error: true }] }; }
    this.compiling = false; this.drawResult();
    const bar = this.el.querySelector('.blog-bar'); if (bar) bar.replaceWith(this.bar());
    void api.book().then(s => { this.state = s; this.drawSide(); const b = this.el.querySelector('.blog-bar'); if (b) b.replaceWith(this.bar()); }, () => {});
    if (this.again) { this.again = false; void this.compile(); }
  }

  // ---- the book as a whole ---------------------------------------------------
  private async choose() {
    if (!(await this.leave())) return;
    const dir = await browse({ title: 'Folder of your book', start: this.state?.dir, about: 'Choose the folder that holds the main .typ file of the book.' });
    if (dir === null) return;
    try { this.state = await api.bookChoose({ dir }); this.open = null; this.result = null; this.pages.clear(); await this.load(); } catch (e) { this.k.fail(e); }
  }
  private async setMain(main: string) { try { this.state = await api.bookChoose({ main }); this.result = null; this.draw(); void this.compile(); } catch (e) { this.k.fail(e); } }
  private async create() {
    if (!this.state || !(await this.leave())) return;
    const here = this.open?.path.includes('/') ? this.open.path.replace(/[^/]+$/, '') : '';
    let path = (await ask({ title: 'Name of the new file', value: `${here}chapter.typ`, placeholder: 'chapters/name.typ', ok: 'Create' }))?.trim().replace(/\\/g, '/').replace(/^\/+/, '');
    if (!path) return;
    if (!/\.[a-z0-9]+$/i.test(path)) path += '.typ';
    const name = path.split('/').pop()!.replace(/\.[^.]+$/, '').replace(/[^\p{L}\p{N}]+/gu, '_').replace(/^(\d)/, '_$1') || 'chapter';
    try {
      await api.bookSave(path, /\.typ$/i.test(path) ? `// ${name}\n#let ${name}() = [\n\n]\n` : '', undefined, true);
      this.state = await api.book(); await this.openFile(path);
      if (/\.typ$/i.test(path)) toast(`Bring it into the book with #import "/${path}": ${name} and #${name}() where it belongs.`);
    } catch (e) { this.k.fail(e); }
  }
  private async download() {
    try { const r = await fetch('/book.pdf'); if (!r.ok) throw new Error('Compile the book first.'); this.k.save(await r.blob(), `${(this.state?.title || this.state?.main.replace(/\.typ$/i, '') || 'book').replace(/[\\/:*?"<>|]+/g, ' ').trim()}.pdf`); } catch (e) { this.k.fail(e); }
  }
  private async keepPdf() { try { const { file } = await api.bookKeepPdf(); toast(`Written as ${file} in the folder of the book.`); this.state = await api.book(); this.drawSide(); } catch (e) { this.k.fail(e); } }
  private async commit() {
    const g = this.state?.git; if (!g || !(await this.leave())) return;
    const message = await ask({ title: `Commit ${g.posts.length} changed ${g.posts.length === 1 ? 'file' : 'files'}`, value: g.posts.length === 1 ? `Edit ${g.posts[0].split('/').pop()}` : 'Work on the book', ok: 'Commit' });
    if (!message?.trim()) return;
    try { this.state = await api.bookCommit(message.trim()); this.draw(); toast('Committed.'); } catch (e) { this.k.fail(e); }
  }
  private async push() {
    const g = this.state?.git; if (!g) return;
    if (!(await confirmBox('Send the book?', `${g.ahead} ${g.ahead === 1 ? 'commit is' : 'commits are'} sent from the branch ${g.branch || '(none)'} to where the repository comes from. If that repository is public, so is what you send.`, 'Send', false))) return;
    try { toast('Sending…'); this.state = await api.bookPush(); this.draw(); toast('Sent.'); } catch (e) { this.k.fail(e); }
  }
}

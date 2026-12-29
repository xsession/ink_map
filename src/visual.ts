import { h } from './dom.ts';
import { FRONT } from './links.ts';
import { load, merge, type Loaded } from './roundtrip.ts';
import { readVisual } from './visualset.ts';

interface Opts {
  change(md: string): void; upload(f: File): Promise<string>; icons(): string[];
  /** Any use of the editor; its frame keeps events to itself. */
  used(): void; key(e: KeyboardEvent): void; /** Dictation listens to its key before anything else, also when it is let go. */ dictate(e: KeyboardEvent): boolean; open(target: string, heading?: string): void; typed(line: number, text: string): void; 
  /** Files other than pictures, dropped on the page or pasted. */
  files(f: File[]): void;
  /** The editor cannot go on: show the page as Markdown. */
  fail(why: string): void;
  say(what: string): void;
  /** The cursor moved or something changed, so the tools may look different. */
  moved(): void;
}
/** The part of CKEditor used here; its build has no types. */
interface Ck {
  data: { parse(md: string): unknown; stringify(m: unknown): string }; editing: { view: { focus(): void } }; execute(name: string, o?: unknown): void; getData(): string;
  model: { change(f: (w: Writer) => void): void; insertContent(m: unknown): void; document: { getRoot(): Node_; selection: { getSelectedBlocks(): Iterable<Node_>; getFirstPosition(): Place | null; getLastPosition(): Place | null } } };
  commands: { get(name: string): { isEnabled: boolean; value?: unknown } | undefined };
  ui: { on(what: 'update', f: () => void): void; componentFactory: { create(name: string): { fire(what: string): void } } };
}
interface Place { path: number[]; offset: number; parent: Node_ }
interface Node_ { getChild(n: number): { data?: string } | undefined; getChildren(): Iterable<{ data?: string }> }
interface Writer { remove(r: unknown): void; insertText(s: string, at: Node_, n: number): void; createRange(a: unknown, b: unknown): unknown; createPositionAt(n: Node_, k: number): unknown; createPositionFromPath(root: Node_, path: number[]): unknown; setSelection(at: unknown): void }
type Win = Window & { editor?: Ck };
interface Message { type: string; text?: string }
const SIGNS: [string, RegExp][] = [['ink-link', /\[\[[^[\]\n]+\]\]|(?<=^|\s)#[\p{L}\p{N}_/-]*\p{L}[\p{L}\p{N}_/-]*/gu], ['ink-mark', /==[^=\s](?:[^=\n]*[^=\s])?==/g], ['ink-kind', /^\[!\w+\][+-]?/g]];

/** The editor of vscode-markdown-wysiwyg in a frame. It speaks the messages it uses with VS Code. */
export class Visual {
  el: HTMLIFrameElement | null = null;
  private o: Opts; private page: Loaded | null = null; private text = ''; private pending: string | null = null; private timer = 0; private then: (() => void)[] = [];
  private set = readVisual();
  private id = ''; private known = new Set<string>(); private late = 0; private falls: number[] = []; private dye = 0;
  constructor(o: Opts) { this.o = o; }
  /** Whether this InkMap was built with the editor. */
  static async there(): Promise<boolean> { const r = await fetch('/wysiwyg/ckeditor.js', { method: 'HEAD' }).catch(() => null) ?? { ok: false, headers: new Headers() }; return r.ok && /javascript/.test(r.headers.get('content-type') ?? ''); }
  private get win() { return this.el?.contentWindow as Win | null | undefined; }
  private get ck() { return this.page ? this.win?.editor : undefined; }

  /** Show the page of note `id` in `into`. If that note is open already, only its text is replaced, so the cursor and Undo stay. */
  show(into: HTMLElement, md: string, id: string) {
    const langs = [...md.matchAll(/^[ \t>]*(?:`{3,}|~{3,})([\w+#.-]+)[ \t]*$/gm)].map(m => m[1]);
    if (this.el?.isConnected && this.el.parentElement === into && this.id === id) {
      if (this.text === md) return;
      // An editor learns the names of languages only when it starts.
      if (langs.every(l => this.known.has(l))) { if (this.page) this.swap(md); else this.text = md; return; }
    }
    this.close(); this.text = md; this.id = id; this.known = new Set(langs);
    const el = this.el = h('iframe', { cls: 'visual', title: 'Visual editor', src: '/wysiwyg/index.html' });
    this.set = readVisual();
    Object.assign(el, { inkmap: { set: this.set, languages: langs, upload: (f: File) => this.o.upload(f), message: (m: Message) => { if (el === this.el) this.hear(m); } } });
    this.late = window.setTimeout(() => { if (el === this.el && !this.page) this.o.fail('The visual editor did not start in time, so the page is shown as Markdown. “Visual” tries again.'); }, 20_000);
    into.replaceChildren(el);
  }
  private read(md: string) { const ck = this.win!.editor!; return load(md, x => ck.data.stringify(ck.data.parse(x))); }
  private give(text: string) { const w = this.win as Win & typeof globalThis; w.dispatchEvent(new w.MessageEvent('message', { data: { type: 'documentChanged', text } })); }
  /** The page was changed elsewhere: by a property, the assistant, a sync. */
  private swap(md: string) {
    const body = (s: string) => s.slice(FRONT.exec(s)?.[0].length ?? 0), same = body(md) === body(this.text);
    clearTimeout(this.timer); this.pending = null;
    try { this.page = this.read(md); } catch (e) { this.unfit(e); return; }
    this.text = md; if (!same) this.give(this.page.text); this.tint();
  }
  private unfit(e: unknown) { console.error(e); this.o.fail('The visual editor cannot show this page, so it is shown as Markdown. Nothing was changed.'); }
  private hear(m: Message) {
    const win = this.win!;
    if (m.type === 'initialized') {
      clearTimeout(this.late);
      try { this.page = this.read(this.text); } catch (e) { this.unfit(e); return; }
      this.give(this.page.text);
      win.addEventListener('error', e => this.broke(e.error)); win.addEventListener('unhandledrejection', e => this.broke(e.reason));
      // InkMap's own keys come first, so that they mean the same as everywhere else.
      win.addEventListener('keyup', e => { this.o.dictate(e); }, true);
      win.addEventListener('keydown', e => {
        this.o.used();
        if (this.o.dictate(e)) return;
        if ((e.ctrlKey || e.metaKey) && e.shiftKey && !e.altKey && e.key.toLowerCase() === 'h') { e.preventDefault(); this.wrap('=='); } else this.o.key(e);
        if (e.defaultPrevented) e.stopImmediatePropagation();
      }, true);
      win.addEventListener('pointerdown', () => this.o.used());
      for (const kind of ['drop', 'paste'] as const) win.addEventListener(kind, e => {
        const files = [...((e as DragEvent).dataTransfer ?? (e as ClipboardEvent).clipboardData)?.files ?? []];
        // Pictures are put where they were dropped by the editor itself.
        if (!files.length || files.every(f => /^image\/(png|jpeg|webp|gif|avif)$/.test(f.type))) return;
        e.preventDefault(); e.stopImmediatePropagation();
        const at = kind === 'drop' && win.document.caretPositionFromPoint?.((e as DragEvent).clientX, (e as DragEvent).clientY);
        if (at && at.offsetNode.parentElement?.closest('.ck-content')) { win.document.querySelector<HTMLElement>('.ck-content')!.focus(); win.getSelection()?.collapse(at.offsetNode, at.offset); }
        // The editor takes over the new cursor a moment later.
        setTimeout(() => this.o.files(files), 60);
      }, true);
      // Notes linked by name are plain text here; Ctrl and a click opens them.
      win.addEventListener('click', e => { if (!e.ctrlKey && !e.metaKey) return; const p = win.document.caretPositionFromPoint?.(e.clientX, e.clientY), t = p?.offsetNode.textContent ?? ''; for (const x of t.matchAll(/\[\[([^[\]|#]*)(?:#([^[\]|]*))?(?:\|[^[\]]*)?\]\]/g)) if (p!.offset >= x.index && p!.offset <= x.index + x[0].length) this.o.open(x[1].trim(), x[2]?.trim()); });
      win.editor!.ui.on('update', () => { this.o.moved(); clearTimeout(this.dye); this.dye = window.setTimeout(() => this.tint(), 120); });
      this.tint(); this.o.moved();
      setTimeout(() => { for (const f of this.then.splice(0)) f(); });
    } else if (m.type === 'failed') this.o.fail(`The visual editor could not start: ${m.text}. The page is shown as Markdown.`);
    else if (m.type === 'notice') this.o.say(m.text!);
    else if (m.type === 'webviewChanged' && this.page) { this.pending = m.text!; clearTimeout(this.timer); this.timer = window.setTimeout(() => this.settle(), 250); this.o.used(); }
  }
  /** After an error of its own the editor may show something else than it holds, so start it again with the text it had. */
  private broke(e: unknown): boolean {
    if (!(e as Error | null)?.name?.startsWith('CKEditorError') || !this.el?.parentElement) return false;
    console.error(e);
    const into = this.el.parentElement, id = this.id, path = this.ck?.model.document.selection.getFirstPosition()?.path, now = Date.now();
    this.falls = [...this.falls.filter(t => now - t < 60_000), now]; this.settle();
    if (this.falls.length > 2) { this.falls = []; this.o.fail('The visual editor keeps having problems with this page, so it is shown as Markdown. Your text is kept.'); return true; }
    const md = this.text; this.close(); this.show(into, md, id); this.o.say('The visual editor had a problem and was started again. Your text is kept.');
    if (path) this.ready(ck => { try { ck.model.change(w => w.setSelection(w.createPositionFromPath(ck.model.document.getRoot(), path))); } catch { /* the place is gone */ } this.focus(); });
    return true;
  }
  /** Colour links to notes, marked text and tags, which are plain text to the editor. Nothing in its page is changed. */
  private tint() {
    const w = this.win as (Win & typeof globalThis) | null, root = w?.document.querySelector('.ck-content');
    if (!w || !root || !w.CSS.highlights || !this.set.marks) return;
    const found: Record<string, Range[]> = { 'ink-link': [], 'ink-mark': [], 'ink-kind': [] }, walk = w.document.createTreeWalker(root, 4);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const s = n.nodeValue!; if (!/[[=#]/.test(s) || n.parentElement!.closest('code, pre')) continue;
      for (const [name, sign] of SIGNS) for (const m of s.matchAll(sign)) { const r = w.document.createRange(); r.setStart(n, m.index); r.setEnd(n, m.index + m[0].length); found[name].push(r); }
    }
    for (const [name, r] of Object.entries(found)) w.CSS.highlights.set(name, new w.Highlight(...r));
  }
  /** Hand over what was typed in the last moment. */
  settle() {
    clearTimeout(this.timer);
    if (this.pending === null || !this.page) return;
    let md: string;
    // Whatever happens, keep what was typed.
    try { md = merge(this.page, this.pending); } catch (e) { console.error(e); md = this.page.front + this.pending; this.o.say('Some of this page had to be written anew. Compare it with its older versions in the note menu.'); }
    this.pending = null;
    if (md === this.text) return;
    this.text = md; this.o.change(md);
    const s = this.ck?.model.document.selection, b = s && [...s.getSelectedBlocks()][0];
    if (b) this.o.typed((s.getFirstPosition()?.path[0] ?? 0) + 1, [...b.getChildren()].map(c => c.data ?? '').join(''));
  }
  close() { clearTimeout(this.late); clearTimeout(this.dye); this.settle(); this.el?.remove(); this.el = null; this.page = null; this.text = ''; this.then = []; }
  /** Run now, or as soon as the editor is there. */
  private ready(f: (ck: Ck) => void) { const go = () => { if (this.ck) try { f(this.ck); } catch (e) { if (!this.broke(e)) throw e; } }; if (this.ck) go(); else this.then.push(go); }
  focus() { this.ready(ck => { this.el!.focus(); ck.editing.view.focus(); }); }
  insert(md: string) { this.ready(ck => { ck.model.insertContent(ck.data.parse(md)); this.focus(); }); }
  /** Plain text, such as a link to a note. */
  /** What stands before the cursor in its piece of text. */
  before(): string { const s = this.win?.getSelection(); return s?.anchorNode?.nodeType === 3 ? (s.anchorNode.textContent ?? '').slice(0, s.anchorOffset) : ''; }
  type(text: string) { this.ready(ck => { ck.execute('input', { text }); this.focus(); }); }
  /** What a tool of the editor stands at: whether it can be used, and whether it applies at the cursor. */
  at(name: string): { on: boolean; value: unknown } { const c = this.ck?.commands.get(name); return { on: !!c?.isEnabled, value: c?.value }; }
  run(name: string, o?: unknown) { this.ready(ck => { if (ck.commands.get(name)?.isEnabled) ck.execute(name, o); this.focus(); }); }
  /** Ask for an address in the editor's own small form. */
  link() { this.ready(ck => { this.el!.focus(); ck.editing.view.focus(); ck.ui.componentFactory.create('link').fire('execute'); }); }
  /** Put a sign on both sides of the selected text; the same again removes it. */
  wrap(sign: string) {
    this.ready(ck => {
      const s = ck.model.document.selection, a = s.getFirstPosition(), b = s.getLastPosition(), k = sign.length;
      if (!a || !b || a.parent !== b.parent) { this.o.say('Select text inside one paragraph to highlight it.'); return; }
      const p = a.parent, text = [...p.getChildren()].map(c => c.data ?? '\uFFFC').join('');
      ck.model.change(w => {
        const cut = (n: number) => w.remove(w.createRange(w.createPositionAt(p, n), w.createPositionAt(p, n + k)));
        if (a.offset < b.offset && text.slice(a.offset - k, a.offset) === sign && text.slice(b.offset, b.offset + k) === sign) { cut(b.offset); cut(a.offset - k); return; }
        w.insertText(sign, p, b.offset); w.insertText(sign, p, a.offset);
        if (a.offset === b.offset) w.setSelection(w.createPositionAt(p, a.offset + k));
      });
      this.focus();
    });
  }
  table() { this.ready(ck => { ck.execute('insertTable', { rows: this.set.rows, columns: this.set.cols }); this.focus(); }); }
  /** Put a marker at the start of the selected paragraphs; the same again removes it. */
  mark(icon: string) {
    this.ready(ck => ck.model.change(w => {
      for (const b of ck.model.document.selection.getSelectedBlocks()) {
        const t = b.getChild(0)?.data ?? '', old = this.o.icons().find(i => t.startsWith(i));
        if (old) w.remove(w.createRange(w.createPositionAt(b, 0), w.createPositionAt(b, old.length + (/^\uFE0F? ?/.exec(t.slice(old.length))![0].length))));
        if (icon && icon !== old) w.insertText(icon + ' ', b, 0);
      }
    }));
  }
  /** Bring the paragraph with this text into view. */
  goto(text: string) {
    const flat = (s: string) => s.replace(/[*_`~=[\]#\\]/g, '').replace(/\s+/g, ' ').trim().toLowerCase(), want = flat(text);
    this.ready(() => setTimeout(() => [...this.win!.document.querySelectorAll('.ck-content :is(h1,h2,h3,h4,h5,h6,p,li,td)')].findLast(x => want && flat(x.textContent ?? '').includes(want))?.scrollIntoView({ block: 'center' }), 60));
  }
}

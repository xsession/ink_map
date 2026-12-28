import { h } from './dom.ts';
import { load, merge, type Loaded } from './roundtrip.ts';

interface Opts {
  change(md: string): void; upload(f: File): Promise<string>; icons(): string[];
  /** Any use of the editor; its frame keeps events to itself. */
  used(): void; key(e: KeyboardEvent): void; open(target: string, heading?: string): void; typed(line: number, text: string): void; command(name: string): void; fail(why: string): void;
}
/** The part of CKEditor used here; its build has no types. */
interface Ck {
  data: { parse(md: string): unknown; stringify(m: unknown): string }; editing: { view: { focus(): void } }; execute(name: string, o?: unknown): void; getData(): string;
  model: { change(f: (w: Writer) => void): void; insertContent(m: unknown): void; document: { selection: { getSelectedBlocks(): Iterable<Node_>; getFirstPosition(): { path: number[] } | null } } };
}
interface Node_ { getChild(n: number): { data?: string } | undefined; getChildren(): Iterable<{ data?: string }> }
interface Writer { remove(r: unknown): void; insertText(s: string, at: Node_, n: number): void; createRange(a: unknown, b: unknown): unknown; createPositionAt(n: Node_, k: number): unknown }
type Win = Window & { editor?: Ck };

/** The editor of vscode-markdown-wysiwyg in a frame. It speaks the messages it uses with VS Code. */
export class Visual {
  el: HTMLIFrameElement | null = null;
  private o: Opts; private page: Loaded | null = null; private text = ''; private pending: string | null = null; private timer = 0; private then: (() => void)[] = [];
  constructor(o: Opts) { this.o = o; }
  /** Whether this InkMap was built with the editor. */
  static async there(): Promise<boolean> { const r = await fetch('/wysiwyg/ckeditor.js', { method: 'HEAD' }).catch(() => null) ?? { ok: false, headers: new Headers() }; return r.ok && /javascript/.test(r.headers.get('content-type') ?? ''); }
  private get win() { return this.el?.contentWindow as Win | null | undefined; }
  private get ck() { return this.page ? this.win?.editor : undefined; }

  /** Show a page in `into`. Keeps the frame if it already holds this text. */
  show(into: HTMLElement, md: string) {
    if (this.el?.isConnected && this.el.parentElement === into && this.text === md) return;
    this.close(); this.text = md;
    const el = this.el = h('iframe', { cls: 'visual', title: 'Visual editor', src: '/wysiwyg/index.html' });
    Object.assign(el, { inkmap: { languages: [...md.matchAll(/^[ \t>]*(?:`{3,}|~{3,})([\w+#.-]+)[ \t]*$/gm)].map(m => m[1]), upload: (f: File) => this.o.upload(f), message: (m: { type: string; text?: string; command?: string }) => { if (el === this.el) this.hear(m); } } });
    into.replaceChildren(el);
  }
  private hear(m: { type: string; text?: string; command?: string }) {
    const win = this.win!;
    if (m.type === 'initialized') {
      const ck = win.editor!;
      try { this.page = load(this.text, md => ck.data.stringify(ck.data.parse(md))); } catch (e) { console.error(e); this.o.fail('This page cannot be shown in the visual editor.'); return; }
      win.postMessage({ type: 'documentChanged', text: this.page.text }, location.origin);
      win.addEventListener('keydown', e => { this.o.used(); if (!e.defaultPrevented) this.o.key(e); });
      win.addEventListener('pointerdown', () => this.o.used());
      // Notes linked by name are plain text here; Ctrl and a click opens them.
      win.addEventListener('click', e => { if (!e.ctrlKey && !e.metaKey) return; const p = win.document.caretPositionFromPoint?.(e.clientX, e.clientY), t = p?.offsetNode.textContent ?? ''; for (const x of t.matchAll(/\[\[([^[\]|#]*)(?:#([^[\]|]*))?(?:\|[^[\]]*)?\]\]/g)) if (p!.offset >= x.index && p!.offset <= x.index + x[0].length) this.o.open(x[1].trim(), x[2]?.trim()); });
      setTimeout(() => { for (const f of this.then.splice(0)) f(); });
    } else if (m.type === 'webviewChanged' && this.page) { this.pending = m.text!; clearTimeout(this.timer); this.timer = window.setTimeout(() => this.settle(), 250); this.o.used(); } else if (m.type === 'executeCommand') this.o.command(m.command!);
  }
  /** Hand over what was typed in the last moment. */
  settle() {
    clearTimeout(this.timer);
    if (this.pending === null || !this.page) return;
    const md = merge(this.page, this.pending); this.pending = null;
    if (md === this.text) return;
    this.text = md; this.o.change(md);
    const s = this.ck?.model.document.selection, b = s && [...s.getSelectedBlocks()][0];
    if (b) this.o.typed((s.getFirstPosition()?.path[0] ?? 0) + 1, [...b.getChildren()].map(c => c.data ?? '').join(''));
  }
  close() { this.settle(); this.el?.remove(); this.el = null; this.page = null; this.text = ''; this.then = []; }
  /** Run now, or as soon as the editor is there. */
  private ready(f: (ck: Ck) => void) { if (this.ck) f(this.ck); else this.then.push(() => { if (this.ck) f(this.ck); }); }
  focus() { this.ready(ck => { this.el!.focus(); ck.editing.view.focus(); }); }
  insert(md: string) { this.ready(ck => { ck.model.insertContent(ck.data.parse(md)); this.focus(); }); }
  /** Plain text, such as a link to a note. */
  type(text: string) { this.ready(ck => { ck.execute('input', { text }); this.focus(); }); }
  table() { this.ready(ck => { ck.execute('insertTable', { rows: 3, columns: 3 }); this.focus(); }); }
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

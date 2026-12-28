import { spellOn } from './spell.ts';
import { autocompletion, completionKeymap, type CompletionContext } from '@codemirror/autocomplete';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { HighlightStyle, syntaxHighlighting, syntaxTree } from '@codemirror/language';
import { EditorSelection, EditorState, type Range } from '@codemirror/state';
import { Decoration, drawSelection, EditorView, keymap, MatchDecorator, placeholder, ViewPlugin, WidgetType, type DecorationSet, type ViewUpdate } from '@codemirror/view';
import { tags as t } from '@lezer/highlight';

import { answer } from './calc.ts';
import { grammar, regrammar, type GrammarOpts } from './grammar.ts';
import { markLine, toggleTask } from './links.ts';

interface Opts {
  grammar: GrammarOpts;
  /** Turn pasted rich text into Markdown. */
  rich(html: string): Promise<string>; icons(): string[]; typed(line: number, text: string): void;
  change(md: string): void; open(target: string): void; upload(f: File): Promise<string>; notes(): string[]; tags(): string[] }

const style = HighlightStyle.define([
  { tag: t.heading1, fontSize: '1.7em', fontWeight: '650' }, { tag: t.heading2, fontSize: '1.35em', fontWeight: '650' },
  { tag: [t.heading3, t.heading4, t.heading5, t.heading6], fontSize: '1.1em', fontWeight: '650' },
  { tag: t.strong, fontWeight: '700' }, { tag: t.emphasis, fontStyle: 'italic' }, { tag: t.strikethrough, textDecoration: 'line-through' },
  { tag: t.monospace, fontFamily: 'ui-monospace, monospace', fontSize: '.88em' },
  { tag: [t.processingInstruction, t.contentSeparator, t.url], color: 'var(--faint)' }, { tag: t.link, color: 'var(--c-blue)' }, { tag: t.quote, color: 'var(--muted)' },
]);
const matcher = new MatchDecorator({
  regexp: /\[\[([^[\]|#\n]+)[^[\]\n]*\]\]|(?<=^|\s)#[\p{L}\p{N}_/-]*\p{L}[\p{L}\p{N}_/-]*/gu,
  decoration: m => Decoration.mark({ class: m[1] ? 'cm-wiki' : 'cm-tag', attributes: m[1] ? { 'data-note': m[1].trim(), title: 'Ctrl+click to open' } : {} }),
});
/** Marks the paragraph with the cursor, so that the others can stand back. */
const near = ViewPlugin.fromClass(class {
  decorations: DecorationSet;
  constructor(v: EditorView) { this.decorations = this.find(v); }
  update(u: ViewUpdate) { if (u.docChanged || u.selectionSet) this.decorations = this.find(u.view); }
  find(v: EditorView) {
    const { from, to } = v.state.selection.main, d = v.state.doc; let a = d.lineAt(from).number, z = d.lineAt(to).number;
    while (a > 1 && d.line(a - 1).text.trim() && d.line(a).text.trim()) a--;
    while (z < d.lines && d.line(z + 1).text.trim() && d.line(z).text.trim()) z++;
    return Decoration.set(Array.from({ length: Math.min(500, z - a + 1) }, (_, i) => Decoration.line({ class: 'cm-near' }).range(d.line(a + i).from)));
  }
}, { decorations: v => v.decorations });
const wiki = ViewPlugin.fromClass(class {
  decorations: DecorationSet;
  constructor(v: EditorView) { this.decorations = matcher.createDeco(v); }
  update(u: ViewUpdate) { this.decorations = matcher.updateDeco(u, this.decorations); }
}, { decorations: v => v.decorations });

class Tick extends WidgetType {
  on: boolean;
  constructor(on: boolean) { super(); this.on = on; }
  eq(o: Tick) { return o.on === this.on; }
  toDOM(v: EditorView) {
    const b = document.createElement('input'); b.type = 'checkbox'; b.checked = this.on; b.className = 'cm-tick'; b.setAttribute('aria-label', 'Done');
    b.onmousedown = e => { e.preventDefault(); const l = v.state.doc.lineAt(v.posAtDOM(b)), next = toggleTask(l.text, 0); if (next !== l.text) v.dispatch({ changes: { from: l.from, to: l.to, insert: next } }); };
    return b;
  }
  ignoreEvent() { return true; }
}
class Dot extends WidgetType { eq() { return true; } toDOM() { const s = document.createElement('span'); s.className = 'cm-dot'; s.textContent = '•'; return s; } }
/** Hide the signs of Markdown except on the lines being edited, so a page looks finished while it is written. */
const quiet = ViewPlugin.fromClass(class {
  decorations: DecorationSet;
  constructor(v: EditorView) { this.decorations = this.make(v); }
  update(u: ViewUpdate) { if (u.docChanged || u.selectionSet || u.viewportChanged || u.focusChanged || syntaxTree(u.state) !== syntaxTree(u.startState)) this.decorations = this.make(u.view); }
  make(v: EditorView): DecorationSet {
    const out: Range<Decoration>[] = [], doc = v.state.doc, busy = (from: number, to = from) => v.hasFocus && v.state.selection.ranges.some(r => r.from <= doc.lineAt(to).to && r.to >= doc.lineAt(from).from), hide = Decoration.replace({});
    for (const { from, to } of v.visibleRanges) {
      syntaxTree(v.state).iterate({ from, to, enter: n => {
        if (n.name === 'FencedCode' || n.name === 'Table') return false;
        if (busy(n.from, Math.min(n.to, doc.lineAt(n.from).to))) return;
        if (n.name === 'HeaderMark' && n.node.parent?.name.startsWith('ATX')) out.push(hide.range(n.from, Math.min(doc.lineAt(n.from).to, n.to + 1)));
        else if (n.name === 'EmphasisMark' || n.name === 'StrikethroughMark' || (n.name === 'CodeMark' && n.node.parent?.name === 'InlineCode')) out.push(hide.range(n.from, n.to));
        else if (n.name === 'TaskMarker') out.push(Decoration.replace({ widget: new Tick(/x/i.test(doc.sliceString(n.from, n.to))) }).range(n.from, n.to));
        else if (n.name === 'ListMark' && /^[-*+]$/.test(doc.sliceString(n.from, n.to))) {
          const task = /^\s\[[ xX]\]\s/.test(doc.sliceString(n.to, n.to + 5));
          out.push(task ? hide.range(n.from, n.to + 1) : Decoration.replace({ widget: new Dot() }).range(n.from, n.to));
        } else if (n.name === 'Link') {
          const m = /^\[([^\]]+)\]\([^)]*\)$/.exec(doc.sliceString(n.from, n.to));
          if (m) { out.push(hide.range(n.from, n.from + 1), hide.range(n.from + 1 + m[1].length, n.to)); return false; }
        }
      } });
      const text = doc.sliceString(from, to);
      for (const m of text.matchAll(/(?<!!)\[\[([^[\]|\n]+)(?:\|([^[\]\n]+))?\]\]|==(?![\s=])([^\n]+?)(?<![\s=])==(?!=)/g)) {
        const a = from + m.index, z = a + m[0].length, inCode = /Code/.test(syntaxTree(v.state).resolveInner(a + 1).name);
        if (inCode) continue;
        if (m[3]) out.push(Decoration.mark({ class: 'cm-hl' }).range(a, z));
        if (busy(a)) continue;
        const lead = m[3] ? 2 : m[2] ? m[1].length + 3 : 2;
        out.push(hide.range(a, a + lead), hide.range(z - 2, z));
      }
    }
    // Two rules may want the same spot; overlapping replacements are not allowed.
    out.sort((a, b) => a.from - b.from || a.to - b.to);
    let last = -1;
    return Decoration.set(out.filter(r => { if (r.value.spec.class) return true; if (r.from < last || r.from === r.to) return false; last = r.to; return true; }), true);
  }
}, { decorations: p => p.decorations });

export class Editor {
  view: EditorView;
  private make: (doc: string) => EditorState;
  private icons: () => string[];
  constructor(o: Opts) {
    this.icons = o.icons;
    const complete = (c: CompletionContext) => {
      const w = c.matchBefore(/\[\[[^\]\n]*/);
      if (w) return { from: w.from + 2, options: o.notes().map(n => ({ label: n, apply: (v: EditorView, _: unknown, from: number, to: number) => {
        const closed = v.state.sliceDoc(to, to + 2) === ']]';
        v.dispatch({ changes: { from, to, insert: closed ? n : n + ']]' }, selection: { anchor: from + n.length + 2 } });
      } })) };
      const g = c.matchBefore(/(?:^|\s)#[\p{L}\p{N}_/-]+/u);
      return g ? { from: g.from + g.text.indexOf('#') + 1, options: o.tags().map(label => ({ label })) } : null;
    };
    const upload = (files: Iterable<File>, v: EditorView) => {
      const imgs = [...files];
      for (const f of imgs) { const doc = this.make; void o.upload(f).then(src => { if (doc === this.make) v.dispatch(v.state.replaceSelection(f.type.startsWith('image/') ? `![](${src})\n` : `[${f.name.replace(/[[\]]/g, '')}](${src})\n`)); }).catch(() => {}); }
      return imgs.length > 0;
    };
    const ext = [
      history(), drawSelection(), EditorView.lineWrapping, markdown({ base: markdownLanguage }), syntaxHighlighting(style), wiki, quiet, near, grammar(o.grammar),
      autocompletion({ override: [complete], icons: false }), placeholder('Write in Markdown. Type [[ to link a note.'),
      keymap.of([
        ...([['Mod-b', '**'], ['Mod-i', '*'], ['Mod-Shift-x', '~~'], ['Mod-Shift-h', '==']] as const).map(([key, m]) => ({ key, run: () => { this.wrap(m); return true; } })),
        ...Array.from({ length: 9 }, (_, k) => ({ key: `Alt-${k + 1}`, run: () => { this.mark(o.icons()[k] ?? ''); return true; } })), { key: 'Alt-0', run: () => { this.mark(''); return true; } },
      ]),
      EditorView.inputHandler.of((v, from, to, text) => {
        if (text !== '=' || from !== to || /Code/.test(syntaxTree(v.state).resolveInner(from).name)) return false;
        const l = v.state.doc.lineAt(from), r = answer(v.state.sliceDoc(l.from, from) + '=');
        if (r) v.dispatch({ changes: { from, insert: '=' + r }, selection: { anchor: from + 1 + r.length }, userEvent: 'input.type' });
        return !!r;
      }),
      keymap.of([...completionKeymap, ...historyKeymap, ...defaultKeymap, indentWithTab]),
      EditorView.updateListener.of(u => { if (!u.docChanged) return; o.change(u.state.doc.toString()); if (u.transactions.some(t => t.isUserEvent('input'))) { const l = u.state.doc.lineAt(u.state.selection.main.head); o.typed(l.number, l.text); } }),
      EditorView.contentAttributes.of(() => ({ 'aria-label': 'Note text', spellcheck: String(spellOn()) })),
      EditorView.domEventHandlers({
        mousedown: e => {
          const n = (e.ctrlKey || e.metaKey) && (e.target as HTMLElement).closest<HTMLElement>('.cm-wiki')?.dataset.note;
          if (!n) return false;
          e.preventDefault(); o.open(n); return true;
        },
        paste: (e, v) => {
          const html = e.clipboardData?.getData('text/html') ?? '', plain = e.clipboardData?.getData('text/plain') ?? '';
          // Word and OneNote put a picture of the text beside the text itself.
          if (html && plain.trim()) {
            // Code editors colour their text; that is no reason to change it.
            if (!/<(h[1-6]|ul|ol|table|b|strong|em|i|a|img|p)[\s>]/i.test(html) || /vscode|<pre/i.test(html)) return false;
            e.preventDefault(); const doc = this.make;
            void o.rich(html).then(md => { if (doc === this.make) v.dispatch(v.state.replaceSelection(md || plain), { scrollIntoView: true, userEvent: 'input.paste' }); }, () => v.dispatch(v.state.replaceSelection(plain)));
            return true;
          }
          if (!upload(e.clipboardData?.files ?? [], v)) return false;
          e.preventDefault(); return true;
        },
        drop: (e, v) => { if (!upload(e.dataTransfer?.files ?? [], v)) return false; e.preventDefault(); return true; },
      }),
    ];
    this.make = doc => EditorState.create({ doc, extensions: ext });
    this.view = new EditorView({ state: this.make('') });
  }
  get text() { return this.view.state.doc.toString(); }
  get cursor() { return this.view.state.selection.main.head; }
  /** Put a sign around the selection, or take it off. */
  wrap(m: string) {
    const v = this.view;
    v.dispatch(v.state.changeByRange(r => {
      const t = v.state.sliceDoc(r.from, r.to), out = v.state.sliceDoc(r.from - m.length, r.from) === m && v.state.sliceDoc(r.to, r.to + m.length) === m;
      if (out) return { changes: [{ from: r.from - m.length, to: r.from }, { from: r.to, to: r.to + m.length }], range: EditorSelection.range(r.from - m.length, r.to - m.length) };
      return { changes: { from: r.from, to: r.to, insert: m + t + m }, range: EditorSelection.range(r.from + m.length, r.to + m.length) };
    }));
    v.focus();
  }
  /** Change the start of each selected line. */
  private lines(f: (line: string, k: number) => string) {
    const v = this.view, { from, to } = v.state.selection.main, a = v.state.doc.lineAt(from).number, b = v.state.doc.lineAt(to).number, changes = [];
    for (let n = a; n <= b; n++) { const l = v.state.doc.line(n), next = f(l.text, n - a); if (next !== l.text) changes.push({ from: l.from, to: l.to, insert: next }); }
    v.dispatch({ changes, ...(a === b && { selection: { anchor: Math.max(0, to + (changes[0]?.insert.length ?? 0) - (changes[0] ? changes[0].to - changes[0].from : 0)) } }) }); v.focus();
  }
  mark(icon: string) { this.lines(l => (l.trim() || icon ? markLine(l, icon, this.icons()) : l)); }
  /** Make lines a heading, list or tasks; the same again makes them plain. */
  prefix(p: string) {
    this.lines((l, k) => { const m = /^(\s*)(#{1,6} |[-*+] \[[ xX]\] |[-*+] |\d+[.)] |> )?/.exec(l)!, own = p === '1. ' ? `${k + 1}. ` : p, same = p === '1. ' ? /^\d/.test(m[2] ?? '') : m[2] === p; return m[1] + (same ? '' : own) + l.slice(m[0].length); });
  }
  /** The text on both sides of the cursor in its line. */
  around(): [string, string] { const s = this.view.state, r = s.selection.main, l = s.doc.lineAt(r.from), e = s.doc.lineAt(r.to); return [s.sliceDoc(l.from, r.from), s.sliceDoc(r.to, e.to)]; }
  insert(text: string) { this.view.dispatch(this.view.state.replaceSelection(text), { scrollIntoView: true }); this.view.focus(); }
  /** Go to a line, counted from 0. */
  goto(line: number) { const l = this.view.state.doc.line(Math.min(this.view.state.doc.lines, line + 1)); this.view.dispatch({ selection: { anchor: l.to }, effects: EditorView.scrollIntoView(l.from, { y: 'center' }) }); this.view.focus(); }
  /** Put a block at the cursor's line, with empty lines around it, or in place of `from`-`to`. */
  block(text: string, from?: number, to?: number) {
    const doc = this.view.state.doc;
    if (from === undefined) {
      const l = doc.lineAt(this.cursor), blank = !l.text.trim(), prev = l.number > 1 && doc.line(l.number - 1).text.trim(), next = l.number < doc.lines && doc.line(l.number + 1).text.trim();
      from = blank ? l.from : l.to; to = l.to;
      text = (blank ? (prev ? '\n' : '') : '\n\n') + text + (next ? '\n' : '');
    }
    this.view.dispatch({ changes: { from, to, insert: text }, selection: { anchor: from + text.length }, scrollIntoView: true });
    this.view.focus();
  }
  /** Put the cursor back without taking the focus. */
  put(at: number) { at = Math.min(at, this.view.state.doc.length); this.view.dispatch({ selection: { anchor: at }, effects: EditorView.scrollIntoView(at, { y: 'center' }) }); }
  /** Change the text to `next` in one step that Undo takes back. */
  swap(next: string) {
    const was = this.text; let a = 0, z = 0; while (a < was.length && a < next.length && was[a] === next[a]) a++;
    while (z < was.length - a && z < next.length - a && was[was.length - 1 - z] === next[next.length - 1 - z]) z++;
    this.view.dispatch({ changes: { from: a, to: was.length - z, insert: next.slice(a, next.length - z) } });
  }
  /** Spell or grammar check was switched on or off. */
  respell() { this.view.dispatch({}); regrammar(this.view); }
  load(md: string) { this.view.setState(this.make(md)); }
}

import { autocompletion, completionKeymap, type CompletionContext } from '@codemirror/autocomplete';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { EditorState } from '@codemirror/state';
import { Decoration, drawSelection, EditorView, keymap, MatchDecorator, placeholder, ViewPlugin, type DecorationSet, type ViewUpdate } from '@codemirror/view';
import { tags as t } from '@lezer/highlight';

interface Opts { change(md: string): void; open(target: string): void; upload(f: Blob): Promise<string>; notes(): string[]; tags(): string[] }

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
const wiki = ViewPlugin.fromClass(class {
  decorations: DecorationSet;
  constructor(v: EditorView) { this.decorations = matcher.createDeco(v); }
  update(u: ViewUpdate) { this.decorations = matcher.updateDeco(u, this.decorations); }
}, { decorations: v => v.decorations });

export class Editor {
  view: EditorView;
  private make: (doc: string) => EditorState;
  constructor(o: Opts) {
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
      const imgs = [...files].filter(f => f.type.startsWith('image/'));
      for (const f of imgs) { const doc = this.make; void o.upload(f).then(src => { if (doc === this.make) v.dispatch(v.state.replaceSelection(`![](${src})\n`)); }).catch(() => {}); }
      return imgs.length > 0;
    };
    const ext = [
      history(), drawSelection(), EditorView.lineWrapping, markdown({ base: markdownLanguage }), syntaxHighlighting(style), wiki,
      autocompletion({ override: [complete], icons: false }), placeholder('Write in Markdown. Type [[ to link a note.'),
      keymap.of([...completionKeymap, ...historyKeymap, ...defaultKeymap, indentWithTab]),
      EditorView.updateListener.of(u => { if (u.docChanged) o.change(u.state.doc.toString()); }),
      EditorView.contentAttributes.of({ 'aria-label': 'Note text', spellcheck: 'true' }),
      EditorView.domEventHandlers({
        mousedown: e => {
          const n = (e.ctrlKey || e.metaKey) && (e.target as HTMLElement).closest<HTMLElement>('.cm-wiki')?.dataset.note;
          if (!n) return false;
          e.preventDefault(); o.open(n); return true;
        },
        paste: (e, v) => { if (!upload(e.clipboardData?.files ?? [], v)) return false; e.preventDefault(); return true; },
        drop: (e, v) => { if (!upload(e.dataTransfer?.files ?? [], v)) return false; e.preventDefault(); return true; },
      }),
    ];
    this.make = doc => EditorState.create({ doc, extensions: ext });
    this.view = new EditorView({ state: this.make('') });
  }
  get text() { return this.view.state.doc.toString(); }
  get cursor() { return this.view.state.selection.main.head; }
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
  load(md: string) { this.view.setState(this.make(md)); }
}

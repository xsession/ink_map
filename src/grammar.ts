/* Marks mistakes in what was just written, with the model chosen for the assistant. Off until it is switched on, since the text
   goes to that model. Only paragraphs the user changed are read, one at a time, after a pause in the writing. */
import { StateEffect, StateField, type Extension, type Range } from '@codemirror/state';
import { Decoration, EditorView, keymap, showTooltip, ViewPlugin, type DecorationSet, type Tooltip, type ViewUpdate } from '@codemirror/view';
import { h } from './dom.ts';
import { corrections, partsOf, tidy, type Correction } from './proof.ts';

export const grammarOn = (): boolean => localStorage.getItem('inkmap.grammar') === '1';
export function setGrammar(v: boolean) { if (v) localStorage.setItem('inkmap.grammar', '1'); else localStorage.removeItem('inkmap.grammar'); }

export interface GrammarOpts {
  /** Whether the open note may be read by the model. */
  may(): boolean;
  /** The corrected text. */
  check(text: string, signal: AbortSignal): Promise<string>;
  failed(message: string): void;
}
const PAUSE = 2000, REST = 60_000, SIZE = 1500;
interface Shown { marks: DecorationSet; /** Until the cursor is put there, a mark does not open its correction. */ quiet: boolean }
/** New marks for the text from `from` to `to`. */
const found = StateEffect.define<{ from: number; to: number; list: Correction[] }>();
const drop = StateEffect.define<(c: Correction) => boolean>(), hush = StateEffect.define<null>();
const of = (d: Decoration) => d.spec.fix as Correction;

function at(s: Shown, pos: number): { from: number; to: number; fix: Correction } | null {
  let out: { from: number; to: number; fix: Correction } | null = null;
  s.marks.between(pos, pos, (from, to, d) => { out = { from, to, fix: of(d) }; return false; });
  return out;
}
const field = StateField.define<Shown>({
  create: () => ({ marks: Decoration.none, quiet: true }),
  update(s, tr) {
    let { marks, quiet } = s;
    // A marked place that was changed is no longer what the model read.
    if (tr.docChanged) marks = marks.update({ filter: (from, to) => !tr.changes.touchesRange(from, to) }).map(tr.changes);
    if (tr.docChanged) quiet = true; else if (tr.selection) quiet = false;
    for (const e of tr.effects) {
      if (e.is(found)) {
        const { from, to, list } = e.value, add: Range<Decoration>[] = list.map(c => Decoration.mark({ class: 'cm-grammar', fix: c }).range(from + c.start, from + c.end));
        marks = marks.update({ filterFrom: from, filterTo: to, filter: () => false, add, sort: true }); quiet = true;
      } else if (e.is(drop)) marks = marks.update({ filter: (_a, _b, d) => !e.value(of(d)) });
      else if (e.is(hush)) quiet = true;
    }
    return marks === s.marks && quiet === s.quiet ? s : { marks, quiet };
  },
  provide: f => [EditorView.decorations.from(f, s => s.marks), showTooltip.compute([f, 'selection'], state => {
    const s = state.field(f), sel = state.selection.main, m = !s.quiet && sel.empty ? at(s, sel.head) : null;
    return m && tip(m.from, m.fix);
  })],
});
function tip(pos: number, c: Correction): Tooltip {
  return { pos, above: true, create: v => {
    // The page keeps the cursor when a button is pressed.
    const b = (label: string, title: string, go: () => void) => h('button', { type: 'button', cls: 'txt', title, onmousedown: (e: Event) => e.preventDefault(), onclick: go }, label);
    return { dom: h('div', { cls: 'cm-fix', role: 'group', 'aria-label': `Correction: ${c.before} becomes ${c.after || 'nothing'}` }, h('span', {}, h('del', {}, c.before), ' ', c.after ? h('ins', {}, c.after) : h('i', {}, '(left out)')), h('small', { cls: 'muted' }, c.kind),
      b('Fix', 'Take this correction (Ctrl+.)', () => { fix(v); v.focus(); }), b('Ignore', 'Leave this as it is, while this note is open', () => { v.plugin(watch)?.ignore(c); v.focus(); })) };
  } };
}
/** Take over the correction at the cursor. */
function fix(v: EditorView): boolean {
  const m = at(v.state.field(field), v.state.selection.main.head); if (!m) return false;
  v.dispatch({ changes: { from: m.from, to: m.to, insert: m.fix.after }, selection: { anchor: m.from + m.fix.after.length }, userEvent: 'grammar.fix' });
  return true;
}

class Watch {
  private view: EditorView; private o: GrammarOpts;
  /** Places the user changed since they were last read. */
  private changed: { from: number; to: number }[] = [];
  /** What the model said about a paragraph. It goes with the note, so nothing of it stays behind a lock. */
  private known = new Map<string, Correction[]>();
  private ignored: Correction[] = [];
  private timer = 0; private rest = 0; private told = false;
  private busy: { at: number; stop: AbortController } | null = null;
  constructor(view: EditorView, o: GrammarOpts) { this.view = view; this.o = o; }
  update(u: ViewUpdate) {
    if (!u.docChanged) return;
    this.changed = this.changed.map(r => ({ from: u.changes.mapPos(r.from, -1), to: u.changes.mapPos(r.to, 1) }));
    if (this.busy) this.busy.at = u.changes.mapPos(this.busy.at, 1);
    if (!grammarOn()) return;
    if (u.transactions.some(t => t.isUserEvent('input') || t.isUserEvent('delete'))) u.changes.iterChangedRanges((_a, _b, from, to) => this.changed.push({ from, to }));
    if (this.changed.length) this.soon();
  }
  private soon(ms = PAUSE) { clearTimeout(this.timer); this.timer = window.setTimeout(() => void this.next(), ms); }
  private show(from: number, text: string) {
    const list = this.known.get(text)!.filter(c => !this.ignored.some(i => i.before === c.before && i.after === c.after));
    this.view.dispatch({ effects: found.of({ from, to: from + text.length, list }) });
  }
  private async next(): Promise<void> {
    if (this.busy) return;
    if (!grammarOn() || !this.o.may()) { this.changed = []; return; }
    if (this.view.composing || Date.now() < this.rest) { this.soon(Math.max(PAUSE, this.rest - Date.now())); return; }
    const parts = partsOf(this.view.state.doc.toString(), SIZE, true).filter(p => p.text.split(/\s+/).length > 2 && this.changed.some(r => r.from <= p.at + p.text.length && r.to >= p.at));
    for (const p of parts) if (this.known.has(p.text)) this.show(p.at, p.text);
    const p = parts.find(p => !this.known.has(p.text));
    if (!p) { this.changed = []; return; }
    const run = this.busy = { at: p.at, stop: new AbortController() };
    try {
      const answer = await this.o.check(p.text, run.stop.signal);
      if (run.stop.signal.aborted) return;
      if (this.known.size > 200) this.known.clear();
      this.known.set(p.text, tidy(p.text, corrections(p.text, answer) ?? [])); this.told = false;
      // Written on meanwhile: the paragraph is read again after the next pause.
      if (this.view.state.sliceDoc(run.at, run.at + p.text.length) === p.text) this.show(run.at, p.text);
    } catch (e) {
      if (run.stop.signal.aborted) return;
      this.rest = Date.now() + REST;
      if (!this.told) { this.told = true; this.o.failed((e as Error).message); }
    } finally { this.busy = null; }
    this.soon(this.rest > Date.now() ? REST : 100);
  }
  ignore(c: Correction) { this.ignored.push(c); this.view.dispatch({ effects: drop.of(x => x.before === c.before && x.after === c.after) }); }
  /** Checking was switched on or off. */
  reset() { if (grammarOn()) return; this.stop(); this.changed = []; this.view.dispatch({ effects: drop.of(() => true) }); }
  private stop() { clearTimeout(this.timer); this.busy?.stop.abort(); }
  destroy() { this.stop(); }
}
let opts: GrammarOpts;
const watch = ViewPlugin.define(v => new Watch(v, opts));
export function grammar(o: GrammarOpts): Extension {
  opts = o;
  return [field, watch, keymap.of([{ key: 'Mod-.', run: fix }, { key: 'Escape', run: v => { const s = v.state.field(field); if (s.quiet || !at(s, v.state.selection.main.head)) return false; v.dispatch({ effects: hush.of(null) }); return true; } }])];
}
export const regrammar = (v: EditorView) => v.plugin(watch)?.reset();

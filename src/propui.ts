import { ask, h, icon, iconBtn, menu, toast } from './dom.ts';
import { kindOf, KINDS, parseAs, PropError, readProps, setProp, showValue, type Prop } from './props.ts';
import type { NoteInfo, PropKind, PropValue } from './types.ts';
import { propNames } from './views.ts';

interface Opts {
  /** The text as it is now, with what was typed in the last moment. */
  md(): string;
  notes(): NoteInfo[]; kinds(): Record<string, PropKind>; setKind(key: string, k: PropKind): Promise<void>; change(md: string): void; open(target: string): void; exists(target: string): boolean; markdown(): void;
}
/** Properties used by InkMap itself, set elsewhere. */
const HIDDEN = new Set(['tags', 'template-for']);
/** The named values at the top of a page as a small form. */
export class PropPanel {
  el = h('section', { cls: 'props', 'aria-label': 'Properties' });
  private o: Opts; private md = ''; wanted = false;
  constructor(o: Opts) { this.o = o; }
  /** Draw the properties of this page. Hidden while there are none, unless asked for. */
  show(md: string | null) {
    const at = this.el.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.key : undefined;
    this.md = md ?? '';
    const { list, bad } = readProps(this.md), rows = list.filter(p => !HIDDEN.has(p.key));
    this.el.hidden = md === null || (!rows.length && !bad && !this.wanted);
    if (this.el.hidden) { this.el.replaceChildren(); return; }
    if (bad) { this.el.replaceChildren(h('p', { cls: 'error' }, `The properties cannot be read. ${bad}. `, h('button', { type: 'button', cls: 'txt', onclick: () => this.o.markdown() }, 'Open as Markdown'))); return; }
    this.el.replaceChildren(...rows.map(p => this.row(p)), h('button', { type: 'button', cls: 'txt add', 'data-key': '+', onclick: () => void this.add() }, '+ Property'));
    if (at !== undefined) [...this.el.querySelectorAll<HTMLElement>('[data-key]')].find(x => x.dataset.key === at)?.focus();
  }
  private set(key: string, v: PropValue | undefined, rename?: string) {
    // Wait until the focus has moved on, so that it can be put back after drawing.
    setTimeout(() => { try { this.o.change(setProp(this.o.md(), key, v, rename)); } catch (e) { toast(e instanceof PropError ? e.message : 'The property could not be changed.'); this.show(this.md); } });
  }
  private row(p: Prop) {
    const kind = kindOf(p.key, p.value, this.o.kinds(), this.o.notes());
    return h('div', {}, h('button', { type: 'button', cls: 'key', title: 'Name, kind, remove', onclick: (e: Event) => this.keyMenu(e.currentTarget as HTMLElement, p, kind) }, icon(({ number: 'number', checkbox: 'tasks', date: 'calendar', datetime: 'calendar', list: 'list' } as Record<string, string>)[kind] ?? 'text'), p.key), p.deep ? h('code', { title: 'Too deep to change here' }, String(p.value)) : this.input(p, kind));
  }
  private input(p: Prop, kind: PropKind): HTMLElement {
    const label = { 'aria-label': p.key, 'data-key': p.key }, was = showValue(p.value);
    if (kind === 'checkbox') return h('input', { ...label, type: 'checkbox', checked: p.value === true, onchange: (e: Event) => this.set(p.key, (e.target as HTMLInputElement).checked) });
    if (kind === 'list') {
      const all = Array.isArray(p.value) ? p.value : was ? [p.value as string] : [], box = h('span', { cls: 'chips' });
      const i = h('input', { ...label, type: 'text', placeholder: all.length ? '' : 'Add…', onkeydown: (e: KeyboardEvent) => { if ((e.key === 'Enter' || e.key === ',') && i.value.trim()) { e.preventDefault(); i.blur(); } if (e.key === 'Backspace' && !i.value && all.length) { e.preventDefault(); this.set(p.key, all.slice(0, -1)); } }, onchange: () => { const more = parseAs('list', i.value) as string[]; if (more.length) this.set(p.key, [...all, ...more]); } });
      box.append(...all.map((x, n) => h('span', {}, this.text(String(x)), h('button', { type: 'button', cls: 'x', 'aria-label': `Remove ${x}`, onclick: () => this.set(p.key, all.filter((_, m) => m !== n)) }, '×'))), i); return box;
    }
    const id = `p-${Math.random().toString(36).slice(2)}`, i = h('input', { ...label, type: kind === 'date' ? 'date' : kind === 'datetime' ? 'datetime-local' : 'text', inputmode: kind === 'number' ? 'decimal' : undefined, placeholder: 'Empty', list: kind === 'text' ? id : undefined,
      onkeydown: (e: KeyboardEvent) => { if (e.key === 'Enter') i.blur(); if (e.key === 'Escape') { i.value = old; i.blur(); } },
      onchange: () => { if (i.value === old) return; try { this.set(p.key, parseAs(kind, i.value)); } catch (e) { toast((e as Error).message); i.value = old; } } });
    const old = i.value = kind === 'datetime' ? was.replace(' ', 'T').slice(0, 16) : was;
    const to = /^\[\[([^\]|#]+)[^\]]*\]\]$/.exec(was)?.[1], url = /^https?:\/\/\S+$/.test(was) ? was : '';
    return h('span', { cls: 'value' }, i, to && iconBtn('open', `Open ${to}`, () => this.o.open(to)), url && h('a', { href: url, target: '_blank', rel: 'noopener noreferrer', 'aria-label': 'Open the address' }, icon('open')),
      kind === 'text' && h('datalist', { id }, ...[...new Set(this.o.notes().flatMap(n => { const v = n.props?.[p.key]; return typeof v === 'string' && v ? [v] : []; }))].slice(0, 50).map(v => h('option', { value: v }))));
  }
  private text(s: string): Node | string { const to = /^\[\[([^\]|#]+)(?:[^\]|]*\|([^\]]+))?[^\]]*\]\]$/.exec(s); return to ? h('a', { href: '#', cls: `wiki${this.o.exists(to[1]) ? '' : ' missing'}`, onclick: (e: Event) => { e.preventDefault(); this.o.open(to[1]); } }, to[2] ?? to[1]) : s; }
  private keyMenu(at: HTMLElement, p: Prop, kind: PropKind) {
    menu(at, [{ label: 'Rename…', icon: 'text', run: () => void ask({ title: 'Rename this property', value: p.key, ok: 'Rename' }).then(v => { if (v && v !== p.key) this.set(p.key, p.value, v); }) },
      ...KINDS.map(([k, label]) => ({ label, on: k === kind, run: () => void this.o.setKind(p.key, k).then(() => { if (k === 'list' && !Array.isArray(p.value) && p.value !== null) this.set(p.key, [p.value]); else if (k === 'checkbox' && p.value === null) this.set(p.key, false); else this.show(this.md); }) })),
      { label: 'Remove', icon: 'trash', run: () => this.set(p.key, undefined) }].filter(x => !(p.deep && x.label !== 'Remove')));
  }
  async add() {
    const have = new Set(readProps(this.md).list.map(p => p.key)), known = propNames(this.o.notes()).filter(k => !have.has(k) && !HIDDEN.has(k)), md = this.md;
    const k = await ask({ title: 'Add a property', placeholder: 'Name, such as status or due', choices: q => { const l = known.filter(x => x.toLowerCase().includes(q.toLowerCase())).slice(0, 30).map(x => ({ label: x, value: x })); return q && !have.has(q) && !known.includes(q) ? [{ label: `New property “${q}”`, value: q }, ...l] : l; } });
    if (!k || md !== this.md) return;
    this.wanted = true;
    try { this.o.change(setProp(this.o.md(), k, kindOf(k, null, this.o.kinds(), this.o.notes()) === 'checkbox' ? false : null)); } catch (e) { toast((e as Error).message); return; }
    [...this.el.querySelectorAll<HTMLElement>('[data-key]')].find(x => x.dataset.key === k)?.focus();
  }
}

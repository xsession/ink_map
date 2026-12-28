import { BaseError, defaults, editBase, LAYOUTS, parseBase, runBase, show, valueOf, type Base, type Group, type View, type World } from './base.ts';
import { ask, h, iconBtn, menu, toast } from './dom.ts';
import { baseName, folderOf } from './links.ts';
import { kindOf, parseAs, PropError, setProp, showValue } from './props.ts';
import { modal } from './settings.ts';
import { monthGrid, showStored } from './dates.ts';
import { addDays, dayName } from './templates.ts';
import type { NoteInfo, PropKind, PropValue } from './types.ts';

export interface ViewHooks {
  notes(): NoteInfo[]; kinds(): Record<string, PropKind>; here: string;
  open(path: string): void; edit(path: string, f: (md: string) => string): Promise<void>; create(folder: string, props: Record<string, PropValue>, tags: string[]): Promise<void>;
  /** Save a changed definition; missing where the block cannot be changed. */
  save?(code: string): void;
  thumb(path: string): Promise<HTMLElement | null>; fail(e: unknown): void;
  /** Remembers which view is shown while the page is drawn again. */
  id: string;
}
const shown = new Map<string, { at: number; month?: Date }>(), alive = new Set<{ el: HTMLElement; draw(): void }>();
/** Draw all views again after notes have changed. */
export function redrawViews() { for (const v of alive) if (v.el.isConnected) { if (!v.el.contains(document.activeElement) || !(document.activeElement instanceof HTMLInputElement && document.activeElement.closest('.cell-edit'))) v.draw(); } else alive.delete(v); }

/** Names of all properties in use, the most common first. */
export function propNames(notes: Iterable<NoteInfo>): string[] { const n = new Map<string, number>(); for (const x of notes) if (!x.path.startsWith('Templates/')) for (const k of Object.keys(x.props ?? {})) if (k !== 'tags' && k !== 'template-for') n.set(k, (n.get(k) ?? 0) + 1); return [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(x => x[0]); }
const FILE_NAMES: Record<string, string> = { 'file.name': 'Name', 'file.folder': 'Notebook', 'file.mtime': 'Changed', 'file.tags': 'Tags', 'file.links': 'Links', 'file.backlinks': 'Linked from', 'file.path': 'Path' };
const nameOf = (k: string, b: Base) => b.names[k] ?? FILE_NAMES[k] ?? k.replace(/^formula\./, '');
/** Properties that can be written, unlike what is known about the file or worked out. */
const canWrite = (k: string) => !/^(file|formula)\./.test(k);

export function baseView(code: string, k: ViewHooks): HTMLElement {
  const el = h('div', { cls: 'base' });
  const state = shown.get(k.id) ?? { at: 0 };
  const run = (f: () => Promise<unknown> | unknown) => () => { void (async () => f())().catch(e => { if (e instanceof PropError || e instanceof BaseError) toast(e.message); else k.fail(e); }); };
  const change = (f: Parameters<typeof editBase>[1]) => { const next = editBase(code, f); k.save!(next); };
  const write = (n: NoteInfo, key: string, v: PropValue) => k.edit(n.path, md => setProp(md, key, v));

  /** A link to the note with its name. */
  const link = (n: NoteInfo) => h('a', { href: '#', cls: 'wiki', title: n.path, onclick: (e: Event) => { e.preventDefault(); k.open(n.path); } }, baseName(n.path));
  /** Turn `[[Note|text]]` in a value into its text. */
  const pretty = (s: string) => showStored(s.replace(/\[\[(?:[^\]|]*\|)?([^\]]+)\]\]/g, '$1'));
  function cell(n: NoteInfo, key: string, w: World): HTMLElement | string {
    if (key === 'file.name' || key === 'file.basename') return link(n);
    const v = valueOf(key, n, w);
    if (!canWrite(key) || n.locked) return key.startsWith('file.') && key.endsWith('time') ? showStored(show(v).slice(0, 16)) : pretty(show(v));
    const own = n.props?.[key], kind = kindOf(key, own, k.kinds(), k.notes());
    if (kind === 'checkbox') return h('input', { type: 'checkbox', checked: own === true, 'aria-label': `${key} of ${baseName(n.path)}`, onchange: (e: Event) => run(() => write(n, key, (e.target as HTMLInputElement).checked))() });
    const b = h('button', { type: 'button', cls: 'cell', 'aria-label': `${key} of ${baseName(n.path)}: ${showValue(own) || 'empty'}`, onclick: () => edit(b, n, key, kind, own) }, pretty(showValue(own)));
    return b;
  }
  function edit(b: HTMLElement, n: NoteInfo, key: string, kind: PropKind, own: PropValue | undefined) {
    const was = showValue(own), list = `v-${Math.random().toString(36).slice(2)}`, all = [...new Set(k.notes().flatMap(x => { const v = x.props?.[key]; return v === undefined || v === null || typeof v === 'boolean' || Array.isArray(v) ? [] : [String(v)]; }))].slice(0, 50);
    let over = false;
    const end = (keep: boolean) => { if (over) return; over = true; const s = i.value; if (!keep || s === was) { box.replaceWith(b); if (!keep) b.focus(); return; } run(async () => { try { const v = parseAs(kind, s); box.replaceWith(b); await write(n, key, v); } finally { if (box.isConnected) box.replaceWith(b); } })(); };
    const i = h('input', { type: kind === 'date' ? 'date' : kind === 'datetime' ? 'datetime-local' : 'text', inputmode: kind === 'number' ? 'decimal' : undefined, 'aria-label': key, list: kind === 'text' ? list : undefined, onblur: () => end(true), onkeydown: (e: KeyboardEvent) => { e.stopPropagation(); if (e.key === 'Enter') end(true); if (e.key === 'Escape') { e.preventDefault(); end(false); } } });
    i.value = kind === 'datetime' ? was.replace(' ', 'T').slice(0, 16) : was;
    const box = h('span', { cls: 'cell-edit' }, i, kind === 'text' && h('datalist', { id: list }, ...all.map(v => h('option', { value: v }))));
    b.replaceWith(box); i.focus(); if (i.type === 'text') i.select();
  }
  /** Fields below the name on a card. */
  const fields = (n: NoteInfo, v: View, b: Base, w: World, skip = '') => v.order.filter(x => !/^file\.(base)?name$/.test(x) && x !== skip).flatMap(x => { const raw = show(valueOf(x, n, w)), t = pretty(x === 'file.mtime' ? raw.slice(0, 10) : raw); return t ? [h('small', {}, h('i', {}, nameOf(x, b) + ' '), t)] : []; });

  function table(v: View, b: Base, r: ReturnType<typeof runBase>) {
    const cols = v.order.length ? v.order : ['file.name'];
    const heads = cols.map(c => { const s = v.sort[0]?.property === c ? v.sort[0].direction : '', name = nameOf(c, b);
      return h('th', { 'aria-sort': s ? (s === 'ASC' ? 'ascending' : 'descending') : undefined }, k.save ? h('button', { type: 'button', title: `Sort by ${name}`, onclick: run(() => change(d => { if (s === 'DESC') d.deleteIn(['views', state.at, 'sort']); else d.setIn(['views', state.at, 'sort'], d.createNode([{ property: c, direction: s ? 'DESC' : 'ASC' }])); })) }, name, s && (s === 'ASC' ? ' ↑' : ' ↓')) : name); });
    const line = (n: NoteInfo) => h('tr', {}, ...cols.map(c => { const x = cell(n, c, r.world); return h('td', { cls: typeof n.props?.[c] === 'number' ? 'num' : undefined }, x); }));
    return h('div', { cls: 'base-scroll' }, h('table', {}, h('thead', {}, h('tr', {}, ...heads)), h('tbody', {}, ...(v.groupBy ? r.groups.flatMap(g => [h('tr', { cls: 'group' }, h('th', { colspan: String(cols.length) }, pretty(g.key ?? 'None'), h('small', {}, ` ${g.rows.length}`))), ...g.rows.map(line)]) : r.rows.map(line)))));
  }
  /** Let something be dragged by its note, and dropped on `el`. */
  const drag = (x: HTMLElement, n: NoteInfo) => { x.draggable = true; x.addEventListener('dragstart', e => { e.dataTransfer?.setData('application/x-inkmap', n.path); e.dataTransfer?.setData('text/plain', `[[${baseName(n.path)}]]`); e.stopPropagation(); }); };
  const drop = (x: HTMLElement, f: (n: NoteInfo) => Promise<unknown>) => {
    x.addEventListener('dragover', e => { if (e.dataTransfer?.types.includes('application/x-inkmap')) { e.preventDefault(); e.stopPropagation(); x.classList.add('over'); } });
    x.addEventListener('dragleave', e => { if (!x.contains(e.relatedTarget as Node)) x.classList.remove('over'); });
    x.addEventListener('drop', e => { const p = e.dataTransfer?.getData('application/x-inkmap'), n = p && k.notes().find(y => y.path === p); x.classList.remove('over'); if (!n) return; e.preventDefault(); e.stopPropagation(); if (n.locked) { toast('This note has its own password, so it cannot be changed here.'); return; } run(() => f(n))(); });
  };
  function kanban(v: View, b: Base, r: ReturnType<typeof runBase>) {
    const by = v.groupBy?.property;
    if (!by) return h('p', { cls: 'muted' }, 'A board needs a property to make columns from. ', k.save && h('button', { type: 'button', cls: 'txt', onclick: run(() => viewDialog()) }, 'Choose one'));
    const fixed = !canWrite(by), value = (g: Group): PropValue => (g.key === null ? null : typeof g.value === 'number' || typeof g.value === 'boolean' || typeof g.value === 'string' || Array.isArray(g.value) ? (g.value as PropValue) : g.key);
    const groups = r.groups.some(g => g.key === null) || fixed ? r.groups : [...r.groups, { key: null, value: null, rows: [] }];
    return h('div', { cls: 'base-scroll' }, h('div', { cls: 'kanban' }, ...groups.map(g => {
      const col = h('section', { 'aria-label': g.key ?? 'None' }, h('header', {}, h('b', {}, pretty(g.key ?? 'None')), h('small', {}, String(g.rows.length)), !fixed && iconBtn('plus', `New note in ${g.key ?? 'None'}`, run(() => create(b, v, { [by]: value(g) })))),
        ...g.rows.map(n => {
          const c = h('article', {}, link(n), !fixed && !n.locked && iconBtn('more', `Move ${baseName(n.path)}`, e => menu(e.currentTarget as HTMLElement, groups.map(t => ({ label: pretty(t.key ?? 'None'), on: t === g, run: run(() => write(n, by, value(t))) })))), ...fields(n, v, b, r.world, by));
          if (!fixed) drag(c, n); return c;
        }));
      if (!fixed) drop(col, async n => { if (!g.rows.includes(n)) await write(n, by, value(g)); });
      return col;
    }), k.save && !fixed && h('button', { type: 'button', cls: 'txt add-col', onclick: run(async () => { const s = await ask({ title: 'New column', placeholder: `Value of ${by}`, ok: 'Add' }); if (s) change(d => d.setIn(['views', state.at, 'groupOrder'], d.createNode([...new Set([...groups.map(g => g.key).filter(x => x !== null), s])]))); }) }, '+ Column')));
  }
  function calendar(v: View, b: Base, r: ReturnType<typeof runBase>) {
    const by = v.date;
    if (!by) return h('p', { cls: 'muted' }, 'A calendar needs a property with a date. ', k.save && h('button', { type: 'button', cls: 'txt', onclick: run(() => viewDialog()) }, 'Choose one'));
    const at = state.month ??= new Date(), y = at.getFullYear(), m = at.getMonth(), first = new Date(y, m, 1), { start, weeks } = monthGrid(y, m), now = dayName(new Date());
    const days = new Map<string, NoteInfo[]>(); let none = 0;
    for (const n of r.rows) { const d = show(valueOf(by, n, r.world)).slice(0, 10); if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) { none++; continue; } if (!days.has(d)) days.set(d, []); days.get(d)!.push(n); }
    const go = (n: number) => { state.month = n ? new Date(y, m + n, 1) : new Date(); draw(); }, fixed = !canWrite(by);
    return h('div', {}, h('div', { cls: 'cal-head' }, h('b', {}, first.toLocaleDateString([], { month: 'long', year: 'numeric' })), iconBtn('prev', 'Earlier month', () => go(-1)), h('button', { type: 'button', cls: 'txt', onclick: () => go(0) }, 'This month'), iconBtn('next', 'Later month', () => go(1)), none > 0 && h('small', { cls: 'muted' }, `${none} without a date`)),
      h('div', { cls: 'cal' }, ...Array.from({ length: 7 }, (_, i) => h('span', {}, addDays(start, i).toLocaleDateString([], { weekday: 'short' }))), ...Array.from({ length: weeks * 7 }, (_, i) => {
        const d = addDays(start, i), name = dayName(d), c = h('div', { cls: d.getMonth() === m ? '' : 'other', 'aria-current': name === now ? 'date' : undefined }, h('b', {}, String(d.getDate())), !fixed && iconBtn('plus', `New note for ${name}`, run(() => create(b, v, { [by]: name }))), ...(days.get(name) ?? []).map(n => { const l = link(n); if (!fixed && !n.locked) drag(l, n); return l; }));
        if (!fixed) drop(c, async n => { const old = showValue(n.props?.[by]); if (old.slice(0, 10) !== name) await write(n, by, name + (/^\d{4}-\d{2}-\d{2}[T ]/.test(old) ? old.slice(10) : '')); });
        return c;
      })));
  }
  function cards(v: View, b: Base, r: ReturnType<typeof runBase>) {
    const one = (n: NoteInfo) => { const pic = h('div', { cls: 'pic-slot' }); if (n.strokes || n.items || n.holds?.length) void k.thumb(n.path).then(x => { if (x) pic.replaceChildren(x); }, () => {}); return h('article', {}, pic, link(n), ...fields(n, v, b, r.world)); };
    return v.groupBy ? h('div', {}, ...r.groups.flatMap(g => [h('h4', {}, g.key ?? 'None'), h('div', { cls: 'base-cards' }, ...g.rows.map(one))])) : h('div', { cls: 'base-cards' }, ...r.rows.map(one));
  }
  const listed = (v: View, b: Base, r: ReturnType<typeof runBase>) => { const ul = (rows: NoteInfo[]) => h('ul', {}, ...rows.map(n => h('li', {}, link(n), ' ', ...fields(n, v, b, r.world)))); return v.groupBy ? h('div', {}, ...r.groups.flatMap(g => [h('h4', {}, g.key ?? 'None'), ul(g.rows)])) : ul(r.rows); };
  const create = (b: Base, v: View, more: Record<string, PropValue> = {}) => { const d = defaults(b, v); return k.create(d.folder || folderOf(k.here), { ...d.props, ...Object.fromEntries(Object.entries(more).filter(([, x]) => x !== null)) }, d.tags); };

  /** Name, layout, fields and order of the shown view. */
  function viewDialog() {
    const b = parseBase(code), v = b.views[state.at], all = [...new Set([...v.order, 'file.name', ...propNames(k.notes()), ...Object.keys(b.formulas).map(f => 'formula.' + f), 'file.folder', 'file.mtime', 'file.tags'])];
    const pick = (label: string, keys: string[], value: string, none: string) => { const s = h('select', {}, h('option', { value: '' }, none), ...[...new Set([...(value ? [value] : []), ...keys])].map(x => h('option', { value: x }, nameOf(x, b)))); s.value = value; return [h('label', { cls: 'field' }, h('span', {}, label), s), s] as const; };
    return modal('View', close => {
      const name = h('input', { type: 'text', value: v.name }), type = h('select', {}, ...LAYOUTS.map(([x, l]) => h('option', { value: x }, l)), ...(LAYOUTS.some(l => l[0] === v.type) ? [] : [h('option', { value: v.type }, v.type)])); type.value = v.type;
      const dates = all.filter(x => canWrite(x) && ['date', 'datetime'].includes(kindOf(x, null, k.kinds(), k.notes())));
      const [groupL, group] = pick('Group by; the columns of a board', all.filter(x => x !== 'file.name'), v.groupBy?.property ?? '', 'Not grouped'), [dateL, date] = pick('Date for the calendar', [...dates, 'file.mtime'], v.date ?? dates[0] ?? '', 'None'), [sortL, sort] = pick('Sort by', all, v.sort[0]?.property ?? '', 'Name');
      const down = h('input', { type: 'checkbox', checked: v.sort[0]?.direction === 'DESC' }), order = [...v.order], list = h('div', { cls: 'field-list' });
      const drawList = () => list.replaceChildren(...[...order, ...all.filter(x => !order.includes(x))].map(x => { const i = order.indexOf(x), on = i >= 0; return h('div', {}, h('label', { cls: 'check' }, h('input', { type: 'checkbox', checked: on, onchange: () => { if (on) order.splice(i, 1); else order.push(x); drawList(); } }), nameOf(x, b)), on && i > 0 && iconBtn('prev', `Move ${nameOf(x, b)} forward`, () => { order.splice(i, 1); order.splice(i - 1, 0, x); drawList(); })); }));
      drawList();
      return [h('form', { onsubmit: (e: Event) => { e.preventDefault(); close(); run(() => change(d => {
        const at = (x: string) => ['views', state.at, x], put = (x: string, y: unknown) => (y === undefined ? d.deleteIn(at(x)) : d.setIn(at(x), d.createNode(y)));
        put('type', type.value); put('name', name.value.trim() || LAYOUTS.find(l => l[0] === type.value)?.[1] || 'View'); put('order', order);
        if (sort.value !== (v.sort[0]?.property ?? '') || down.checked !== (v.sort[0]?.direction === 'DESC')) put('sort', sort.value ? [{ property: sort.value, direction: down.checked ? 'DESC' : 'ASC' }, ...v.sort.slice(1).filter(s => s.property !== sort.value)] : undefined);
        if (group.value !== (v.groupBy?.property ?? '')) { put('groupBy', group.value ? { property: group.value, direction: 'ASC' } : undefined); put('groupOrder', undefined); }
        if (type.value === 'calendar') put('date', date.value || undefined);
      }))(); } }, h('label', { cls: 'field' }, h('span', {}, 'Name'), name), h('label', { cls: 'field' }, h('span', {}, 'Layout'), type), groupL, dateL, sortL, h('label', { cls: 'check' }, down, 'Largest or latest first'), h('div', { cls: 'field' }, h('span', {}, 'Fields'), list),
        h('div', { cls: 'row' }, b.views.length > 1 && h('button', { type: 'button', onclick: () => { close(); const at = state.at; state.at = 0; run(() => change(d => d.deleteIn(['views', at])))(); } }, 'Remove this view'), h('button', { cls: 'primary' }, 'Save')))];
    }, true);
  }
  /** Conditions of the shown view as rows; anything else stays as an expression. */
  function filterDialog() {
    const b = parseBase(code), v = b.views[state.at], f = v.filters, simple = f === undefined || typeof f === 'string' || (Object.keys(f).length === 1 && !!f.and?.every(x => typeof x === 'string'));
    const OPS: [string, string, (k: string, v: string) => string][] = [['is', 'is', (k, v) => `${k} == ${v}`], ['not', 'is not', (k, v) => `${k} != ${v}`], ['has', 'contains', (k, v) => `${k}.contains(${v})`], ['more', 'is more than, or after', (k, v) => `${k} > ${v}`], ['less', 'is less than, or before', (k, v) => `${k} < ${v}`], ['empty', 'is empty', k => `${k}.isEmpty()`], ['full', 'is not empty', k => `!${k}.isEmpty()`]];
    const key = (x: string) => (/^[\p{L}_][\p{L}\p{N}_]*$/u.test(x) || x.startsWith('file.') ? x : `note[${JSON.stringify(x)}]`);
    const lines: string[] = f === undefined ? [] : typeof f === 'string' ? [f] : (f.and as string[]) ?? [];
    return modal('Filter', close => {
      if (!simple) return [h('p', {}, 'This filter combines conditions with “or” or “not”. Change it in the text of the page.')];
      const box = h('div', { cls: 'conditions' }), problem = h('p', { cls: 'error' });
      const draw = () => box.replaceChildren(...lines.map((l, i) => h('div', {}, h('input', { type: 'text', value: l, 'aria-label': 'Condition', spellcheck: 'false', oninput: (e: Event) => { lines[i] = (e.target as HTMLInputElement).value; } }), iconBtn('close', 'Remove', () => { lines.splice(i, 1); draw(); }))));
      draw();
      const names = ['notebook', 'tag', ...propNames(k.notes()), 'file.name'], prop = h('select', { 'aria-label': 'Property' }, ...names.map((x, i) => h('option', { value: x }, i === 0 ? 'In notebook' : i === 1 ? 'Has tag' : nameOf(x, b)))), op = h('select', { 'aria-label': 'Comparison' }, ...OPS.map(([x, l]) => h('option', { value: x }, l))), val = h('input', { type: 'text', 'aria-label': 'Value', placeholder: 'Value' });
      const fit = () => { op.hidden = prop.selectedIndex < 2; val.hidden = !op.hidden && ['empty', 'full'].includes(op.value); }; prop.onchange = op.onchange = fit; fit();
      const add = () => {
        const s = val.value.trim(), q = JSON.stringify(s), kind = kindOf(prop.value, null, k.kinds(), k.notes());
        if (!val.hidden && !s) return;
        lines.push(prop.selectedIndex === 0 ? `file.inFolder(${q})` : prop.selectedIndex === 1 ? `file.hasTag(${q})` : OPS.find(o => o[0] === op.value)![2](key(prop.value), kind === 'number' && Number.isFinite(Number(s)) && s ? s : kind === 'checkbox' && /^(true|false)$/.test(s) ? s : q)); val.value = ''; draw();
      };
      return [b.filters !== undefined && h('p', { cls: 'muted' }, 'The text of this block also holds conditions for all its views. They stay as they are.'), box, h('div', { cls: 'add-condition' }, prop, op, val, h('button', { type: 'button', cls: 'txt', onclick: add }, 'Add')), problem, h('div', { cls: 'row' }, h('button', { type: 'button', cls: 'primary', onclick: () => {
        add(); const keep = lines.map(l => l.trim()).filter(Boolean);
        try { const next = editBase(code, d => (keep.length ? d.setIn(['views', state.at, 'filters'], d.createNode({ and: keep })) : d.deleteIn(['views', state.at, 'filters']))), nb = parseBase(next); runBase(nb, nb.views[state.at], k.notes(), k.here); close(); k.save!(next); } catch (e) { problem.textContent = (e as Error).message; }
      } }, 'Save'))];
    }, true);
  }
  function draw() {
    let b: Base;
    try { b = parseBase(code); } catch (e) { el.replaceChildren(h('p', { cls: 'error' }, `This view cannot be read. ${(e as Error).message}`)); return; }
    state.at = Math.min(state.at, b.views.length - 1); shown.set(k.id, state);
    const v = b.views[state.at], layout = LAYOUTS.find(l => l[0] === v.type)?.[0], left = el.querySelector('.base-scroll')?.scrollLeft ?? 0;
    const bar = h('div', { cls: 'base-bar' }, h('div', { cls: 'base-tabs' }, ...b.views.map((x, i) => h('button', { type: 'button', 'aria-pressed': String(i === state.at), onclick: () => { state.at = i; draw(); } }, x.name || LAYOUTS.find(l => l[0] === x.type)?.[1] || x.type)), k.save && iconBtn('plus', 'Add a view', e => menu(e.currentTarget as HTMLElement, LAYOUTS.map(([t, l]) => ({ label: l, run: run(() => { state.at = b.views.length; const day = propNames(k.notes()).find(x => ['date', 'datetime'].includes(kindOf(x, null, k.kinds(), k.notes()))); change(d => d.addIn(['views'], d.createNode({ type: t, name: l, order: v.order, ...(t === 'kanban' && { groupBy: { property: v.groupBy?.property ?? 'status', direction: 'ASC' } }), ...(t === 'calendar' && { date: v.date ?? day ?? 'date' }), ...(v.filters !== undefined && { filters: v.filters }) }))); }) }))))),
      k.save && iconBtn('filter', 'Filter', run(filterDialog)), k.save && iconBtn('gear', 'Fields, layout and order', run(viewDialog)), iconBtn('plus', 'New note in this view', run(() => create(b, v))));
    try {
      if (!layout) throw new BaseError(`InkMap cannot show the layout “${v.type}”. It knows ${LAYOUTS.map(l => l[0]).join(', ')}.`);
      const r = runBase(b, v, k.notes(), k.here), count = `${r.total} ${r.total === 1 ? 'note' : 'notes'}${r.rows.length < r.total ? `, ${r.rows.length} shown` : ''}`;
      el.replaceChildren(bar, r.total || layout === 'kanban' || layout === 'calendar' ? { table, kanban, calendar, cards, list: listed }[layout as 'table'](v, b, r) : h('p', { cls: 'muted' }, 'No notes match this view.'), h('small', { cls: 'base-count' }, count));
      const s = el.querySelector('.base-scroll'); if (s) s.scrollLeft = left;
    } catch (e) { if (!(e instanceof BaseError)) console.error(e); el.replaceChildren(bar, h('p', { cls: 'error' }, e instanceof BaseError ? e.message : 'This view cannot be shown.')); }
  }
  // A click or key inside must not reach the page around it, where it would start editing or drawing.
  for (const t of ['click', 'dblclick', 'pointerdown', 'keydown']) el.addEventListener(t, e => { if (!(t === 'keydown' && (e as KeyboardEvent).altKey)) e.stopPropagation(); });
  alive.add({ el, draw }); draw();
  return el;
}
/** The block a new view starts with. */
export const newBase = (o: { folder?: string; type?: string; name?: string; status?: boolean }) => ['```base', ...(o.folder ? ['filters:', '  and:', `    - file.inFolder(${JSON.stringify(o.folder)})`] : []), 'views:', `  - type: ${o.type ?? 'table'}`, `    name: ${o.name ?? 'Table'}`, '    order:', '      - file.name', ...(o.status ? ['      - status'] : []), ...(o.type === 'kanban' ? ['    groupBy:', '      property: status', '      direction: ASC', '    groupOrder: [open, doing, done]'] : []), ...(o.type === 'calendar' ? ['    date: date'] : []), '```'].join('\n');

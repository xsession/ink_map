import { isMap, parseDocument, type Document } from 'yaml';
import { baseName, folderOf, resolveNote, underTag } from './links.ts';
import type { NoteInfo, PropValue } from './types.ts';

/**
 * Tables, boards and calendars over notes, written as Obsidian's `base` code block. InkMap reads the
 * part below. Anything else is reported, never skipped, so that a view cannot quietly show wrong notes.
 */
export class BaseError extends Error {}
export type Filter = string | { and?: Filter[]; or?: Filter[]; not?: Filter[] };
export interface Sort { property: string; direction: 'ASC' | 'DESC' }
export interface View { type: string; name: string; order: string[]; sort: Sort[]; groupBy?: Sort; groupOrder?: (string | null)[]; filters?: Filter; limit?: number;
  /** InkMap's calendar: the property with the day. */
  date?: string }
export interface Base { filters?: Filter; formulas: Record<string, string>; names: Record<string, string>; views: View[] }
export const LAYOUTS: [string, string][] = [['table', 'Table'], ['kanban', 'Board'], ['calendar', 'Calendar'], ['cards', 'Cards'], ['list', 'List']];

const obj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
/** One name for each property: `note.x` becomes `x`. */
export const plainKey = (k: string) => k.replace(/^note\.(?=.)/, '').replace(/^note\["(.*)"\]$/, '$1');
function filterOf(v: unknown): Filter | undefined {
  if (v === undefined || v === null || v === '') return undefined;
  if (typeof v === 'string') return v;
  if (!obj(v)) throw new BaseError('A filter must be text, or a list under “and”, “or” or “not”');
  const out: Filter = {};
  for (const [k, x] of Object.entries(v)) {
    if (k !== 'and' && k !== 'or' && k !== 'not') throw new BaseError(`Unknown word in a filter: ${k}`);
    out[k] = (Array.isArray(x) ? x : [x]).map(filterOf).filter(f => f !== undefined);
  }
  return out;
}
const sortOf = (v: unknown): Sort | undefined => typeof v === 'string' ? { property: plainKey(v), direction: 'ASC' } : obj(v) && typeof v.property === 'string' ? { property: plainKey(v.property), direction: v.direction === 'DESC' ? 'DESC' : 'ASC' } : undefined;
export function parseBase(code: string): Base {
  const d = parseDocument(code);
  if (d.errors.length) throw new BaseError(d.errors[0].message.split('\n')[0]);
  const o = (d.toJS({ maxAliasCount: 50 }) ?? {}) as unknown;
  if (!obj(o)) throw new BaseError('A view starts with “views:”');
  const views = (Array.isArray(o.views) ? o.views : []).filter(obj).map((v): View => {
    const g = sortOf(v.groupBy);
    return { type: String(v.type ?? 'table'), name: String(v.name ?? ''), order: Array.isArray(v.order) ? v.order.map(x => plainKey(String(x))) : ['file.name'], sort: (Array.isArray(v.sort) ? v.sort : []).map(sortOf).filter(s => !!s),
      ...(g && { groupBy: g }), ...(Array.isArray(v.groupOrder) && { groupOrder: v.groupOrder.map(x => (x === null ? null : String(x))) }), ...(filterOf(v.filters) !== undefined && { filters: filterOf(v.filters) }),
      ...(Number(v.limit) > 0 && { limit: Number(v.limit) }), ...(typeof v.date === 'string' && { date: plainKey(v.date) }) };
  });
  return { ...(filterOf(o.filters) !== undefined && { filters: filterOf(o.filters) }), formulas: obj(o.formulas) ? Object.fromEntries(Object.entries(o.formulas).map(([k, v]) => [k, String(v)])) : {},
    names: obj(o.properties) ? Object.fromEntries(Object.entries(o.properties).flatMap(([k, v]) => (obj(v) && typeof v.displayName === 'string' ? [[plainKey(k), v.displayName]] : []))) : {},
    views: views.length ? views : [{ type: 'table', name: '', order: ['file.name'], sort: [] }] };
}
/** Change the YAML of a base and keep the comments and settings InkMap does not know. */
export function editBase(code: string, change: (d: Document) => void): string {
  const d = parseDocument(code);
  if (d.errors.length) throw new BaseError(d.errors[0].message.split('\n')[0]);
  if (!isMap(d.contents)) d.contents = d.createNode({}) as never;
  if (!d.has('views')) d.set('views', d.createNode([{ type: 'table', name: 'Table' }]));
  change(d);
  return d.toString({ lineWidth: 0, flowCollectionPadding: false }).trimEnd();
}

// ---- expressions ---------------------------------------------------------------------
type Node = { t: 'val'; v: Val } | { t: 'id'; n: string } | { t: 'get'; o: Node; k: Node } | { t: 'call'; f: Node; a: Node[] } | { t: 'not' | 'neg'; a: Node } | { t: 'op'; o: string; a: Node; b: Node } | { t: 'list'; a: Node[] };
class Span { ms: number; months: number; constructor(ms: number, months: number) { this.ms = ms; this.months = months; } }
const FILE = Symbol('file'), NOTE = Symbol('note'), FORMULA = Symbol('formula');
type Val = string | number | boolean | null | Date | Span | Val[] | typeof FILE | typeof NOTE | typeof FORMULA;
const LEVEL: Record<string, number> = { '||': 1, '&&': 2, '==': 3, '!=': 3, '<': 4, '>': 4, '<=': 4, '>=': 4, '+': 5, '-': 5, '*': 6, '/': 6, '%': 6 };
const parsed = new Map<string, Node>();
export function parseExpr(src: string): Node {
  const known = parsed.get(src); if (known) return known;
  const toks: { k: 'str' | 'num' | 'id' | 'op'; s: string }[] = [], re = /\s+|"((?:\\.|[^"\\])*)"|'((?:\\.|[^'\\])*)'|(\d+(?:\.\d+)?)|([\p{L}_$][\p{L}\p{N}_$]*)|(\|\||&&|==|!=|<=|>=|[-+*/%<>!().,[\]])/uy;
  while (re.lastIndex < src.length) {
    const at = re.lastIndex, m = re.exec(src);
    if (!m) throw new BaseError(`“${src}” is not understood from “${src.slice(at, at + 12)}” on`);
    const str = m[1] ?? m[2];
    if (str !== undefined) toks.push({ k: 'str', s: str.replace(/\\(.)/g, '$1') }); else if (m[3]) toks.push({ k: 'num', s: m[3] }); else if (m[4]) toks.push({ k: 'id', s: m[4] }); else if (m[5]) toks.push({ k: 'op', s: m[5] });
  }
  let i = 0, deep = 0;
  const is = (s: string) => toks[i]?.k === 'op' && toks[i].s === s, need = (s: string) => { if (!is(s)) throw new BaseError(`“${src}”: ${s} is missing`); i++; };
  const args = (end: string) => { const a: Node[] = []; while (!is(end)) { a.push(expr(1)); if (!is(end)) need(','); } i++; return a; };
  const unary = (): Node => {
    if (++deep > 60) throw new BaseError('A filter is too deeply nested');
    try {
      if (is('!')) { i++; return { t: 'not', a: unary() }; } if (is('-')) { i++; return { t: 'neg', a: unary() }; }
      const t = toks[i++]; let n: Node;
      if (!t) throw new BaseError(`“${src}” breaks off`);
      if (t.k === 'str') n = { t: 'val', v: t.s }; else if (t.k === 'num') n = { t: 'val', v: Number(t.s) };
      else if (t.k === 'id') n = t.s === 'true' || t.s === 'false' ? { t: 'val', v: t.s === 'true' } : t.s === 'null' ? { t: 'val', v: null } : { t: 'id', n: t.s };
      else if (t.s === '(') { n = expr(1); need(')'); } else if (t.s === '[') n = { t: 'list', a: args(']') }; else throw new BaseError(`“${src}”: ${t.s} is not expected here`);
      for (;;) {
        if (is('.')) { i++; const k = toks[i++]; if (k?.k !== 'id') throw new BaseError(`“${src}”: a name is missing after the dot`); n = { t: 'get', o: n, k: { t: 'val', v: k.s } }; }
        else if (is('[')) { i++; const k = expr(1); need(']'); n = { t: 'get', o: n, k }; } else if (is('(')) { i++; n = { t: 'call', f: n, a: args(')') }; } else return n;
      }
    } finally { deep--; }
  };
  const expr = (min: number): Node => { let a = unary(); for (;;) { const t = toks[i], l = t?.k === 'op' ? LEVEL[t.s] : undefined; if (!l || l < min) return a; i++; a = { t: 'op', o: t.s, a, b: expr(l + 1) }; } };
  const n = expr(1);
  if (i < toks.length) throw new BaseError(`“${src}”: ${toks[i].s} is not expected here`);
  if (parsed.size > 500) parsed.clear();
  parsed.set(src, n); return n;
}

export interface World { notes: NoteInfo[]; here?: string; now: Date; formulas: Record<string, string>; links: Map<string, string | null> }
const DAY = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?$/;
const toDate = (v: Val): Date | null => { if (v instanceof Date) return v; const m = typeof v === 'string' && DAY.exec(v); return m ? new Date(+m[1], +m[2] - 1, +m[3], +(m[4] ?? 0), +(m[5] ?? 0), +(m[6] ?? 0)) : null; };
function toSpan(v: Val): Span | null {
  if (v instanceof Span) return v;
  const m = typeof v === 'string' && /^\s*(-?\d+(?:\.\d+)?)\s*([A-Za-z]+)\s*$/.exec(v); if (!m) return null;
  const n = Number(m[1]), u = m[2] === 'M' ? 'month' : m[2].toLowerCase().replace(/(..)s$/, '$1');
  const ms = ({ s: 1e3, second: 1e3, m: 6e4, minute: 6e4, h: 36e5, hour: 36e5, d: 864e5, day: 864e5, w: 6048e5, week: 6048e5 } as Record<string, number>)[u];
  return ms ? new Span(n * ms, 0) : u === 'month' ? new Span(0, n) : u === 'y' || u === 'year' ? new Span(0, 12 * n) : null;
}
const add = (d: Date, s: Span, way: number) => { const o = new Date(d); if (s.months) o.setMonth(o.getMonth() + way * s.months); if (s.ms % 864e5 === 0) o.setDate(o.getDate() + way * s.ms / 864e5); else o.setTime(o.getTime() + way * s.ms); return o; };
const empty = (v: Val) => v === null || v === '' || (Array.isArray(v) && !v.length);
const truth = (v: Val) => !empty(v) && v !== false && v !== 0;
const two = (n: number) => String(n).padStart(2, '0');
export function show(v: Val | undefined): string {
  if (v === null || v === undefined || typeof v === 'symbol') return '';
  if (v instanceof Date) return `${v.getFullYear()}-${two(v.getMonth() + 1)}-${two(v.getDate())}${v.getHours() || v.getMinutes() ? ` ${two(v.getHours())}:${two(v.getMinutes())}` : ''}`;
  if (v instanceof Span) return v.months ? `${v.months} months` : `${Math.round(v.ms / 864e4) / 10} days`;
  return Array.isArray(v) ? v.map(show).join(', ') : String(v);
}
/** Order for sorting; empty values are handled by the caller. */
export function order(a: Val, b: Val): number {
  const x = toDate(a), y = toDate(b); if (x && y) return x.getTime() - y.getTime();
  if (a instanceof Span && b instanceof Span) return a.ms + a.months * 2629746e3 - b.ms - b.months * 2629746e3;
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  return show(a).localeCompare(show(b), undefined, { numeric: true, sensitivity: 'base' });
}
function same(a: Val, b: Val): boolean {
  if (a instanceof Date || b instanceof Date) { const x = toDate(a), y = toDate(b); return !!x && !!y && x.getTime() === y.getTime(); }
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => same(x, b[i]));
  return a === b || (empty(a) && empty(b));
}
/** The value of `file.x`, `formula.x` or a property of a note. */
export function valueOf(key: string, n: NoteInfo, w: World, busy: string[] = []): Val {
  if (key.startsWith('file.')) return fileValue(key.slice(5), n, w);
  if (key.startsWith('formula.')) {
    const k = key.slice(8);
    if (!Object.hasOwn(w.formulas, k)) throw new BaseError(`There is no formula “${k}”`);
    if (busy.includes(k)) throw new BaseError(`The formula “${k}” needs its own result`);
    return evaluate(parseExpr(w.formulas[k]), n, w, [...busy, k]);
  }
  return n.props && Object.hasOwn(n.props, key) ? (n.props[key] as Val) : null;
}
function fileValue(k: string, n: NoteInfo, w: World): Val {
  switch (k) {
    case 'name': case 'basename': return baseName(n.path);
    case 'path': return n.path + '.md'; case 'folder': return folderOf(n.path); case 'ext': return 'md';
    case 'mtime': return new Date(n.mtime); case 'tags': return n.tags.map(t => '#' + t); case 'links': return n.links;
    case 'backlinks': return w.notes.filter(x => x.links.some(l => target(l, w) === n.path)).map(x => x.path);
    default: throw new BaseError(`InkMap does not know file.${k}`);
  }
}
const target = (l: string, w: World) => { let t = w.links.get(l); if (t === undefined) w.links.set(l, t = resolveNote(l.replace(/^\[\[|(?:[|#].*)?\]\]$/g, '').replace(/\.md$/i, ''), w.notes)); return t; };
export function evaluate(x: Node, n: NoteInfo, w: World, busy: string[] = []): Val {
  const ev = (y: Node) => evaluate(y, n, w, busy);
  switch (x.t) {
    case 'val': return x.v; case 'list': return x.a.map(ev);
    case 'not': return !truth(ev(x.a)); case 'neg': { const v = ev(x.a); return typeof v === 'number' ? -v : null; }
    case 'id': return x.n === 'file' ? FILE : x.n === 'note' ? NOTE : x.n === 'formula' ? FORMULA : x.n === 'this' ? (w.here ?? null) : valueOf(x.n, n, w, busy);
    case 'get': {
      const o = ev(x.o), k = ev(x.k);
      if (o === FILE) return fileValue(show(k), n, w); if (o === NOTE) return valueOf2(show(k), n); if (o === FORMULA) return valueOf('formula.' + show(k), n, w, busy);
      if (Array.isArray(o) && typeof k === 'number') return o.at(k) ?? null;
      if (k === 'length') return typeof o === 'string' || Array.isArray(o) ? o.length : 0;
      const d = toDate(o), part = d && ({ year: d.getFullYear(), month: d.getMonth() + 1, day: d.getDate(), hour: d.getHours(), minute: d.getMinutes() } as Record<string, number>)[show(k)];
      if (part !== null && part !== undefined) return part;
      if (o instanceof Span && k === 'days') return o.ms / 864e5;
      if (o === null) return null;
      throw new BaseError(`InkMap does not know “.${show(k)}”`);
    }
    case 'op': {
      if (x.o === '&&') return truth(ev(x.a)) && truth(ev(x.b)); if (x.o === '||') return truth(ev(x.a)) || truth(ev(x.b));
      const a = ev(x.a), b = ev(x.b);
      if (x.o === '==') return same(a, b); if (x.o === '!=') return !same(a, b);
      if (/[<>]/.test(x.o)) { if (empty(a) || empty(b)) return false; const c = order(a, b); return x.o === '<' ? c < 0 : x.o === '>' ? c > 0 : x.o === '<=' ? c <= 0 : c >= 0; }
      if (x.o === '+' || x.o === '-') {
        const d = a instanceof Date || !(typeof b === 'number') ? toDate(a) : null, s = d && toSpan(b), e = d && toDate(b);
        if (d && s) return add(d, s, x.o === '+' ? 1 : -1); if (d && e && x.o === '-') return new Span(d.getTime() - e.getTime(), 0);
        if (x.o === '+' && (typeof a === 'string' || typeof b === 'string')) return show(a) + show(b);
      }
      if (a instanceof Span && typeof b === 'number' && x.o === '*') return new Span(a.ms * b, a.months * b);
      if (typeof a !== 'number' || typeof b !== 'number') return null;
      const r = x.o === '+' ? a + b : x.o === '-' ? a - b : x.o === '*' ? a * b : x.o === '/' ? a / b : a % b;
      return Number.isFinite(r) ? r : null;
    }
    case 'call': {
      if (x.f.t === 'id') {
        const f = x.f.n;
        if (f === 'if') return truth(ev(x.a[0] ?? { t: 'val', v: null })) ? ev(x.a[1] ?? { t: 'val', v: null }) : x.a[2] ? ev(x.a[2]) : null;
        const a = x.a.map(ev);
        switch (f) {
          case 'now': return new Date(w.now); case 'today': return new Date(w.now.getFullYear(), w.now.getMonth(), w.now.getDate());
          case 'date': return toDate(a[0] ?? null); case 'duration': return toSpan(a[0] ?? null); case 'list': return Array.isArray(a[0]) ? a[0] : empty(a[0] ?? null) ? [] : a;
          case 'number': { const v = a[0] ?? null, y = v instanceof Date ? v.getTime() : Number(v); return v === null || !Number.isFinite(y) ? null : y; }
          case 'link': return `[[${show(a[0])}]]`; case 'min': case 'max': { const l = a.filter(v => typeof v === 'number'); return l.length ? Math[f](...l) : null; }
        }
        throw new BaseError(`InkMap does not know the function ${f}()`);
      }
      if (x.f.t !== 'get') throw new BaseError('This cannot be called');
      const o: any = ev(x.f.o), f = show(ev(x.f.k)), a = x.a.map(ev);
      if (o === FILE) switch (f) {
        case 'hasTag': return a.some(t => n.tags.some(y => underTag(y, show(t).replace(/^#/, '').toLowerCase())));
        case 'inFolder': { const d = show(a[0]).replace(/^\/|\/$/g, ''); return !d || n.path.startsWith(d + '/'); }
        case 'hasLink': { const to = target(show(a[0]), w); return !!to && n.links.some(l => target(l, w) === to); }
        case 'hasProperty': return !!n.props && Object.hasOwn(n.props, show(a[0]));
      }
      const has = (v: Val) => (Array.isArray(o) ? o.some((y: Val) => same(y, v)) : !empty(o) && show(o).includes(show(v)));
      switch (f) {
        case 'isEmpty': return empty(o); case 'isTruthy': return truth(o); case 'toString': return show(o);
        case 'contains': return has(a[0] ?? null); case 'containsAny': return a.some(has); case 'containsAll': return a.every(has);
        case 'startsWith': return show(o).startsWith(show(a[0])); case 'endsWith': return show(o).endsWith(show(a[0]));
        case 'lower': return show(o).toLowerCase(); case 'upper': return show(o).toUpperCase(); case 'trim': return show(o).trim();
        case 'join': return Array.isArray(o) ? o.map(show).join(show(a[0])) : show(o); case 'date': { const d = toDate(o); return d && new Date(d.getFullYear(), d.getMonth(), d.getDate()); }
        case 'toFixed': return typeof o === 'number' ? o.toFixed(Math.min(20, Math.max(0, Number(a[0]) || 0))) : null;
        case 'round': { const p = 10 ** Math.min(12, Number(a[0]) || 0); return typeof o === 'number' ? Math.round(o * p) / p : null; }
        case 'abs': case 'floor': case 'ceil': return typeof o === 'number' ? Math[f](o) : null;
      }
      throw new BaseError(`InkMap does not know the function ${f}()`);
    }
  }
}
const valueOf2 = (k: string, n: NoteInfo): Val => (n.props && Object.hasOwn(n.props, k) ? (n.props[k] as Val) : null);
export function passes(f: Filter | undefined, n: NoteInfo, w: World): boolean {
  if (f === undefined) return true;
  if (typeof f === 'string') return truth(evaluate(parseExpr(f), n, w));
  // Every part is evaluated, so a mistake is reported whatever the notes hold.
  const all = (l: Filter[]) => l.map(x => passes(x, n, w));
  return (!f.and || all(f.and).every(Boolean)) && (!f.or?.length || all(f.or).some(Boolean)) && (!f.not || !all(f.not).some(Boolean));
}
export interface Group { key: string | null; value: Val; rows: NoteInfo[] }
/** Notes of a view, sorted, and in groups if it has a groupBy. */
export function runBase(b: Base, v: View, notes: NoteInfo[], here = '', now = new Date()): { rows: NoteInfo[]; groups: Group[]; world: World; total: number } {
  const w: World = { notes, here, now, formulas: b.formulas, links: new Map() };
  let rows = notes.filter(n => !n.path.startsWith('Templates/') && passes(b.filters, n, w) && passes(v.filters, n, w));
  const by = (s: Sort) => { const val = new Map<NoteInfo, Val>(rows.map(n => [n, valueOf(s.property, n, w)])); return (a: NoteInfo, c: NoteInfo) => { const x = val.get(a)!, y = val.get(c)!; return empty(x) || empty(y) ? Number(empty(x)) - Number(empty(y)) : order(x, y) * (s.direction === 'DESC' ? -1 : 1); }; };
  const keys = v.sort.map(by), name = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
  rows.sort((a, c) => keys.reduce((r, k) => r || k(a, c), 0) || name.compare(a.path, c.path));
  const total = rows.length; if (v.limit) rows = rows.slice(0, v.limit);
  const groups: Group[] = [];
  if (v.groupBy) {
    for (const n of rows) { const x = valueOf(v.groupBy.property, n, w), key = empty(x) ? null : show(x), g = groups.find(g => g.key === key); if (g) g.rows.push(n); else groups.push({ key, value: x, rows: [n] }); }
    const at = (g: Group) => { const i = v.groupOrder?.indexOf(g.key) ?? -1; return i < 0 ? Infinity : i; }, way = v.groupBy.direction === 'DESC' ? -1 : 1;
    // A board shows the columns named in groupOrder even while they are empty.
    if (v.type === 'kanban') for (const k of v.groupOrder ?? []) if (!groups.some(g => g.key === k)) groups.push({ key: k, value: k, rows: [] });
    groups.sort((a, c) => (at(a) - at(c) || 0) || Number(a.key === null) - Number(c.key === null) || order(a.value, c.value) * way);
  }
  return { rows, groups, world: w, total };
}
/** Values that every note of the view must have, so that a new note belongs to it. */
export function defaults(b: Base, v: View): { folder: string; props: Record<string, PropValue>; tags: string[] } {
  const out = { folder: '', props: {} as Record<string, PropValue>, tags: [] as string[] };
  const walk = (f?: Filter) => {
    if (typeof f === 'object') { f.and?.forEach(walk); if (f.or?.length === 1) walk(f.or[0]); return; }
    const n = f && parseExpr(f); if (!n) return;
    const each = (x: Node): void => {
      if (x.t === 'op' && x.o === '&&') { each(x.a); each(x.b); return; }
      if (x.t === 'op' && x.o === '==' && x.b.t === 'val' && ['string', 'number', 'boolean'].includes(typeof x.b.v)) { const k = x.a.t === 'id' ? x.a.n : x.a.t === 'get' && x.a.o.t === 'id' && x.a.o.n === 'note' && x.a.k.t === 'val' ? String(x.a.k.v) : ''; if (k) out.props[k] = x.b.v as PropValue; }
      if (x.t === 'call' && x.f.t === 'get' && x.f.o.t === 'id' && x.f.o.n === 'file' && x.f.k.t === 'val' && x.a[0]?.t === 'val') { if (x.f.k.v === 'inFolder') out.folder = String(x.a[0].v).replace(/^\/|\/$/g, ''); if (x.f.k.v === 'hasTag') out.tags.push(String(x.a[0].v).replace(/^#/, '')); }
    };
    each(n);
  };
  walk(b.filters); walk(v.filters);
  return out;
}

/** What stands in the code blocks called `lang`. */
export function blocksIn(md: string, lang: string): string[] {
  const lines = md.split('\n'), out: string[] = []; let open: { mark: string; at: number; own: boolean } | null = null;
  lines.forEach((l, i) => {
    const m = FENCE.exec(l); if (!m) return;
    if (!open) { open = { mark: m[1], at: i, own: m[2].toLowerCase() === lang }; return; }
    if (m[2] || m[1][0] !== open.mark[0] || m[1].length < open.mark.length) return;
    if (open.own) out.push(lines.slice(open.at + 1, i).join('\n').replace(/\r/g, '')); open = null;
  });
  return out;
}
const FENCE = /^[ \t>]*(?:[-*+]\s+|\d+[.)]\s+)*(`{3,}|~{3,})\s*([^\s`]*)/;
/** The `n`th code block called `lang` that stands at the start of a line. Null if it now holds something else. */
export function swapBlock(md: string, lang: string, n: number, was: string, next: string): string | null {
  const lines = md.split('\n'); let open: { mark: string; at: number; own: boolean } | null = null, count = -1;
  for (let i = 0; i < lines.length; i++) {
    const m = FENCE.exec(lines[i]);
    if (!m) continue;
    if (!open) { const own = m[2].toLowerCase() === lang; if (own) count++; open = { mark: m[1], at: i, own }; continue; }
    if (m[2] || m[1][0] !== open.mark[0] || m[1].length < open.mark.length) continue;
    if (open.own && count === n) {
      if (!/^[`~]/.test(lines[open.at]) || lines.slice(open.at + 1, i).join('\n').replace(/\r/g, '').trimEnd() !== was.trimEnd()) return null;
      lines.splice(open.at + 1, i - open.at - 1, ...next.split('\n')); return lines.join('\n');
    }
    open = null;
  }
  return null;
}

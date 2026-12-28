import { isMap, isNode, isScalar, isSeq, parseDocument, stringify, type Pair } from 'yaml';
import { FRONT } from './links.ts';
import type { PropKind, PropValue } from './types.ts';

export const KINDS: [PropKind, string][] = [['text', 'Text'], ['number', 'Number'], ['checkbox', 'Checkbox'], ['date', 'Date'], ['datetime', 'Date and time'], ['list', 'List']];
export interface Prop { key: string; value: PropValue;
  /** Too deep to edit here, such as a list of lists. */
  deep?: true }

/** What stands between the dashes, and where it begins and ends. */
function inside(md: string) {
  const f = FRONT.exec(md)?.[0];
  if (!f) return null;
  const at = f.indexOf('\n') + 1, end = f.replace(/---[^\S\n]*(?:\r?\n)?$/, '').length;
  return { at, end, text: md.slice(at, end) };
}
const flat = (v: unknown): v is string | number | boolean => ['string', 'number', 'boolean'].includes(typeof v);
/** Properties in their order. `bad` says why they cannot be read; then they must not be changed. */
export function readProps(md: string): { list: Prop[]; bad?: string } {
  const f = inside(md);
  if (!f?.text.trim()) return { list: [] };
  try {
    const d = parseDocument(f.text);
    if (d.errors.length) return { list: [], bad: d.errors[0].message.split('\n')[0].replace(/ at line \d+.*$/, '') };
    if (d.contents === null) return { list: [] };
    if (!isMap(d.contents) || d.contents.flow) return { list: [], bad: 'They are not written as “name: value”' };
    const all = d.toJS({ maxAliasCount: 50 }) as Record<string, unknown>;
    return { list: d.contents.items.map((p): Prop => {
      const key = String(isScalar(p.key) ? p.key.value : p.key), v = all[key];
      if (v === null || v === undefined) return { key, value: null };
      if (flat(v)) return { key, value: v };
      if (Array.isArray(v) && v.every(x => flat(x) || x === null)) return { key, value: v.filter(flat) };
      return { key, value: JSON.stringify(v), deep: true };
    }) };
  } catch (e) { return { list: [], bad: (e as Error).message.split('\n')[0] }; }
}
export const propsOf = (md: string): Record<string, PropValue> => Object.fromEntries(readProps(md).list.filter(p => !p.deep).map(p => [p.key, p.value]));

const write = (v: PropValue): string => v === null || v === '' ? '' : typeof v === 'string' && /[\r\n]/.test(v) ? JSON.stringify(v)
  : stringify(v, { lineWidth: 0, collectionStyle: 'flow', flowCollectionPadding: false }).trim();
const quoteKey = (k: string) => stringify(k, { lineWidth: 0 }).trim();
export class PropError extends Error {}
/**
 * Change one property and leave every other character of the page alone, comments and order included.
 * `undefined` removes it. `rename` gives it another name.
 */
export function setProp(md: string, key: string, value: PropValue | undefined, rename?: string): string {
  const bad = readProps(md).bad;
  if (bad) throw new PropError(`The properties of this note cannot be read: ${bad}`);
  const nl = /\r\n/.test(FRONT.exec(md)?.[0] ?? '') ? '\r\n' : '\n', f = inside(md);
  const line = () => { const v = write(value!); return `${quoteKey(rename ?? key)}:${v ? ' ' + v : ''}`; };
  if (!f) return value === undefined ? md : `---${nl}${line()}${nl}---${nl}${md}`;
  const { text } = f, d = parseDocument(text), items = isMap(d.contents) ? (d.contents.items as Pair[]) : [];
  const name = (p: Pair) => String(isScalar(p.key) ? p.key.value : p.key), hit = items.find(p => name(p) === key);
  if (rename !== undefined && rename !== key && items.some(p => name(p) === rename)) throw new PropError(`This note already has a property “${rename}”`);
  let next: string;
  if (!hit) {
    if (value === undefined) return md;
    next = text + (text && !text.endsWith('\n') ? nl : '') + line() + nl;
  } else {
    const [k0, k1] = (isNode(hit.key) && hit.key.range) || [0, 0], colon = text.indexOf(':', k1), v = isNode(hit.value) ? hit.value : null;
    let end = Math.max(colon + 1, v?.range?.[1] ?? 0);
    while (end > colon + 1 && /\s/.test(text[end - 1])) end--;
    if (value === undefined) {
      const stop = text.indexOf('\n', end);
      next = text.slice(0, k0) + (stop < 0 ? '' : text.slice(stop + 1));
      if (!next.trim()) return md.slice(FRONT.exec(md)![0].length);
    } else {
      const same = v && !v.tag?.startsWith('!') && JSON.stringify(isScalar(v) ? v.value : isSeq(v) ? v.toJSON() : undefined) === JSON.stringify(value);
      const put = write(value), tail = same ? text.slice(colon + 1, end) : put ? ' ' + put : '';
      next = text.slice(0, k0) + (rename === undefined ? text.slice(k0, colon + 1) : quoteKey(rename) + ':') + tail + text.slice(end);
    }
  }
  return md.slice(0, f.at) + next + md.slice(f.end);
}

export const DATE = /^\d{4}-\d{2}-\d{2}$/, DATETIME = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(?::\d{2})?$/;
/** The kind a value has by its looks; null if it is empty. */
export function guess(v: PropValue | undefined): PropKind | null {
  if (v === null || v === undefined || v === '') return null;
  return Array.isArray(v) ? 'list' : typeof v === 'number' ? 'number' : typeof v === 'boolean' ? 'checkbox' : DATE.test(v) ? 'date' : DATETIME.test(v) ? 'datetime' : 'text';
}
/** The kind of a property: what the user chose, else what it looks like here or in other notes. */
export function kindOf(key: string, v: PropValue | undefined, chosen: Record<string, PropKind>, notes: Iterable<{ props?: Record<string, PropValue> }> = []): PropKind {
  const own = guess(v), set = Object.hasOwn(chosen, key) ? chosen[key] : undefined;
  if (/^(tags|aliases|cssclasses)$/.test(key)) return 'list';
  if (set && (!own || own === set || set === 'text' || (set === 'list' && !Array.isArray(v)))) return set;
  if (own) return own;
  for (const n of notes) { const g = guess(n.props?.[key]); if (g) return g; }
  return 'text';
}
/** Read what was typed as a value of this kind. */
export function parseAs(kind: PropKind, s: string): PropValue {
  s = s.trim();
  if (kind === 'list') return s ? s.split(',').map(x => x.trim()).filter(Boolean) : [];
  if (!s) return null;
  if (kind === 'number') { const n = Number(s.replace(',', '.')); if (!Number.isFinite(n)) throw new PropError(`“${s}” is not a number`); return n; }
  return kind === 'checkbox' ? s === 'true' : s;
}
export const showValue = (v: PropValue | undefined): string => (v === null || v === undefined ? '' : Array.isArray(v) ? v.join(', ') : String(v));

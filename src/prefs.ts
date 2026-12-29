import { cleanQr } from './qrset.ts';
import { cleanVisual } from './visualset.ts';
import { DAYS_AS, STARTS } from './dates.ts';
import { cleanName, FONTS, SIZES, WIDTHS } from './fonts.ts';
import { ACTIONS, allowed } from './keys.ts';

/* The settings of this device as a file. Only what is listed here is written or read: never names of notes, passwords or keys. */
type Check = (v: string) => string | null;
const one = (...all: string[]): Check => v => (all.includes(v) ? v : null), flag = one('0', '1');
const font: Check = v => (v.startsWith('=') ? (cleanName(v.slice(1)) ? '=' + cleanName(v.slice(1)) : null) : FONTS.some(f => f.id === v) ? v : null);
const json = (f: (v: Record<string, unknown>) => unknown): Check => v => { try { const o = JSON.parse(v), r = o && typeof o === 'object' && !Array.isArray(o) ? f(o) : null; return r ? JSON.stringify(r) : null; } catch { return null; } };

const langs: Check = v => { try { const l = [...new Set((JSON.parse(v) as unknown[]).filter(x => typeof x === 'string' && /^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(x)))].slice(0, 12); return l.length ? JSON.stringify(l) : null; } catch { return null; } };
const shortcuts = json(o => Object.fromEntries(Object.entries(o).filter(([id, key]) => { const a = ACTIONS.find(a => a.id === id); return a && typeof key === 'string' && key.length < 40 && !allowed(key, !!a.canvas); })));
const COLOR = /^([a-z]{2,12}|#[0-9a-f]{6})$/i;
const tools = json(o => {
  const out: Record<string, unknown> = {}, obj = (v: unknown) => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {});
  const stroke = (v: unknown): Record<string, unknown> | null => { const s = obj(v); return typeof s.c === 'string' && COLOR.test(s.c) && typeof s.w === 'number' && s.w > 0 && s.w <= 100 ? { c: s.c, w: s.w, ...(['ball', 'brush', 'pencil'].includes(s.nib as string) ? { nib: s.nib } : {}) } : null; };
  if (['select', 'pen', 'marker', 'eraser', 'shape', 'card', 'connect', 'pan', 'room', 'laser'].includes(o.tool as string)) out.tool = o.tool;
  for (const k of ['pen', 'marker']) { const s = stroke(o[k]); if (s) out[k] = s; }
  const s = stroke(o.shape), kind = obj(o.shape).kind;
  if (s && ['rect', 'ellipse', 'line', 'arrow'].includes(kind as string)) out.shape = { c: s.c, w: s.w, kind, fill: obj(o.shape).fill === true };
  for (const k of ['whole', 'scratch', 'finger']) if (typeof o[k] === 'boolean') out[k] = o[k];
  if (typeof o.rub === 'number' && o.rub > 0 && o.rub <= 200) out.rub = o.rub;
  if (Array.isArray(o.saved)) out.saved = o.saved.slice(0, 12).flatMap(v => { const s = stroke(v), t = obj(v).tool; return s && (t === 'pen' || t === 'marker') ? [{ tool: t, ...s }] : []; });
  return Object.keys(out).length ? out : null;
});

const LIST: [string, string, Check][] = [
  ['theme', 'Theme', one('light', 'dark')], ['look', 'Dense style', one('plain', 'dense')], ['font.ui', 'Font of the interface', font], ['font.read', 'Font of the notes', font],
  ['size', 'Text size', one(...SIZES.map(String))], ['width', 'Line width', one(...Object.keys(WIDTHS))],
  ['date', 'Dates', one(...DAYS_AS)], ['clock', 'Time of day', one('24', '12')], ['week', 'First day of the week', one(...STARTS)], ['spell', 'Spell check in a browser', flag], ['langs', 'Languages you write in', langs],
  ['visual', 'Visual editor', flag], ['visual.set', 'Writing in the visual editor', json(o => cleanVisual(o))], ['qr', 'QR copies', json(o => cleanQr(o))], ['want.calm', 'Short sidebar', flag], ['want.was', 'When a note was last open', flag], ['want.dim', 'Dimmed paragraphs', flag], ['tabmax', 'Tabs that stay open', one('0', '1', '3', '4', '6', '8', '10')],
  ['read', 'Reading handwriting', flag], ['paper', 'Paper of new notes', one('dots', 'grid', 'lines', 'plain')], ['tools', 'Pens and tools', tools], ['keys', 'Shortcuts', shortcuts],
];
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
const KIND = 'InkMap settings';
/** The file's text. A setting that was never changed is written as null, so that loading the file sets it back too. */
export const writePrefs = (from: Pick<Storage, 'getItem'>): string =>
  JSON.stringify({ kind: KIND, version: 1, settings: Object.fromEntries(LIST.map(([k, , ok]) => { const v = from.getItem('inkmap.' + k); return [k, v === null ? null : ok(v)]; })) }, null, 2) + '\n';

export interface Loaded { /** Names of what differs from this device. */ changes: string[]; /** Names of what the file holds but InkMap cannot use. */ bad: string[]; apply(): void }
/** Read a settings file. Throws an Error with a message for the user if it is something else. Nothing changes before `apply`. */
export function readPrefs(text: string, to: Store): Loaded {
  let o: { kind?: unknown; version?: unknown; settings?: unknown } | null = null;
  try { o = JSON.parse(text); } catch { /* reported below */ }
  if (!o || o.kind !== KIND || !o.settings || typeof o.settings !== 'object') throw new Error('This is not a settings file from InkMap.');
  if (typeof o.version !== 'number' || o.version > 1) throw new Error('This file was made by a newer InkMap. Update InkMap here first.');
  const held = o.settings as Record<string, unknown>, changes: string[] = [], bad: string[] = [], todo: [string, string | null][] = [];
  for (const [k, name, ok] of LIST) {
    if (!Object.hasOwn(held, k)) continue;
    const v = held[k], next = typeof v === 'string' ? ok(v) : null, key = 'inkmap.' + k;
    if (v !== null && next === null) { bad.push(name); continue; }
    if (next !== to.getItem(key)) { changes.push(name); todo.push([key, next]); }
  }
  return { changes, bad, apply: () => { for (const [k, v] of todo) if (v === null) to.removeItem(k); else to.setItem(k, v); } };
}

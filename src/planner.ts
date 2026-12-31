/**
 * The planner: time of the day set aside for a piece of work. A block has a day, a start and a length in minutes, a
 * name, and optionally the note or issue it is for and the person whose time it is. Blocks are kept with the notes
 * folder, so a team that shares the folder shares one calendar.
 */
export interface Block {
  id: string; day: string;
  /** Minutes after midnight at which it starts, and how many it lasts. */
  from: number; len: number; title: string;
  /** The note it is for, and the key of the issue if it is one. */
  note?: string; key?: string;
  /** Whose time it is; without a name it is everybody's to see. */
  who?: string;
  /** It was carried out. */
  done?: true;
}
export const STEP = 15, LEAST = 15, DAY_MIN = 24 * 60;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
export const dayOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const toDate = (day: string) => { const [y, m, d] = day.split('-').map(Number); return new Date(y, m - 1, d); };
export const addDays = (day: string, n: number) => { const d = toDate(day); d.setDate(d.getDate() + n); return dayOf(d); };
/** The seven days of the week a day lies in, from Monday, or from Sunday where weeks begin on it. */
export function weekOf(day: string, sunday = false): string[] {
  const back = sunday ? toDate(day).getDay() : (toDate(day).getDay() + 6) % 7;
  return Array.from({ length: 7 }, (_, k) => addDays(day, k - back));
}
/** Minutes as a time of day, 9:05 or 14:30. */
export const clock = (min: number) => `${Math.floor(min / 60)}:${String(min % 60).padStart(2, '0')}`;
export const hours = (min: number) => { const h = Math.floor(min / 60), m = min % 60; return h && m ? `${h} h ${m} min` : h ? `${h} h` : `${m} min`; };
const snap = (min: number) => Math.round(min / STEP) * STEP;
/** A block as it may stand: on the grid of a quarter of an hour, at least that long, and inside its day. */
export function fit(b: Block): Block {
  const len = Math.max(LEAST, Math.min(DAY_MIN, snap(b.len))), from = Math.max(0, Math.min(DAY_MIN - len, snap(b.from)));
  return { ...b, from, len };
}
export const moveTo = (b: Block, day: string, from: number): Block => fit({ ...b, day, from });
/** A new end for a block: it keeps its start and is never shorter than the least. */
export const endAt = (b: Block, end: number): Block => fit({ ...b, len: Math.max(LEAST, Math.min(DAY_MIN, snap(end)) - b.from) });
/** What was stored, with everything that is not a block left out; the oldest go when there are too many. */
export function cleanPlan(v: unknown): Block[] {
  const out: Block[] = [], ids = new Set<string>(), text = (x: unknown, max: number) => (typeof x === 'string' ? x.replace(/[\p{C}\s]+/gu, ' ').trim().slice(0, max) : '');
  for (const b of Array.isArray(v) ? v : []) {
    if (!b || typeof b !== 'object' || typeof b.id !== 'string' || !b.id || ids.has(b.id) || typeof b.day !== 'string' || !DAY.test(b.day) || !Number.isFinite(b.from) || !Number.isFinite(b.len)) continue;
    const note = text(b.note, 400), key = text(b.key, 40), who = text(b.who, 60);
    ids.add(b.id);
    out.push(fit({ id: b.id.slice(0, 40), day: b.day, from: b.from, len: b.len, title: text(b.title, 200) || 'Untitled', ...(note && !/(^|\/)\.\.?(\/|$)|\\/.test(note) && { note }), ...(/^[A-Z][A-Z0-9]{1,9}-\d+$/.test(key) && { key }), ...(who && { who }), ...(b.done === true && { done: true as const }) }));
  }
  return out.sort((a, b) => a.day.localeCompare(b.day) || a.from - b.from).slice(-3000);
}
/**
 * Where the blocks of one day stand side by side: blocks that overlap share the width, each in a lane of its own.
 * `lane` counts from 0 and `lanes` is how many the group it overlaps with needs.
 */
export function lanes(blocks: Block[]): { b: Block; lane: number; lanes: number }[] {
  const sorted = [...blocks].sort((a, b) => a.from - b.from || b.len - a.len), out: { b: Block; lane: number; lanes: number }[] = [];
  let group: { b: Block; lane: number; lanes: number }[] = [], ends: number[] = [], until = -1;
  const close = () => { for (const g of group) g.lanes = ends.length; out.push(...group); group = []; ends = []; };
  for (const b of sorted) {
    if (group.length && b.from >= until) close();
    let lane = ends.findIndex(e => e <= b.from); if (lane < 0) lane = ends.length;
    ends[lane] = b.from + b.len; until = Math.max(until, b.from + b.len);
    group.push({ b, lane, lanes: 0 });
  }
  close();
  return out;
}
/** Minutes planned on each of the given days, and of them those that are for an issue or a note. */
export function load(blocks: Block[], days: string[]): { day: string; min: number; bound: number }[] {
  return days.map(day => { const mine = blocks.filter(b => b.day === day); return { day, min: mine.reduce((s, b) => s + b.len, 0), bound: mine.filter(b => b.note || b.key).reduce((s, b) => s + b.len, 0) }; });
}
/** The blocks one person sees: their own and those that belong to nobody; with no name, all of them. */
export const seenBy = (blocks: Block[], who: string) => (who ? blocks.filter(b => !b.who || b.who.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase() === who.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()) : blocks);
/** Minutes planned in all for each issue, by its key. */
export function plannedFor(blocks: Block[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const b of blocks) if (b.key) out[b.key] = (out[b.key] ?? 0) + b.len;
  return out;
}

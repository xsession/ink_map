import { baseName, folderOf, frontList } from './links.ts';

export const FOLDER = 'Templates/', JOURNAL = 'Journal';
/** Names that stand for something other than a notebook in a template's `template-for` list. */
export const EVERYWHERE = '*', DAYS = 'journal days', WEEKS = 'journal weeks', FOR = 'template-for';

const two = (n: number) => String(n).padStart(2, '0');
export const dayName = (d: Date) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
export const addDays = (d: Date, n: number) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
/** ISO week: it starts on Monday and belongs to the year of its Thursday. */
export function isoWeek(d: Date): { year: number; week: number } {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  t.setUTCDate(t.getUTCDate() + 4 - (t.getUTCDay() || 7));
  return { year: t.getUTCFullYear(), week: Math.ceil(((t.getTime() - Date.UTC(t.getUTCFullYear(), 0, 1)) / 864e5 + 1) / 7) };
}
export const weekName = (d: Date) => { const w = isoWeek(d); return `${w.year}-W${two(w.week)}`; };
/** The date a journal note is about: its day, or the Monday of its week. Null for other notes. */
export function journalDate(path: string): Date | null {
  if (folderOf(path) !== JOURNAL) return null;
  const d = /^(\d{4})-(\d\d)-(\d\d)$/.exec(baseName(path)), w = /^(\d{4})-W(\d\d)$/.exec(baseName(path));
  const out = d ? new Date(+d[1], +d[2] - 1, +d[3]) : w ? addDays(new Date(+w[1], 0, 4), (+w[2] - 1) * 7 - ((new Date(+w[1], 0, 4).getDay() + 6) % 7)) : null;
  return out && (d ? dayName(out) : weekName(out)) === baseName(path) ? out : null;
}

export function formatDate(d: Date, f: string): string {
  const say = (o: Intl.DateTimeFormatOptions) => d.toLocaleDateString([], o), w = isoWeek(d);
  const all: Record<string, () => string> = {
    YYYY: () => String(d.getFullYear()), YY: () => two(d.getFullYear() % 100), MMMM: () => say({ month: 'long' }), MMM: () => say({ month: 'short' }), MM: () => two(d.getMonth() + 1), M: () => String(d.getMonth() + 1),
    dddd: () => say({ weekday: 'long' }), ddd: () => say({ weekday: 'short' }), DD: () => two(d.getDate()), D: () => String(d.getDate()), HH: () => two(d.getHours()), H: () => String(d.getHours()), mm: () => two(d.getMinutes()), ss: () => two(d.getSeconds()),
    GGGG: () => String(w.year), WW: () => two(w.week), W: () => String(w.week),
  };
  return f.replace(/\[([^\]]*)\]|YYYY|YY|M{1,4}|d{3,4}|DD?|HH?|mm|ss|GGGG|WW?/g, (t, plain) => plain ?? all[t]());
}

const SLOT = /\{\{\s*([a-z]+)\s*(?::([^{}]*))?\}\}/gi;
/** Questions a template asks, each once. */
export const questions = (s: string) => [...new Set([...s.matchAll(SLOT)].flatMap(m => (m[1].toLowerCase() === 'prompt' ? [(m[2] ?? '').trim() || 'Text'] : [])))];
/** Fill in a template. Names it does not know stay as they are. */
export function fill(s: string, o: { title: string; date: Date; answers?: Map<string, string> }): string {
  return s.replace(SLOT, (all, name: string, arg?: string) => {
    const f = arg?.trim();
    switch (name.toLowerCase()) {
      case 'title': return o.title;
      case 'date': return f ? formatDate(o.date, f) : dayName(o.date);
      case 'time': return formatDate(o.date, f || 'HH:mm');
      case 'yesterday': return f ? formatDate(addDays(o.date, -1), f) : dayName(addDays(o.date, -1));
      case 'tomorrow': return f ? formatDate(addDays(o.date, 1), f) : dayName(addDays(o.date, 1));
      case 'weekday': return formatDate(o.date, 'dddd');
      case 'week': return weekName(o.date);
      case 'prompt': return o.answers?.get(f || 'Text') ?? '';
    }
    return all;
  });
}

/** The template set for a notebook, or for the closest notebook around it. */
export function templateFor(folder: string, all: { path: string; uses: string[] }[]): string | null {
  const find = (want: string) => all.find(t => t.uses.some(u => u.toLowerCase() === want.toLowerCase()))?.path ?? null;
  if (folder === DAYS || folder === WEEKS) return find(folder);
  for (let f = folder; f; f = folderOf(f)) { const t = find(f); if (t) return t; }
  return find(EVERYWHERE);
}
export const templateUses = (md: string) => frontList(md, FOR);

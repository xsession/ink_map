/** How dates are shown on this device. Files keep dates as 2026-12-28, whatever is chosen here. */
const two = (n: number) => String(n).padStart(2, '0');
const DAY: Record<string, (d: Date) => string> = {
  iso: d => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`,
  hu: d => `${d.getFullYear()}. ${two(d.getMonth() + 1)}. ${two(d.getDate())}.`,
  dot: d => `${two(d.getDate())}.${two(d.getMonth() + 1)}.${d.getFullYear()}`,
  eu: d => `${two(d.getDate())}/${two(d.getMonth() + 1)}/${d.getFullYear()}`,
  us: d => `${two(d.getMonth() + 1)}/${two(d.getDate())}/${d.getFullYear()}`,
  long: d => d.toLocaleDateString([], { day: 'numeric', month: 'long', year: 'numeric' }),
};
export const DAYS_AS = Object.keys(DAY), STARTS = ['1', '0', '6'];
const get = (k: string) => (typeof localStorage === 'undefined' ? null : localStorage.getItem(k));
/** The chosen format, or empty for the standard one. */
export const dayStyle = () => { const v = get('inkmap.date') ?? ''; return Object.hasOwn(DAY, v) ? v : ''; };
export const sayDay = (d: Date, style: string) => DAY[style](d);
export const showDay = (d: Date, plain: Intl.DateTimeFormatOptions = {}) => (dayStyle() ? DAY[dayStyle()](d) : d.toLocaleDateString([], plain));
export const showTime = (d: Date) => { const v = get('inkmap.clock'); return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', ...(v === '24' ? { hourCycle: 'h23' as const } : v === '12' ? { hour12: true } : {}) }); };
export const showMoment = (d: Date) => `${showDay(d, { dateStyle: 'medium' })}, ${showTime(d)}`;
/** A stored date such as "2026-12-28" or "2026-12-28T14:30" as it is shown. Anything else stays as it is, and so do all dates in the standard format. */
export function showStored(s: string): string {
  const m = /^(\d{4})-(\d\d)-(\d\d)(?:[T ](\d\d):(\d\d)(?::\d\d)?)?$/.exec(s);
  if (!m || !(dayStyle() || (m[4] && get('inkmap.clock')))) return s;
  const d = new Date(+m[1], +m[2] - 1, +m[3], +(m[4] ?? 0), +(m[5] ?? 0));
  if (d.getMonth() !== +m[2] - 1 || d.getDate() !== +m[3]) return s;
  return (dayStyle() ? DAY[dayStyle()](d) : s.slice(0, 10)) + (m[4] ? ' ' + showTime(d) : '');
}
/** The day a week starts with: 1 for Monday, 0 for Sunday, 6 for Saturday. */
export const weekStart = () => { const v = get('inkmap.week'); return v !== null && STARTS.includes(v) ? Number(v) : 1; };
/** The first day a month's calendar shows, and how many weeks it needs. */
export function monthGrid(y: number, m: number, from = weekStart()): { start: Date; weeks: number } {
  const lead = (new Date(y, m, 1).getDay() - from + 7) % 7;
  return { start: new Date(y, m, 1 - lead), weeks: Math.ceil((lead + new Date(y, m + 1, 0).getDate()) / 7) };
}
/** The Thursday in a row of the calendar. It decides which numbered week the row is, whatever day the row starts with. */
export const thursday = (start: Date, from = weekStart()) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + (4 - from + 7) % 7);

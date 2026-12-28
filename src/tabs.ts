/** The open notes. A small number stays open; the rest is put away, where it can be seen and taken back. */
export interface Tab { path: string; pin?: true; used: number }
export interface TabState { list: Tab[]; at: string; away: string[] }
/** Where a note opens: in this tab, in a new one, or in the pane beside. */
export type How = 'here' | 'tab' | 'beside';
/** What a click asks for. The middle button and Ctrl open a tab, as in browsers; Shift opens beside. */
export const howOf = (e: { ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; button?: number }): How => (e.button === 1 || e.ctrlKey || e.metaKey ? 'tab' : e.shiftKey ? 'beside' : 'here');

const AWAY = 30;
export class Tabs {
  list: Tab[] = []; at = ''; away: string[] = [];
  /** Most tabs that stay open. Pinned ones do not count. 0 means any number. */
  limit: number;
  private clock = 0;
  constructor(limit: number) { this.limit = limit; }
  get now(): Tab | undefined { return this.list.find(t => t.path === this.at); }
  has(path: string): boolean { return this.list.some(t => t.path === path); }

  /** Show a note. Returns the tabs that were put away to make room. */
  open(path: string, fresh = false): string[] {
    const old = this.now, i = old ? this.list.indexOf(old) : this.list.length - 1, there = this.list.find(t => t.path === path);
    if (there) { there.used = ++this.clock; }
    else if (old && !fresh && !old.pin) this.list[i] = { path, used: ++this.clock };
    else this.list.splice(i + 1, 0, { path, used: ++this.clock });
    this.at = path; this.away = this.away.filter(p => p !== path);
    return this.trim();
  }
  /** Put the longest unused tabs away until the rest fits. */
  trim(): string[] {
    const out: string[] = [];
    while (this.limit) {
      const free = this.list.filter(t => !t.pin);
      if (free.length <= this.limit) break;
      const t = free.filter(t => t.path !== this.at).sort((a, b) => a.used - b.used)[0];
      this.list = this.list.filter(x => x !== t); this.keepAway(t.path); out.push(t.path);
    }
    return out;
  }
  private keepAway(path: string) { this.away = [path, ...this.away.filter(p => p !== path)].slice(0, AWAY); }
  /** Close a tab and return the note to show next, the one used last, or null if none is left. */
  close(path: string, keep = true): string | null {
    const i = this.list.findIndex(t => t.path === path);
    if (i < 0) return this.at || null;
    this.list.splice(i, 1); if (keep) this.keepAway(path);
    if (this.at === path) this.at = this.list.toSorted((a, b) => b.used - a.used)[0]?.path ?? '';
    return this.at || null;
  }
  /** Close every tab that is neither pinned nor shown. */
  others(): string[] {
    const out = this.list.filter(t => !t.pin && t.path !== this.at).map(t => t.path);
    for (const p of out) this.close(p);
    return out;
  }
  pin(path: string) { const t = this.list.find(t => t.path === path); if (t) { if (t.pin) delete t.pin; else t.pin = true; this.list.sort((a, b) => Number(!!b.pin) - Number(!!a.pin)); this.trim(); } }
  move(path: string, by: number) {
    const i = this.list.findIndex(t => t.path === path), j = i + by;
    if (i < 0 || !this.list[j] || !!this.list[i].pin !== !!this.list[j].pin) return;
    [this.list[i], this.list[j]] = [this.list[j], this.list[i]];
  }
  /** The tab before or after this one, going round at the ends. */
  step(by: number): string | null { const n = this.list.length, i = this.list.findIndex(t => t.path === this.at); return n < 2 ? null : this.list[(i + by + n) % n].path; }
  /** Follow a note, and everything below it, to its new name. */
  renamed(from: string, to: string) {
    const f = (p: string) => (p === from ? to : p.startsWith(from + '/') ? to + p.slice(from.length) : p);
    for (const t of this.list) t.path = f(t.path);
    this.list = this.list.filter((t, i, a) => a.findIndex(x => x.path === t.path) === i);
    this.at = f(this.at); this.away = this.away.map(f);
  }
  /** Forget notes that are gone. */
  prune(there: (path: string) => boolean) { this.list = this.list.filter(t => there(t.path)); this.away = this.away.filter(there); if (!this.has(this.at)) this.at = ''; }
  clear() { this.list = []; this.at = ''; this.away = []; }

  save(): string { return JSON.stringify({ list: this.list, at: this.at, away: this.away } satisfies TabState); }
  load(raw: string | null) {
    try {
      const s = JSON.parse(raw ?? '{}') as Partial<TabState>, text = (x: unknown): x is string => typeof x === 'string' && !!x;
      this.list = (Array.isArray(s.list) ? s.list : []).filter(t => text(t?.path)).map(t => ({ path: t.path, used: Number(t.used) || 0, ...(t.pin && { pin: true as const }) }));
      this.away = (Array.isArray(s.away) ? s.away : []).filter(text); this.at = text(s.at) ? s.at : '';
      this.clock = Math.max(0, ...this.list.map(t => t.used));
    } catch { this.clear(); }
  }
}

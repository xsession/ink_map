import { showStored } from './dates.ts';
import { toast } from './dom.ts';
import type { Task } from './types.ts';

interface Opts { tasks(): Promise<Task[]>; open(path: string): void; secret(): boolean; ready(): boolean }
const KEY = 'inkmap.remind', PAST = 'inkmap.reminded';
/** When a task speaks up: at its time, or in the morning of its day. */
export const momentOfTask = (t: Task, morning = '09:00'): number => (t.due ? new Date(`${t.due}T${t.time ?? morning}:00`).getTime() : NaN);
/** Tasks that came due in the last day and were not announced yet. */
export function dueNow(all: Task[], now: number, told: Set<string>): { task: Task; id: string }[] {
  return all.filter(t => !t.done && t.due && !t.path.startsWith('Templates/')).map(task => ({ task, id: mark(`${task.path}\n${task.text}\n${task.due}\n${task.time ?? ''}`) })).filter(({ task, id }) => { const m = momentOfTask(task); return m <= now && m > now - 864e5 && !told.has(id); });
}
/** A short number instead of the text, since the browser's storage is not encrypted. */
function mark(s: string): string { let a = 0xdeadbeef, b = 0x41c6ce57; for (const c of s) { const n = c.codePointAt(0)!; a = Math.imul(a ^ n, 2654435761); b = Math.imul(b ^ n, 1597334677); } return (a >>> 0).toString(36) + (b >>> 0).toString(36); }
/** Announces due tasks while InkMap is open in a window or tab. */
export class Reminders {
  private o: Opts; private busy = false;
  constructor(o: Opts) { this.o = o; setInterval(() => void this.look(), 30_000); }
  get on() { return localStorage.getItem(KEY) === '1'; }
  /** Why the system shows no messages, or empty. Then they appear inside InkMap only. */
  get blocked() { return !('Notification' in window) || !isSecureContext ? 'This browser shows no messages for this address, so reminders appear inside InkMap.' : Notification.permission === 'denied' ? 'Messages are blocked for InkMap in this browser, so reminders appear inside InkMap.' : ''; }
  async set(v: boolean) { localStorage.setItem(KEY, v ? '1' : '0'); if (v) { if (!this.blocked && Notification.permission === 'default') await Notification.requestPermission(); await this.look(); } }
  async look() {
    if (!this.on || this.busy || !this.o.ready()) return;
    this.busy = true;
    try {
      const all = await this.o.tasks(), told = new Set<string>(JSON.parse(localStorage.getItem(PAST) ?? '[]')), due = dueNow(all, Date.now(), told);
      if (!due.length) return;
      localStorage.setItem(PAST, JSON.stringify([...told, ...due.map(d => d.id)].slice(-500)));
      if (due.length > 3) this.say(`${due.length} tasks are due`, '', due[0].task.path, 'many'); else for (const { task, id } of due) this.say(this.o.secret() ? 'A task is due' : task.text.replace(/\[\[(?:[^\]|]*\|)?([^\]]+)\]\]/g, '$1').replace(/[*_`]|==/g, '') || 'A task is due', showStored(task.time ? `${task.due} ${task.time}` : task.due!), task.path, id);
    } catch { /* locked or offline: the next look tries again */ } finally { this.busy = false; }
  }
  private say(title: string, body: string, path: string, tag: string) {
    const go = () => { window.focus(); this.o.open(path); };
    if (this.blocked || Notification.permission !== 'granted') { toast(`Due: ${title}`, { label: 'Open', run: go }); return; }
    const o = { body, tag: 'inkmap-' + tag, icon: '/icon.png' };
    // Phones show messages only through the service worker, which then opens the note.
    void (navigator.serviceWorker?.getRegistration() ?? Promise.resolve(undefined)).then(async r => { if (r?.active) await r.showNotification(title, { ...o, data: { path } }); else new Notification(title, o).onclick = go; }).catch(() => toast(`Due: ${title}`, { label: 'Open', run: go }));
  }
}

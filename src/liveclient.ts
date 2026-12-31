/**
 * This window's open line to InkMap, and the note it writes together with other windows. Down the line come chat
 * messages, who else has the same note open, and the changes they make to it. A note is written together only while
 * someone else has it open too; otherwise it is saved as it always was.
 */
import { ChangeSet } from '@codemirror/state';
import { diff, merge, Mine, type Update } from './livetext.ts';

export interface Peer { id: string; name: string }
export interface LiveHooks {
  name(): string;
  /** The text of the open note if it is this one, else null. */
  text(path: string): string | null;
  /** Someone else changed the open note: its new text, and the change that leads to it from what is shown. */
  apply(path: string, text: string, change: ChangeSet): void;
  /** Save what is unsaved in the usual way, before writing together begins. */
  saveOwn(): Promise<void>;
  peers(path: string, peers: Peer[]): void;
  /** Everything written here has reached InkMap. */
  settled(path: string): void;
  /** Writing this note together ended without this window leaving it: it is saved the usual way again. */
  lost(path: string): void;
  /** Anything else that came down the line, such as a chat message. */
  event(e: { t: string; [k: string]: unknown }): void;
}
const HEAD = { 'x-inkmap': '1', 'content-type': 'application/json' };
async function post<T>(url: string, body: unknown): Promise<T> {
  const r = await fetch(url, { method: 'POST', headers: HEAD, body: JSON.stringify(body) });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? `InkMap answered ${r.status}`);
  return r.json();
}
export class LiveClient {
  readonly id = Array.from(crypto.getRandomValues(new Uint8Array(12)), b => b.toString(36).padStart(2, '0')).join('').slice(0, 20);
  private k: LiveHooks;
  private open = ''; private doc: Mine | null = null; private docPath = '';
  private sending = false; private joining = false; private online = false; private stopped = false;
  /** After being cut off from a note: the text InkMap had confirmed, from which what was written here since is told apart from what the others did. */
  private carry: { path: string; base: string } | null = null;
  constructor(k: LiveHooks) { this.k = k; }
  /** Whether this note is written together right now, so that its text is not saved the usual way. */
  isLive(path: string) { return !!this.doc && this.docPath === path; }
  get connected() { return this.online; }
  /** Whether something written here has not reached InkMap yet. */
  waiting(path: string) { return (this.isLive(path) && this.doc!.busy) || this.carry?.path === path; }

  /** Keep the line open for as long as the window lives; if it breaks, it is opened again, ever more patiently. */
  async start() {
    let wait = 1000;
    while (!this.stopped) {
      try {
        const r = await fetch(`/events?client=${this.id}&name=${encodeURIComponent(this.k.name())}`, { headers: { 'x-inkmap': '1' } });
        // An InkMap that has no such line, such as the one inside the Android app, says so; it is asked again only rarely.
        if (r.status === 404 || r.status === 405 || (r.ok && !(r.headers.get('content-type') ?? '').includes('event-stream'))) { await new Promise(x => setTimeout(x, 600_000)); continue; }
        if (!r.ok || !r.body) throw new Error(String(r.status));
        const reader = r.body.getReader(), dec = new TextDecoder(); let buf = '';
        for (;;) {
          const { done, value } = await reader.read(); if (done) break;
          buf += dec.decode(value, { stream: true });
          let at: number;
          while ((at = buf.indexOf('\n\n')) >= 0) { const line = buf.slice(0, at); buf = buf.slice(at + 2); if (line.startsWith('data: ')) { wait = 1000; try { this.on(JSON.parse(line.slice(6))); } catch (e) { console.error(e); } } }
        }
      } catch { /* tried again below */ }
      this.online = false;
      // An InkMap that is away for a while is asked every few seconds, so that work goes on soon after it is back.
      await new Promise(r => setTimeout(r, wait)); wait = Math.min(8000, wait * 2);
    }
  }
  stop() { this.stopped = true; }
  /** Say which note is open here now; '' for none. */
  setOpen(path: string) {
    if (path === this.open) return;
    if (this.doc && this.docPath !== path) this.doc = null;
    if (this.carry && this.carry.path !== path) this.carry = null;
    this.open = path;
    if (this.online) void post('/api/live/open', { client: this.id, path, name: this.k.name() }).catch(() => {});
  }
  /** The text of the note was changed here. */
  changed(path: string, text: string) { if (this.isLive(path)) { this.doc!.local(text); void this.pump(); } }
  /** Wait until what was written here has reached InkMap, and have the file written. */
  async settle(path: string) {
    if (!this.isLive(path)) return;
    for (let i = 0; i < 100 && this.doc?.busy && this.online; i++) { void this.pump(); await new Promise(r => setTimeout(r, 50)); }
    await post('/api/live/save', { path }).catch(() => {});
  }
  private on(e: { t: string; [k: string]: unknown }) {
    if (e.t === 'hello') { this.online = true; if (this.open) void post('/api/live/open', { client: this.id, path: this.open, name: this.k.name() }).catch(() => {}); if (this.doc) void this.catchUp(); this.k.event(e); return; }
    if (e.t === 'together') {
      const path = String(e.path), peers = (e.peers as Peer[]) ?? [];
      this.k.peers(path, peers.filter(p => p.id !== this.id));
      if (e.live && path === this.open && !this.isLive(path)) void this.join(path);
      // Alone with the note again after being cut off: it is saved the usual way from here on.
      else if (!e.live && this.carry?.path === path) { this.carry = null; this.k.lost(path); }
      return;
    }
    if (e.t === 'live') { if (this.isLive(String(e.path))) this.take(e as unknown as Update); return; }
    if (e.t === 'live-over') { if (this.isLive(String(e.path))) { this.doc = null; this.k.lost(String(e.path)); } return; }
    this.k.event(e);
  }
  private take(u: Update) {
    const doc = this.doc!, path = this.docPath;
    try { const c = doc.receive(u); if (c) this.k.apply(path, doc.text, c); } catch { void this.catchUp(); return; }
    void this.pump(); if (!doc.busy) this.k.settled(path);
  }
  private async join(path: string) {
    if (this.joining) return;
    this.joining = true;
    try {
      // The text both sides started from: what InkMap had confirmed before this window was cut off, or what was just saved the usual way.
      const carried = this.carry?.path === path ? this.carry.base : null;
      if (carried === null) await this.k.saveOwn();
      const base = carried ?? this.k.text(path);
      const r = await post<{ text: string; version: number }>('/api/live/join', { client: this.id, path });
      if (this.open !== path) return;
      const doc = new Mine(r.text, r.version, this.id), local = this.k.text(path);
      this.doc = doc; this.docPath = path; this.carry = null;
      if (local === null || local === r.text) { this.k.settled(path); return; }
      // What was written here since stays, and what the others did meanwhile comes in: never the old text over the new.
      const next = merge(base ?? r.text, local, r.text), d = diff(local, next);
      if (d) this.k.apply(path, next, ChangeSet.of(d, local.length));
      if (next !== r.text) { doc.local(next); void this.pump(); } else this.k.settled(path);
    } catch { /* it is tried again when the next news of this note comes */ } finally { this.joining = false; }
  }
  private async pump() {
    const doc = this.doc, path = this.docPath;
    if (!doc || this.sending) return;
    const s = doc.toSend(); if (!s) return;
    this.sending = true;
    try {
      const r = await post<{ ok?: boolean; gone?: boolean; version?: number }>('/api/live/change', { client: this.id, path, ...s });
      if (this.doc !== doc) return;
      if (r.gone) { await this.rejoin(path, doc); return; }
      if (r.ok === false) { doc.refused(); if (doc.version >= (r.version ?? Infinity)) queueMicrotask(() => void this.pump()); }
    } catch { doc.refused(); setTimeout(() => void this.pump(), 2000); } finally { this.sending = false; }
  }
  /** Ask for what was missed; if that cannot be told any more, begin again with the text as InkMap has it. */
  private async catchUp() {
    const doc = this.doc, path = this.docPath; if (!doc) return;
    try {
      const r = await (await fetch(`/api/live/since?client=${this.id}&path=${encodeURIComponent(path)}&version=${doc.version}`, { headers: { 'x-inkmap': '1' } })).json() as { updates?: Update[]; gone?: boolean };
      if (this.doc !== doc) return;
      if (r.gone || !r.updates) { await this.rejoin(path, doc); return; }
      for (const u of r.updates) { const c = doc.receive(u); if (c) this.k.apply(path, doc.text, c); }
      void this.pump();
    } catch { /* the next news tries again */ }
  }
  private async rejoin(path: string, old: Mine) {
    if (this.doc === old) { this.doc = null; this.carry = { path, base: old.confirmed }; }
    if (this.open !== path) { this.carry = null; return; }
    await post('/api/live/open', { client: this.id, path, name: this.k.name() }).catch(() => {});
  }
}

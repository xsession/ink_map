/**
 * This window's open line to InkMap, and the note it writes together with other windows. Down the line come chat
 * messages, who else has the same note open, and the changes they make to it. A note is written together only while
 * someone else has it open too; otherwise it is saved as it always was.
 */
import type { ChangeSet } from '@codemirror/state';
import { Mine, type Update } from './livetext.ts';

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
  constructor(k: LiveHooks) { this.k = k; }
  /** Whether this note is written together right now, so that its text is not saved the usual way. */
  isLive(path: string) { return !!this.doc && this.docPath === path; }
  get connected() { return this.online; }

  /** Keep the line open for as long as the window lives; if it breaks, it is opened again, ever more patiently. */
  async start() {
    let wait = 1000, fails = 0;
    while (!this.stopped) {
      try {
        const r = await fetch(`/events?client=${this.id}&name=${encodeURIComponent(this.k.name())}`, { headers: { 'x-inkmap': '1' } });
        if (!r.ok || !r.body) throw new Error(String(r.status));
        const reader = r.body.getReader(), dec = new TextDecoder(); let buf = '';
        for (;;) {
          const { done, value } = await reader.read(); if (done) break;
          buf += dec.decode(value, { stream: true });
          let at: number;
          while ((at = buf.indexOf('\n\n')) >= 0) { const line = buf.slice(0, at); buf = buf.slice(at + 2); if (line.startsWith('data: ')) { wait = 1000; fails = 0; try { this.on(JSON.parse(line.slice(6))); } catch (e) { console.error(e); } } }
        }
      } catch { fails++; }
      this.online = false;
      // An InkMap that has no such line, such as the one inside the Android app, is asked rarely.
      await new Promise(r => setTimeout(r, fails > 4 ? 300_000 : wait)); wait = Math.min(30_000, wait * 2);
    }
  }
  stop() { this.stopped = true; }
  /** Say which note is open here now; '' for none. */
  setOpen(path: string) {
    if (path === this.open) return;
    if (this.doc && this.docPath !== path) this.doc = null;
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
      return;
    }
    if (e.t === 'live') { if (this.isLive(String(e.path))) this.take(e as unknown as Update); return; }
    if (e.t === 'live-over') { if (this.isLive(String(e.path))) { this.doc = null; this.k.lost(String(e.path)); } return; }
    this.k.event(e);
  }
  private take(u: Update) {
    const doc = this.doc!, path = this.docPath;
    try { const c = doc.receive(u); if (c) this.k.apply(path, doc.text, c); } catch { void this.catchUp(); return; }
    void this.pump();
  }
  private async join(path: string) {
    if (this.joining) return;
    this.joining = true;
    try {
      await this.k.saveOwn();
      const r = await post<{ text: string; version: number }>('/api/live/join', { client: this.id, path });
      if (this.open !== path) return;
      const doc = new Mine(r.text, r.version, this.id), local = this.k.text(path);
      this.doc = doc; this.docPath = path;
      // What was typed here while joining is kept as this window's change.
      if (local !== null && local !== r.text) { doc.local(local); void this.pump(); }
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
    if (this.doc === old) { this.doc = null; this.k.lost(path); }
    if (this.open !== path) return;
    await post('/api/live/open', { client: this.id, path, name: this.k.name() }).catch(() => {});
  }
}

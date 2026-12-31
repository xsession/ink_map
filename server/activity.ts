/**
 * Time tracking with ActivityWatch (https://activitywatch.net), which runs on this computer and keeps what it records
 * here. InkMap tells it which note is being worked on, as an editor does, and reads back how long each issue took:
 * from its own reports, and from the titles of other windows that name the key of an issue, such as an editor or a
 * browser. Only an ActivityWatch on this computer is spoken to.
 */
import { promises as fs } from 'node:fs';
import { hostname } from 'node:os';
import path from 'node:path';
import { dataDir } from './sync.ts';
import { VaultError } from './vault.ts';

export interface ActivityState { on: boolean; url: string; reachable: boolean; version: string; error: string }
export interface Beat { path: string; title?: string; issue?: string; project?: string }
const DEFAULT = 'http://127.0.0.1:5600', file = () => path.join(dataDir(), 'activity.json');
/** An address on this computer, without a path; anything else is refused. */
export function localUrl(v: unknown): string {
  let u: URL; try { u = new URL(String(v ?? '').trim() || DEFAULT); } catch { throw new VaultError(400, 'This is no address. ActivityWatch usually answers at http://127.0.0.1:5600'); }
  if (u.protocol !== 'http:' || !/^(localhost|127\.0\.0\.1|\[::1\])$/.test(u.hostname) || u.username || u.password) throw new VaultError(400, 'Only an ActivityWatch on this computer is used: the address begins with http://127.0.0.1 or http://localhost');
  return `http://${u.host}`;
}
/** Seconds for each key: the time of the events that carry it. An event counts once for every key it names. */
export function sumByKey(events: { duration?: unknown; data?: Record<string, unknown> }[], keys: string[], of: (data: Record<string, unknown>) => string): Record<string, number> {
  const out: Record<string, number> = {}, find = keys.length ? new RegExp(`(?<![A-Za-z0-9])(${keys.map(k => k.replace(/[^A-Za-z0-9-]/g, '')).filter(Boolean).join('|')})(?![A-Za-z0-9])`, 'g') : null;
  if (!find) return out;
  for (const e of events) {
    const d = typeof e.duration === 'number' && e.duration > 0 ? e.duration : 0, text = e.data ? of(e.data) : '';
    if (!d || !text) continue;
    for (const k of new Set([...text.matchAll(find)].map(m => m[1]))) out[k] = (out[k] ?? 0) + d;
  }
  return out;
}

export class Activity {
  private conf = { on: false, url: DEFAULT };
  private made = ''; private host = hostname();
  private cache: { at: number; key: string; value: { own: Record<string, number>; other: Record<string, number> } } | null = null;
  private get bucket() { return `aw-watcher-inkmap_${this.host}`; }
  async load() { try { const c = JSON.parse(await fs.readFile(file(), 'utf8')); this.conf = { on: c.on === true, url: localUrl(c.url) }; } catch { /* not set up yet */ } }
  private async ask(method: string, p: string, body?: unknown, ms = 4000): Promise<unknown> {
    const r = await fetch(this.conf.url + p, { method, headers: body === undefined ? {} : { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(ms), redirect: 'error' })
      .catch(() => { throw new VaultError(502, `ActivityWatch does not answer at ${this.conf.url}. Start it, or correct the address in Settings.`); });
    if (!r.ok && r.status !== 304) throw new VaultError(502, `ActivityWatch answered ${r.status} to ${p.split('?')[0]}`);
    return r.status === 304 || r.status === 204 ? null : r.json().catch(() => null);
  }
  async state(): Promise<ActivityState> {
    const s = { on: this.conf.on, url: this.conf.url, reachable: false, version: '', error: '' };
    if (!this.conf.on) return s;
    try { const i = await this.ask('GET', '/api/0/info', undefined, 2000) as { version?: unknown } | null; s.reachable = true; s.version = typeof i?.version === 'string' ? i.version.slice(0, 40) : ''; } catch (e) { s.error = (e as Error).message; }
    return s;
  }
  async set(o: { on?: unknown; url?: unknown }): Promise<ActivityState> {
    const next = { on: typeof o.on === 'boolean' ? o.on : this.conf.on, url: o.url === undefined ? this.conf.url : localUrl(o.url) };
    this.conf = next; this.made = ''; this.cache = null;
    await fs.mkdir(dataDir(), { recursive: true }); await fs.writeFile(file(), JSON.stringify(next) + '\n');
    return this.state();
  }
  /** Say that a note is being worked on now. Reports that follow each other within two minutes become one stretch of time. */
  async beat(b: Beat): Promise<{ sent: boolean }> {
    if (!this.conf.on || typeof b.path !== 'string' || !b.path) return { sent: false };
    if (this.made !== this.conf.url) { await this.ask('POST', `/api/0/buckets/${encodeURIComponent(this.bucket)}`, { client: 'aw-watcher-inkmap', type: 'app.editor.activity', hostname: this.host }); this.made = this.conf.url; }
    const text = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '');
    await this.ask('POST', `/api/0/buckets/${encodeURIComponent(this.bucket)}/heartbeat?pulsetime=120`, { timestamp: new Date().toISOString(), duration: 0,
      data: { file: b.path.slice(0, 400), project: text(b.project, 120), language: 'Markdown', title: text(b.title, 200), ...(text(b.issue, 40) && { issue: text(b.issue, 40) }) } });
    this.cache = null;
    return { sent: true };
  }
  /**
   * Seconds spent on each of the given issues in the last `days`: `own` while its note was open in InkMap, `other`
   * in windows of other programs whose title names its key.
   */
  async spent(keys: unknown, days = 30): Promise<{ on: boolean; own: Record<string, number>; other: Record<string, number> }> {
    const list = (Array.isArray(keys) ? keys : []).filter((k): k is string => typeof k === 'string' && /^[A-Z][A-Z0-9]{1,9}-\d+$/.test(k)).slice(0, 5000);
    if (!this.conf.on || !list.length) return { on: this.conf.on, own: {}, other: {} };
    const id = `${days}\n${list.join()}`;
    if (this.cache && this.cache.key === id && Date.now() - this.cache.at < 60_000) return { on: true, ...this.cache.value };
    const start = encodeURIComponent(new Date(Date.now() - days * 86400000).toISOString()), events = (b: string) => this.ask('GET', `/api/0/buckets/${encodeURIComponent(b)}/events?start=${start}&limit=100000`, undefined, 20000) as Promise<{ duration?: unknown; data?: Record<string, unknown> }[] | null>;
    const buckets = (await this.ask('GET', '/api/0/buckets/') ?? {}) as Record<string, { type?: unknown }>;
    const own = buckets[this.bucket] ? sumByKey(await events(this.bucket) ?? [], list, d => (typeof d.issue === 'string' ? d.issue : '')) : {};
    const other: Record<string, number> = {};
    for (const [b, info] of Object.entries(buckets)) {
      if (info?.type !== 'currentwindow') continue;
      // InkMap's own window is counted by its own reports already.
      const got = sumByKey(await events(b) ?? [], list, d => (/inkmap/i.test(String(d.app ?? '')) || /· InkMap$/.test(String(d.title ?? '')) ? '' : String(d.title ?? '')));
      for (const [k, v] of Object.entries(got)) other[k] = (other[k] ?? 0) + v;
    }
    this.cache = { at: Date.now(), key: id, value: { own, other } };
    return { on: true, own, other };
  }
}

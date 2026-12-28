import { createHash, randomBytes } from 'node:crypto';
import { promises as fs } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import type { SyncResult, SyncState } from '../src/types.ts';
import { mergeBoard, mergeText } from './merge.ts';
import { PlainStore, SecretStore, VaultError, writeAtomic } from './store.ts';
import type { Vault } from './vault.ts';
import { Changed, WebDav } from './webdav.ts';

export const dataDir = () => path.join(process.env.XDG_DATA_HOME || path.join(homedir(), '.local', 'share'), 'inkmap');
const hash = (b: Buffer) => createHash('sha256').update(b).digest('hex');
const KEYS = '.inkmap/vault.json', LAYOUT = '.inkmap/map.json', SHELF = '.inkmap/shelf.json', BASE_MAX = 4 * 1024 * 1024;

interface Config { url: string; user: string; pass: string; auto: boolean; last?: number; error?: string; files: Record<string, { hash: string; etag: string }> }

/**
 * Three-way sync with a WebDAV folder. `files` remembers what both sides held after the
 * last sync, so an edit, a deletion and a new file can be told apart. All of it, with the
 * password, stays outside the vault in a folder only this user can read.
 */
export class Sync {
  private vault: Vault;
  private disk: PlainStore;
  private dir: string;
  private cfg: Config | null = null;
  private busy = false; private timer?: NodeJS.Timeout;
  stop() { clearInterval(this.timer); }
  constructor(vault: Vault, dir = path.join(dataDir(), 'sync', hash(Buffer.from(vault.root)).slice(0, 16))) { this.vault = vault; this.disk = new PlainStore(vault.root); this.dir = dir; }

  async load() {
    try { this.cfg = JSON.parse(await fs.readFile(path.join(this.dir, 'sync.json'), 'utf8')); }
    catch (e) { if ((e as NodeJS.ErrnoException).code !== 'ENOENT') console.error('Sync settings could not be read:', (e as Error).message); }
    this.timer = setInterval(() => { if (this.cfg?.auto && !this.busy) void this.run().catch(() => {}); }, 5 * 60_000); this.timer.unref();
  }
  private async save() {
    await fs.mkdir(this.dir, { recursive: true, mode: 0o700 });
    await writeAtomic(path.join(this.dir, 'sync.json'), JSON.stringify(this.cfg), 0o600);
  }
  state(): SyncState | null { const c = this.cfg; return c && { url: c.url, user: c.user, auto: c.auto, last: c.last, error: c.error, running: this.busy }; }
  async configure(o: { url: string; user: string; pass?: string; auto: boolean }) {
    if (this.busy) throw new VaultError(409, 'A sync is running');
    const same = this.cfg?.url === o.url && this.cfg.user === o.user, pass = o.pass || (same ? this.cfg!.pass : '');
    const next: Config = { url: String(o.url), user: String(o.user ?? ''), pass, auto: !!o.auto, files: same ? this.cfg!.files : {}, last: same ? this.cfg!.last : undefined };
    await new WebDav(next.url, next.user, next.pass).list();
    this.cfg = next; await this.save();
  }
  async disconnect() { if (this.busy) throw new VaultError(409, 'A sync is running'); this.cfg = null; await fs.rm(this.dir, { recursive: true, force: true }); }

  /** Drop the readable copies kept for merging. Called when the vault becomes encrypted. */
  async forgetBase() { await fs.rm(path.join(this.dir, 'base'), { recursive: true, force: true }); }
  private baseFile = (h: string) => path.join(this.dir, 'base', h);
  private async keep(rel: string, data: Buffer, etag: string) {
    const h = hash(data);
    if (!rel.startsWith('assets/') && data.length <= BASE_MAX) {
      await fs.mkdir(path.join(this.dir, 'base'), { recursive: true, mode: 0o700 });
      await writeAtomic(this.baseFile(h), data, 0o600);
    }
    this.cfg!.files[rel] = { hash: h, etag };
  }
  private wanted(rel: string, secret: boolean) {
    if (secret) return rel === KEYS || !!SecretStore.idOf(rel);
    return rel === LAYOUT || rel === SHELF || (!rel.split('/').some(s => s.startsWith('.') || !s.trim()) && !SecretStore.idOf(rel) && (/\.(md|ink\.json)$/.test(rel) || rel.startsWith('assets/')));
  }
  private async local(secret: boolean) {
    const rels = (await this.disk.list()).map(e => e.rel).concat(secret ? [KEYS] : [LAYOUT, SHELF]).filter(r => this.wanted(r, secret)), out = new Map<string, string>();
    for (const r of rels) { const d = await this.disk.read(r); if (d) out.set(r, hash(d)); }
    return out;
  }
  /** Write only if the file is still what we looked at; an edit made meanwhile waits for the next sync. */
  private put(rel: string, expect: string | undefined, data: Buffer | null): Promise<boolean> {
    return this.vault.lock(async () => {
      const now = await this.disk.read(rel);
      if ((now ? hash(now) : undefined) !== expect) return false;
      if (data) await this.disk.write(rel, data); else await this.disk.remove(rel);
      return true;
    });
  }

  async run(confirm = false): Promise<SyncResult> {
    if (!this.cfg) throw new VaultError(400, 'Sync is not set up');
    if (this.busy) throw new VaultError(409, 'A sync is running');
    this.busy = true;
    try {
      const r = await this.once(confirm);
      this.cfg.last = Date.now(); this.cfg.error = undefined;
      return r;
    } catch (e) { this.cfg.error = e instanceof VaultError ? e.message : 'Sync failed'; if (!(e instanceof VaultError)) console.error(e); throw e; }
    finally { this.busy = false; await this.save(); }
  }

  private async once(confirm: boolean): Promise<SyncResult> {
    const cfg = this.cfg!, dav = new WebDav(cfg.url, cfg.user, cfg.pass), out: SyncResult = { sent: 0, received: 0, removed: 0, merged: 0, conflicts: [] };
    const mode = await this.vault.state(), secret = mode !== 'plain';
    const all = await dav.list(), known = Object.keys(cfg.files).length;
    if (!all && known) throw new VaultError(502, 'The sync folder is gone from the server. Nothing was changed.');
    const far = all ?? new Map<string, string>(), farSecret = far.has(KEYS);
    if (farSecret && !secret) {
      if (known || (await this.local(false)).size) throw new VaultError(409, 'The server holds an encrypted vault but this one is not encrypted. To join it, start InkMap with an empty folder and --no-examples.');
    } else if (secret && !farSecret && !known && [...far.keys()].some(r => /\.(md|ink\.json)$/.test(r))) throw new VaultError(409, 'The server folder holds unencrypted notes. Choose an empty folder for this encrypted vault.');
    if (secret && farSecret) {
      const mine = (await this.vault.keyFile())!.id, theirs = JSON.parse((await dav.get(KEYS)).data.toString()).id;
      if (mine !== theirs) throw new VaultError(409, 'The server holds a different encrypted vault. Choose another folder.');
    }
    const sealed = secret || farSecret;
    const near = await this.local(sealed), remote = new Map([...far].filter(([r]) => this.wanted(r, sealed)));
    // Encrypting or decrypting replaces every file, so keep tracking what the other form left on the server.
    for (const r of Object.keys(cfg.files)) if (far.has(r)) remote.set(r, far.get(r)!);

    type Job = { rel: string; do: 'send' | 'drop' | 'fetch' | 'delete' | 'both' };
    const jobs: Job[] = [];
    for (const rel of new Set([...near.keys(), ...remote.keys(), ...Object.keys(cfg.files)])) {
      const b = cfg.files[rel], l = near.get(rel), r = remote.get(rel), lc = l !== b?.hash, rc = r !== b?.etag;
      if (!l && r === undefined) delete cfg.files[rel];
      else if (lc && !rc) jobs.push({ rel, do: l ? 'send' : 'drop' });
      else if (rc && !lc) jobs.push({ rel, do: r !== undefined ? 'fetch' : 'delete' });
      else if (lc && rc) jobs.push({ rel, do: !l ? 'fetch' : r === undefined ? 'send' : 'both' });
    }
    const gone = jobs.filter(j => j.do === 'drop' || j.do === 'delete'), here = gone.filter(j => j.do === 'delete').length;
    if (!confirm && gone.length >= 3 && gone.length > known / 2)
      throw new VaultError(428, `This sync would delete ${here} files on this computer and ${gone.length - here} on the server.`);

    // Sending first means a failure half-way never leaves the server with fewer files.
    const order = { send: 0, both: 1, fetch: 2, drop: 3, delete: 4 };
    jobs.sort((a, b) => Number(b.rel === KEYS) - Number(a.rel === KEYS) || order[a.do] - order[b.do]);
    for (const j of jobs) {
      try { await this.apply(j.rel, j.do, dav, near.get(j.rel), remote.get(j.rel), out); }
      catch (e) { if (!(e instanceof Changed)) throw e; /* someone else got there first; the next sync sorts it out */ }
    }
    const used = new Set(Object.values(cfg.files).map(f => f.hash));
    for (const f of await fs.readdir(path.join(this.dir, 'base')).catch(() => [] as string[])) if (!used.has(f)) await fs.rm(this.baseFile(f), { force: true });
    return out;
  }

  private async apply(rel: string, what: string, dav: WebDav, l: string | undefined, r: string | undefined, out: SyncResult) {
    const files = this.cfg!.files;
    if (what === 'send') {
      const d = await this.disk.read(rel);
      if (!d) return;
      await this.keep(rel, d, await dav.put(rel, d, r ?? null)); out.sent++;
    } else if (what === 'drop') { await dav.remove(rel, r!); delete files[rel]; out.removed++; }
    else if (what === 'delete') { if (await this.put(rel, l, null)) { delete files[rel]; out.removed++; } }
    else if (what === 'fetch') {
      const g = await dav.get(rel);
      if (await this.put(rel, l, g.data)) { await this.keep(rel, g.data, g.etag); out.received++; }
    } else {
      const g = await dav.get(rel), mine = await this.disk.read(rel);
      if (!mine || hash(mine) !== l) return;
      if (mine.equals(g.data)) { await this.keep(rel, mine, g.etag); return; }
      const base = files[rel] && (await fs.readFile(this.baseFile(files[rel].hash)).catch(() => null));
      const joined = this.merge(rel, base ?? null, mine, g.data);
      if (joined) {
        if (await this.put(rel, l, joined)) { await this.keep(rel, joined, await dav.put(rel, joined, g.etag)); out.merged++; }
        return;
      }
      const copy = await this.vault.lock(() => this.copyAside(rel, mine));
      if (await this.put(rel, l, g.data)) { await this.keep(rel, g.data, g.etag); if (copy) out.conflicts.push(copy); }
    }
  }
  private merge(rel: string, base: Buffer | null, mine: Buffer, theirs: Buffer): Buffer | null {
    if (rel === LAYOUT || rel === SHELF || rel === KEYS) return rel === KEYS ? theirs : mine;
    const id = SecretStore.idOf(rel), key = this.vault.secret;
    try {
      if (id) {
        if (!key || !base) return null;
        const [b, m, t] = [base, mine, theirs].map(x => key.open(id, x)), name = m.name === b.name ? t.name : m.name;
        const data = m.data.equals(b.data) ? t.data : t.data.equals(b.data) ? m.data : this.join(name, b.data, m.data, t.data);
        return data && key.seal(id, name, data);
      }
      return this.join(rel, base, mine, theirs);
    } catch { return null; }
  }
  private join(name: string, base: Buffer | null, mine: Buffer, theirs: Buffer): Buffer | null {
    if (!base) return null;
    if (name.endsWith('.ink.json')) return Buffer.from(JSON.stringify(mergeBoard(JSON.parse(base.toString()), JSON.parse(mine.toString()), JSON.parse(theirs.toString()))));
    if (!name.endsWith('.md')) return null;
    const t = mergeText(base.toString(), mine.toString(), theirs.toString());
    return t === null ? null : Buffer.from(t);
  }
  /** Save my version under another name before theirs takes its place. */
  private async copyAside(rel: string, mine: Buffer): Promise<string | null> {
    const day = new Date().toISOString().slice(0, 10), rename = (n: string) => n.replace(/(\.ink\.json|\.[^./]+)$/, ` (conflict ${day} ${randomBytes(2).toString('hex')})$1`);
    const id = SecretStore.idOf(rel), key = this.vault.secret;
    if (id) {
      // Locked: the content cannot be renamed, so leave both sides alone until it is unlocked.
      if (!key) throw new VaultError(423, 'Unlock the vault to sync notes that changed in two places');
      const f = key.open(id, mine), name = rename(f.name);
      await key.write(name, f.data);
      return name;
    }
    if (rel.startsWith('assets/')) return null;
    const name = rename(rel); await this.disk.write(name, mine);
    return name;
  }
}

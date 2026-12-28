import { createWriteStream, promises as fs } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { promisify } from 'node:util';
import { crc32, deflateRaw } from 'node:zlib';
import { VaultError, writeAtomic } from './store.ts';
import type { Vault } from './vault.ts';

const deflate = promisify(deflateRaw), LIMIT = 0xfffffffe;
/** A zip file, one entry at a time, so a large vault does not have to fit in memory. */
export async function* zip(files: AsyncIterable<{ name: string; data: Buffer; at?: number }>): AsyncGenerator<Buffer> {
  const rows: Buffer[] = [];
  let at = 0;
  for await (const f of files) {
    const name = Buffer.from(f.name), packed = await deflate(f.data), small = packed.length < f.data.length * 0.95, data = small ? packed : f.data, d = new Date(f.at ?? Date.now());
    const h = Buffer.alloc(26);
    h.writeUInt16LE(20, 0); h.writeUInt16LE(0x800, 2); h.writeUInt16LE(small ? 8 : 0, 4);
    h.writeUInt16LE((d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), 6); h.writeUInt16LE(((Math.max(1980, d.getFullYear()) - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate(), 8);
    h.writeUInt32LE(crc32(f.data), 10); h.writeUInt32LE(data.length, 14); h.writeUInt32LE(f.data.length, 18); h.writeUInt16LE(name.length, 22);
    if (at + data.length > LIMIT || rows.length >= 0xfffe) throw new VaultError(413, 'The vault is too large for one zip file (4 GB). Copy its folder instead.');
    const row = Buffer.alloc(46); row.writeUInt32LE(0x02014b50, 0); row.writeUInt16LE(20, 4); h.copy(row, 6, 0, 26); row.writeUInt32LE(at, 42);
    rows.push(Buffer.concat([row, name]));
    const lead = Buffer.concat([Buffer.from('PK\x03\x04'), h, name]);
    yield lead; yield data;
    at += lead.length + data.length;
  }
  const dir = Buffer.concat(rows), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(rows.length, 8); end.writeUInt16LE(rows.length, 10); end.writeUInt32LE(dir.length, 12); end.writeUInt32LE(at, 16);
  yield dir; yield end;
}

export interface BackupState { dir: string; keep: number; last?: string; error?: string }
const NAME = /^inkmap-\d{4}-\d{2}-\d{2}\.zip$/;
const day = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
/** One copy of the vault a day in a folder the user chose. */
export class Backups {
  state: BackupState = { dir: '', keep: 14 };
  private file: string;
  private vault: Vault;
  private busy: Promise<void> | null = null; private timers: NodeJS.Timeout[] = [];
  /** Stop looking, and wait for a copy that is being written. */
  async stop() { for (const t of this.timers) clearTimeout(t); await this.busy; }
  constructor(vault: Vault, home: string) { this.vault = vault; this.file = path.join(home, 'backups.json'); }
  async load() {
    const all = await this.all();
    if (all[this.vault.root]) this.state = { ...this.state, ...all[this.vault.root] };
    // Look once an hour, since a computer may sleep through any fixed time.
    this.timers = [setInterval(() => void this.due().catch(() => {}), 3600_000), setTimeout(() => void this.due().catch(() => {}), 20_000)]; for (const t of this.timers) t.unref();
  }
  private async all(): Promise<Record<string, BackupState>> { try { return JSON.parse(await fs.readFile(this.file, 'utf8')); } catch { return {}; } }
  private async store() { await writeAtomic(this.file, JSON.stringify({ ...(await this.all()), [this.vault.root]: this.state }, null, 1), 0o600); }
  async set(dir: string, keep: number) {
    dir = dir.trim().replace(/^~(?=\/|$)/, homedir());
    if (dir) {
      if (!path.isAbsolute(dir)) throw new VaultError(400, 'Give the whole path of the folder');
      dir = path.resolve(dir);
      if ((dir + path.sep).startsWith(this.vault.root + path.sep)) throw new VaultError(400, 'Choose a folder outside the vault');
      await fs.mkdir(dir, { recursive: true }).catch(() => { throw new VaultError(400, 'This folder cannot be created'); });
    }
    this.state = { dir, keep: Math.max(1, Math.min(365, Math.round(keep) || 14)) };
    await this.store(); await this.due();
    if (this.state.error) throw new VaultError(500, this.state.error);
  }
  due(): Promise<void> { return (this.busy ??= this.run().finally(() => { this.busy = null; })); }
  private async run() {
    const { dir, keep } = this.state, name = `inkmap-${day()}.zip`;
    if (!dir || this.state.last === name) return;
    const part = path.join(dir, name + '.part');
    try {
      await pipeline(Readable.from(zip(this.vault.files())), createWriteStream(part, { mode: 0o600 }));
      await fs.rename(part, path.join(dir, name));
      // Only files that carry this exact kind of name are ever removed.
      const old = (await fs.readdir(dir)).filter(f => NAME.test(f)).sort().slice(0, -keep);
      for (const f of old) await fs.rm(path.join(dir, f));
      this.state = { dir, keep, last: name };
    } catch (e) { await fs.rm(part, { force: true }).catch(() => {}); this.state = { ...this.state, error: `The backup failed: ${(e as Error).message}` }; }
    await this.store();
  }
}

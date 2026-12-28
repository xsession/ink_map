import { promises as fs } from 'node:fs';
import path from 'node:path';
import { VaultError, writeAtomic } from './store.ts';
import { dataDir } from './sync.ts';
import type { Vault } from './vault.ts';

/** Locks an encrypted vault after a time without use. The setting belongs to this computer. */
export class Idle {
  minutes = 15;
  private last = Date.now(); private timer?: NodeJS.Timeout;
  stop() { clearInterval(this.timer); }
  private vault: Vault;
  private file: string;
  private busy: () => boolean;
  constructor(vault: Vault, busy: () => boolean = () => false, file = path.join(dataDir(), 'settings.json')) { this.vault = vault; this.busy = busy; this.file = file; }
  async load() {
    try { this.minutes = this.valid(JSON.parse(await fs.readFile(this.file, 'utf8')).autoLock); }
    catch (e) { if ((e as NodeJS.ErrnoException).code !== 'ENOENT') console.error('Settings could not be read:', (e as Error).message); }
    this.timer = setInterval(() => void this.check().catch(e => console.error(e)), 10_000); this.timer.unref();
  }
  private valid(n: unknown): number { if (typeof n !== 'number' || !Number.isInteger(n) || n < 0 || n > 1440) throw new VaultError(400, 'Invalid time'); return n; }
  async set(minutes: unknown) { this.minutes = this.valid(minutes); await writeAtomic(this.file, JSON.stringify({ autoLock: this.minutes }), 0o600); }
  touch(now = Date.now()) { this.last = now; }
  /** Checked before every request too, so waking a laptop never shows notes first. */
  async check(now = Date.now()) {
    if (!this.minutes || !this.vault.secret || this.busy() || now - this.last < this.minutes * 60_000) return;
    await this.vault.lock(async () => this.vault.forget());
  }
}

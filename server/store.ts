import { createCipheriv, createDecipheriv, hkdfSync, randomBytes, scrypt as scryptCb } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';

export class VaultError extends Error {
  status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}
export interface Entry { rel: string; stamp: string; mtime: number }
/** Files by vault-relative name. `list('')` leaves out dot folders. */
export interface Store {
  list(prefix?: string): Promise<Entry[]>;
  read(rel: string): Promise<Buffer | null>;
  write(rel: string, data: Buffer): Promise<void>;
  /** Does nothing when `from` is missing. */
  rename(from: string, to: string): Promise<void>;
  remove(rel: string): Promise<void>;
  /** Copies Syncthing set aside after a conflict. */
  copies(): Promise<Copy[]>;
  readCopy(c: Copy): Promise<Buffer>;
  dropCopy(c: Copy): Promise<void>;
}
/** `file` is where the copy is on disk, `rel` the file it is a copy of. */
export interface Copy { file: string; rel: string; at: string }
const COPY = /^(.+)\.sync-conflict-(\d{4})(\d\d)(\d\d)-(\d\d)(\d\d)\d\d-[A-Z0-9]+(\.[^./]+)$/;
export function parseCopy(file: string): Copy | null {
  const m = COPY.exec(file);
  return m && { file, rel: m[1] + m[7], at: `${m[2]}-${m[3]}-${m[4]} ${m[5]}:${m[6]}` };
}

const missing = (e: NodeJS.ErrnoException) => { if (e.code === 'ENOENT') return null; throw e; };
export async function writeAtomic(abs: string, data: string | Buffer, mode?: number) {
  await fs.mkdir(path.dirname(abs), { recursive: true });
  const tmp = path.join(path.dirname(abs), `.${randomBytes(6).toString('hex')}.tmp`);
  try { await fs.writeFile(tmp, data, { mode }); await fs.rename(tmp, abs); }
  catch (e) { await fs.rm(tmp, { force: true }); throw e; }
}
const hidden = (rel: string) => rel.split('/').some(s => s.startsWith('.'));

export class PlainStore implements Store {
  root: string;
  constructor(root: string) { this.root = root; }

  /** Absolute path for a relative one; refuses anything outside the vault. */
  async abs(rel: string): Promise<string> {
    if (typeof rel !== 'string' || !rel || /[\\\0]/.test(rel) || rel.split('/').some(s => !s.trim() || s === '.' || s === '..')) throw new VaultError(400, 'Invalid path');
    const abs = path.join(this.root, rel), root = await fs.realpath(this.root);
    for (let at = abs; ; at = path.dirname(at)) {
      const real = await fs.realpath(at).catch(() => null);
      if (real === null && at !== this.root) continue;
      if (real !== root && !real?.startsWith(root + path.sep)) throw new VaultError(400, 'Path leaves the vault');
      return abs;
    }
  }
  async list(prefix = ''): Promise<Entry[]> {
    const out: Entry[] = [];
    const walk = async (rel: string): Promise<void> => {
      const dir = await fs.readdir(path.join(this.root, rel), { withFileTypes: true }).catch(missing);
      for (const d of dir ?? []) {
        if (d.name.startsWith('.') || (!rel && d.name === 'node_modules')) continue;
        const at = rel ? `${rel}/${d.name}` : d.name;
        if (d.isDirectory()) await walk(at);
        else if (d.isFile()) {
          const st = await fs.stat(path.join(this.root, at)).catch(missing);
          if (st) out.push({ rel: at, stamp: `${st.mtimeMs}:${st.size}:${st.ino}`, mtime: st.mtimeMs });
        }
      }
    };
    if (prefix) await this.abs(prefix);
    await walk(prefix);
    return out;
  }
  async read(rel: string) { return fs.readFile(await this.abs(rel)).catch(missing); }
  async write(rel: string, data: Buffer) { await writeAtomic(await this.abs(rel), data); }
  async rename(from: string, to: string) {
    const a = await this.abs(from), b = await this.abs(to);
    if (!(await fs.stat(a).catch(missing))) return;
    await fs.mkdir(path.dirname(b), { recursive: true });
    await fs.rename(a, b);
  }
  async remove(rel: string) { await fs.rm(await this.abs(rel), { force: true }); }
  async copies() { return (await this.list()).flatMap(e => parseCopy(e.rel) ?? []); }
  async readCopy(c: Copy) { const d = await this.read(c.file); if (!d) throw new VaultError(404, 'That copy is gone'); return d; }
  async dropCopy(c: Copy) { await this.remove(c.file); }
}

// ---- encryption ---------------------------------------------------------------
/**
 * Each file on disk is: magic, 32-byte salt, name length, sealed name, sealed body.
 * Every write derives a fresh key from the vault key and the random salt, so the
 * fixed nonces below are never used twice with one key. The file id is bound in as
 * associated data, so swapping files on disk is detected.
 */
const MAGIC = Buffer.from('INKV1');
const HEAD = MAGIC.length + 32 + 2;
const NONCE = { name: Buffer.alloc(12, 1), body: Buffer.alloc(12, 2) };
const TAG = 16;

function gcmSeal(key: Buffer, nonce: Buffer, aad: Buffer, data: Buffer) {
  const c = createCipheriv('aes-256-gcm', key, nonce).setAAD(aad);
  return Buffer.concat([c.update(data), c.final(), c.getAuthTag()]);
}
function gcmOpen(key: Buffer, nonce: Buffer, aad: Buffer, data: Buffer) {
  const d = createDecipheriv('aes-256-gcm', key, nonce, { authTagLength: TAG }).setAAD(aad);
  d.setAuthTag(data.subarray(-TAG));
  return Buffer.concat([d.update(data.subarray(0, -TAG)), d.final()]);
}
const fileKey = (key: Buffer, salt: Buffer) => Buffer.from(hkdfSync('sha256', key, salt, 'inkmap file v1', 32));
const aad = (id: string, part: string) => Buffer.from(`inkmap:${id}:${part}`);

interface Wrapped { kdf: { name: 'scrypt'; N: number; r: number; p: number; salt: string }; wrapped: string }
/** `recovery` holds the same vault key again, wrapped by the recovery key. */
export interface KeyFile extends Wrapped { v: 1; id: string; recovery?: Wrapped; migrating?: boolean }
function kdf(password: string, k: Wrapped['kdf']): Promise<Buffer> {
  // Limits stop a tampered key file from exhausting memory or weakening the hash.
  if (k?.name !== 'scrypt' || !(k.N >= 2 ** 17 && k.N <= 2 ** 20) || k.r !== 8 || !(k.p >= 1 && k.p <= 4)) throw new VaultError(422, 'The vault’s key file is damaged');
  return new Promise((ok, no) => scryptCb(password.normalize('NFKC'), Buffer.from(k.salt, 'base64'), 32, { N: k.N, r: k.r, p: k.p, maxmem: 256 * k.N * k.r },
    (e, key) => (e ? no(e) : ok(key))));
}
async function wrap(key: Buffer, secret: string, id: string, part: string): Promise<Wrapped> {
  const k: Wrapped['kdf'] = { name: 'scrypt', N: 2 ** 17, r: 8, p: 1, salt: randomBytes(16).toString('base64') }, nonce = randomBytes(12);
  return { kdf: k, wrapped: Buffer.concat([nonce, gcmSeal(await kdf(secret, k), nonce, aad(id, part), key)]).toString('base64') };
}
async function unwrap(f: Wrapped, secret: string, id: string, part: string, wrong: string): Promise<Buffer> {
  const w = Buffer.from(f.wrapped, 'base64'), pk = await kdf(secret, f.kdf);
  try { return gcmOpen(pk, w.subarray(0, 12), aad(id, part), w.subarray(12)); }
  catch { throw new VaultError(403, wrong); }
}
export async function wrapKey(key: Buffer, password: string, id = randomBytes(8).toString('hex')): Promise<KeyFile> {
  if (typeof password !== 'string' || [...password].length < 8) throw new VaultError(400, 'Use at least 8 characters');
  return { v: 1, id, ...(await wrap(key, password, id, 'key')) };
}
export const unwrapKey = (f: KeyFile, password: string) => unwrap(f, String(password), f.id, 'key', 'Wrong password');

// No I, L, O or U, so a key copied by hand is hard to misread.
const LETTERS = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const plainCode = (s: string) => String(s).toUpperCase().replace(/O/g, '0').replace(/[IL]/g, '1').replace(/[^0-9A-Z]/g, '');
/** A new random recovery key (125 bits) and the vault key wrapped by it. */
export async function makeRecovery(key: Buffer, id: string): Promise<{ code: string; recovery: Wrapped }> {
  const raw = [...randomBytes(25)].map(b => LETTERS[b & 31]).join('');
  return { code: raw.match(/.{5}/g)!.join('-'), recovery: await wrap(key, raw, id, 'recovery') };
}
export const openRecovery = (f: KeyFile, code: string) => {
  if (!f.recovery) throw new VaultError(400, 'This vault has no recovery key');
  return unwrap(f.recovery, plainCode(code), f.id, 'recovery', 'Wrong recovery key');
};

interface Known { rel: string; name: string; stamp: string; mtime: number }
export class SecretStore implements Store {
  private disk: PlainStore;
  private key: Buffer;
  /** File id on disk → what it holds. Names exist only here, in memory. */
  private files = new Map<string, Known>();
  constructor(root: string, key: Buffer) { this.disk = new PlainStore(root); this.key = key; }
  static file = (id: string) => `data/${id.slice(0, 2)}/${id}.bin`;
  static idOf = (rel: string) => /^data\/[0-9a-f]{2}\/([0-9a-f]{32})\.bin$/.exec(rel)?.[1] ?? null;

  seal(id: string, name: string, data: Buffer): Buffer {
    const salt = randomBytes(32), k = fileKey(this.key, salt), n = gcmSeal(k, NONCE.name, aad(id, 'name'), Buffer.from(name));
    const len = Buffer.alloc(2); len.writeUInt16BE(n.length);
    return Buffer.concat([MAGIC, salt, len, n, gcmSeal(k, NONCE.body, aad(id, 'body'), data)]);
  }
  open(id: string, raw: Buffer, nameOnly = false): { name: string; data: Buffer } {
    try {
      if (!raw.subarray(0, 5).equals(MAGIC)) throw new Error();
      const k = fileKey(this.key, raw.subarray(5, 37)), n = raw.readUInt16BE(37);
      const name = gcmOpen(k, NONCE.name, aad(id, 'name'), raw.subarray(HEAD, HEAD + n)).toString();
      return { name, data: nameOnly ? Buffer.alloc(0) : gcmOpen(k, NONCE.body, aad(id, 'body'), raw.subarray(HEAD + n)) };
    } catch { throw new VaultError(422, 'An encrypted file is damaged or belongs to another vault'); }
  }
  private async scan() {
    const next = new Map<string, Known>(), used = new Set<string>();
    const found = (await this.disk.list('data')).sort((a, b) => a.rel.localeCompare(b.rel));
    for (const e of found) {
      const id = SecretStore.idOf(e.rel);
      if (!id) continue;
      let name = this.files.get(id)?.name;
      if (this.files.get(id)?.stamp !== e.stamp) {
        const f = await fs.open(await this.disk.abs(e.rel)).catch(missing);
        if (!f) continue;
        try { const b = Buffer.alloc(8192), { bytesRead } = await f.read(b, 0, b.length, 0); name = this.open(id, b.subarray(0, bytesRead), true).name; }
        catch { console.error(`Skipped a damaged file: ${e.rel}`); continue; }
        finally { await f.close(); }
      }
      // Two devices can create the same name; show both.
      const rel = used.has(name!) ? name!.replace(/(\.ink\.json|\.[^./]+)?$/, ` (copy ${id.slice(0, 4)})$1`) : name!;
      used.add(rel);
      next.set(id, { rel, name: name!, stamp: e.stamp, mtime: e.mtime });
    }
    this.files = next;
  }
  private find(rel: string) { for (const [id, f] of this.files) if (f.rel === rel) return id; return null; }
  async list(prefix = ''): Promise<Entry[]> {
    await this.scan();
    return [...this.files.values()].filter(f => (prefix ? f.rel.startsWith(prefix + '/') : !hidden(f.rel))).map(({ rel, stamp, mtime }) => ({ rel, stamp, mtime }));
  }
  async read(rel: string) {
    let id = this.find(rel);
    if (!id) { await this.scan(); id = this.find(rel); }
    const raw = id && (await this.disk.read(SecretStore.file(id)));
    return raw ? this.open(id!, raw).data : null;
  }
  async write(rel: string, data: Buffer) {
    if (!this.files.size) await this.scan();
    const id = this.find(rel) ?? randomBytes(16).toString('hex');
    await this.disk.write(SecretStore.file(id), this.seal(id, rel, data));
    const st = await fs.stat(await this.disk.abs(SecretStore.file(id)));
    this.files.set(id, { rel, name: rel, stamp: `${st.mtimeMs}:${st.size}:${st.ino}`, mtime: st.mtimeMs });
  }
  async rename(from: string, to: string) {
    const data = await this.read(from), id = this.find(from);
    if (!data || !id) return;
    await this.disk.write(SecretStore.file(id), this.seal(id, to, data));
    await this.scan();
  }
  async remove(rel: string) {
    if (!this.find(rel)) await this.scan();
    const id = this.find(rel);
    if (id) { await this.disk.remove(SecretStore.file(id)); this.files.delete(id); }
  }
  async copies() {
    const out: Copy[] = [];
    for (const e of await this.disk.list('data')) {
      const c = parseCopy(e.rel), id = c && SecretStore.idOf(c.rel);
      if (!c || !id) continue;
      try { out.push({ ...c, rel: this.open(id, (await this.disk.read(c.file))!, true).name }); }
      catch { console.error(`Skipped a damaged file: ${c.file}`); }
    }
    return out;
  }
  async readCopy(c: Copy) {
    const raw = await this.disk.read(c.file);
    if (!raw) throw new VaultError(404, 'That copy is gone');
    return this.open(SecretStore.idOf(parseCopy(c.file)!.rel)!, raw).data;
  }
  async dropCopy(c: Copy) { await this.disk.remove(c.file); }
}

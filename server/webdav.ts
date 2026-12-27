import { VaultError } from './store.ts';

const decode = (s: string) => s.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(amp|lt|gt|quot|apos));/gi, (_, h, d, n) =>
  n ? ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" } as Record<string, string>)[n.toLowerCase()] : String.fromCodePoint(parseInt(h ?? d, h ? 16 : 10)));
const tag = (xml: string, name: string) => new RegExp(`<(?:[\\w-]+:)?${name}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:[\\w-]+:)?${name}>`, 'i').exec(xml)?.[1];

export interface Remote { path: string; dir: boolean; etag: string }
export function parseMultistatus(xml: string): Remote[] {
  return [...xml.matchAll(/<(?:[\w-]+:)?response(?:\s[^>]*)?>([\s\S]*?)<\/(?:[\w-]+:)?response>/gi)].flatMap(([, r]) => {
    const href = tag(r, 'href');
    if (!href) return [];
    return [{ path: decodeURIComponent(new URL(decode(href.trim()), 'http://x').pathname), dir: /<(?:[\w-]+:)?collection\s*(?:\/>|>)/i.test(r), etag: decode(tag(r, 'getetag') ?? '').trim() }];
  });
}

/** Just enough WebDAV: list, get, put, delete. */
export class WebDav {
  private base: URL;
  private auth: string;
  private made = new Set<string>();
  constructor(url: string, user: string, pass: string) {
    try { this.base = new URL(url.endsWith('/') ? url : url + '/'); } catch { throw new VaultError(400, 'That is not a valid address'); }
    const local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(this.base.hostname);
    // The password goes with every request, so it must never travel unprotected.
    if (this.base.protocol !== 'https:' && !(local && this.base.protocol === 'http:')) throw new VaultError(400, 'The address must start with https://');
    if (this.base.username || this.base.password) throw new VaultError(400, 'Put the user name and password in their own fields');
    this.auth = 'Basic ' + Buffer.from(`${user}:${pass}`).toString('base64');
  }
  private async call(method: string, rel: string, o: { headers?: Record<string, string>; body?: Buffer | string; ok?: number[] } = {}) {
    const url = new URL(rel.split('/').map(encodeURIComponent).join('/'), this.base);
    let res: Response;
    // Redirects are refused so the password cannot be forwarded elsewhere.
    try { res = await fetch(url, { method, redirect: 'manual', signal: AbortSignal.timeout(120_000), headers: { authorization: this.auth, ...o.headers }, body: o.body as BodyInit }); }
    catch (e) { throw new VaultError(502, `The sync server cannot be reached (${((e as Error).cause as Error)?.message ?? (e as Error).message})`); }
    if (res.ok || o.ok?.includes(res.status)) return res;
    await res.body?.cancel();
    if (res.status === 401 || res.status === 403) throw new VaultError(502, 'The sync server refused the user name or password');
    if (res.status === 412) throw new Changed();
    if (res.status === 507) throw new VaultError(502, 'The sync server is out of space');
    throw new VaultError(502, `The sync server answered ${res.status} to ${method}`);
  }
  private async propfind(rel: string, depth: 0 | 1): Promise<Remote[] | null> {
    const r = await this.call('PROPFIND', rel, { ok: [404], headers: { depth: String(depth), 'content-type': 'application/xml' },
      body: '<?xml version="1.0"?><d:propfind xmlns:d="DAV:"><d:prop><d:resourcetype/><d:getetag/></d:prop></d:propfind>' });
    if (r.status === 404) { await r.body?.cancel(); return null; }
    if (r.status !== 207) throw new VaultError(502, 'That address is not a WebDAV folder');
    return parseMultistatus(await r.text());
  }
  /** Every file below the folder, or null if the folder does not exist. */
  async list(): Promise<Map<string, string> | null> {
    const root = decodeURIComponent(this.base.pathname), out = new Map<string, string>();
    let level = [''];
    for (let depth = 0; level.length; depth++) {
      if (depth > 30) throw new VaultError(502, 'The sync folder is nested too deeply');
      const next: string[] = [];
      await pool(level, 6, async dir => {
        const found = await this.propfind(dir, 1);
        if (!found) { if (!dir) throw new Gone(); return; }
        for (const f of found) {
          if (!f.path.startsWith(root)) continue;
          const rel = f.path.slice(root.length).replace(/\/$/, '');
          if (!rel || rel === dir.replace(/\/$/, '')) continue;
          if (f.dir) next.push(rel + '/'); else out.set(rel, f.etag);
          this.made.add(rel.split('/').slice(0, -1).join('/'));
        }
      }).catch(e => { if (e instanceof Gone) { level = []; next.length = 0; out.set('', 'gone'); } else throw e; });
      level = next;
    }
    return out.has('') ? null : out;
  }
  async etag(rel: string): Promise<string | null> { return (await this.propfind(rel, 0))?.[0]?.etag ?? null; }
  async get(rel: string): Promise<{ data: Buffer; etag: string }> {
    const r = await this.call('GET', rel), data = Buffer.from(await r.arrayBuffer());
    return { data, etag: r.headers.get('etag') ?? (await this.etag(rel)) ?? '' };
  }
  private async mkdirs(rel: string) {
    const parts = rel.split('/').slice(0, -1);
    for (let i = 0; i <= parts.length; i++) {
      const dir = parts.slice(0, i).join('/');
      if (this.made.has(dir)) continue;
      const r = await this.call('MKCOL', dir ? dir + '/' : '', { ok: [405, 301] });
      await r.body?.cancel(); this.made.add(dir);
    }
  }
  /** Apache marks a file changed within the last second with a weak tag, which If-Match never accepts. */
  private async guard(rel: string, etag: string | null): Promise<Record<string, string>> {
    if (etag === null) return { 'if-none-match': '*' };
    if (!etag.startsWith('W/')) return etag ? { 'if-match': etag } : {};
    await new Promise(r => setTimeout(r, 1200));
    const now = await this.etag(rel);
    if (now === null || now.replace(/^W\//, '') !== etag.slice(2)) throw new Changed();
    return now.startsWith('W/') ? {} : { 'if-match': now };
  }
  /** `etag` is the version being replaced, or null for a new file. */
  async put(rel: string, data: Buffer, etag: string | null): Promise<string> {
    await this.mkdirs(rel);
    const r = await this.call('PUT', rel, { body: data, headers: { 'content-type': 'application/octet-stream', ...(await this.guard(rel, etag)) } });
    await r.body?.cancel();
    return r.headers.get('etag') ?? (await this.etag(rel)) ?? '';
  }
  async remove(rel: string, etag: string) {
    const r = await this.call('DELETE', rel, { ok: [404], headers: await this.guard(rel, etag) });
    await r.body?.cancel();
  }
}
/** The file changed on the server since it was listed. */
export class Changed extends Error {}
class Gone extends Error {}

export async function pool<T>(items: T[], n: number, f: (t: T) => Promise<void>) {
  const q = [...items];
  await Promise.all(Array.from({ length: Math.min(n, q.length) }, async () => { for (let i; (i = q.shift()) !== undefined;) await f(i); }));
}

import { createHash, randomBytes, randomInt, timingSafeEqual, X509Certificate } from 'node:crypto';
import { promises as fs } from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import { hostname, networkInterfaces } from 'node:os';
import path from 'node:path';
import { isPrivate, newAuthority, newLeaf, type Authority } from './cert.ts';
import { VaultError, writeAtomic } from './store.ts';
import type { LanState } from '../src/types.ts';

interface Device { id: string; name: string; hash: string; made: number; seen: number; /** Who uses it, to sign what they write. */ person?: string; /** It may look but not change. */ read?: true }
interface Saved { on: boolean; devices: Device[]; /** Paired devices may use what reaches beyond the notes: blog, book, catalogs, disc writer, and the folders of this computer. */ tools?: boolean }
const DAY = 864e5, CODE_LIFE = 10 * 60_000, TRIES = 10;
/** Without characters that are easily taken for one another. */
const LETTERS = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const hash = (s: string) => createHash('sha256').update(s).digest('hex');
const same = (a: string, b: string) => timingSafeEqual(Buffer.from(hash(a)), Buffer.from(hash(b)));
/** Addresses other devices can use, without the inner networks of Docker and virtual machines. */
export const addresses = () => Object.entries(networkInterfaces()).filter(([name]) => !/^(docker|br-|veth|virbr|vmnet|vboxnet|vEthernet)/.test(name)).flatMap(([, list]) => list ?? []).filter(n => n.family === 'IPv4' && !n.internal && isPrivate(n.address)).map(n => n.address);
export const localName = () => (hostname().split('.')[0].toLowerCase().replace(/[^a-z0-9-]/g, '-').replace(/^-+|-+$/g, '') || 'inkmap') + '.local';

/**
 * Lets other devices in, encrypted and only after they were paired once. The page for this computer stays on its own port.
 * The certificate belongs to the computer, the paired devices to one vault.
 */
export class Lan {
  readonly port: number;
  error = '';
  /** Turned on for this run by --lan. */
  readonly forced: boolean;
  private dir: string; private file: string; private saved: Saved = { on: false, devices: [] }; private handler: http.RequestListener;
  private auth: Authority | null = null; private gate: net.Server | null = null; private tls: https.Server | null = null; private socks = new Set<net.Socket>(); private named = ''; private madeAt = 0;
  private code: { text: string; until: number; tries: number } | null = null; private timer: NodeJS.Timeout | undefined; private job: Promise<unknown> = Promise.resolve();
  constructor(vault: string, data: string, port: number, forced: boolean, handler: http.RequestListener) {
    this.dir = path.join(data, 'lan'); this.file = path.join(this.dir, `devices-${hash(vault).slice(0, 16)}.json`); this.port = port; this.forced = forced; this.handler = handler;
  }
  async load() {
    try { const s = JSON.parse(await fs.readFile(this.file, 'utf8')); this.saved = { on: s.on === true, devices: Array.isArray(s.devices) ? s.devices : [] }; }
    catch (e) { if ((e as NodeJS.ErrnoException).code !== 'ENOENT') console.error('Paired devices could not be read:', (e as Error).message); }
    if (this.forced || this.saved.on) await this.start();
  }
  /** One after the other, so that quick clicks do not start it twice. */
  private queue<T>(f: () => Promise<T>): Promise<T> { const j = this.job.then(f, f); this.job = j.catch(() => {}); return j; }
  private save() { return writeAtomic(this.file, JSON.stringify(this.saved), 0o600); }
  get running() { return !!this.gate; }
  private async authority(): Promise<Authority> {
    if (this.auth) return this.auth;
    const f = path.join(this.dir, 'authority.json'), old = await fs.readFile(f, 'utf8').catch((e: NodeJS.ErrnoException) => { if (e.code === 'ENOENT') return null; throw e; });
    let a: Authority | null = null;
    if (old) try { a = JSON.parse(old); if (new X509Certificate(a!.root).validToDate.getTime() < Date.now() + 100 * DAY) a = null; } catch { a = null; }
    if (!a) { a = newAuthority(localName().replace(/\.local$/, '')); await writeAtomic(f, JSON.stringify(a), 0o600); }
    return (this.auth = a);
  }
  /** Certificates follow the addresses of the computer, which change with the network. */
  private async renew() {
    const hosts = [...addresses(), '127.0.0.1', localName()], key = hosts.join();
    if (key === this.named && Date.now() - this.madeAt < 30 * DAY) return null;
    const leaf = newLeaf(await this.authority(), hosts); this.named = key; this.madeAt = Date.now();
    this.tls?.setSecureContext({ ...leaf, minVersion: 'TLSv1.2' }); return leaf;
  }
  private start() {
    return this.queue(async () => {
      if (this.gate) return;
      this.error = ''; this.named = '';
      try {
        const leaf = (await this.renew())!, tls = (this.tls = https.createServer({ ...leaf, minVersion: 'TLSv1.2' }, this.handler)), plain = http.createServer((q, r) => this.setup(q, r));
        tls.on('tlsClientError', (_, s) => s.destroy());
        const gate = net.createServer({ pauseOnConnect: false }, s => {
          this.socks.add(s); s.on('close', () => this.socks.delete(s)); s.on('error', () => s.destroy());
          // Never to be reached from the internet, even if this computer has a public address.
          if (!isPrivate((s.localAddress ?? '').replace(/^::ffff:/, '')) || !isPrivate((s.remoteAddress ?? '').replace(/^::ffff:/, ''))) { s.destroy(); return; }
          s.setTimeout(10_000, () => s.destroy());
          // One port for both: encrypted connections begin with 22, anything else gets the page that explains the setup.
          s.once('data', d => { s.pause(); s.setTimeout(0); s.removeAllListeners('timeout'); s.unshift(d); (d[0] === 22 ? tls : plain).emit('connection', s); process.nextTick(() => s.resume()); });
        });
        await new Promise<void>((ok, no) => { gate.once('error', no); gate.listen(this.port, '0.0.0.0', () => { gate.off('error', no); gate.on('error', e => console.error(e)); ok(); }); });
        this.gate = gate; this.timer = setInterval(() => void this.renew().catch(e => console.error(e)), 60_000).unref();
      } catch (e) {
        this.tls = null; this.error = (e as NodeJS.ErrnoException).code === 'EADDRINUSE' ? `Port ${this.port} is used by another program` : 'Access for other devices could not be started';
        console.error(this.error, (e as Error).message);
      }
    });
  }
  /** Let go of the port. What is set stays as it is. */
  close() { return this.stop(); }
  private stop() { return this.queue(async () => { clearInterval(this.timer); this.code = null; const g = this.gate; this.gate = this.tls = null; g?.close(); for (const s of this.socks) s.destroy(); }); }
  /** Whether paired devices may use the blog, the book, the catalogs and the disc writer. */
  get tools(): boolean { return this.saved.tools === true; }
  async setTools(on: boolean) { this.saved.tools = on; await this.save(); }
  async set(on: boolean) {
    if (!on && this.forced) throw new VaultError(409, 'InkMap was started with --lan, which keeps this on');
    this.saved.on = on; await this.save(); if (on) await this.start(); else await this.stop();
  }
  async state(): Promise<LanState> {
    const list = this.running ? [...addresses(), localName()] : [];
    return { tools: this.tools, on: this.saved.on || this.forced, running: this.running, forced: this.forced, error: this.error, port: this.port, hosts: list, fingerprint: this.running ? new X509Certificate((await this.authority()).root).fingerprint256 : '',
      devices: this.saved.devices.map(({ id, name, made, seen, person, read }) => ({ id, name, made, seen, ...(person && { person }), ...(read && { read }) })) };
  }
  async root(): Promise<Buffer> { return new X509Certificate((await this.authority()).root).raw; }
  allows(host: string) { return host === localName() || isPrivate(host); }

  newCode() {
    if (!this.running) throw new VaultError(409, 'Turn on access for other devices first');
    this.code = { text: Array.from({ length: 10 }, () => LETTERS[randomInt(LETTERS.length)]).join(''), until: Date.now() + CODE_LIFE, tries: 0 };
    return { code: this.code.text, until: this.code.until };
  }
  /** Trade a code for the cookie of a new device. Each code works once. */
  async pair(text: string, name: string): Promise<string> {
    const c = this.code, bad = () => new VaultError(403, 'This code is wrong or has expired. Make a new one on the computer.');
    if (!c || Date.now() > c.until) { this.code = null; throw bad(); }
    if (!same(text.toUpperCase().replace(/[^A-Z0-9]/g, ''), c.text)) { if (++c.tries >= TRIES) this.code = null; throw bad(); }
    this.code = null;
    const token = randomBytes(32).toString('hex'), now = Date.now();
    this.saved.devices.push({ id: randomBytes(6).toString('hex'), name: name.replace(/[\p{C}\s]+/gu, ' ').trim().slice(0, 60) || 'Device', hash: hash(token), made: now, seen: now });
    await this.save(); return this.cookie(token);
  }
  // Ports share cookies, so the name carries the port. Lax, so that a link from another app opens InkMap; writing needs a header anyway.
  private get cookieName() { return `__Host-inkmap-${this.port}`; }
  private cookie(token: string) { return `${this.cookieName}=${token}; Secure; HttpOnly; SameSite=Lax; Path=/; Max-Age=34560000`; }
  /** Whether this request comes from a paired device; once a day its cookie is made to last longer. */
  known(req: http.IncomingMessage, res: http.ServerResponse): boolean {
    const token = this.token(req), d = token && this.saved.devices.find(x => x.hash === hash(token));
    if (!d) return false;
    if (Date.now() - d.seen > DAY) { d.seen = Date.now(); res.setHeader('set-cookie', this.cookie(token)); void this.save().catch(e => console.error(e)); }
    return true;
  }
  private token(req: http.IncomingMessage) { return (req.headers.cookie ?? '').split(/; */).find(c => c.startsWith(this.cookieName + '='))?.slice(this.cookieName.length + 1); }
  /** The paired device a request comes from: who uses it, and whether it may only read. */
  who(req: http.IncomingMessage): { person: string; read: boolean } | null {
    const token = this.token(req), d = token && this.saved.devices.find(x => x.hash === hash(token));
    return d ? { person: d.person ?? '', read: d.read === true } : null;
  }
  /** Say who uses a device, and whether it may change anything. */
  async setDevice(id: string, o: { person?: unknown; read?: unknown }) {
    const d = this.saved.devices.find(x => x.id === id);
    if (!d) throw new VaultError(404, 'This device is not paired any more');
    if (typeof o.person === 'string') { const p = o.person.replace(/[\p{C}\s]+/gu, ' ').trim().slice(0, 60); if (p) d.person = p; else delete d.person; }
    if (typeof o.read === 'boolean') { if (o.read) d.read = true; else delete d.read; }
    await this.save();
  }
  async remove(id: string) { this.saved.devices = this.saved.devices.filter(d => d.id !== id); await this.save(); for (const s of this.socks) s.destroy(); }

  /** The only page without encryption: how to trust the certificate. It holds nothing secret. */
  private setup(req: http.IncomingMessage, res: http.ServerResponse) {
    void (async () => {
      const host = (req.headers.host ?? '').replace(/:\d+$/, '');
      res.setHeader('x-content-type-options', 'nosniff');
      if (!this.allows(host) || (req.method !== 'GET' && req.method !== 'HEAD')) { res.writeHead(403).end(); return; }
      if (req.url === '/inkmap.crt') { res.writeHead(200, { 'content-type': 'application/x-x509-ca-cert', 'content-disposition': 'attachment; filename="inkmap.crt"', 'cache-control': 'no-store' }).end(await this.root()); return; }
      const print = new X509Certificate((await this.authority()).root).fingerprint256;
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'" }).end(PAGE.replaceAll('$HOST', `${host}:${this.port}`).replace('$PRINT', print));
    })().catch(e => { console.error(e); res.destroy(); });
  }
}
const PAGE = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Set up InkMap</title>
<style>:root{color-scheme:light dark}body{font:17px/1.5 system-ui,sans-serif;max-width:34em;margin:0 auto;padding:24px 20px 60px}h1{font-size:1.5em}a.go{display:inline-block;background:#1f56d8;color:#fff;padding:12px 18px;border-radius:9px;text-decoration:none;font-weight:600}code{font-size:13px;overflow-wrap:anywhere}li{margin:.4em 0}summary{font-weight:600;margin:1em 0 .3em}</style>
<h1>Set up InkMap on this device</h1>
<p>InkMap encrypts everything with a certificate made on your computer. Your device has to trust it once.</p>
<p><a class="go" href="/inkmap.crt">1. Download the certificate</a></p>
<details><summary>2. Install it on iPhone or iPad</summary><ol><li>Use Safari for the download and allow it.</li><li>Settings → General → VPN &amp; Device Management → choose the InkMap profile → Install.</li><li>Settings → General → About → Certificate Trust Settings → turn on InkMap.</li></ol></details>
<details><summary>2. Install it on Android</summary><ol><li>Open Settings and search for “CA certificate”. It is usually under Security → Encryption &amp; credentials → Install a certificate.</li><li>Choose CA certificate, accept the warning and pick inkmap.crt from the downloads.</li></ol></details>
<details><summary>2. Install it on another computer</summary><p>Chrome and Edge: open the file and add it to the trusted root authorities of the system. Firefox: Settings → Privacy &amp; Security → View Certificates → Authorities → Import.</p></details>
<p><b>Compare before you trust it.</b> The SHA-256 fingerprint in the details of the certificate must be the one that InkMap shows in Settings on your computer. This page says it is:<br><code>$PRINT</code></p>
<p>The certificate can only vouch for addresses in private networks, never for websites.</p>
<p><a class="go" href="https://$HOST/pair.html">3. Open InkMap</a></p>`;

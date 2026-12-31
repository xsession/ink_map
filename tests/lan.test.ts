import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { X509Certificate } from 'node:crypto';
import { promises as fs } from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import tls from 'node:tls';
import { isPrivate, newAuthority, newLeaf } from '../server/cert.ts';
import { localName } from '../server/lan.ts';
import { pathFor } from '../src/outbox.ts';

const pem = (b: Buffer) => `-----BEGIN CERTIFICATE-----\n${b.toString('base64')}\n-----END CERTIFICATE-----\n`;
/** Connect to a server with this certificate and return the reason if it is not trusted. */
async function trust(leaf: { key: string; cert: string }, ca: string, host: string): Promise<string> {
  const s = tls.createServer(leaf, c => c.end()); s.on('tlsClientError', () => {}); await new Promise<void>(ok => s.listen(0, '127.0.0.1', ok));
  try {
    return await new Promise<string>(ok => {
      const c = tls.connect({ port: (s.address() as net.AddressInfo).port, host: '127.0.0.1', servername: net.isIP(host) ? undefined : host, ca, checkServerIdentity: (_, cert) => tls.checkServerIdentity(host, cert) }, () => { c.destroy(); ok(''); });
      c.on('error', e => ok((e as NodeJS.ErrnoException).code ?? e.message));
    });
  } finally { s.close(); }
}
test('certificates are trusted for private addresses only', async () => {
  const a = newAuthority('test'), root = new X509Certificate(a.root), inter = new X509Certificate(a.inter);
  assert.ok(root.ca && inter.ca && inter.checkIssued(root) && inter.verify(root.publicKey) && root.verify(root.publicKey));
  assert.deepEqual(Object.keys(a).sort(), ['inter', 'key', 'root']);
  assert.equal(await trust(newLeaf(a, ['127.0.0.1', '192.168.1.20', 'my-pc.local']), a.root, '192.168.1.20'), '');
  assert.equal(await trust(newLeaf(a, ['my-pc.local']), a.root, 'my-pc.local'), '');
  assert.equal(await trust(newLeaf(a, ['127.0.0.1']), a.root, '10.0.0.1'), 'ERR_TLS_CERT_ALTNAME_INVALID');
  for (const h of ['example.com', '8.8.8.8', 'local.example.com']) assert.equal(await trust(newLeaf(a, [h]), a.root, h), 'UNSPECIFIED', h);
  assert.notEqual(await trust(newLeaf(a, ['127.0.0.1']), newAuthority('test').root, '127.0.0.1'), '');
  const leaf = new X509Certificate(newLeaf(a, ['10.1.2.3']).cert);
  assert.equal(leaf.subjectAltName, 'IP Address:10.1.2.3'); assert.ok(leaf.validToDate.getTime() - Date.now() < 100 * 864e5);
  for (const [ip, want] of [['10.0.0.1', true], ['172.31.255.255', true], ['172.32.0.0', false], ['192.168.0.1', true], ['192.169.0.1', false], ['100.127.1.1', true], ['100.128.0.1', false], ['8.8.8.8', false], ['x', false]] as const) assert.equal(isPrivate(ip), want, ip);
});

test('other devices get in only when paired', async t => {
  const d = await fs.mkdtemp(path.join(tmpdir(), 'inkmap-lan-')), port = 5200 + Math.floor(Math.random() * 700) * 2, far = port + 1;
  const run = () => {
    const p = spawn(process.execPath, ['server/main.ts', '--vault', path.join(d, 'v'), '--port', String(port), '--no-examples'], { env: { ...process.env, XDG_DATA_HOME: path.join(d, 'x') } });
    let out = ''; for (const s of [p.stdout, p.stderr]) s.on('data', x => { out += x; });
    return { p, out: () => out };
  };
  let s = run(); t.after(async () => { s.p.kill(); await fs.rm(d, { recursive: true, force: true }); });
  const until = async (f: () => boolean) => { for (let i = 0; i < 600; i++) { if (f()) return; await new Promise(r => setTimeout(r, 50)); } throw new Error('Too slow: ' + s.out()); };
  await until(() => s.out().includes('Vault'));
  const near = async (method: string, p: string, b?: unknown) => { const r = await fetch(`http://localhost:${port}${p}`, { method, headers: { 'x-inkmap': '1' }, body: b === undefined ? undefined : JSON.stringify(b) }); return { status: r.status, body: await r.json() as any }; };

  // Off by default.
  assert.equal((await near('GET', '/api/lan')).body.running, false); assert.equal((await near('POST', '/api/lan/code', {})).status, 409);
  await assert.rejects(new Promise((ok, no) => { net.connect(far, '127.0.0.1', () => ok(0)).on('error', no); }));
  const st = (await near('PUT', '/api/lan', { on: true })).body; assert.equal(st.running, true, JSON.stringify(st)); assert.ok(st.hosts.includes(localName()));

  // The page without encryption offers the certificate and nothing else.
  const plain = (p: string, host = `127.0.0.1:${far}`) => new Promise<{ status: number; body: Buffer }>((ok, no) => { http.get({ host: '127.0.0.1', port: far, path: p, headers: { host } }, r => { const c: Buffer[] = []; r.on('data', x => c.push(x)); r.on('end', () => ok({ status: r.statusCode!, body: Buffer.concat(c) })); }).on('error', no); });
  const crt = await plain('/inkmap.crt'), ca = pem(crt.body); assert.equal(new X509Certificate(crt.body).fingerprint256, st.fingerprint);
  for (const p of ['/', '/api/index', '/vault/x.md']) { const r = await plain(p); assert.match(r.body.toString(), /Set up InkMap/); assert.ok(r.body.includes(st.fingerprint)); }
  assert.equal((await plain('/', 'evil.example')).status, 403);

  // Without pairing there is only the program itself.
  let cookie = '';
  const sec = (method: string, p: string, b?: unknown, headers: Record<string, string> = {}) => new Promise<{ status: number; body: string; headers: http.IncomingHttpHeaders }>((ok, no) => {
    const r = https.request({ host: '127.0.0.1', port: far, path: p, method, ca, checkServerIdentity: (_, cert) => tls.checkServerIdentity('127.0.0.1', cert), headers: { 'x-inkmap': '1', ...(cookie && { cookie }), ...headers } }, x => { let c = ''; x.on('data', y => { c += y; }); x.on('end', () => ok({ status: x.statusCode!, body: c, headers: x.headers })); });
    r.on('error', no); r.end(b === undefined ? undefined : JSON.stringify(b));
  });
  await near('POST', '/api/note', { path: 'Secret plan', md: 'x' });
  assert.equal((await sec('GET', '/')).headers.location, '/pair.html');
  for (const p of ['/api/index', '/api/status', '/api/lan', '/vault/assets/a.png', '/export.zip', '/assets/../api/index', '/assets/..%2f..%2fpackage.json', '/plugin-frame', '/sound/x']) { const r = await sec('GET', p); assert.equal(r.status, 401, p); assert.doesNotMatch(r.body, /Secret/); }
  assert.equal((await sec('GET', '/api/index', undefined, { host: 'evil.example' })).status, 403);

  // A code works once, and too many guesses end it.
  let code = (await near('POST', '/api/lan/code', {})).body.code; assert.match(code, /^[2-9A-Z]{10}$/);
  assert.equal((await sec('POST', '/api/pair', { code }, { 'x-inkmap': '' })).status, 403);
  for (let i = 0; i < 10; i++) assert.equal((await sec('POST', '/api/pair', { code: 'WRONG' })).status, 403);
  assert.equal((await sec('POST', '/api/pair', { code })).status, 403);
  code = (await near('POST', '/api/lan/code', {})).body.code;
  const paired = await sec('POST', '/api/pair', { code: `${code.slice(0, 5).toLowerCase()} ${code.slice(5)}`, name: 'My\n tablet' }); assert.equal(paired.status, 200, paired.body);
  const set = paired.headers['set-cookie']![0]; assert.match(set, /^__Host-.*Secure; HttpOnly; SameSite=Lax/);
  assert.equal((await sec('POST', '/api/pair', { code })).status, 403);

  // A paired device reads notes, but settings of the computer stay out of reach.
  cookie = set.split(';')[0];
  assert.match((await sec('GET', '/api/index')).body, /Secret plan/); assert.equal(JSON.parse((await sec('GET', '/api/status')).body).near, false);
  for (const [m, p] of [['GET', '/api/lan'], ['POST', '/api/lan/code'], ['PUT', '/api/ai'], ['PUT', '/api/backup']]) assert.equal((await sec(m, p, m === 'GET' ? undefined : {})).status, 403, p);
  // What reaches beyond the notes stays shut for a paired device, until it is opened on the computer itself.
  const beyond: [string, string][] = [['GET', '/api/blog'], ['GET', '/api/book'], ['GET', '/api/katalog'], ['GET', '/api/burn'], ['GET', '/api/folders?path='], ['GET', '/api/disc/track'], ['PUT', '/api/blog'], ['POST', '/api/burn/start']];
  for (const [m, p] of beyond) { const r = await sec(m, p, m === 'GET' ? undefined : {}); assert.equal(r.status, 403, p); assert.match(r.body, /turn on/); }
  assert.equal((await sec('GET', '/book.pdf')).status, 403); assert.equal(JSON.parse((await sec('GET', '/api/status')).body).tools, false);
  assert.equal((await sec('PUT', '/api/lan', { tools: true })).status, 403, 'a device cannot open this for itself');
  assert.equal((await near('PUT', '/api/lan', { tools: true })).body.tools, true); assert.equal((await near('GET', '/api/lan')).body.on, true, 'the other setting is left as it was');
  for (const [m, p] of beyond.filter(x => x[0] === 'GET')) assert.equal((await sec(m, p)).status, 200, p);
  assert.equal(JSON.parse((await sec('GET', '/api/status')).body).tools, true); assert.equal((await sec('POST', '/api/burn/start', {})).status, 400, 'now it is the task that is refused, not the device');
  for (const [m, p] of [['GET', '/api/lan'], ['PUT', '/api/ai'], ['PUT', '/api/backup'], ['PUT', '/api/folder']]) assert.equal((await sec(m, p, m === 'GET' ? undefined : {})).status, 403, `${p} stays shut`);
  assert.equal((await near('PUT', '/api/lan', { tools: false })).body.tools, false); assert.equal((await sec('GET', '/api/blog')).status, 403);
  const dir = path.join(d, 'x/inkmap/lan'), file = (await fs.readdir(dir)).find(f => f.startsWith('devices-'))!;
  assert.ok(!(await fs.readFile(path.join(dir, file), 'utf8')).includes(cookie.split('=')[1]));
  if (process.platform !== 'win32') assert.equal((await fs.stat(path.join(dir, 'authority.json'))).mode & 0o77, 0);

  // Devices and the certificate survive a restart. A removed device is out at once.
  s.p.kill(); await new Promise(r => { s.p.once('close', r); }); s = run(); await until(() => s.out().includes('Devices'));
  assert.equal((await sec('GET', '/api/index')).status, 200);
  const list = (await near('GET', '/api/lan')).body.devices; assert.equal(list.length, 1); assert.equal(list[0].name, 'My tablet');
  // A device is told who uses it. One that may only read looks and searches, and changes nothing; it cannot lift that itself.
  assert.equal((await sec('POST', '/api/lan/device', { id: list[0].id, read: false })).status, 403);
  let now = (await near('POST', '/api/lan/device', { id: list[0].id, person: ' Anna\n Kovács ', read: true })).body.devices[0]; assert.deepEqual([now.person, now.read], ['Anna Kovács', true]);
  assert.deepEqual(JSON.parse((await sec('GET', '/api/status')).body).me, { person: 'Anna Kovács', read: true });
  for (const [m, p, b] of [['POST', '/api/note', { path: 'From the tablet', md: 'x' }], ['PUT', '/api/shelf', { pins: ['Secret plan'] }], ['POST', '/api/trash', { path: 'Secret plan' }], ['POST', '/api/rename', { from: 'Secret plan', to: 'Open plan' }]] as const) {
    const r = await sec(m, p, b); assert.equal(r.status, 403, p); assert.match(r.body, /may only read/);
  }
  assert.match((await sec('GET', '/api/index')).body, /Secret plan/); assert.doesNotMatch((await sec('GET', '/api/index')).body, /From the tablet|Open plan/); assert.equal((await sec('POST', '/api/ping', {})).status, 200);
  now = (await near('POST', '/api/lan/device', { id: list[0].id, read: false })).body.devices[0]; assert.deepEqual([now.person, now.read], ['Anna Kovács', undefined]);
  assert.equal((await sec('POST', '/api/note', { path: 'From the tablet', md: 'x' })).status, 200); assert.equal((await near('POST', '/api/lan/device', { id: 'nobody', read: true })).status, 404);
  await near('POST', '/api/lan/remove', { id: list[0].id }); assert.equal((await sec('GET', '/api/index')).status, 401);
  await near('PUT', '/api/lan', { on: false }); await assert.rejects(sec('GET', '/'));
  await near('PUT', '/api/lan', { on: true }); assert.equal((await sec('GET', '/')).status, 302);
});

test('quick notes are named after the time and their first words', () => {
  const at = +new Date(2026, 11, 28, 9, 5);
  for (const [text, want] of [['\n  Buy: tiles/grout?\nmore', ' Buy tiles grout'], ['', ''], ['https://www.example.org/a#b', ' example.org a b'], ['# Ötlet [[x]]', ' Ötlet x'], ['...', ''], ['a'.repeat(99), ' ' + 'a'.repeat(40)]]) assert.equal(pathFor({ at, text }), `Inbox/2026-12-28 09.05${want}`, text);
});

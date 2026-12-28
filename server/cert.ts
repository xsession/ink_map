import { createHash, createPrivateKey, createPublicKey, generateKeyPairSync, randomBytes, sign, X509Certificate, type KeyObject } from 'node:crypto';

/*
 * Certificates for reaching InkMap from other devices, so that no other program is needed to make them.
 * A root is installed on the devices. Its key signs one intermediate and is then thrown away. The intermediate may only
 * vouch for private network addresses and .local names, so even a stolen key cannot imitate a website.
 */
const len = (n: number) => (n < 128 ? Buffer.from([n]) : n < 256 ? Buffer.from([0x81, n]) : Buffer.from([0x82, n >> 8, n & 255]));
const der = (tag: number, ...parts: Buffer[]) => { const b = Buffer.concat(parts); return Buffer.concat([Buffer.from([tag]), len(b.length), b]); };
const seq = (...p: Buffer[]) => der(0x30, ...p);
const oid = (s: string) => { const [a, b, ...rest] = s.split('.').map(Number); return der(0x06, Buffer.from([a * 40 + b, ...rest.flatMap(n => { const out = [n & 127]; while ((n = Math.floor(n / 128))) out.unshift((n & 127) | 128); return out; })])); };
const bits = (b: Buffer, unused = 0) => der(0x03, Buffer.from([unused]), b);
const TRUE = Buffer.from([1, 1, 255]);
const ext = (id: string, critical: boolean, value: Buffer) => seq(oid(id), ...(critical ? [TRUE] : []), der(0x04, value));
const time = (d: Date) => { const s = d.toISOString().replace(/[-:T]|\.\d+/g, ''); return d.getUTCFullYear() < 2050 ? der(0x17, Buffer.from(s.slice(2))) : der(0x18, Buffer.from(s)); };
const nameOf = (cn: string) => seq(der(0x31, seq(oid('2.5.4.3'), der(0x0c, Buffer.from(cn)))));
const ALGO = seq(oid('1.2.840.10045.4.3.2'));
const DAY = 864e5;

/** Private IPv4 ranges: home and office networks, link-local, and the one used by Tailscale and phone networks. */
const RANGES: [string, number][] = [['10.0.0.0', 8], ['172.16.0.0', 12], ['192.168.0.0', 16], ['169.254.0.0', 16], ['100.64.0.0', 10], ['127.0.0.0', 8]];
const num = (ip: string) => ip.split('.').reduce((n, x) => n * 256 + Number(x), 0);
export const isPrivate = (ip: string) => /^\d+(\.\d+){3}$/.test(ip) && RANGES.some(([base, n]) => Math.floor(num(ip) / 2 ** (32 - n)) === Math.floor(num(base) / 2 ** (32 - n)));
const ipBytes = (ip: string) => Buffer.from(ip.split('.').map(Number));
const mask = (n: number) => { const b = Buffer.alloc(4); b.writeUInt32BE((0xffffffff << (32 - n)) >>> 0); return b; };

interface Ask { subject: string; issuer: string; key: KeyObject; signer: KeyObject; days: number; ca?: { path: number; limited: boolean }; hosts?: string[] }
const idOf = (k: KeyObject) => createHash('sha256').update(createPublicKey(k).export({ type: 'spki', format: 'der' })).digest().subarray(0, 20);
function make(o: Ask): string {
  const serial = randomBytes(16); serial[0] = (serial[0] & 0x7f) | 0x40;
  const exts = [
    ext('2.5.29.19', true, o.ca ? seq(TRUE, der(0x02, Buffer.from([o.ca.path]))) : seq()),
    ext('2.5.29.15', true, o.ca ? bits(Buffer.from([0x06]), 1) : bits(Buffer.from([0x80]), 7)),
    ext('2.5.29.14', false, der(0x04, idOf(o.key))), ext('2.5.29.35', false, seq(der(0x80, idOf(o.signer)))),
  ];
  if (!o.ca || o.ca.limited) exts.push(ext('2.5.29.37', false, seq(oid('1.3.6.1.5.5.7.3.1'))));
  if (o.ca?.limited) exts.push(ext('2.5.29.30', true, seq(der(0xa0, seq(der(0x82, Buffer.from('local'))), ...RANGES.map(([ip, n]) => seq(der(0x87, ipBytes(ip), mask(n))))))));
  if (o.hosts) exts.push(ext('2.5.29.17', false, seq(...o.hosts.map(x => (/^[\d.]+$/.test(x) ? der(0x87, ipBytes(x)) : der(0x82, Buffer.from(x)))))));
  // A day back, for devices whose clock is behind.
  const body = seq(der(0xa0, der(0x02, Buffer.from([2]))), der(0x02, serial), ALGO, nameOf(o.issuer), seq(time(new Date(Date.now() - DAY)), time(new Date(Date.now() + o.days * DAY))), nameOf(o.subject),
    createPublicKey(o.key).export({ type: 'spki', format: 'der' }), der(0xa3, seq(...exts)));
  const cert = seq(body, ALGO, bits(sign('sha256', body, o.signer)));
  return `-----BEGIN CERTIFICATE-----\n${cert.toString('base64').replace(/.{64}(?=.)/g, '$&\n')}\n-----END CERTIFICATE-----\n`;
}
const pair = () => generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey;
const pem = (k: KeyObject) => k.export({ type: 'pkcs8', format: 'pem' }) as string;

export interface Authority { root: string; inter: string; key: string }
/** A new root and the intermediate that does the work. The key of the root is not kept. */
export function newAuthority(host: string): Authority {
  const root = pair(), inter = pair(), name = `InkMap on ${host} ${randomBytes(2).toString('hex')}`;
  return {
    root: make({ subject: name, issuer: name, key: root, signer: root, days: 3650, ca: { path: 1, limited: false } }),
    inter: make({ subject: `${name} (private network only)`, issuer: name, key: inter, signer: root, days: 3650, ca: { path: 0, limited: true } }), key: pem(inter),
  };
}
/** Escapes such as `\,` in the printed name are taken out again. */
const commonName = (cert: string) => new X509Certificate(cert).subject.replace(/^CN=/, '').replace(/^"(.*)"$/, '$1').replace(/\\(.)/g, '$1');
/** A certificate for these addresses. Apple devices refuse those that last longer than 825 days. */
export function newLeaf(a: Authority, hosts: string[]): { key: string; cert: string } {
  const key = pair(), issuer = commonName(a.inter);
  return { key: pem(key), cert: make({ subject: 'InkMap', issuer, key, signer: createPrivateKey(a.key), days: 90, hosts }) + a.inter };
}

/**
 * Node's `crypto` as far as a vault without a password needs it: SHA-256 for names and revisions, and random bytes.
 * The web view has no way to do these without waiting, so SHA-256 is written out here. Encrypting a vault is not
 * part of the app yet, and says so when it is asked for.
 */
import { Buffer } from 'buffer';

const K = new Uint32Array([0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2]);
export function sha256(data: Uint8Array): Uint8Array {
  const h = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]), len = data.length, total = Math.ceil((len + 9) / 64) * 64, m = new Uint8Array(total), w = new Uint32Array(64), v = new DataView(m.buffer);
  m.set(data); m[len] = 0x80; v.setUint32(total - 8, Math.floor(len / 0x20000000)); v.setUint32(total - 4, (len << 3) >>> 0);
  for (let at = 0; at < total; at += 64) {
    for (let i = 0; i < 16; i++) w[i] = v.getUint32(at + i * 4);
    for (let i = 16; i < 64; i++) { const a = w[i - 15], b = w[i - 2]; w[i] = (w[i - 16] + (((a >>> 7) | (a << 25)) ^ ((a >>> 18) | (a << 14)) ^ (a >>> 3)) + w[i - 7] + (((b >>> 17) | (b << 15)) ^ ((b >>> 19) | (b << 13)) ^ (b >>> 10))) >>> 0; }
    let [a, b, c, d, e, f, g, hh] = h;
    for (let i = 0; i < 64; i++) {
      const t1 = (hh + (((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7))) + ((e & f) ^ (~e & g)) + K[i] + w[i]) >>> 0, t2 = ((((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10))) + ((a & b) ^ (a & c) ^ (b & c))) >>> 0;
      hh = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    h[0] += a; h[1] += b; h[2] += c; h[3] += d; h[4] += e; h[5] += f; h[6] += g; h[7] += hh;
  }
  const out = new Uint8Array(32), o = new DataView(out.buffer); h.forEach((x, i) => o.setUint32(i * 4, x));
  return out;
}
export function createHash(kind: string) {
  if (kind !== 'sha256') throw new Error(`The app knows SHA-256 only, not ${kind}`);
  const parts: Uint8Array[] = [];
  const hash = { update(d: string | Uint8Array) { parts.push(typeof d === 'string' ? new TextEncoder().encode(d) : d); return hash; }, digest(enc?: string): any { const b = Buffer.from(sha256(Buffer.concat(parts))); return enc ? b.toString(enc as BufferEncoding) : b; } };
  return hash;
}
export function randomBytes(n: number) { const b = Buffer.alloc(n); for (let at = 0; at < n; at += 65536) crypto.getRandomValues(b.subarray(at, Math.min(n, at + 65536))); return b; }
export const randomUUID = () => crypto.randomUUID();
const no = (): never => { throw Object.assign(new Error('Encryption is not part of the Android app yet. Keep encrypted notes on the computer.'), { status: 501 }); };
export const createCipheriv = no, createDecipheriv = no, hkdfSync = no, scrypt = no, scryptSync = no, timingSafeEqual = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((x, i) => x === b[i]);
export default { createHash, randomBytes, randomUUID, createCipheriv, createDecipheriv, hkdfSync, scrypt, scryptSync, timingSafeEqual };

/**
 * A file as QR codes for paper, in the format of Repo2QR, so that either program reads the other's pages.
 * The file is packed, written as Base64 and cut into pieces; each code holds `R2QR|total|index|piece`,
 * which lets them be scanned in any order.
 */
import type { Board } from './types.ts';
import { partsOf, type QrSet } from './qrset.ts';

type Bytes = Uint8Array<ArrayBuffer>;
/** Base64 letters in one code, as Repo2QR prints them; `LARGE` gives codes that a phone reads from further away. */
export const DENSE = 900, LARGE = 420;
const MAGIC = [0x52, 0x32, 0x51, 0x5a], HEAD = 14, NONE = 0, ZPAQ = 1, ZLIB = 2;
const PIECE = /^R2QR\|(\d{1,6})\|(\d{1,6})\|([A-Za-z0-9+/=_-]+)$/;

/** The archive was packed with zpaq, which only Repo2QR's own tools unpack. `packed` is that zpaq file. */
export class ZpaqError extends Error {
  packed: Bytes;
  constructor(packed: Bytes) { super('These pages were packed with zpaq. InkMap reads pages packed with zlib or not at all.'); this.packed = packed; }
}

async function through(data: Bytes, s: CompressionStream | DecompressionStream): Promise<Bytes> {
  return new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(s)).arrayBuffer());
}
function toBase64(b: Bytes): string { let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); }
function fromBase64(s: string): Bytes {
  let raw: string;
  try { raw = atob(s.replace(/-/g, '+').replace(/_/g, '/')); } catch { throw new Error('The codes do not fit together: what they hold is not Base64.'); }
  const out = new Uint8Array(raw.length); for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

/** The texts of the codes for a file, in order. Without `compress` the file goes in as it is, which Repo2QR reads too. */
export async function pack(data: Bytes, chunk = DENSE, compress = true): Promise<string[]> {
  if (!data.length) throw new Error('There is nothing to put on paper: the file is empty.');
  const small = compress ? await through(data, new CompressionStream('deflate')) : data, algo = small.length < data.length ? ZLIB : NONE, body = algo === ZLIB ? small : data;
  const all = new Uint8Array(HEAD + body.length);
  all.set(MAGIC); all[4] = 1; all[5] = algo; new DataView(all.buffer).setBigUint64(6, BigInt(data.length)); all.set(body, HEAD);
  const text = toBase64(all), n = Math.ceil(text.length / chunk);
  return Array.from({ length: n }, (_, i) => `R2QR|${n}|${i + 1}|${text.slice(i * chunk, (i + 1) * chunk)}`);
}

/** Undo the packing. Bytes without Repo2QR's header are the file itself, as in Repo2QR. */
export async function unwrap(all: Bytes): Promise<Bytes> {
  if (all.length < HEAD || MAGIC.some((m, i) => all[i] !== m) || all[4] !== 1) return all;
  const body = all.slice(HEAD), size = Number(new DataView(all.buffer, all.byteOffset).getBigUint64(6));
  if (all[5] === ZPAQ) throw new ZpaqError(body);
  if (all[5] === NONE) return body;
  if (all[5] !== ZLIB) return all;
  let out: Bytes;
  try { out = await through(body, new DecompressionStream('deflate')); } catch { throw new Error('The codes were read, but what they hold is damaged and cannot be unpacked.'); }
  if (out.length !== size) throw new Error(`The file should have ${size} bytes and has ${out.length}: a code was read wrongly.`);
  return out;
}

/** Collects scanned codes until none is missing. */
export class Pieces {
  total = 0;
  private got = new Map<number, string>();
  /** Take the text of one code. `new` when it was missing, `known` when it was there, `other` when it belongs to another archive, `no` when it is no Repo2QR code. */
  add(text: string): 'new' | 'known' | 'other' | 'no' {
    const m = PIECE.exec(text.trim()); if (!m) return 'no';
    const total = +m[1], index = +m[2];
    if (!total || !index || index > total) return 'no';
    if (this.total && total !== this.total) return 'other';
    if (this.got.has(index)) return this.got.get(index) === m[3] ? 'known' : 'other';
    this.total = total; this.got.set(index, m[3]); return 'new';
  }
  get count() { return this.got.size; }
  get done() { return this.total > 0 && this.got.size === this.total; }
  get missing(): number[] { const out: number[] = []; for (let i = 1; i <= this.total; i++) if (!this.got.has(i)) out.push(i); return out; }
  async file(): Promise<Bytes> {
    if (!this.done) throw new Error(this.total ? `Codes missing: ${ranges(this.missing)} of ${this.total}.` : 'No Repo2QR code was found.');
    let text = ''; for (let i = 1; i <= this.total; i++) text += this.got.get(i);
    return unwrap(fromBase64(text));
  }
}
/** 1, 2, 3, 7 becomes `1–3, 7`. */
export function ranges(n: number[]): string {
  const out: string[] = [];
  for (let i = 0; i < n.length; i++) { let j = i; while (n[j + 1] === n[j] + 1) j++; out.push(j > i ? `${n[i]}–${n[j]}` : String(n[i])); i = j; }
  return out.join(', ');
}

/** A note as one file: plain Markdown while its canvas is empty, so that any program can read what comes back. */
export function noteFile(path: string, md: string, board: Board, parts?: QrSet['note']): { name: string; data: Bytes } {
  if (parts) ({ md, board } = partsOf(md, board, parts));
  const name = path.split('/').pop()!, enc = new TextEncoder();
  if (!board.items.length) return { name: name + '.md', data: enc.encode(md) };
  return { name: name + '.inkmap.json', data: enc.encode(JSON.stringify({ inkmap: 1, path, md, board: { ...board, ocr: undefined } })) };
}
export type Restored = { kind: 'note'; path: string; md: string; board: Board } | { kind: 'text'; md: string } | { kind: 'file'; data: Bytes };
/** What a restored file is: a note with its canvas, text, or some other file. */
export function restored(data: Bytes): Restored {
  let text: string;
  try { text = new TextDecoder('utf-8', { fatal: true }).decode(data); } catch { return { kind: 'file', data }; }
  if (/[\x00-\x08\x0e-\x1f]/.test(text)) return { kind: 'file', data };
  if (text.startsWith('{"inkmap":1,')) {
    try {
      const o = JSON.parse(text) as { path?: unknown; md?: unknown; board?: Board };
      if (typeof o.path === 'string' && typeof o.md === 'string' && o.board && Array.isArray(o.board.items)) return { kind: 'note', path: o.path, md: o.md, board: o.board };
    } catch { /* then it is text */ }
  }
  return { kind: 'text', md: text };
}

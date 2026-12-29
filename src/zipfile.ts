/**
 * Zip files written and read without any outside part, the same in the browser, in the Android app and on the
 * server. Used to take all notes out of the app, and to bring a zip of notes in.
 * Files of 4 GB and more, and zips with more than 65,534 files, are beyond this plain kind of zip and are refused.
 */

type Bytes = Uint8Array<ArrayBuffer>;
export interface ZipEntry { name: string; data: Uint8Array; /** When it was last changed, in milliseconds since 1970. */ at?: number }
const TABLE = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
/** The check sum every entry of a zip carries. */
export function crc32(data: Uint8Array): number { let c = 0xffffffff; for (let i = 0; i < data.length; i++) c = TABLE[(c ^ data[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
async function through(data: Uint8Array, s: CompressionStream | DecompressionStream): Promise<Bytes> { return new Uint8Array(await new Response(new Blob([new Uint8Array(data)]).stream().pipeThrough(s)).arrayBuffer()); }
const LIMIT = 0xfffffffe;

/** A zip file of these entries, piece by piece. An entry that does not get smaller by packing is stored as it is. */
export async function* zip(files: AsyncIterable<ZipEntry> | Iterable<ZipEntry>): AsyncGenerator<Bytes> {
  const rows: Bytes[] = [], enc = new TextEncoder();
  let at = 0;
  for await (const f of files) {
    const name = enc.encode(f.name), packed = f.data.length > 32 ? await through(f.data, new CompressionStream('deflate-raw')) : null, small = !!packed && packed.length < f.data.length * 0.95, data = small ? packed! : f.data, d = new Date(f.at ?? Date.now());
    if (f.data.length > LIMIT || at + data.length > LIMIT || rows.length >= 0xfffe) throw new Error('This is too much for one zip file (4 GB, or 65,534 files).');
    const h = new Uint8Array(26), v = new DataView(h.buffer);
    v.setUint16(0, 20, true); v.setUint16(2, 0x800, true); v.setUint16(4, small ? 8 : 0, true);
    v.setUint16(6, (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), true); v.setUint16(8, ((Math.max(1980, d.getFullYear()) - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate(), true);
    v.setUint32(10, crc32(f.data), true); v.setUint32(14, data.length, true); v.setUint32(18, f.data.length, true); v.setUint16(22, name.length, true);
    const row = new Uint8Array(46 + name.length), rv = new DataView(row.buffer); rv.setUint32(0, 0x02014b50, true); rv.setUint16(4, 20, true); row.set(h, 6); rv.setUint32(42, at, true); row.set(name, 46);
    rows.push(row);
    const lead = new Uint8Array(30 + name.length); lead.set([0x50, 0x4b, 3, 4]); lead.set(h, 4); lead.set(name, 30);
    yield lead; yield new Uint8Array(data);
    at += lead.length + data.length;
  }
  const size = rows.reduce((n, r) => n + r.length, 0), end = new Uint8Array(22), ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, rows.length, true); ev.setUint16(10, rows.length, true); ev.setUint32(12, size, true); ev.setUint32(16, at, true);
  for (const r of rows) yield r;
  yield end;
}
/** The whole zip in one piece, for where it is small enough to hold. */
export async function zipBytes(files: AsyncIterable<ZipEntry> | Iterable<ZipEntry>): Promise<Bytes> {
  const parts: Bytes[] = []; let n = 0; for await (const p of zip(files)) { parts.push(p); n += p.length; }
  const out = new Uint8Array(n); let at = 0; for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}
/**
 * The files in a zip. Folders are left out. A file whose check sum does not fit, or that is packed in a way other
 * than the usual one, is an error: nothing half-read is handed on.
 */
export async function unzip(all: Uint8Array, most = 100_000): Promise<ZipEntry[]> {
  const v = new DataView(all.buffer, all.byteOffset, all.byteLength), dec = new TextDecoder();
  let end = -1; for (let i = all.length - 22; i >= Math.max(0, all.length - 22 - 65535); i--) if (v.getUint32(i, true) === 0x06054b50) { end = i; break; }
  if (end < 0) throw new Error('This is not a zip file, or it is cut short.');
  const count = v.getUint16(end + 10, true); let at = v.getUint32(end + 16, true);
  if (count === 0xffff || at === 0xffffffff) throw new Error('This zip file is of the large kind (zip64), which InkMap does not read.');
  const out: ZipEntry[] = [];
  for (let n = 0; n < count; n++) {
    if (at + 46 > all.length || v.getUint32(at, true) !== 0x02014b50) throw new Error('The list of files in this zip is damaged.');
    const flags = v.getUint16(at + 8, true), method = v.getUint16(at + 10, true), time = v.getUint16(at + 12, true), date = v.getUint16(at + 14, true), crc = v.getUint32(at + 16, true), packed = v.getUint32(at + 20, true), size = v.getUint32(at + 24, true);
    const nameLen = v.getUint16(at + 28, true), extra = v.getUint16(at + 30, true), comment = v.getUint16(at + 32, true), local = v.getUint32(at + 42, true), name = dec.decode(all.subarray(at + 46, at + 46 + nameLen));
    at += 46 + nameLen + extra + comment;
    if (name.endsWith('/')) continue;
    if (flags & 1) throw new Error(`${name} is locked with a password, which InkMap cannot open.`);
    if (local + 30 > all.length || v.getUint32(local, true) !== 0x04034b50) throw new Error(`${name} is not where the zip says it is.`);
    const from = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true), raw = all.subarray(from, from + packed);
    if (raw.length !== packed) throw new Error(`${name} is cut short.`);
    if (method !== 0 && method !== 8) throw new Error(`${name} is packed in a way InkMap does not read.`);
    let data: Uint8Array; try { data = method === 8 ? await through(raw, new DecompressionStream('deflate-raw')) : raw.slice(); } catch { throw new Error(`${name} is damaged and cannot be unpacked.`); }
    if (data.length !== size || crc32(data) !== crc) throw new Error(`${name} is damaged: its check sum does not fit.`);
    if (out.length >= most) throw new Error(`This zip has more than ${most.toLocaleString()} files.`);
    out.push({ name, data, at: new Date(1980 + (date >> 9), ((date >> 5) & 15) - 1, date & 31, time >> 11, (time >> 5) & 63, (time & 31) * 2).getTime() });
  }
  return out;
}
/**
 * The notes in the files of a zip: every `name.md`, with its canvas from `name.ink.json` beside it. Hidden folders,
 * such as the trash and the history of a backup, are left out. `assets` are the pictures and files the notes use.
 * Notes keep the folders they have in the zip.
 */
export function notesIn(files: ZipEntry[]): { notes: { path: string; md: string; board?: unknown }[]; assets: ZipEntry[] } {
  const dec = new TextDecoder(), seen = (n: string) => !n.split('/').some(s => s.startsWith('.') || s === '..' || !s.trim()), by = new Map(files.filter(f => seen(f.name)).map(f => [f.name, f]));
  const notes: { path: string; md: string; board?: unknown }[] = [], assets: ZipEntry[] = [];
  for (const [name, f] of by) {
    // Pictures and files lie in `assets`; in a zip of one folder, that may be inside the folder.
    const asset = /^(?:[^/]+\/)?(assets\/[^/]+)$/.exec(name), rel = name;
    if (asset) { assets.push({ ...f, name: asset[1] }); continue; }
    if (!/\.md$/i.test(rel)) continue;
    const ink = by.get(name.replace(/\.md$/i, '.ink.json')); let board: unknown;
    if (ink) try { const b = JSON.parse(dec.decode(ink.data)); if (b && Array.isArray(b.items)) board = b; } catch { /* a canvas that cannot be read is left out; the page still comes in */ }
    notes.push({ path: rel.replace(/\.md$/i, ''), md: dec.decode(f.data), ...(board !== undefined && { board }) });
  }
  return { notes: notes.sort((a, b) => a.path.localeCompare(b.path)), assets };
}

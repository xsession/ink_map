/**
 * Disc images (ISO 9660 with Joliet names) written and read without any outside program, so that the same code
 * works on Linux, Windows and wherever else InkMap runs. An image made here is read by every system: the first
 * list of names is the strict one of the standard (capitals, short), the second holds the names as they are, in
 * the way Windows introduced as Joliet and all systems read.
 *
 * A file of 4 GiB or more does not fit this form of image and is refused.
 */

const SECTOR = 2048, LIMIT = 0xffffffff;
export interface Entry { /** Path inside the image, with `/` between folders. */ path: string; size: number; /** Seconds since 1970. */ time?: number }
export interface Source extends Entry { /** Bytes of the file, from `at`, at most `length` of them. Fewer are filled up with zeros. */ read(at: number, length: number): Promise<Uint8Array> | Uint8Array }
interface Node { name: string; iso: string; kids: Node[]; parent: Node | null; file?: Source; time: number; /** Where it lies: [strict list, Joliet list] for a folder; the same sector twice for a file. */ at: [number, number]; len: [number, number]; no: [number, number] }

const both32 = (v: DataView, at: number, n: number) => { v.setUint32(at, n, true); v.setUint32(at + 4, n, false); };
const both16 = (v: DataView, at: number, n: number) => { v.setUint16(at, n, true); v.setUint16(at + 2, n, false); };
const ascii = (b: Uint8Array, at: number, s: string, len: number) => { for (let i = 0; i < len; i++) b[at + i] = i < s.length ? s.charCodeAt(i) & 0x7f : 0x20; };
const ucs2 = (s: string) => { const out = new Uint8Array(s.length * 2); for (let i = 0; i < s.length; i++) { out[i * 2] = s.charCodeAt(i) >> 8; out[i * 2 + 1] = s.charCodeAt(i) & 255; } return out; };
/** A name as the strict list allows it: capitals, digits and the underscore. */
const strict = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9_]/g, '_');
function isoName(name: string, dir: boolean, taken: Set<string>): string {
  const dot = dir ? -1 : name.lastIndexOf('.'), stem = strict(dot > 0 ? name.slice(0, dot) : name) || '_', ext = dot > 0 ? strict(name.slice(dot + 1)).slice(0, 3) : '';
  for (let n = 0; ; n++) {
    const tail = n ? `~${n}` : '', room = (dir ? 31 : 30 - (ext ? ext.length + 1 : 1)) - tail.length, id = stem.slice(0, Math.max(1, room)) + tail + (dir ? '' : `.${ext}`);
    if (!taken.has(id)) { taken.add(id); return dir ? id : `${id};1`; }
  }
}
/** Seven bytes of a time, as a directory keeps it. */
function stamp7(b: Uint8Array, at: number, seconds: number) { const d = new Date(seconds * 1000); b.set([Math.max(0, d.getUTCFullYear() - 1900), d.getUTCMonth() + 1, d.getUTCDate(), d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds(), 0], at); }
function stamp17(b: Uint8Array, at: number, seconds: number) { const d = new Date(seconds * 1000), p = (n: number, w = 2) => String(n).padStart(w, '0'); ascii(b, at, `${p(d.getUTCFullYear(), 4)}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}${p(d.getUTCHours())}${p(d.getUTCMinutes())}${p(d.getUTCSeconds())}00`, 16); b[at + 16] = 0; }
const idOf = (n: Node, which: 0 | 1): Uint8Array => (which ? ucs2(n.name.slice(0, 103)) : Uint8Array.from(n.iso, c => c.charCodeAt(0)));
const recordLength = (idLength: number) => 33 + idLength + ((33 + idLength) & 1);
const sectors = (bytes: number) => Math.ceil(bytes / SECTOR);

/** The folders and files as a tree, with the names the strict list needs. */
function tree(files: Source[], now: number): Node {
  const mk = (name: string, parent: Node | null, file?: Source): Node => ({ name, iso: '', kids: [], parent, file, time: file?.time ?? now, at: [0, 0], len: [0, 0], no: [0, 0] });
  const root = mk('', null), dirs = new Map<string, Node>([['', root]]);
  for (const f of files) {
    const parts = f.path.replace(/\\/g, '/').split('/').filter(p => p && p !== '.' && p !== '..');
    if (!parts.length) throw new Error('A file of the image has no name.');
    if (!(f.size >= 0) || f.size > LIMIT) throw new Error(`${f.path} is 4 GiB or larger, which this kind of image cannot hold.`);
    let at = root, key = '';
    parts.forEach((p, n) => {
      if (/[\x00-\x1f]/.test(p) || p.length > 103) throw new Error(`“${p.slice(0, 40)}” cannot be a name on a disc: it is too long or has signs that do not print.`);
      key += '/' + p.toLowerCase();
      if (n === parts.length - 1) { if (at.kids.some(k => k.name.toLowerCase() === p.toLowerCase())) throw new Error(`Two things in the image are called ${f.path}.`); at.kids.push(mk(p, at, f)); return; }
      let d = dirs.get(key);
      if (!d) { if (at.kids.some(k => k.name.toLowerCase() === p.toLowerCase())) throw new Error(`${p} is both a file and a folder in the image.`); d = mk(p, at); at.kids.push(d); dirs.set(key, d); }
      at = d;
    });
  }
  for (const d of dirs.values()) { const taken = new Set<string>(); for (const k of [...d.kids].sort((a, b) => (a.name < b.name ? -1 : 1))) k.iso = isoName(k.name, !k.file, taken); }
  return root;
}
/** Folders in the order the path table wants: level by level, and inside a level as their parents come. */
function order(root: Node, which: 0 | 1): Node[] {
  const cmp = (a: Node, b: Node) => { const x = idOf(a, which), y = idOf(b, which); for (let i = 0; i < Math.min(x.length, y.length); i++) if (x[i] !== y[i]) return x[i] - y[i]; return x.length - y.length; };
  const out = [root];
  for (let i = 0; i < out.length; i++) out.push(...out[i].kids.filter(k => !k.file).sort(cmp));
  out.forEach((d, n) => { d.no[which] = n + 1; });
  return out;
}
const sorted = (d: Node, which: 0 | 1) => [...d.kids].sort((a, b) => { const x = idOf(a, which), y = idOf(b, which); for (let i = 0; i < Math.min(x.length, y.length); i++) if (x[i] !== y[i]) return x[i] - y[i]; return x.length - y.length; });
/** How many bytes the list of a folder takes. A record never lies across two sectors. */
function dirSize(d: Node, which: 0 | 1): number {
  let at = 68;
  for (const k of sorted(d, which)) { const len = recordLength(idOf(k, which).length); if (SECTOR - (at % SECTOR) < len) at += SECTOR - (at % SECTOR); at += len; }
  return sectors(at) * SECTOR;
}
function record(b: Uint8Array, at: number, n: Node, which: 0 | 1, id: Uint8Array): number {
  const v = new DataView(b.buffer, b.byteOffset), len = recordLength(id.length);
  b[at] = len; both32(v, at + 2, n.at[which]); both32(v, at + 10, n.file ? n.file.size : n.len[which]); stamp7(b, at + 18, n.time); b[at + 25] = n.file ? 0 : 2; both16(v, at + 28, 1); b[at + 32] = id.length; b.set(id, at + 33);
  return len;
}
function dirBytes(d: Node, which: 0 | 1): Uint8Array {
  const b = new Uint8Array(d.len[which]);
  let at = record(b, 0, d, which, Uint8Array.of(0)); at += record(b, at, d.parent ?? d, which, Uint8Array.of(1));
  for (const k of sorted(d, which)) { const id = idOf(k, which), len = recordLength(id.length); if (SECTOR - (at % SECTOR) < len) at += SECTOR - (at % SECTOR); record(b, at, k, which, id); at += len; }
  return b;
}
function pathTable(dirs: Node[], which: 0 | 1, little: boolean): Uint8Array {
  const parts = dirs.map(d => { const id = d.parent ? idOf(d, which) : Uint8Array.of(0), b = new Uint8Array(8 + id.length + (id.length & 1)), v = new DataView(b.buffer); b[0] = id.length; v.setUint32(2, d.at[which], little); v.setUint16(6, (d.parent ?? d).no[which], little); b.set(id, 8); return b; });
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0; for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}
function descriptor(root: Node, which: 0 | 1, label: string, total: number, table: { size: number; l: number; m: number }, now: number): Uint8Array {
  const b = new Uint8Array(SECTOR), v = new DataView(b.buffer), text = (at: number, s: string, len: number) => { if (!which) { ascii(b, at, s, len); return; } b.fill(0, at, at + len); for (let i = 0; i * 2 + 1 < len; i++) { const c = i < s.length ? s.charCodeAt(i) : 0x20; b[at + i * 2] = c >> 8; b[at + i * 2 + 1] = c & 255; } };
  b[0] = which ? 2 : 1; ascii(b, 1, 'CD001', 5); b[6] = 1;
  text(8, '', 32); text(40, which ? label : strict(label).slice(0, 32), 32); both32(v, 80, total);
  if (which) b.set([0x25, 0x2f, 0x45], 88);
  both16(v, 120, 1); both16(v, 124, 1); both16(v, 128, SECTOR); both32(v, 132, table.size); v.setUint32(140, table.l, true); v.setUint32(148, table.m, false);
  record(b, 156, root, which, Uint8Array.of(0));
  text(190, '', 128); text(318, '', 128); text(446, '', 128); text(574, 'INKMAP', 128); text(702, '', 37); text(739, '', 37); text(776, '', 37);
  stamp17(b, 813, now); stamp17(b, 830, now); ascii(b, 847, '0'.repeat(16), 16); ascii(b, 864, '0'.repeat(16), 16); b[881] = 1;
  return b;
}
/** How many bytes the image of these files will have, and whether it can be made at all. */
export function imageSize(files: Entry[]): number { return plan(files.map(f => ({ ...f, read: () => new Uint8Array(0) })), 0).total * SECTOR; }
function plan(files: Source[], now: number) {
  const root = tree(files, now), lists = [order(root, 0), order(root, 1)] as const, tables = ([0, 1] as const).map(w => pathTable(lists[w], w, true).length);
  let at = 19;
  const table = ([0, 1] as const).map(w => { const l = at; at += sectors(tables[w]); const m = at; at += sectors(tables[w]); return { size: tables[w], l, m }; });
  for (const w of [0, 1] as const) for (const d of lists[w]) { d.len[w] = dirSize(d, w); d.at[w] = at; at += d.len[w] / SECTOR; }
  const all: Node[] = []; const walk = (d: Node) => { for (const k of d.kids) if (k.file) all.push(k); else walk(k); }; walk(root);
  // An empty file has no place of its own; it is given the sector after everything, where nothing is read.
  for (const f of all) { f.at = [at, at]; at += sectors(f.file!.size); }
  if (at > LIMIT) throw new Error('This is more than an image can hold.');
  return { root, lists, table, files: all, total: at };
}
/**
 * The image of some files, piece by piece. Every piece is a whole number of sectors. `label` is the name of the
 * disc. What `read` hands out is trusted to be the file; a file that got shorter meanwhile is filled up with zeros.
 */
export async function* writeImage(files: Source[], label: string, now = Math.floor(Date.now() / 1000)): AsyncGenerator<Uint8Array> {
  const p = plan(files, now), name = label.replace(/[\x00-\x1f]/g, ' ').trim().slice(0, 16) || 'INKMAP';
  yield new Uint8Array(16 * SECTOR);
  yield descriptor(p.root, 0, name, p.total, p.table[0], now); yield descriptor(p.root, 1, name, p.total, p.table[1], now);
  const end = new Uint8Array(SECTOR); end[0] = 255; ascii(end, 1, 'CD001', 5); end[6] = 1; yield end;
  const padded = (b: Uint8Array) => { const out = new Uint8Array(sectors(b.length) * SECTOR); out.set(b); return out; };
  for (const w of [0, 1] as const) { yield padded(pathTable(p.lists[w], w, true)); yield padded(pathTable(p.lists[w], w, false)); }
  for (const w of [0, 1] as const) for (const d of p.lists[w]) yield dirBytes(d, w);
  for (const f of p.files) {
    const size = f.file!.size, CHUNK = 512 * SECTOR;
    for (let at = 0; at < size; at += CHUNK) {
      const want = Math.min(CHUNK, size - at), got = await f.file!.read(at, want), out = new Uint8Array(sectors(want) * SECTOR);
      out.set(got.subarray(0, want)); yield out;
    }
  }
}

// ---- reading an image --------------------------------------------------------------------------
export interface Found { path: string; size: number; dir: boolean; /** Where its bytes begin in the image. */ at: number; time: number }
/**
 * What an image holds. `read` gives bytes of the image. The names are those of the Joliet list where there is one,
 * else those of the strict list, without the `;1` it puts after every file.
 */
export async function readImage(read: (at: number, length: number) => Promise<Uint8Array>, most = 50_000): Promise<{ label: string; files: Found[]; more: boolean }> {
  let primary: Uint8Array | null = null, joliet: Uint8Array | null = null;
  for (let s = 16; s < 64; s++) {
    const d = await read(s * SECTOR, SECTOR);
    if (d.length < SECTOR || String.fromCharCode(...d.subarray(1, 6)) !== 'CD001') break;
    if (d[0] === 255) break;
    if (d[0] === 1 && !primary) primary = d;
    if (d[0] === 2 && d[88] === 0x25 && d[89] === 0x2f && [0x40, 0x43, 0x45].includes(d[90])) joliet = d;
  }
  const vd = joliet ?? primary;
  if (!vd) throw new Error('This file is not a disc image that can be read.');
  const wide = vd === joliet, text = (b: Uint8Array) => (wide ? Array.from({ length: b.length >> 1 }, (_, i) => String.fromCharCode((b[i * 2] << 8) | b[i * 2 + 1])).join('') : String.fromCharCode(...b));
  const view = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.length), root = vd.subarray(156, 190), files: Found[] = [], seen = new Set<number>();
  const todo: [string, number, number][] = [['', view(root).getUint32(2, true), view(root).getUint32(10, true)]];
  let more = false;
  while (todo.length) {
    const [base, lba, len] = todo.shift()!;
    if (seen.has(lba) || len > 64 << 20) continue;
    seen.add(lba);
    const b = await read(lba * SECTOR, len);
    for (let at = 0; at + 33 < b.length;) {
      const n = b[at];
      if (!n) { at = (Math.floor(at / SECTOR) + 1) * SECTOR; continue; }
      if (at + n > b.length) break;
      const v = view(b.subarray(at, at + n)), idLen = b[at + 32], id = b.subarray(at + 33, at + 33 + idLen), dir = (b[at + 25] & 2) !== 0;
      if (!(idLen === 1 && id[0] < 2)) {
        const name = text(id).replace(/;\d+$/, '').replace(/\.$/, ''), path = `${base}/${name}`, time = Date.UTC(1900 + b[at + 18], b[at + 19] - 1, b[at + 20], b[at + 21], b[at + 22], b[at + 23]) / 1000 - (b[at + 24] << 24 >> 24) * 900;
        if (files.length >= most) { more = true; return { label: text(vd.subarray(40, 72)).trim(), files, more }; }
        files.push({ path, size: dir ? 0 : v.getUint32(10, true), dir, at: v.getUint32(2, true) * SECTOR, time });
        if (dir) todo.push([path, v.getUint32(2, true), v.getUint32(10, true)]);
      }
      at += n;
    }
  }
  return { label: text(vd.subarray(40, 72)).trim(), files: files.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0)), more };
}

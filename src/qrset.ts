/**
 * What goes into QR copies, and how the codes are made. These are the settings of the "QR copies" group: the code
 * properties are those of Repo2QR (letters a code, error correction, packing, largest file), with how a sheet is
 * laid out; then which parts of a note are taken, and which files of a folder or repository.
 */
import { FRONT } from './links.ts';
import type { Board } from './types.ts';

export type Ecc = 'L' | 'M' | 'Q' | 'H';
export interface QrSet {
  /** How much of a code may be lost and still be read: 7, 15, 25 or 30 percent. */
  ecc: Ecc;
  /** Base64 letters in one code. */
  chunk: number;
  /** Pack the file before it is cut into codes. */
  compress: boolean;
  /** Codes across and down a sheet of A4. */
  cols: number; rows: number;
  /** The white edge around a code, in its squares. */
  quiet: number;
  /** The number of a code under it, and the name of the file on every sheet. */
  labels: boolean;
  /** The largest file that is made into codes, in megabytes. */
  maxMb: number;
  /** The error correction of the codes on a disc, which are repeated around it. */
  discEcc: Ecc;
  note: { /** The properties at the top of the page. */ props: boolean; /** What was drawn by hand. */ ink: boolean; /** Cards, shapes, frames and the places of the parts of the page. */ things: boolean };
  repo: { /** Only the files Git knows. */ tracked: boolean; /** The whole history, as a bundle `git clone` reads. */ history: boolean; /** Files and folders left out, one a line. */ skip: string };
}
export const QR_DEFAULT: QrSet = { ecc: 'H', chunk: 900, compress: true, cols: 3, rows: 4, quiet: 4, labels: true, maxMb: 100, discEcc: 'M', note: { props: true, ink: true, things: true }, repo: { tracked: true, history: false, skip: 'node_modules/\ndist/\nbuild/\n*.log' } };
/** The most letters a code can hold at each error correction: what the largest QR code takes, less the words before the letters. */
export const MOST: Record<Ecc, number> = { L: 2930, M: 2310, Q: 1640, H: 1250 };
export const ECCS: [Ecc, string, string][] = [['L', 'Low', '7 % of a code may be lost'], ['M', 'Medium', '15 %'], ['Q', 'High', '25 %'], ['H', 'Highest', '30 %, as Repo2QR prints']];

const int = (v: unknown, least: number, most: number, or: number) => { const n = Math.round(Number(v)); return Number.isFinite(n) && v !== null && v !== '' ? Math.min(most, Math.max(least, n)) : or; };
const flag = (v: unknown, or: boolean) => (typeof v === 'boolean' ? v : or);
const ecc = (v: unknown, or: Ecc): Ecc => (v === 'L' || v === 'M' || v === 'Q' || v === 'H' ? v : or);
/** Settings from anywhere, made whole and kept within what works: never more letters than one code holds. */
export function cleanQr(from: unknown): QrSet {
  const o = (from && typeof from === 'object' ? from : {}) as Record<string, unknown>, part = (k: string) => (o[k] && typeof o[k] === 'object' ? o[k] : {}) as Record<string, unknown>, d = QR_DEFAULT, e = ecc(o.ecc, d.ecc);
  return {
    ecc: e, chunk: Math.min(MOST[e], int(o.chunk, 100, 2930, d.chunk)), compress: flag(o.compress, d.compress), cols: int(o.cols, 1, 6, d.cols), rows: int(o.rows, 1, 8, d.rows), quiet: int(o.quiet, 2, 10, d.quiet), labels: flag(o.labels, d.labels),
    maxMb: int(o.maxMb, 1, 10000, d.maxMb), discEcc: ecc(o.discEcc, d.discEcc),
    note: { props: flag(part('note').props, true), ink: flag(part('note').ink, true), things: flag(part('note').things, true) },
    repo: { tracked: flag(part('repo').tracked, true), history: flag(part('repo').history, false), skip: typeof part('repo').skip === 'string' ? (part('repo').skip as string).split(/\r?\n/).map(l => l.trim()).filter(Boolean).slice(0, 200).join('\n').slice(0, 8000) : d.repo.skip },
  };
}
const KEY = 'inkmap.qr';
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
const own = (): Store | null => (typeof localStorage === 'undefined' ? null : localStorage);
export function readQr(store: Pick<Storage, 'getItem'> | null = own()): QrSet { try { return cleanQr(JSON.parse(store?.getItem(KEY) ?? 'null')); } catch { return cleanQr(null); } }
export function writeQr(set: QrSet, store: Store | null = own()) { const clean = cleanQr(set); if (JSON.stringify(clean) === JSON.stringify(QR_DEFAULT)) store?.removeItem(KEY); else store?.setItem(KEY, JSON.stringify(clean)); }
/** Whether the settings were ever changed from Repo2QR's own. */
export const isOwn = (set: QrSet) => (['ecc', 'chunk', 'compress', 'cols', 'rows', 'quiet', 'labels'] as const).some(k => set[k] !== QR_DEFAULT[k]);

/** The page and canvas of a note with only the parts that were chosen. A canvas left empty by that is no canvas. */
export function partsOf(md: string, board: Board, parts: QrSet['note']): { md: string; board: Board } {
  const INK = new Set(['stroke']), keep = board.items.filter(i => (INK.has(i.t) ? parts.ink : parts.things));
  return { md: parts.props ? md : md.replace(FRONT, ''), board: { ...board, items: keep } };
}
/** Whether a path inside a folder is left out by the lines of `skip`: `name/` is a folder anywhere, `*.ext` an ending, anything else a name or a path from the top. */
export function skipped(path: string, skip: string): boolean {
  const parts = path.split('/'), name = parts.at(-1)!;
  return skip.split('\n').map(l => l.trim()).filter(Boolean).some(line => {
    if (line.endsWith('/')) { const dir = line.slice(0, -1).replace(/^\//, ''); return dir.includes('/') ? path.startsWith(dir + '/') : parts.slice(0, -1).includes(dir); }
    if (line.includes('*')) { const re = new RegExp('^' + line.split('*').map(s => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('[^/]*') + '$'); return re.test(line.includes('/') ? path : name); }
    return line.includes('/') ? path === line.replace(/^\//, '') || path.startsWith(line.replace(/^\//, '') + '/') : parts.includes(line);
  });
}

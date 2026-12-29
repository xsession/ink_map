// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2020, the Katalog Development team. Author of Katalog: Stephane Couturier (Symbioxy)
//
// Catalogs of the files on discs, sticks and folders, to search them while they are not connected. This file is a
// TypeScript port of the core of Katalog (https://github.com/StephaneCouturier/Katalog): the catalog file with its
// header lines, the kinds of files, the text search with its four ways to match, the search by size and date, the
// finding of duplicates and of differences between two catalogs, and the statistics line. Katalog keeps its lists in
// SQLite while it runs; here they are plain arrays. Ported for InkMap in 2026-12.
//
// A catalog is one text file, `<name>.idx`, in a collection folder. It begins with lines such as
// `<catalogSourcePath>/media/disc` and then has one line for each file: its whole path, its size in bytes and the
// time it was last changed as `yyyy/MM/dd hh:mm:ss`, with tabs between them. Katalog reads these files as they are.

export interface FileRow { /** Whole path, with `/` between folders. */ path: string; size: number; /** `yyyy/MM/dd hh:mm:ss`; empty if unknown. */ date: string }
export type FileType = '' | 'Image' | 'Audio' | 'Video' | 'Text';
export interface CatalogMeta {
  name: string; sourcePath: string; fileCount: number; totalFileSize: number; includeHidden: boolean;
  /** Only files of this kind were listed; empty for all. */
  fileType: FileType;
  /** Name of the device it is on. */
  storage: string; includeSymblinks: boolean; isFullDevice: boolean; includeMetadata: boolean; appVersion: string;
}
/** The version of Katalog whose files these are. */
export const APP_VERSION = '2.2';
/** The endings Katalog counts to each kind of file. */
export const TYPES: Record<Exclude<FileType, ''>, string[]> = {
  Image: ['png', 'jpg', 'gif', 'xcf', 'tif', 'bmp'], Audio: ['mp3', 'wav', 'ogg', 'aif'],
  Video: ['wmv', 'avi', 'mp4', 'mkv', 'flv', 'webm', 'm4v', 'vob', 'ogv', 'mov'], Text: ['txt', 'pdf', 'odt', 'idx', 'html', 'rtf', 'doc', 'docx', 'epub'],
};
export const nameOf = (path: string) => path.slice(path.lastIndexOf('/') + 1);
export const folderOf = (path: string) => { const at = path.lastIndexOf('/'); return at <= 0 ? (at === 0 ? '/' : '.') : path.slice(0, at); };
export const endingOf = (path: string) => { const n = nameOf(path), at = n.lastIndexOf('.'); return at > 0 ? n.slice(at + 1).toLowerCase() : ''; };
export function typeOf(path: string): FileType {
  const e = endingOf(path);
  for (const [t, list] of Object.entries(TYPES) as [Exclude<FileType, ''>, string[]][]) if (list.includes(e)) return t;
  return '';
}
/** A time as a catalog writes it. */
export function stamp(d: Date, between = '/'): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${between}${p(d.getMonth() + 1)}${between}${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

// ---- the catalog file ------------------------------------------------------------
const HEAD: [tag: string, key: keyof CatalogMeta][] = [['catalogSourcePath', 'sourcePath'], ['catalogFileCount', 'fileCount'], ['catalogTotalFileSize', 'totalFileSize'], ['catalogIncludeHidden', 'includeHidden'],
  ['catalogFileType', 'fileType'], ['catalogStorage', 'storage'], ['catalogIncludeSymblinks', 'includeSymblinks'], ['catalogIsFullDevice', 'isFullDevice'], ['catalogIncludeMetadata', 'includeMetadata'], ['catalogAppVersion', 'appVersion']];
/** The text of a catalog file. The count and the size in its header are those of the files given. */
export function writeCatalog(meta: CatalogMeta, files: FileRow[]): string {
  const m = { ...meta, fileCount: files.length, totalFileSize: files.reduce((n, f) => n + f.size, 0) };
  const lines = HEAD.map(([tag, key]) => `<${tag}>${typeof m[key] === 'boolean' ? String(m[key]) : m[key]}`);
  for (const f of files) lines.push(`${f.path.replace(/[\t\n\r]/g, ' ')}\t${f.size}\t${f.date}`);
  return lines.join('\n') + '\n';
}
/** Only the header of a catalog file, which is all a list of catalogs needs. */
export function readHeader(text: string, name: string): CatalogMeta {
  const m: CatalogMeta = { name, sourcePath: '', fileCount: 0, totalFileSize: 0, includeHidden: false, fileType: '', storage: '', includeSymblinks: false, isFullDevice: false, includeMetadata: false, appVersion: '' };
  for (let at = 0; text[at] === '<';) {
    const end = text.indexOf('\n', at), line = (end < 0 ? text.slice(at) : text.slice(at, end)).replace(/\r$/, ''), close = line.indexOf('>'), key = HEAD.find(h => h[0] === line.slice(1, close))?.[1], value = line.slice(close + 1);
    if (key === 'fileCount' || key === 'totalFileSize') m[key] = Number(value) || 0;
    else if (key === 'includeHidden' || key === 'includeSymblinks' || key === 'isFullDevice' || key === 'includeMetadata') m[key] = value === 'true';
    else if (key === 'fileType') m.fileType = (['Image', 'Audio', 'Video', 'Text'].includes(value) ? value : '') as FileType;
    else if (key) m[key] = value;
    if (end < 0) break;
    at = end + 1;
  }
  return m;
}
/** A catalog file as its header and its files. A line without size and date, as old catalogs have, is a file of size 0. */
export function readCatalog(text: string, name: string): { meta: CatalogMeta; files: FileRow[] } {
  const files: FileRow[] = [];
  for (const raw of text.split('\n')) {
    const line = raw.replace(/\r$/, '');
    if (!line || line[0] === '<') continue;
    const f = line.split('\t');
    files.push(f.length >= 3 ? { path: f[0], size: Number(f[1]) || 0, date: f[2] } : { path: f[0], size: 0, date: '' });
  }
  return { meta: readHeader(text, name), files };
}
/** The line Katalog adds to `statistics_catalog.csv` whenever a catalog is made or brought up to date. */
export const statisticsLine = (meta: CatalogMeta, when: Date, kind: 'update' | 'snapshot' = 'update') => `${stamp(when, '-')}\t${meta.name}\t${meta.fileCount}\t${meta.totalFileSize}\t${kind}\n`;

// ---- searching ---------------------------------------------------------------------------
export type TextHow = 'Any Word' | 'All Words' | 'Exact Phrase' | 'Begins With';
export type TextIn = 'File names only' | 'Folder path only' | 'Files and Folder paths';
export interface Criteria {
  text?: string; how?: TextHow; where?: TextIn;
  type?: FileType;
  /** Sizes in bytes, both ends included. */
  sizeMin?: number; sizeMax?: number;
  /** Days as `yyyy/MM/dd`, both included. */
  dateMin?: string; dateMax?: string;
  /** Only files that are there more than once, alike in what is named. */
  duplicates?: { name?: boolean; size?: boolean; date?: boolean };
  /** Only files in folders that carry this tag. */
  tag?: string;
}
export interface Found extends FileRow { catalog: string }
function textTest(c: Criteria): (f: FileRow) => boolean {
  const phrase = (c.text ?? '').trim().toLowerCase();
  if (!phrase) return () => true;
  const how = c.how ?? 'All Words', where = c.where ?? 'File names only', words = phrase.split(/\s+/);
  const hit = (s: string) => (how === 'Exact Phrase' ? s.includes(phrase) : how === 'Begins With' ? s.startsWith(phrase) : how === 'Any Word' ? words.some(w => s.includes(w)) : words.every(w => s.includes(w)));
  return f => hit((where === 'File names only' ? nameOf(f.path) : where === 'Folder path only' ? folderOf(f.path) : f.path).toLowerCase());
}
/** The files of some catalogs that fit. `most` bounds the list; `total` and `size` count all that fit. */
export function search(catalogs: { name: string; files: FileRow[] }[], c: Criteria, most = 2000, tags: Tag[] = []): { rows: Found[]; total: number; size: number } {
  const text = textTest(c), min = c.dateMin ?? '', max = c.dateMax ? c.dateMax + ' 99' : '';
  const tagged = c.tag ? tags.filter(t => t.tag === c.tag).map(t => t.folder.replace(/\/+$/, '') + '/') : null;
  let all: Found[] = [];
  for (const cat of catalogs) for (const f of cat.files) {
    if (c.type && typeOf(f.path) !== c.type) continue;
    if ((c.sizeMin !== undefined && f.size < c.sizeMin) || (c.sizeMax !== undefined && f.size > c.sizeMax)) continue;
    if ((min && f.date < min) || (max && f.date > max)) continue;
    if (tagged && !tagged.some(t => f.path.startsWith(t))) continue;
    if (text(f)) all.push({ ...f, catalog: cat.name });
  }
  if (c.duplicates) {
    const d = c.duplicates, by = d.name || d.size || d.date ? d : { name: true, size: true }, key = (f: FileRow) => `${by.name ? nameOf(f.path).toLowerCase() : ''}\t${by.size ? f.size : ''}\t${by.date ? f.date : ''}`;
    const n = new Map<string, number>(); for (const f of all) n.set(key(f), (n.get(key(f)) ?? 0) + 1);
    all = all.filter(f => n.get(key(f))! > 1).sort((a, b) => key(a).localeCompare(key(b)) || a.catalog.localeCompare(b.catalog));
  }
  return { rows: all.slice(0, most), total: all.length, size: all.reduce((s, f) => s + f.size, 0) };
}
/** Files that one of two catalogs has and the other has not, compared by what is named; by name alone if nothing is. */
export function differences(a: { name: string; files: FileRow[] }, b: { name: string; files: FileRow[] }, by: { name?: boolean; size?: boolean; date?: boolean } = { name: true }): Found[] {
  const how = by.name || by.size || by.date ? by : { name: true }, key = (f: FileRow) => `${how.name ? nameOf(f.path).toLowerCase() : ''}\t${how.size ? f.size : ''}\t${how.date ? f.date : ''}`;
  const inA = new Set(a.files.map(key)), inB = new Set(b.files.map(key));
  return [...a.files.filter(f => !inB.has(key(f))).map(f => ({ ...f, catalog: a.name })), ...b.files.filter(f => !inA.has(key(f))).map(f => ({ ...f, catalog: b.name }))];
}

// ---- looking around and counting ---------------------------------------------------------
export interface Level { folders: { name: string; path: string; files: number; size: number }[]; files: FileRow[] }
/** What lies directly in a folder of a catalog: its folders, with all that is under each, and its own files. */
export function explore(files: FileRow[], folder: string): Level {
  const base = folder.replace(/\/+$/, ''), under = base + '/', dirs = new Map<string, { files: number; size: number }>(), own: FileRow[] = [];
  for (const f of files) {
    if (!f.path.startsWith(under)) continue;
    const rest = f.path.slice(under.length), at = rest.indexOf('/');
    if (at < 0) { own.push(f); continue; }
    const d = dirs.get(rest.slice(0, at)) ?? { files: 0, size: 0 }; d.files++; d.size += f.size; dirs.set(rest.slice(0, at), d);
  }
  const sort = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' }).compare;
  return { folders: [...dirs].map(([name, d]) => ({ name, path: under + name, ...d })).sort((x, y) => sort(x.name, y.name)), files: own.sort((x, y) => sort(nameOf(x.path), nameOf(y.path))) };
}
export interface Stats { files: number; size: number; types: { type: string; files: number; size: number }[]; endings: { ending: string; files: number; size: number }[]; largest: FileRow[]; newest: string; oldest: string }
/** What a catalog holds, by kind and by ending, with its largest files. */
export function statistics(files: FileRow[]): Stats {
  const types = new Map<string, [number, number]>(), ends = new Map<string, [number, number]>();
  let size = 0, newest = '', oldest = '';
  for (const f of files) {
    size += f.size;
    const t = typeOf(f.path) || 'Other', e = endingOf(f.path) || '(none)', a = types.get(t) ?? [0, 0], b = ends.get(e) ?? [0, 0];
    a[0]++; a[1] += f.size; types.set(t, a); b[0]++; b[1] += f.size; ends.set(e, b);
    if (f.date) { if (f.date > newest) newest = f.date; if (!oldest || f.date < oldest) oldest = f.date; }
  }
  const rows = <K extends string>(m: Map<string, [number, number]>, k: K) => [...m].map(([name, [n, s]]) => ({ [k]: name, files: n, size: s }) as Record<K, string> & { files: number; size: number }).sort((x, y) => y.size - x.size || y.files - x.files);
  return { files: files.length, size, types: rows(types, 'type'), endings: rows(ends, 'ending').slice(0, 20), largest: [...files].sort((x, y) => y.size - x.size).slice(0, 15), newest, oldest };
}
/** A size as people read it. */
export function sizeText(n: number): string {
  const units = ['bytes', 'kB', 'MB', 'GB', 'TB'];
  let u = 0, v = n; while (v >= 1000 && u < units.length - 1) { v /= 1000; u++; }
  return u ? `${v >= 100 ? Math.round(v) : v.toFixed(1)} ${units[u]}` : `${n} bytes`;
}

// ---- devices, and tags on folders -----------------------------------------------------------------
/** A disc, stick or drive that catalogs lie on, as a line of Katalog's `storage.csv`. */
export interface Storage { id: number; name: string; type: string; location: string; path: string; label: string; fileSystem: string; total: number; free: number; brandModel: string; serialNumber: string; buildDate: string; contentType: string; container: string; comment: string }
const STORAGE: [head: string, key: keyof Storage][] = [['ID', 'id'], ['Name', 'name'], ['Type', 'type'], ['Location', 'location'], ['Path', 'path'], ['Label', 'label'], ['FileSystem', 'fileSystem'], ['Total', 'total'], ['Free', 'free'],
  ['BrandModel', 'brandModel'], ['SerialNumber', 'serialNumber'], ['BuildDate', 'buildDate'], ['ContentType', 'contentType'], ['Container', 'container'], ['Comment', 'comment']];
const cell = (v: unknown) => String(v ?? '').replace(/[\t\r\n]/g, ' ');
export const emptyStorage = (id: number, name: string): Storage => ({ id, name, type: '', location: '', path: '', label: '', fileSystem: '', total: 0, free: 0, brandModel: '', serialNumber: '', buildDate: '', contentType: '', container: '', comment: '' });
/** The text of `storage.csv`: a line of headings, then a line for every device, with tabs between the fields. */
export const writeStorage = (list: Storage[]) => `${STORAGE.map(c => c[0]).join('\t')}\t\n${list.map(d => STORAGE.map(c => cell(d[c[1]])).join('\t') + '\n').join('')}`;
export function readStorage(text: string): Storage[] {
  const out: Storage[] = [];
  for (const raw of text.split('\n').slice(1)) {
    const f = raw.replace(/\r$/, '').split('\t');
    if (f.length < 2 || !f[1]) continue;
    const d = emptyStorage(Number(f[0]) || out.length + 1, f[1]);
    STORAGE.forEach(([, key], n) => { if (n < 2 || f[n] === undefined) return; if (key === 'total' || key === 'free') d[key] = Number(f[n]) || 0; else if (key !== 'id' && key !== 'name') d[key] = f[n]; });
    out.push(d);
  }
  return out;
}
/** The line Katalog adds to `statistics_storage.csv` when the room on a device is measured. */
export const storageStatisticsLine = (d: Storage, when: Date, kind: 'update' | 'snapshot' = 'update') => `${stamp(when, '-')}\t${cell(d.name)}\t${d.free}\t${d.total}\t${d.id}\t${kind}\n`;
/** A tag on a folder: every file under it carries the tag. One line of Katalog's `tags.csv`. */
export interface Tag { folder: string; tag: string }
export const writeTags = (tags: Tag[]) => tags.map(t => `${cell(t.folder)}\t${cell(t.tag)}\n`).join('');
export const readTags = (text: string): Tag[] => text.split('\n').map(l => l.replace(/\r$/, '').split('\t')).filter(f => f.length === 2 && f[0] && f[1]).map(([folder, tag]) => ({ folder, tag }));

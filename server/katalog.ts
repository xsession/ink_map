// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2020, the Katalog Development team. Author of Katalog: Stephane Couturier (Symbioxy)
//
// The collection of catalogs on disk: the part of the Katalog port that reads folders and keeps the catalog files.
// See src/katalog.ts for what a catalog is. Ported for InkMap in 2026-12.
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { APP_VERSION, differences, emptyStorage, explore, readCatalog, readHeader, readStorage, readTags, search, stamp, statistics, statisticsLine, storageStatisticsLine, typeOf, writeCatalog, writeStorage, writeTags, type CatalogMeta, type Criteria, type FileRow, type FileType, type Found, type Level, type Stats, type Storage, type Tag } from '../src/katalog.ts';
import type { KatalogState } from '../src/types.ts';
import { dataDir } from './sync.ts';
import { VaultError } from './vault.ts';

const NAME = /^[^\\/:*?"<>|\x00-\x1f.][^\\/:*?"<>|\x00-\x1f]{0,99}$/, MOST = 2_000_000;
const slashes = (p: string) => (path.sep === '\\' ? p.replace(/\\/g, '/') : p);
export interface ScanOptions { name: string; source: string; includeHidden?: boolean; includeSymblinks?: boolean; fileType?: FileType; storage?: string; isFullDevice?: boolean }

/** Every file under a folder, as a catalog lists it. Folders that cannot be read are passed over. */
export async function listFiles(source: string, o: { includeHidden?: boolean; includeSymblinks?: boolean; fileType?: FileType } = {}): Promise<FileRow[]> {
  const out: FileRow[] = [], todo = [source], seen = new Set<string>();
  while (todo.length) {
    const dir = todo.pop()!;
    for (const d of await fs.readdir(dir, { withFileTypes: true }).catch(() => [])) {
      if (!o.includeHidden && d.name.startsWith('.')) continue;
      const full = path.join(dir, d.name);
      let s = d.isSymbolicLink() ? (o.includeSymblinks ? await fs.stat(full).catch(() => null) : null) : await fs.lstat(full).catch(() => null);
      if (!s) continue;
      if (s.isDirectory()) {
        // A link may lead back into a folder that was listed already.
        if (d.isSymbolicLink()) { const real = await fs.realpath(full).catch(() => ''); if (!real || seen.has(real)) continue; seen.add(real); }
        todo.push(full);
      } else if (s.isFile()) {
        if (o.fileType && typeOf(d.name) !== o.fileType) continue;
        if (out.length >= MOST) throw new VaultError(413, `This folder has more than ${MOST.toLocaleString()} files. Make catalogs of its parts`);
        out.push({ path: slashes(full), size: s.size, date: stamp(s.mtime) });
      }
      s = null;
    }
  }
  return out.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
}

export class Katalog {
  private file: string;
  private dir = '';
  private loaded = new Map<string, { mtime: number; files: FileRow[] }>();
  constructor(file = path.join(dataDir(), 'katalog.json')) { this.file = file; }
  async load() { try { const o = JSON.parse(await fs.readFile(this.file, 'utf8')); if (typeof o.dir === 'string') this.dir = o.dir; } catch { /* none chosen yet */ } }
  async choose(p: unknown): Promise<KatalogState> {
    const s = String(p ?? '').trim();
    if (s) { if (!path.isAbsolute(s) || s.includes('\0')) throw new VaultError(400, 'Give the whole path of the folder'); if (!(await fs.stat(s).then(x => x.isDirectory(), () => false))) throw new VaultError(404, 'There is no such folder'); }
    this.dir = s ? path.resolve(s) : ''; this.loaded.clear();
    await fs.mkdir(path.dirname(this.file), { recursive: true }); await fs.writeFile(this.file, JSON.stringify({ dir: this.dir }), { mode: 0o600 });
    return this.state();
  }
  private at(name: unknown): string {
    if (!this.dir) throw new VaultError(409, 'Choose the folder for your catalogs first');
    const n = String(name ?? '').trim();
    if (!NAME.test(n) || n.endsWith('.') || n.endsWith(' ')) throw new VaultError(400, 'A catalog needs a plain name, without / \\ : * ? " < > |');
    return path.join(this.dir, n + '.idx');
  }
  async state(): Promise<KatalogState> {
    if (!this.dir) return { dir: '', catalogs: [], storage: [], tags: [], searches: [] };
    const all = await fs.readdir(this.dir, { withFileTypes: true }).catch(() => { throw new VaultError(404, `The folder of the catalogs, ${this.dir}, is not there`); }), catalogs: KatalogState['catalogs'] = [];
    for (const d of all) {
      if (!d.isFile() || !/\.idx$/i.test(d.name) || /\.folders\.idx$/i.test(d.name)) continue;
      const full = path.join(this.dir, d.name), h = await fs.open(full, 'r').catch(() => null);
      if (!h) continue;
      // The header is in the first lines; the list of files can be very long.
      try { const buf = Buffer.alloc(4096), { bytesRead } = await h.read(buf, 0, 4096, 0), s = await h.stat(); catalogs.push({ ...readHeader(buf.subarray(0, bytesRead).toString('utf8'), d.name.replace(/\.idx$/i, '')), updated: s.mtimeMs }); } finally { await h.close(); }
    }
    catalogs.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));
    return { dir: this.dir, catalogs, storage: await this.storage(), tags: await this.tags(), searches: await this.searches() };
  }
  private async text(name: string): Promise<string> { return fs.readFile(path.join(this.dir, name), 'utf8').catch(() => ''); }
  private async put(name: string, text: string) { const full = path.join(this.dir, name), part = `${full}.${process.pid}.part`; await fs.writeFile(part, text); await fs.rename(part, full); }
  private async storage(): Promise<Storage[]> { return readStorage(await this.text('storage.csv')); }
  private async tags(): Promise<Tag[]> { return readTags(await this.text('tags.csv')); }
  /** The last searches, kept by InkMap in a file of its own; Katalog's history file has another form and is left alone. */
  private async searches(): Promise<Criteria[]> { try { const o = JSON.parse(await this.text('inkmap-searches.json')); return Array.isArray(o) ? o.slice(0, 30) : []; } catch { return []; } }
  /** Add a device, or change the one with this id. Where its path is connected, the room on it is measured. */
  async saveStorage(d: Partial<Storage>): Promise<KatalogState> {
    if (!this.dir) throw new VaultError(409, 'Choose the folder for your catalogs first');
    const name = String(d.name ?? '').trim(); if (!name) throw new VaultError(400, 'Give the device a name');
    const list = await this.storage(), old = list.find(x => x.id === Number(d.id)), next: Storage = { ...(old ?? emptyStorage(Math.max(0, ...list.map(x => x.id)) + 1, name)), name };
    for (const k of ['type', 'location', 'path', 'label', 'fileSystem', 'brandModel', 'serialNumber', 'buildDate', 'contentType', 'container', 'comment'] as const) if (typeof d[k] === 'string') next[k] = d[k]!.slice(0, 300);
    if (list.some(x => x !== old && x.name.toLowerCase() === name.toLowerCase())) throw new VaultError(409, 'A device with this name is there already');
    const room = next.path && path.isAbsolute(next.path) ? await fs.statfs(next.path).catch(() => null) : null;
    if (room) { next.total = room.blocks * room.bsize; next.free = room.bavail * room.bsize; await fs.appendFile(path.join(this.dir, 'statistics_storage.csv'), storageStatisticsLine(next, new Date())).catch(() => {}); }
    await this.put('storage.csv', writeStorage(old ? list.map(x => (x === old ? next : x)) : [...list, next]));
    return this.state();
  }
  async removeStorage(id: unknown): Promise<KatalogState> { if (!this.dir) throw new VaultError(409, 'Choose the folder for your catalogs first'); await this.put('storage.csv', writeStorage((await this.storage()).filter(x => x.id !== Number(id)))); return this.state(); }
  /** Put a tag on a folder, or with `remove` take it off. */
  async tag(folder: unknown, tag: unknown, remove = false): Promise<KatalogState> {
    if (!this.dir) throw new VaultError(409, 'Choose the folder for your catalogs first');
    const f = String(folder ?? '').trim().replace(/[\t\r\n]/g, ' ').replace(/\/+$/, ''), t = String(tag ?? '').trim().replace(/[\t\r\n]/g, ' ').slice(0, 60);
    if (!f || !t) throw new VaultError(400, 'A tag needs a folder and a name');
    const list = (await this.tags()).filter(x => !(x.folder === f && x.tag === t));
    await this.put('tags.csv', writeTags(remove ? list : [...list, { folder: f, tag: t }]));
    return this.state();
  }
  private async files(name: unknown): Promise<{ name: string; files: FileRow[] }> {
    const full = this.at(name), n = path.basename(full, '.idx'), s = await fs.stat(full).catch(() => null);
    if (!s) throw new VaultError(404, `There is no catalog “${n}”`);
    const have = this.loaded.get(n);
    if (have && have.mtime === s.mtimeMs) return { name: n, files: have.files };
    const files = readCatalog(await fs.readFile(full, 'utf8'), n).files;
    this.loaded.set(n, { mtime: s.mtimeMs, files });
    // A few large catalogs are enough to keep in memory.
    if (this.loaded.size > 6) this.loaded.delete(this.loaded.keys().next().value!);
    return { name: n, files };
  }
  /** List a folder and write its catalog. With `again` an existing catalog is replaced; otherwise it is left alone. */
  async scan(o: ScanOptions, again = false): Promise<KatalogState> {
    const full = this.at(o.name), source = String(o.source ?? '').trim();
    if (!path.isAbsolute(source)) throw new VaultError(400, 'Give the whole path of the folder to list');
    if (!(await fs.stat(source).then(s => s.isDirectory(), () => false))) throw new VaultError(404, 'The folder to list is not there. Is the device connected?');
    if (!again && await fs.stat(full).then(() => true, () => false)) throw new VaultError(409, 'A catalog with this name is there already');
    const fileType = (['Image', 'Audio', 'Video', 'Text'].includes(o.fileType as string) ? o.fileType : '') as FileType;
    const files = await listFiles(path.resolve(source), { includeHidden: o.includeHidden === true, includeSymblinks: o.includeSymblinks === true, fileType });
    const meta: CatalogMeta = { name: path.basename(full, '.idx'), sourcePath: slashes(path.resolve(source)), fileCount: files.length, totalFileSize: files.reduce((n, f) => n + f.size, 0), includeHidden: o.includeHidden === true, fileType,
      storage: String(o.storage ?? '').replace(/[\r\n\t]/g, ' ').slice(0, 100), includeSymblinks: o.includeSymblinks === true, isFullDevice: o.isFullDevice === true, includeMetadata: false, appVersion: APP_VERSION };
    const part = `${full}.${process.pid}.part`;
    await fs.writeFile(part, writeCatalog(meta, files)); await fs.rename(part, full);
    await fs.appendFile(path.join(this.dir, 'statistics_catalog.csv'), statisticsLine(meta, new Date())).catch(() => {});
    this.loaded.delete(meta.name);
    return this.state();
  }
  /** List the source of a catalog again, with the choices it was made with. */
  async update(name: unknown): Promise<KatalogState> {
    const full = this.at(name), text = await fs.readFile(full, 'utf8').catch(() => null);
    if (text === null) throw new VaultError(404, 'This catalog is no longer there');
    const m = readHeader(text, path.basename(full, '.idx'));
    return this.scan({ name: m.name, source: m.sourcePath, includeHidden: m.includeHidden, includeSymblinks: m.includeSymblinks, fileType: m.fileType, storage: m.storage, isFullDevice: m.isFullDevice }, true);
  }
  /** Take a catalog out of the collection. Its file is kept in the folder `removed`, from where it can be put back. */
  async remove(name: unknown): Promise<KatalogState> {
    const full = this.at(name);
    if (!(await fs.stat(full).then(() => true, () => false))) throw new VaultError(404, 'This catalog is no longer there');
    const away = path.join(this.dir, 'removed'); await fs.mkdir(away, { recursive: true });
    await fs.rename(full, path.join(away, `${path.basename(full, '.idx')} ${stamp(new Date(), '-').replace(/:/g, '.')}.idx`));
    this.loaded.delete(path.basename(full, '.idx'));
    return this.state();
  }
  async search(c: Criteria, names?: unknown): Promise<{ rows: Found[]; total: number; size: number }> {
    const want = Array.isArray(names) && names.length ? names.map(String) : (await this.state()).catalogs.map(x => x.name), cats = [];
    for (const n of want.slice(0, 200)) cats.push(await this.files(n));
    // A search that asked for something is remembered, the newest first.
    if (c && (c.text?.trim() || c.tag || c.type || c.duplicates || c.sizeMin !== undefined || c.sizeMax !== undefined || c.dateMin || c.dateMax)) {
      const key = JSON.stringify(c), rest = (await this.searches()).filter(x => JSON.stringify(x) !== key);
      await this.put('inkmap-searches.json', JSON.stringify([c, ...rest].slice(0, 30))).catch(() => {});
    }
    return search(cats, c ?? {}, 2000, c?.tag ? await this.tags() : []);
  }
  async differences(a: unknown, b: unknown, by: { name?: boolean; size?: boolean; date?: boolean } = {}): Promise<{ rows: Found[]; total: number }> { const d = differences(await this.files(a), await this.files(b), by); return { rows: d.slice(0, 2000), total: d.length }; }
  async explore(name: unknown, folder: unknown): Promise<Level & { root: string }> {
    const full = this.at(name), { files } = await this.files(name), root = readHeader((await fs.readFile(full, 'utf8')).slice(0, 4096), '').sourcePath, at = String(folder || root), level = explore(files, at);
    return { ...level, files: level.files.slice(0, 3000), root };
  }
  async statistics(name: unknown): Promise<Stats> { return statistics((await this.files(name)).files); }
}

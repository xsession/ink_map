/**
 * The few file functions InkMap's vault uses, on top of the private storage of a web view (the "origin private file
 * system"). In the Android app this stands in for Node's `fs`, so that the vault code runs there as it is.
 * Paths are whole and use `/`. A missing file is an error with the code ENOENT, as Node gives it.
 */
import { Buffer } from 'buffer';

type Dir = FileSystemDirectoryHandle;
type File_ = FileSystemFileHandle;
/** Where the files live. Set once, before anything is read. */
let top: Promise<Dir> | null = null;
export function setRoot(dir: Dir | Promise<Dir>) { top = Promise.resolve(dir); }
const fail = (code: string, p: string) => Object.assign(new Error(`${code}: ${p}`), { code });
const parts = (p: string) => { const out: string[] = []; for (const s of String(p).split('/')) { if (!s || s === '.') continue; if (s === '..') out.pop(); else out.push(s); } return out; };
const named = (e: unknown, name: string) => (e as { name?: string })?.name === name;
async function root(): Promise<Dir> { if (!top) throw new Error('The storage of the app is not open yet'); return top; }
async function dirAt(p: string[], make = false, whole = p.join('/')): Promise<Dir> {
  let d = await root();
  for (const s of p) {
    try { d = await d.getDirectoryHandle(s, { create: make }); }
    catch (e) { throw fail(named(e, 'TypeMismatchError') ? 'ENOTDIR' : 'ENOENT', '/' + whole); }
  }
  return d;
}
async function find(path: string): Promise<{ dir: Dir; name: string; file?: File_; sub?: Dir }> {
  const p = parts(path);
  if (!p.length) return { dir: await root(), name: '', sub: await root() };
  const dir = await dirAt(p.slice(0, -1), false, p.join('/')), name = p.at(-1)!;
  try { return { dir, name, file: await dir.getFileHandle(name) }; } catch (e) { if (!named(e, 'TypeMismatchError') && !named(e, 'NotFoundError')) throw e; }
  try { return { dir, name, sub: await dir.getDirectoryHandle(name) }; } catch { throw fail('ENOENT', path); }
}
export interface Stats { size: number; mtimeMs: number; ino: number; mode: number; isFile(): boolean; isDirectory(): boolean; isSymbolicLink(): boolean }
const stats = (size: number, mtimeMs: number, dir: boolean): Stats => ({ size, mtimeMs, ino: 0, mode: dir ? 0o755 : 0o644, isFile: () => !dir, isDirectory: () => dir, isSymbolicLink: () => false });
async function put(dir: Dir, name: string, data: string | Uint8Array) {
  const h = await dir.getFileHandle(name, { create: true }), w = await h.createWritable();
  try { await w.write(typeof data === 'string' ? data : new Uint8Array(data)); } finally { await w.close(); }
}
async function copyDir(from: Dir, to: Dir) {
  for await (const [name, h] of (from as unknown as { entries(): AsyncIterable<[string, FileSystemHandle]> }).entries()) {
    if (h.kind === 'directory') await copyDir(h as Dir, await to.getDirectoryHandle(name, { create: true }));
    else await put(to, name, new Uint8Array(await (await (h as File_).getFile()).arrayBuffer()));
  }
}
export const promises = {
  async stat(path: string): Promise<Stats> { const f = await find(path); if (f.file) { const file = await f.file.getFile(); return stats(file.size, file.lastModified, false); } return stats(0, 0, true); },
  async lstat(path: string): Promise<Stats> { return promises.stat(path); },
  /** There are no links here: a path that exists is its own real path. */
  async realpath(path: string): Promise<string> { await find(path); return '/' + parts(path).join('/'); },
  async readdir(path: string, o?: { withFileTypes?: boolean }): Promise<any[]> {
    const d = await dirAt(parts(path)), out: any[] = [];
    for await (const [name, h] of (d as unknown as { entries(): AsyncIterable<[string, FileSystemHandle]> }).entries()) out.push(o?.withFileTypes ? { name, isDirectory: () => h.kind === 'directory', isFile: () => h.kind === 'file', isSymbolicLink: () => false } : name);
    return out.sort((a, b) => ((a.name ?? a) < (b.name ?? b) ? -1 : 1));
  },
  async mkdir(path: string, o?: { recursive?: boolean }): Promise<void> { const p = parts(path); if (!o?.recursive) await dirAt(p.slice(0, -1)); await dirAt(p, true); },
  async readFile(path: string, encoding?: string | { encoding?: string }): Promise<any> {
    const f = await find(path); if (!f.file) throw fail('EISDIR', path);
    const b = Buffer.from(await (await f.file.getFile()).arrayBuffer()), enc = typeof encoding === 'string' ? encoding : encoding?.encoding;
    return enc ? b.toString(enc as BufferEncoding) : b;
  },
  async writeFile(path: string, data: string | Uint8Array, _o?: unknown): Promise<void> { const p = parts(path); await put(await dirAt(p.slice(0, -1), false, p.join('/')), p.at(-1)!, data); },
  async appendFile(path: string, data: string | Uint8Array): Promise<void> { const old = await promises.readFile(path).catch(() => Buffer.alloc(0)); await promises.writeFile(path, Buffer.concat([old, Buffer.from(data as string)])); },
  /** Does nothing when `from` is the same as `to`. What was at `to` is replaced. */
  async rename(from: string, to: string): Promise<void> {
    const a = await find(from), p = parts(to), dir = await dirAt(p.slice(0, -1), false, p.join('/')), name = p.at(-1)!;
    if (parts(from).join('/') === p.join('/')) return;
    if (a.file) {
      const move = (a.file as unknown as { move?: (d: Dir, n: string) => Promise<void> }).move;
      // Moving is one step where the web view offers it; otherwise the file is written anew and the old one taken away.
      if (move) { await dir.removeEntry(name).catch(() => {}); try { await move.call(a.file, dir, name); return; } catch { /* then by hand */ } }
      await put(dir, name, new Uint8Array(await (await a.file.getFile()).arrayBuffer())); await a.dir.removeEntry(a.name); return;
    }
    await copyDir(a.sub!, await dir.getDirectoryHandle(name, { create: true })); await a.dir.removeEntry(a.name, { recursive: true });
  },
  async rm(path: string, o?: { force?: boolean; recursive?: boolean }): Promise<void> {
    try { const f = await find(path); if (!f.name) throw fail('EPERM', path); await f.dir.removeEntry(f.name, { recursive: o?.recursive === true }); }
    catch (e) { if (o?.force && ((e as { code?: string }).code === 'ENOENT' || named(e, 'NotFoundError'))) return; if (named(e, 'InvalidModificationError')) throw fail('ENOTEMPTY', path); throw e; }
  },
  async unlink(path: string): Promise<void> { return promises.rm(path); },
  async rmdir(path: string): Promise<void> { return promises.rm(path); },
  async access(path: string): Promise<void> { await find(path); },
  async utimes(): Promise<void> { /* the storage keeps its own times */ },
  /** Enough of a file handle for writing a file and closing it. */
  async open(path: string, _flags?: string, _mode?: number) { let data: string | Uint8Array = new Uint8Array(0); return { writeFile: async (d: string | Uint8Array) => { data = d; }, sync: async () => {}, close: async () => { await promises.writeFile(path, data); } }; },
};
export const constants = { R_OK: 4, W_OK: 2, X_OK: 1 };
export default { promises, constants };

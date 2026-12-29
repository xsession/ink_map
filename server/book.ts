/**
 * A book written in Typst: a folder of .typ files with one main file that brings the chapters together.
 * InkMap lists the files, reads and writes them, and compiles the book with a Typst compiler that runs inside InkMap.
 */
import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { BookProblem, BookResult, BookState } from '../src/types.ts';
import { git, gitState } from './blog.ts';
import { gitOf } from './place.ts';
import { dataDir } from './sync.ts';
import { VaultError } from './vault.ts';

/** What can be opened and written as text. */
const TEXT = /\.(typ|bib|txt|md|toml|ya?ml|csv|json|tex|svg)$/i, MAINS = ['main.typ', 'book.typ', 'thesis.typ', 'index.typ', 'paper.typ'];
const SEG = /^[\p{L}\p{N}_][\p{L}\p{N} ._+-]*$/u;
type Compiler = InstanceType<typeof import('@myriaddreamin/typst-ts-node-compiler').NodeCompiler>;
let lib: Promise<typeof import('@myriaddreamin/typst-ts-node-compiler') | null> | undefined;
/** The compiler is an optional part: without it the book can still be written, only not shown. */
const typst = () => (lib ??= import('@myriaddreamin/typst-ts-node-compiler').catch(() => null));
/** A text keeps the line ends its file had, so that a program that wants them finds them and a commit shows only what was written. */
export const keepEnds = (old: string | null, next: string) => (old?.includes('\r\n') && !next.includes('\r\n') ? next.replace(/\n/g, '\r\n') : next);

export class Book {
  private file: string;
  private dir = ''; private main = '';
  private compiler: Compiler | null = null; private compilerDir = '';
  private pdf: Buffer | null = null;
  constructor(file = path.join(dataDir(), 'book.json')) { this.file = file; }
  async load() { try { const o = JSON.parse(await fs.readFile(this.file, 'utf8')); if (typeof o.dir === 'string') this.dir = o.dir; if (typeof o.main === 'string') this.main = o.main; } catch { /* none chosen yet */ } }
  private async keep() { await fs.mkdir(path.dirname(this.file), { recursive: true }); await fs.writeFile(this.file, JSON.stringify({ dir: this.dir, main: this.main }), { mode: 0o600 }); }
  /** Choose the folder of the book, or with `main` the file the book begins with. */
  async choose(p: unknown, main?: unknown): Promise<BookState> {
    if (p !== undefined) {
      const s = String(p ?? '').trim();
      if (s) { if (!path.isAbsolute(s) || s.includes('\0')) throw new VaultError(400, 'Give the whole path of the folder'); if (!(await fs.stat(s).then(x => x.isDirectory(), () => false))) throw new VaultError(404, 'There is no such folder'); }
      this.dir = s ? path.resolve(s) : ''; this.main = ''; this.pdf = null; this.compiler = null;
    }
    if (main !== undefined) { const m = String(main); if (!/\.typ$/i.test(m)) throw new VaultError(400, 'The book begins with a .typ file'); await fs.access(this.at(m)).catch(() => { throw new VaultError(404, 'This file is no longer there'); }); this.main = m; this.pdf = null; }
    await this.keep();
    return this.state();
  }
  private at(file: unknown): string {
    if (!this.dir) throw new VaultError(409, 'Choose the folder of your book first');
    const f = String(file ?? '').replace(/\\/g, '/'), parts = f.split('/');
    if (!f || parts.some(s => !SEG.test(s) || s.endsWith('.') || s.endsWith(' '))) throw new VaultError(400, 'A file of the book needs a plain name');
    const full = path.resolve(this.dir, f);
    if (!full.startsWith(this.dir + path.sep)) throw new VaultError(400, 'This is outside the book');
    return full;
  }
  private async walk(rel = '', out: BookState['files'] = [], depth = 0): Promise<BookState['files']> {
    const all = await fs.readdir(path.join(this.dir, rel), { withFileTypes: true }).catch(() => []);
    all.sort((a, b) => Number(b.isDirectory()) - Number(a.isDirectory()) || a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));
    for (const d of all) {
      if (d.name.startsWith('.') || d.name === 'node_modules' || d.name === 'target' || out.length >= 5000) continue;
      const r = rel ? `${rel}/${d.name}` : d.name;
      if (d.isDirectory()) { if (depth < 10) await this.walk(r, out, depth + 1); } else if (d.isFile()) out.push({ path: r, text: TEXT.test(d.name) });
    }
    return out;
  }
  async state(): Promise<BookState> {
    const able = !!(await typst());
    if (!this.dir) return { dir: '', main: '', files: [], git: null, able, title: '' };
    if (!(await fs.stat(this.dir).then(x => x.isDirectory(), () => false))) throw new VaultError(404, `The folder of the book, ${this.dir}, is not there`);
    const files = await this.walk(), top = files.filter(f => !f.path.includes('/') && /\.typ$/i.test(f.path)).map(f => f.path);
    if (!this.main || !files.some(f => f.path === this.main)) this.main = MAINS.find(m => top.includes(m)) ?? top[0] ?? files.find(f => /\.typ$/i.test(f.path))?.path ?? '';
    const head = this.main ? await fs.readFile(path.join(this.dir, this.main), 'utf8').catch(() => '') : '';
    return { dir: this.dir, main: this.main, files, git: await gitState(this.dir, this.dir), able, title: /#set\s+document\s*\([^)]*?title:\s*(?:"((?:[^"\\]|\\.)*)"|\[([^\]]*)\])/s.exec(head)?.slice(1).find(Boolean) ?? '' };
  }
  async read(file: unknown): Promise<{ text: string; mtime: number }> {
    const full = this.at(file);
    if (!TEXT.test(full)) throw new VaultError(400, 'This is not a text file');
    const s = await fs.stat(full).catch(() => null);
    if (!s?.isFile()) throw new VaultError(404, 'This file is no longer there');
    if (s.size > 8 << 20) throw new VaultError(413, 'This file is too large to edit here');
    return { text: (await fs.readFile(full, 'utf8')).replace(/\r\n/g, '\n'), mtime: s.mtimeMs };
  }
  async write(file: unknown, text: unknown, mtime: unknown, fresh = false): Promise<{ mtime: number }> {
    if (typeof text !== 'string') throw new VaultError(400, 'Invalid text');
    const full = this.at(file);
    if (!TEXT.test(full)) throw new VaultError(400, 'Only text files of the book are written here, such as .typ and .bib');
    const now = await fs.stat(full).catch(() => null);
    if (fresh && now) throw new VaultError(409, 'A file with this name is there already');
    if (!fresh && now && typeof mtime === 'number' && Math.abs(now.mtimeMs - mtime) > 2) throw new VaultError(409, 'This file was changed by another program since it was opened. Copy your text, then open the file again');
    await fs.mkdir(path.dirname(full), { recursive: true });
    const part = `${full}.${process.pid}.part`, old = now ? await fs.readFile(full, 'utf8').catch(() => null) : null;
    await fs.writeFile(part, keepEnds(old, text), { mode: now ? now.mode & 0o777 : 0o644 }); if (now) await fs.chmod(part, now.mode & 0o777).catch(() => {}); await fs.rename(part, full);
    return { mtime: (await fs.stat(full)).mtimeMs };
  }
  /** Compile the book from its files as they are on disk. The PDF is kept for showing and saving. */
  async compile(): Promise<BookResult> {
    const t = await typst(), began = Date.now();
    if (!t) throw new VaultError(501, 'The Typst compiler is not installed with this InkMap. Run “npm install” in InkMap’s folder and start InkMap again');
    const { main } = await this.state();
    if (!main) throw new VaultError(400, 'The book has no .typ file yet');
    if (!this.compiler || this.compilerDir !== this.dir) { this.compiler = t.NodeCompiler.create({ workspace: this.dir }); this.compilerDir = this.dir; }
    const c = this.compiler, problems: BookProblem[] = [];
    try {
      c.evictCache(8);
      const r = c.compile({ mainFilePath: path.join(this.dir, main), resetRead: true }), d = r.takeDiagnostics(), doc = r.result;
      for (const x of d ? c.fetchDiagnostics(d) as { message?: string; path?: string; severity?: number; range?: { start?: { line?: number; character?: number } } }[] : []) {
        // Notes that only say where a mistake was reached from tell the writer nothing new.
        if (!x.message || (x.severity ?? 1) > 2) continue;
        const rel = x.path ? path.relative(this.dir, x.path).replace(/\\/g, '/') : '';
        problems.push({ file: rel && !rel.startsWith('..') ? rel : '', line: (x.range?.start?.line ?? 0) + 1, col: (x.range?.start?.character ?? 0) + 1, message: x.message, error: (x.severity ?? 1) === 1 });
      }
      if (!doc) { if (!problems.length) problems.push({ file: main, line: 1, col: 1, message: 'The book could not be compiled', error: true }); return { ok: false, pages: 0, ms: Date.now() - began, problems, made: 0 }; }
      this.pdf = c.pdf(doc);
      return { ok: true, pages: doc.numOfPages, ms: Date.now() - began, problems, made: Date.now() };
    } catch (e) {
      // A compiler that failed inside is thrown away, so that the next try starts clean.
      this.compiler = null;
      return { ok: false, pages: 0, ms: Date.now() - began, problems: [{ file: main, line: 1, col: 1, message: (e as Error).message || 'The compiler stopped', error: true }], made: 0 };
    }
  }
  /** The PDF of the last compile that worked. */
  get made(): Buffer | null { return this.pdf; }
  /** Write the PDF beside the main file, as `main.pdf` for `main.typ`. */
  async savePdf(): Promise<{ file: string }> {
    if (!this.pdf || !this.main) throw new VaultError(400, 'Compile the book first');
    const file = this.main.replace(/\.typ$/i, '.pdf'), full = this.at(file), part = `${full}.${process.pid}.part`;
    await fs.writeFile(part, this.pdf); await fs.rename(part, full);
    return { file };
  }
  /** Record everything that changed in the folder of the book as one commit. */
  async commit(message: unknown): Promise<BookState> {
    const g = this.dir ? await gitOf(this.dir) : null, msg = String(message ?? '').trim();
    if (!g) throw new VaultError(400, 'The folder of the book is not a Git repository');
    if (!msg) throw new VaultError(400, 'Say in a few words what changed');
    const rel = path.relative(g.root, this.dir) || '.';
    const add = await git(g.root, ['add', '--', rel]);
    if (!add.ok) throw new VaultError(400, `Git could not take the files: ${add.err.split('\n')[0]}`);
    if ((await git(g.root, ['diff', '--cached', '--quiet', '--', rel])).ok) throw new VaultError(400, 'Nothing has changed in the book since the last commit');
    const c = await git(g.root, ['commit', '-m', msg, '--', rel]);
    if (!c.ok) throw new VaultError(400, `Git did not commit: ${(c.err || c.out).split('\n').find(l => l.trim()) ?? 'unknown reason'}`);
    return this.state();
  }
  async push(): Promise<BookState> {
    const g = this.dir ? await gitOf(this.dir) : null;
    if (!g) throw new VaultError(400, 'The folder of the book is not a Git repository');
    const p = await git(g.root, ['push'], 90_000);
    if (!p.ok) throw new VaultError(400, `Git could not push: ${p.err.split('\n').filter(l => l.trim()).slice(-2).join(' ') || 'unknown reason'}. If it asks for a password, push once from a terminal so that it is remembered`);
    return this.state();
  }
}

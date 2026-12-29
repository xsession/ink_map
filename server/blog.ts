/**
 * A blog kept as Markdown files in a folder of its own, usually a Git repository of a site generator.
 * InkMap lists the posts, reads and writes them, keeps their pictures and hands finished work to Git.
 */
import { execFile } from 'node:child_process';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { parseDocument } from 'yaml';
import type { BlogPost, BlogState } from '../src/types.ts';
import { FRONT } from '../src/links.ts';
import { gitOf } from './place.ts';
import { keepEnds } from './book.ts';
import { dataDir } from './sync.ts';
import { VaultError } from './vault.ts';

/** Where site generators keep posts, the most telling first: Astro, Hugo, Jekyll, Eleventy. */
const PLACES = ['src/content/blog', 'src/content/posts', 'src/content/post', 'content/blog', 'content/posts', 'content/post', '_posts', 'src/posts', 'src/blog', 'posts', 'blog'];
/** Where pictures go so that the built site serves them, with the address a post uses for them. */
const PICTURES: [dir: string, url: string][] = [['public/img', '/img'], ['public/images', '/images'], ['public', ''], ['static/img', '/img'], ['static/images', '/images'], ['static', ''], ['assets/img', '/assets/img'], ['assets/images', '/assets/images'], ['img', '/img'], ['images', '/images']];
const POST = /^[\p{L}\p{N}][\p{L}\p{N} ._-]*(?:\/[\p{L}\p{N}][\p{L}\p{N} ._-]*)*\.(?:md|mdx|markdown)$/u, KINDS: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', avif: 'image/avif', svg: 'image/svg+xml' };
const isDir = (p: string) => fs.stat(p).then(s => s.isDirectory(), () => false);

export function git(root: string, args: string[], ms = 20_000): Promise<{ ok: boolean; out: string; err: string }> {
  return new Promise(done => execFile('git', ['-C', root, ...args], { timeout: ms, maxBuffer: 4 << 20, windowsHide: true, env: { ...process.env, GIT_TERMINAL_PROMPT: '0', LC_ALL: 'C' } },
    (e, out, err) => done({ ok: !e, out: String(out), err: String(err).trim() || (e ? e.message : '') })));
}
const asDay = (v: unknown): string => { if (v instanceof Date && !isNaN(+v)) return v.toISOString().slice(0, 10); const m = /^\d{4}-\d{2}-\d{2}/.exec(String(v ?? '')); return m ? m[0] : ''; };
const words = (md: string) => md.replace(FRONT, '').replace(/```[\s\S]*?```/g, ' ').split(/\s+/).filter(w => /[\p{L}\p{N}]/u.test(w)).length;

/** What the list shows of a post. Front matter that cannot be read leaves the post in the list, marked. */
export function describe(file: string, md: string, mtime: number): BlogPost {
  const front = FRONT.exec(md)?.[0].replace(/^---\r?\n/, '').replace(/---[^\S\n]*(?:\r?\n|$)$/, '') ?? '';
  let d: Record<string, unknown> = {}, bad = false;
  try { const doc = parseDocument(front); if (doc.errors.length) bad = true; else d = (doc.toJS() ?? {}) as Record<string, unknown>; } catch { bad = true; }
  if (typeof d !== 'object' || Array.isArray(d)) { d = {}; bad = true; }
  const list = (v: unknown) => (Array.isArray(v) ? v.map(String) : typeof v === 'string' && v.trim() ? v.split(/[,\s]+/).filter(Boolean) : []);
  const fromName = /^(\d{4}-\d{2}-\d{2})-/.exec(path.basename(file))?.[1] ?? '';
  return { file, title: String(d.title ?? '').trim() || path.basename(file).replace(/\.[^.]+$/, '').replace(/^\d{4}-\d{2}-\d{2}-/, '').replace(/[-_]+/g, ' '), description: String(d.description ?? d.summary ?? d.excerpt ?? '').trim(),
    date: asDay(d.pubDate ?? d.date ?? d.published) || fromName, category: String(d.category ?? (Array.isArray(d.categories) ? d.categories[0] ?? '' : d.categories ?? '')).trim(), tags: list(d.tags),
    draft: d.draft === true || d.published === false, featured: d.featured === true, words: words(md), mtime, ...(bad && { bad: true }) };
}

export class Blog {
  private file: string;
  private dir = '';
  constructor(file = path.join(dataDir(), 'blog.json')) { this.file = file; }
  async load() { try { const o = JSON.parse(await fs.readFile(this.file, 'utf8')); if (typeof o.dir === 'string') this.dir = o.dir; } catch { /* none chosen yet */ } }
  async choose(p: unknown): Promise<BlogState> {
    const s = String(p ?? '').trim();
    if (s) { if (!path.isAbsolute(s) || s.includes('\0')) throw new VaultError(400, 'Give the whole path of the folder'); if (!(await isDir(s))) throw new VaultError(404, 'There is no such folder'); }
    this.dir = s ? path.resolve(s) : '';
    await fs.mkdir(path.dirname(this.file), { recursive: true }); await fs.writeFile(this.file, JSON.stringify({ dir: this.dir }), { mode: 0o600 });
    return this.state();
  }
  /** The folder with the posts: the one chosen, or the place inside it where its site generator looks. */
  private async posts(): Promise<string> {
    if (!this.dir) throw new VaultError(409, 'Choose the folder of your blog first');
    if (!(await isDir(this.dir))) throw new VaultError(404, `The blog folder ${this.dir} is not there`);
    for (const p of PLACES) if (await isDir(path.join(this.dir, p))) return path.join(this.dir, p);
    return this.dir;
  }
  private async at(file: unknown): Promise<string> {
    const f = String(file ?? '').replace(/\\/g, '/');
    if (!POST.test(f) || f.split('/').some(s => s === '..' || s.endsWith('.') || s.endsWith(' '))) throw new VaultError(400, 'A post needs a plain name that ends in .md');
    const dir = await this.posts(), full = path.resolve(dir, f);
    if (!full.startsWith(dir + path.sep)) throw new VaultError(400, 'This is outside the blog');
    return full;
  }
  private async walk(dir: string, rel = '', out: string[] = [], depth = 0): Promise<string[]> {
    for (const d of await fs.readdir(path.join(dir, rel), { withFileTypes: true }).catch(() => [])) {
      if (d.name.startsWith('.') || d.name === 'node_modules') continue;
      const r = rel ? `${rel}/${d.name}` : d.name;
      if (d.isDirectory()) { if (depth < 3) await this.walk(dir, r, out, depth + 1); } else if (POST.test(r) && out.length < 2000) out.push(r);
    }
    return out;
  }
  async state(): Promise<BlogState> {
    if (!this.dir) return { dir: '', posts: [], at: '', git: null, pictures: '' };
    const dir = await this.posts(), posts: BlogPost[] = [];
    for (const f of await this.walk(dir)) {
      // README files and the like are no posts, unless they have front matter.
      const full = path.join(dir, f), md = await fs.readFile(full, 'utf8').catch(() => null), s = md === null ? null : await fs.stat(full).catch(() => null);
      if (md === null || !s || (!FRONT.test(md) && dir === this.dir)) continue;
      posts.push(describe(f, md, s.mtimeMs));
    }
    posts.sort((a, b) => (b.date || '9999').localeCompare(a.date || '9999') || a.title.localeCompare(b.title));
    return { dir: this.dir, at: path.relative(this.dir, dir).replace(/\\/g, '/'), posts, git: await gitState(this.dir, dir), pictures: (await this.pictures())?.[1] ?? '' };
  }
  async read(file: unknown): Promise<{ md: string; mtime: number }> {
    const full = await this.at(file), md = await fs.readFile(full, 'utf8').catch(() => null);
    if (md === null) throw new VaultError(404, 'This post is no longer there');
    return { md, mtime: (await fs.stat(full)).mtimeMs };
  }
  /** Write a post. `mtime` is what the writer last saw: if the file changed since, nothing is overwritten. `fresh` refuses to replace a post. */
  async write(file: unknown, md: unknown, mtime: unknown, fresh = false): Promise<{ mtime: number }> {
    if (typeof md !== 'string') throw new VaultError(400, 'Invalid post');
    const full = await this.at(file), now = await fs.stat(full).catch(() => null);
    if (fresh && now) throw new VaultError(409, 'A post with this file name is there already');
    if (!fresh && now && typeof mtime === 'number' && Math.abs(now.mtimeMs - mtime) > 2) throw new VaultError(409, 'This post was changed by another program since it was opened. Copy your text, then open the post again');
    await fs.mkdir(path.dirname(full), { recursive: true });
    const part = `${full}.${process.pid}.part`, old = now ? await fs.readFile(full, 'utf8').catch(() => null) : null;
    // The file keeps who may read and run it, and its line ends.
    await fs.writeFile(part, keepEnds(old, md), { mode: now ? now.mode & 0o777 : 0o644 }); if (now) await fs.chmod(part, now.mode & 0o777).catch(() => {}); await fs.rename(part, full);
    return { mtime: (await fs.stat(full)).mtimeMs };
  }
  private async pictures(): Promise<[dir: string, url: string] | null> {
    if (!this.dir) return null;
    for (const [d, url] of PICTURES) if (await isDir(path.join(this.dir, d))) return [path.join(this.dir, d), url];
    return null;
  }
  /** Keep a picture where the site serves it; the address to write into the post is handed back. */
  async addPicture(name: unknown, data: Buffer): Promise<{ src: string }> {
    const place = await this.pictures() ?? [path.join(await this.posts(), 'images'), './images'], ext = /\.([a-z0-9]+)$/i.exec(String(name ?? ''))?.[1].toLowerCase() ?? '';
    if (!KINDS[ext]) throw new VaultError(400, 'A picture has to be a PNG, JPEG, WebP, GIF, AVIF or SVG file');
    if (!data.length || data.length > 20 << 20) throw new VaultError(413, 'The picture is empty or larger than 20 MB');
    const stem = String(name).replace(/\.[^.]+$/, '').normalize('NFD').replace(/[^\x20-\x7e]/g, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '').toLowerCase().slice(0, 60) || 'picture';
    const dir = path.join(place[0], 'blog'); await fs.mkdir(dir, { recursive: true });
    let file = `${stem}.${ext}`;
    for (let n = 2; await fs.stat(path.join(dir, file)).then(() => true, () => false); n++) file = `${stem}-${n}.${ext}`;
    await fs.writeFile(path.join(dir, file), data, { flag: 'wx' });
    return { src: `${place[1]}/blog/${file}` };
  }
  /** A picture of the blog for the preview, by the address a post uses. */
  async picture(src: unknown): Promise<{ type: string; data: string } | null> {
    const s = String(src ?? '').split(/[?#]/)[0], ext = /\.([a-z0-9]+)$/i.exec(s)?.[1].toLowerCase() ?? '';
    if (!this.dir || !KINDS[ext] || s.includes('\0') || /^[a-z]+:/i.test(s)) return null;
    const posts = await this.posts(), tries = s.startsWith('/') ? [...PICTURES.filter(([, url]) => !url).map(([d]) => path.join(this.dir, d, s)), path.join(this.dir, s)] : [path.resolve(posts, s)];
    for (const full of tries) {
      if (!path.resolve(full).startsWith(this.dir + path.sep)) continue;
      const data = await fs.readFile(full).catch(() => null);
      if (data && data.length <= 20 << 20) return { type: KINDS[ext], data: data.toString('base64') };
    }
    return null;
  }
  /** Record what changed in the blog as one commit. Only the posts and their pictures are taken, never other work in the repository. */
  async commit(message: unknown): Promise<BlogState> {
    const dir = await this.posts(), g = await gitOf(this.dir), msg = String(message ?? '').trim();
    if (!g) throw new VaultError(400, 'The blog folder is not a Git repository');
    if (!msg) throw new VaultError(400, 'Say in a few words what changed');
    const pics = await this.pictures(), paths = [path.relative(g.root, dir) || '.', ...(pics ? [path.relative(g.root, path.join(pics[0], 'blog'))] : [])];
    const there = []; for (const p of paths) if (await fs.stat(path.join(g.root, p)).then(() => true, () => false)) there.push(p);
    const add = await git(g.root, ['add', '--', ...there]);
    if (!add.ok) throw new VaultError(400, `Git could not take the files: ${add.err.split('\n')[0]}`);
    const staged = await git(g.root, ['diff', '--cached', '--quiet', '--', ...there]);
    if (staged.ok) throw new VaultError(400, 'Nothing has changed in the posts since the last commit');
    const c = await git(g.root, ['commit', '-m', msg, '--', ...there]);
    if (!c.ok) throw new VaultError(400, `Git did not commit: ${(c.err || c.out).split('\n').find(l => l.trim()) ?? 'unknown reason'}`);
    return this.state();
  }
  /** Send the commits to where the repository comes from; a site that builds on push is published by this. */
  async push(): Promise<BlogState> {
    const g = await gitOf(this.dir);
    if (!g) throw new VaultError(400, 'The blog folder is not a Git repository');
    const p = await git(g.root, ['push'], 90_000);
    if (!p.ok) throw new VaultError(400, `Git could not push: ${p.err.split('\n').filter(l => l.trim()).slice(-2).join(' ') || 'unknown reason'}. If it asks for a password, push once from a terminal so that it is remembered`);
    return this.state();
  }
}
/** How a folder stands in its Git repository. `posts` are the changed files inside `dir`, named from there. */
export async function gitState(top: string, dir: string): Promise<BlogState['git']> {
    const g = await gitOf(top);
    if (!g) return null;
    const st = await git(g.root, ['status', '--porcelain', '--untracked-files=all', '--', '.']);
    if (!st.ok) return { root: g.root, branch: g.branch, changed: [], posts: [], ahead: 0, remote: false, error: st.err.split('\n')[0] };
    const rel = path.relative(g.root, dir).replace(/\\/g, '/'), under = rel ? rel + '/' : '';
    const changed = st.out.split('\n').filter(Boolean).map(l => l.slice(3).replace(/^"|"$/g, '').split(' -> ').pop()!);
    const ahead = await git(g.root, ['rev-list', '--count', '@{upstream}..HEAD']), remote = await git(g.root, ['remote']);
    return { root: g.root, branch: g.branch, changed, posts: changed.filter(c => c.startsWith(under)).map(c => c.slice(under.length)), ahead: ahead.ok ? Number(ahead.out.trim()) || 0 : 0, remote: remote.ok && !!remote.out.trim() };
}

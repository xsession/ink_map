import { createHash, randomBytes } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { baseName, boardLinks, boardText, parseLinks, parseTags, resolveLink, rewriteBoard, rewriteLinks } from '../src/links.ts';
import { emptyBoard, type Board, type Hit, type Index, type MapLayout, type NoteData, type NoteInfo, type Rev } from '../src/types.ts';

export class VaultError extends Error {
  status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}

const hash = (s: string | null) => (s === null ? '' : createHash('sha256').update(s).digest('hex').slice(0, 20));
const INK = '.ink.json';
interface Entry { stamp: string; info: NoteInfo; text: string }

export class Vault {
  root: string;
  private cache = new Map<string, Entry>();
  private queue: Promise<unknown> = Promise.resolve();
  constructor(root: string) { this.root = path.resolve(root); }

  /** Run changes one at a time so checks and writes cannot interleave. */
  private lock<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.queue.then(fn, fn);
    this.queue = run.catch(() => {});
    return run;
  }

  /** Absolute path for a vault-relative one; refuses anything outside the vault. */
  async resolve(rel: string): Promise<string> {
    if (typeof rel !== 'string' || !rel || /[\\\0]/.test(rel)) throw new VaultError(400, 'Invalid path');
    if (rel.split('/').some(s => !s.trim() || s.startsWith('.'))) throw new VaultError(400, 'Invalid path');
    const abs = path.join(this.root, rel);
    const root = await fs.realpath(this.root);
    for (let at = abs; ; at = path.dirname(at)) {
      const real = await fs.realpath(at).catch(() => null);
      if (real === null && at !== this.root) continue;
      if (real !== root && !real?.startsWith(root + path.sep)) throw new VaultError(400, 'Path leaves the vault');
      return abs;
    }
  }

  private checkName(id: string) {
    if (typeof id !== 'string' || id.length > 400) throw new VaultError(400, 'Invalid name');
    if (/[\\:*?"<>|#^[\]\x00-\x1f]/.test(id)) throw new VaultError(400, 'Names cannot contain \\ : * ? " < > | # ^ [ ]');
    if (id.split('/').some(s => s.length > 120 || s !== s.trim() || s.endsWith('.'))) throw new VaultError(400, 'Invalid name');
    if (/^assets(\/|$)/i.test(id)) throw new VaultError(400, '"assets" is reserved for attachments');
  }

  private async readText(abs: string): Promise<string | null> {
    return fs.readFile(abs, 'utf8').catch(e => { if (e.code === 'ENOENT') return null; throw e; });
  }
  private async writeAtomic(abs: string, data: string | Buffer) {
    await fs.mkdir(path.dirname(abs), { recursive: true });
    const tmp = path.join(path.dirname(abs), `.${randomBytes(6).toString('hex')}.tmp`);
    try { await fs.writeFile(tmp, data); await fs.rename(tmp, abs); }
    catch (e) { await fs.rm(tmp, { force: true }); throw e; }
  }
  private parseBoard(raw: string | null, id: string): Board {
    if (raw === null) return emptyBoard();
    try {
      const b = JSON.parse(raw);
      if (Array.isArray(b.items)) return { ...emptyBoard(), ...b };
    } catch { /* reported below */ }
    // Never fall back to an empty board here: the next save would erase the drawing.
    throw new VaultError(422, `The canvas file "${id}${INK}" is damaged`);
  }

  private async raw(id: string) {
    const [md, ink] = await Promise.all([
      this.readText(await this.resolve(id + '.md')), this.readText(await this.resolve(id + INK))]);
    return { md, ink };
  }
  async read(id: string): Promise<NoteData> {
    const { md, ink } = await this.raw(id);
    if (md === null && ink === null) throw new VaultError(404, 'Note not found');
    return { path: id, md: md ?? '', board: this.parseBoard(ink, id), rev: { md: hash(md), ink: hash(ink) } };
  }
  private async exists(id: string) { const r = await this.raw(id); return r.md !== null || r.ink !== null; }

  private async write(id: string, md?: string, board?: Board): Promise<Partial<Rev>> {
    const rev: Partial<Rev> = {};
    if (md !== undefined) { await this.writeAtomic(await this.resolve(id + '.md'), md); rev.md = hash(md); }
    if (board) {
      const s = JSON.stringify(board);
      await this.writeAtomic(await this.resolve(id + INK), s);
      rev.ink = hash(s);
    }
    return rev;
  }
  private async freeName(id: string) {
    let out = id;
    for (let n = 2; await this.exists(out); n++) out = `${id} ${n}`;
    return out;
  }

  /** `unique` picks a free name instead of failing when the note exists. */
  create(id: string, md = '', board?: Board, unique = false): Promise<NoteData> {
    this.checkName(id);
    return this.lock(async () => {
      if (unique) id = await this.freeName(id);
      else if (await this.exists(id)) throw new VaultError(409, 'A note with that name already exists');
      await this.write(id, md, board);
      return this.read(id);
    });
  }

  /** Save. If the files changed on disk since `rev`, both versions are kept. */
  save(id: string, rev: Rev, md?: string, board?: Board): Promise<{ rev: Rev; conflict?: string }> {
    return this.lock(async () => {
      const disk = await this.raw(id);
      const now = { md: hash(disk.md), ink: hash(disk.ink) };
      if ((md !== undefined && now.md !== rev.md) || (board && now.ink !== rev.ink)) {
        const copy = await this.freeName(`${id} (conflict ${new Date().toISOString().slice(0, 10)})`);
        await this.write(copy, md ?? disk.md ?? '', board ?? (disk.ink ? this.parseBoard(disk.ink, id) : undefined));
        return { rev: now, conflict: copy };
      }
      return { rev: { ...now, ...(await this.write(id, md, board)) } };
    });
  }

  rename(from: string, to: string): Promise<{ path: string; updated: number }> {
    this.checkName(to);
    return this.lock(async () => {
      if (!(await this.exists(from))) throw new VaultError(404, 'Note not found');
      if (from === to) return { path: to, updated: 0 };
      if (from.toLowerCase() !== to.toLowerCase() && (await this.exists(to))) throw new VaultError(409, 'A note with that name already exists');
      const before = await this.scan();
      const ids = [...before.keys()];
      for (const ext of ['.md', INK]) {
        const dst = await this.resolve(to + ext);
        await fs.mkdir(path.dirname(dst), { recursive: true });
        await fs.rename(await this.resolve(from + ext), dst).catch(e => { if (e.code !== 'ENOENT') throw e; });
      }
      const after = ids.map(i => (i === from ? to : i));
      const short = baseName(to);
      const target = after.filter(i => baseName(i).toLowerCase() === short.toLowerCase()).length === 1 ? short : to;
      let updated = 0;
      for (const [id, e] of before) {
        const hits = (t: string) => resolveLink(t, ids, id) === from;
        if (!e.info.links.some(hits)) continue;
        const at = id === from ? to : id;
        const map = (t: string) => (hits(t) ? target : null);
        const { md, ink } = await this.raw(at);
        const nextMd = md === null ? undefined : rewriteLinks(md, map);
        await this.write(at, nextMd === md ? undefined : nextMd, ink === null ? undefined : rewriteBoard(this.parseBoard(ink, at), map));
        updated++;
      }
      const layout = await this.layout();
      if (layout[from]) { layout[to] = layout[from]; delete layout[from]; await this.writeLayout(layout); }
      return { path: to, updated };
    });
  }

  /** Move to .trash inside the vault; nothing is deleted for good. */
  trash(id: string): Promise<void> {
    return this.lock(async () => {
      if (!(await this.exists(id))) throw new VaultError(404, 'Note not found');
      const dir = path.join(this.root, '.trash', String(Date.now()), path.dirname(id));
      await fs.mkdir(dir, { recursive: true });
      for (const ext of ['.md', INK])
        await fs.rename(await this.resolve(id + ext), path.join(dir, path.basename(id) + ext)).catch(e => { if (e.code !== 'ENOENT') throw e; });
    });
  }

  private async scan(): Promise<Map<string, Entry>> {
    const stamps = new Map<string, { stamp: string; mtime: number }>();
    const walk = async (rel: string): Promise<void> => {
      for (const d of await fs.readdir(path.join(this.root, rel), { withFileTypes: true })) {
        if (d.name.startsWith('.') || (!rel && /^(assets|node_modules)$/i.test(d.name))) continue;
        const at = rel ? `${rel}/${d.name}` : d.name;
        if (d.isDirectory()) { await walk(at); continue; }
        const ext = d.name.endsWith('.md') ? '.md' : d.name.endsWith(INK) ? INK : null;
        if (!d.isFile() || !ext) continue;
        const st = await fs.stat(path.join(this.root, at));
        const id = at.slice(0, -ext.length), old = stamps.get(id);
        stamps.set(id, { stamp: `${old?.stamp ?? ''}|${ext}${st.mtimeMs}:${st.size}`, mtime: Math.max(old?.mtime ?? 0, st.mtimeMs) });
      }
    };
    await walk('');
    const next = new Map<string, Entry>();
    for (const [id, { stamp, mtime }] of stamps) {
      const hit = this.cache.get(id);
      if (hit?.stamp === stamp) { next.set(id, hit); continue; }
      const { md, ink } = await this.raw(id);
      let board = emptyBoard();
      try { board = this.parseBoard(ink, id); } catch { /* still list the note; opening it reports the damage */ }
      const body = md ?? '', typed = boardText(board), text = `${body}\n${typed}`;
      const boxes = body.match(/^\s*[-*+] \[[ xX]\]/gm) ?? [];
      next.set(id, { stamp, text, info: {
        path: id, mtime, tags: parseTags(text), links: [...new Set([...parseLinks(body), ...boardLinks(board)])],
        strokes: board.items.filter(i => i.t === 'stroke').length, items: board.items.length,
        excerpt: (body.trim() || typed).replace(/^---\n[\s\S]*?\n---\n/, '').slice(0, 280),
        tasks: boxes.length, done: boxes.filter(b => /x\]$/i.test(b)).length } });
    }
    return (this.cache = next);
  }
  async index(): Promise<Index> {
    return { vault: this.root, notes: [...(await this.scan()).values()].map(e => e.info).sort((a, b) => a.path.localeCompare(b.path)) };
  }
  async search(q: string): Promise<Hit[]> {
    const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
    if (!terms.length) return [];
    const out: (Hit & { score: number })[] = [];
    for (const [id, e] of await this.scan()) {
      const title = id.toLowerCase(), text = e.text.toLowerCase();
      if (!terms.every(t => title.includes(t) || text.includes(t))) continue;
      const at = Math.max(0, Math.min(...terms.map(t => { const i = text.indexOf(t); return i < 0 ? Infinity : i; }).concat(text.length)) - 30);
      out.push({ path: id, snippet: e.text.slice(at, at + 140).replace(/\s+/g, ' ').trim(), score: terms.filter(t => title.includes(t)).length * 1e14 + e.info.mtime });
    }
    return out.sort((a, b) => b.score - a.score).slice(0, 60).map(({ path, snippet }) => ({ path, snippet }));
  }

  async addAsset(type: string, data: Buffer): Promise<string> {
    const ext = ({ 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif', 'image/avif': 'avif' } as Record<string, string>)[type];
    if (!ext) throw new VaultError(415, 'Only PNG, JPEG, WebP, GIF and AVIF images are supported');
    const rel = `assets/${createHash('sha256').update(data).digest('hex').slice(0, 16)}.${ext}`;
    await this.writeAtomic(await this.resolve(rel), data);
    return rel;
  }

  private get layoutFile() { return path.join(this.root, '.inkmap', 'map.json'); }
  async layout(): Promise<MapLayout> {
    try { return JSON.parse((await this.readText(this.layoutFile)) ?? '{}'); } catch { return {}; }
  }
  private writeLayout(l: MapLayout) { return this.writeAtomic(this.layoutFile, JSON.stringify(l)); }
  saveLayout(l: MapLayout) { return this.lock(() => this.writeLayout(l)); }
}

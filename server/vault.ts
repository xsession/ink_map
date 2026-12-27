import { createHash, randomBytes } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { baseName, boardLinks, boardText, parseLinks, parseTags, pageText, parseTasks, replacer, resolveLink, rewriteBoard, rewriteLinks, underTag } from '../src/links.ts';
import { FOLDER, templateUses } from '../src/templates.ts';
import { emptyBoard, type Board, type Change, type Clash, type Hit, type Index, type MapLayout, type NoteData, type NoteInfo, type Replace, type Rev, type Settle, type Task, type Trashed, type Version } from '../src/types.ts';
import { mergeBoard } from './merge.ts';
import { makeRecovery, openRecovery, parseCopy, PlainStore, SecretStore, unwrapKey, VaultError, wrapKey, type Copy, type KeyFile, type Store } from './store.ts';
export { VaultError };

const hash = (s: string | null) => (s === null ? '' : createHash('sha256').update(s).digest('hex').slice(0, 20));
const INK = '.ink.json', KEYS = '.inkmap/vault.json', LAYOUT = '.inkmap/map.json', HISTORY = '.inkmap/history', PLUGINS = '.inkmap/plugins';
const SNAP_EVERY = 10 * 60_000, SNAP_KEEP = 60;
const EMPTY_KEY = Buffer.alloc(0);
interface Cached { stamp: string; info: NoteInfo; text: string; ink: string; tasks: Task[] }

/** Lower-case and strip accents without changing the length, so positions still match. */
export const fold = (s: string) => Array.from(s.normalize('NFC'), c => { const f = c.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase(); return f.length === c.length ? f : c; }).join('');

/** True if `word` is within `max` typing errors of `term`, or starts that way. */
function close(term: string, word: string, max: number): boolean {
  if (word.length < term.length - max) return false;
  let row = Array.from({ length: word.length + 1 }, (_, i) => i);
  for (let i = 1; i <= term.length; i++) {
    const next = [i];
    for (let j = 1; j <= word.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (term[i - 1] === word[j - 1] ? 0 : 1));
    if (Math.min(...next) > max) return false;
    row = next;
  }
  return Math.min(...row.slice(Math.max(0, term.length - max))) <= max;
}

export class Vault {
  root: string;
  private plain: PlainStore;
  private open: Store | null = null;
  private vaultKey: Buffer = EMPTY_KEY;
  private cache = new Map<string, Cached>();
  private snapped = new Map<string, number>();
  private queue: Promise<unknown> = Promise.resolve();
  constructor(root: string) { this.root = path.resolve(root); this.plain = new PlainStore(this.root); }

  /** Run changes one at a time so checks and writes cannot interleave. */
  lock<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.queue.then(fn, fn);
    this.queue = run.catch(() => {});
    return run;
  }

  // ---- encryption ------------------------------------------------------------
  async keyFile(): Promise<KeyFile | null> {
    const raw = await this.plain.read(KEYS);
    if (!raw) return null;
    try { const k = JSON.parse(raw.toString()); if (k.v === 1 && k.wrapped) return k; } catch { /* reported below */ }
    // Treating a damaged key file as "not encrypted" would start writing plain text.
    throw new VaultError(422, 'The vault’s key file (.inkmap/vault.json) is damaged');
  }
  async state(): Promise<'plain' | 'locked' | 'open'> {
    if (!(await this.keyFile())) { if (!this.open || this.vaultKey.length) { this.vaultKey = EMPTY_KEY; this.cache.clear(); this.open = this.plain; } return 'plain'; }
    if (this.open === this.plain) { this.open = null; this.cache.clear(); }
    return this.open ? 'open' : 'locked';
  }
  private async store(): Promise<Store> {
    if (!this.open && (await this.state()) === 'locked') throw new VaultError(423, 'The vault is locked');
    return this.open!;
  }
  get secret(): SecretStore | null { return this.open instanceof SecretStore ? this.open : null; }
  forget() { if (this.vaultKey.length) { this.vaultKey.fill(0); this.vaultKey = EMPTY_KEY; this.open = null; this.cache.clear(); this.snapped.clear(); } }

  async unlock(password: string) {
    const f = await this.keyFile();
    if (!f) throw new VaultError(400, 'The vault is not encrypted');
    const key = await unwrapKey(f, password);
    return this.lock(async () => {
      this.vaultKey = key; this.open = new SecretStore(this.root, key); this.cache.clear();
      if (f.migrating) await this.finishEncrypting(f);
    });
  }
  /** Files InkMap owns in a plain vault. Anything else in the folder is left alone. */
  private async owned(from: Store): Promise<string[]> {
    const all = [...(await from.list()), ...(await from.list('.trash')), ...(await from.list(HISTORY)), ...(await from.list(PLUGINS))].map(e => e.rel).filter(r => r.endsWith('.md') || r.endsWith(INK) || /^assets\//.test(r) || r.startsWith(HISTORY) || r.startsWith(PLUGINS));
    return (await from.read(LAYOUT)) ? [...all, LAYOUT] : all;
  }
  private async finishEncrypting(f: KeyFile) {
    // Remove a plain file only after its encrypted copy reads back identical.
    for (const rel of await this.owned(this.plain)) {
      const [a, b] = [await this.plain.read(rel), await this.open!.read(rel)];
      if (a && b && a.equals(b)) await this.plain.remove(rel);
    }
    await this.prune(this.root);
    await this.plain.write(KEYS, Buffer.from(JSON.stringify({ ...f, migrating: undefined })));
  }
  private async prune(dir: string): Promise<boolean> {
    let empty = true;
    for (const d of await fs.readdir(dir, { withFileTypes: true })) {
      const at = path.join(dir, d.name);
      if (d.isDirectory() && (!d.name.startsWith('.') || ['.trash', '.inkmap'].includes(d.name) || dir.includes('.inkmap')) && (await this.prune(at))) await fs.rmdir(at);
      else empty = false;
    }
    return empty;
  }
  async encrypt(password: string) {
    if ((await this.state()) !== 'plain') throw new VaultError(400, 'The vault is already encrypted');
    // Copies are not notes yet, so they would stay behind unencrypted.
    if ((await this.copies()).length) throw new VaultError(409, 'Settle the conflicting copies first. They are listed in the sidebar.');
    const key = randomBytes(32), f = await wrapKey(key, password);
    return this.lock(async () => {
      const secret = new SecretStore(this.root, key);
      if ((await this.plain.list('data')).some(e => SecretStore.idOf(e.rel))) {
        // Left over from an attempt that never finished; the plain files are still the truth.
        for (const e of await this.plain.list('data')) if (SecretStore.idOf(e.rel)) await this.plain.remove(e.rel);
      }
      for (const rel of await this.owned(this.plain)) await secret.write(rel, (await this.plain.read(rel))!);
      await this.plain.write(KEYS, Buffer.from(JSON.stringify({ ...f, migrating: true })));
      this.vaultKey = key; this.open = secret; this.cache.clear();
      await this.finishEncrypting(f);
    });
  }
  async changePassword(old: string, next: string) {
    const f = await this.keyFile();
    if (!f) throw new VaultError(400, 'The vault is not encrypted');
    const key = await unwrapKey(f, old), wrapped = await wrapKey(key, next, f.id);
    await this.lock(() => this.plain.write(KEYS, Buffer.from(JSON.stringify({ ...f, ...wrapped }))));
  }
  /** Make a recovery key; an earlier one stops working. It is shown once and not stored. */
  async newRecovery(password: string): Promise<string> {
    const f = await this.keyFile();
    if (!f) throw new VaultError(400, 'The vault is not encrypted');
    const { code, recovery } = await makeRecovery(await unwrapKey(f, password), f.id);
    await this.lock(() => this.plain.write(KEYS, Buffer.from(JSON.stringify({ ...f, recovery }))));
    return code;
  }
  /** Set a new password with the recovery key. */
  async recover(code: string, next: string) {
    const f = await this.keyFile();
    if (!f) throw new VaultError(400, 'The vault is not encrypted');
    const wrapped = await wrapKey(await openRecovery(f, code), next, f.id);
    await this.lock(() => this.plain.write(KEYS, Buffer.from(JSON.stringify({ ...f, ...wrapped }))));
  }
  async decrypt(password: string) {
    const f = await this.keyFile();
    if (!f) throw new VaultError(400, 'The vault is not encrypted');
    const key = await unwrapKey(f, password);
    return this.lock(async () => {
      const secret = new SecretStore(this.root, key), all = await this.owned(secret);
      for (const rel of all) {
        const was = await this.plain.read(rel), data = (await secret.read(rel))!;
        if (was && !was.equals(data)) throw new VaultError(409, `An unencrypted “${rel}” is already in the vault folder. Move it away first.`);
      }
      for (const rel of all) await this.plain.write(rel, (await secret.read(rel))!);
      for (const rel of all) if (!(await this.plain.read(rel))?.equals((await secret.read(rel))!)) throw new VaultError(500, 'A file could not be checked, so the vault stays encrypted');
      await this.plain.remove(KEYS);
      for (const e of await this.plain.list('data')) if (SecretStore.idOf(e.rel)) await this.plain.remove(e.rel);
      await this.prune(this.root);
      this.vaultKey = EMPTY_KEY; this.open = this.plain; this.cache.clear();
    });
  }

  // ---- notes -------------------------------------------------------------------
  /** Refuse names that reach into InkMap's own folders. */
  private checkPath(rel: string) {
    if (typeof rel !== 'string' || !rel || /[\\\0]/.test(rel) || rel.split('/').some(s => !s.trim() || s.startsWith('.'))) throw new VaultError(400, 'Invalid path');
  }
  private checkName(id: string) {
    if (typeof id !== 'string' || id.length > 400) throw new VaultError(400, 'Invalid name');
    if (/[\\:*?"<>|#^[\]\x00-\x1f]/.test(id)) throw new VaultError(400, 'Names cannot contain \\ : * ? " < > | # ^ [ ]');
    if (id.split('/').some(s => s.length > 120 || s !== s.trim() || s.endsWith('.'))) throw new VaultError(400, 'Invalid name');
    if (/^(assets|data)(\/|$)/i.test(id)) throw new VaultError(400, 'The names "assets" and "data" are reserved');
    this.checkPath(id);
  }
  private async text(rel: string) { return (await (await this.store()).read(rel))?.toString('utf8') ?? null; }

  private parseBoard(raw: string | null, id: string): Board {
    if (raw === null) return emptyBoard();
    try {
      const b = JSON.parse(raw);
      if (Array.isArray(b.items)) return { ...emptyBoard(), ...b };
    } catch { /* reported below */ }
    if (/^(<{7}|>{7}) /m.test(raw)) throw new VaultError(422, `The canvas file "${id}${INK}" has an unresolved Git conflict. Choose one side in Git.`);
    // Never fall back to an empty board here: the next save would erase the drawing.
    throw new VaultError(422, `The canvas file "${id}${INK}" is damaged`);
  }

  private async raw(id: string) {
    this.checkPath(id);
    const [md, ink] = await Promise.all([this.text(id + '.md'), this.text(id + INK)]);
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
    if (md !== undefined) { await (await this.store()).write(id + '.md', Buffer.from(md)); rev.md = hash(md); }
    if (board) {
      const s = JSON.stringify(board);
      await (await this.store()).write(id + INK, Buffer.from(s));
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
      await this.snapshot(id, disk);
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
      const ids = [...before.keys()], store = await this.store();
      for (const e of await store.list(`${HISTORY}/${from}`)) if (e.rel === `${HISTORY}/${from}/${baseName(e.rel)}`) await store.rename(e.rel, `${HISTORY}/${to}/${baseName(e.rel)}`);
      for (const ext of ['.md', INK]) {
        await store.rename(from + ext, to + ext);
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

  // ---- history and trash ---------------------------------------------------------
  /** Keep the version on disk before it is overwritten, at most every ten minutes. */
  private async snapshot(id: string, disk: { md: string | null; ink: string | null }, force = false) {
    const now = Date.now();
    if ((!disk.md && !disk.ink) || (!force && now - (this.snapped.get(id) ?? 0) < SNAP_EVERY)) return;
    const store = await this.store(), old = await this.versions(id);
    if (!force && old[0] && now - old[0].at < SNAP_EVERY) { this.snapped.set(id, old[0].at); return; }
    await store.write(`${HISTORY}/${id}/${now}.json`, Buffer.from(JSON.stringify(disk)));
    this.snapped.set(id, now);
    for (const v of old.slice(SNAP_KEEP - 1)) await store.remove(`${HISTORY}/${id}/${v.at}.json`);
  }
  async versions(id: string): Promise<Version[]> {
    this.checkPath(id);
    const pre = `${HISTORY}/${id}/`;
    return (await (await this.store()).list(pre.slice(0, -1))).flatMap(e => { const m = /^(\d+)\.json$/.exec(e.rel.slice(pre.length)); return m ? [{ at: Number(m[1]) }] : []; }).sort((a, b) => b.at - a.at);
  }
  async version(id: string, at: number): Promise<{ md: string; board: Board }> {
    this.checkPath(id);
    const raw = await this.text(`${HISTORY}/${id}/${Number(at)}.json`);
    if (!raw) throw new VaultError(404, 'That version is gone');
    const v = JSON.parse(raw);
    return { md: v.md ?? '', board: this.parseBoard(v.ink, id) };
  }
  async revert(id: string, at: number): Promise<NoteData> {
    const v = await this.version(id, at);
    return this.lock(async () => { await this.snapshot(id, await this.raw(id), true); await this.write(id, v.md, v.board); return this.read(id); });
  }

  /** Move to .trash inside the vault; it can be restored from there. */
  trash(id: string): Promise<void> {
    return this.lock(async () => {
      if (!(await this.exists(id))) throw new VaultError(404, 'Note not found');
      const store = await this.store(), at = Date.now();
      for (const ext of ['.md', INK]) await store.rename(id + ext, `.trash/${at}/${id}${ext}`);
    });
  }
  async trashed(): Promise<Trashed[]> {
    const out = new Map<string, Trashed>();
    for (const e of await (await this.store()).list('.trash')) {
      const m = /^\.trash\/(\d+)\/(.+?)(\.md|\.ink\.json)$/.exec(e.rel);
      if (m) out.set(m[1] + m[2], { at: Number(m[1]), path: m[2] });
    }
    return [...out.values()].sort((a, b) => b.at - a.at);
  }
  restore(t: Trashed): Promise<string> {
    this.checkPath(t.path);
    return this.lock(async () => {
      const store = await this.store(), to = await this.freeName(t.path);
      for (const ext of ['.md', INK]) await store.rename(`.trash/${Number(t.at)}/${t.path}${ext}`, to + ext);
      return to;
    });
  }
  /** Delete everything in the trash for good. */
  emptyTrash(): Promise<number> {
    return this.lock(async () => {
      const store = await this.store(), all = await store.list('.trash');
      for (const e of all) await store.remove(e.rel);
      return all.length;
    });
  }

  private async scan(): Promise<Map<string, Cached>> {
    const stamps = new Map<string, { stamp: string; mtime: number }>();
    for (const e of await (await this.store()).list()) {
      const ext = e.rel.endsWith('.md') ? '.md' : e.rel.endsWith(INK) ? INK : null;
      if (!ext || /^assets\//i.test(e.rel) || parseCopy(e.rel)) continue;
      const id = e.rel.slice(0, -ext.length), old = stamps.get(id);
      stamps.set(id, { stamp: `${old?.stamp ?? ''}|${ext}${e.stamp}`, mtime: Math.max(old?.mtime ?? 0, e.mtime) });
    }
    const next = new Map<string, Cached>();
    for (const [id, { stamp, mtime }] of stamps) {
      const hit = this.cache.get(id);
      if (hit?.stamp === stamp) { next.set(id, hit); continue; }
      const { md, ink } = await this.raw(id);
      let board = emptyBoard();
      try { board = this.parseBoard(ink, id); } catch { /* still list the note; opening it reports the damage */ }
      const body = md ?? '', typed = boardText(board), pdfs = [...new Set(board.items.flatMap(i => (i.t === 'pdf' ? [i.src] : [])))];
      const pdfText = (await Promise.all(pdfs.map(p => this.text(p + '.txt')))).join('\n');
      const written = (board.ocr ?? []).map(l => l.text).join('\n'), tasks = parseTasks(body, id);
      next.set(id, { stamp, tasks, text: `${body}\n${typed}\n${pdfText}`, ink: written, info: {
        path: id, mtime, tags: parseTags(`${body}\n${typed}`), links: [...new Set([...parseLinks(body), ...boardLinks(board)])],
        strokes: board.items.filter(i => i.t === 'stroke').length, items: board.items.length,
        excerpt: (pageText(body).trim() || typed || written).slice(0, 280), ...(id.startsWith(FOLDER) && { uses: templateUses(body) }),
        tasks: tasks.length, done: tasks.filter(t => t.done).length } });
    }
    return (this.cache = next);
  }
  async index(): Promise<Index> {
    return { vault: this.root, encrypted: !!this.secret, clashes: (await this.copies()).length, notes: [...(await this.scan()).values()].map(e => e.info).sort((a, b) => a.path.localeCompare(b.path)) };
  }
  async tasks(): Promise<Task[]> { return [...(await this.scan()).values()].flatMap(e => e.tasks); }

  /** Ignores accents. Recognised handwriting also matches with small errors. */
  async search(q: string): Promise<Hit[]> {
    const words = fold(q).split(/\s+/).filter(Boolean), tags = words.filter(w => /^#./.test(w)).map(w => w.slice(1)), terms = words.filter(w => !/^#./.test(w));
    if (!words.length) return [];
    const out: (Hit & { score: number })[] = [];
    for (const [id, e] of await this.scan()) {
      if (!tags.every(t => e.info.tags.some(x => underTag(fold(x), t)))) continue;
      const title = fold(id), text = fold(e.text), ink = fold(e.ink), words = ink.split(/[^\p{L}\p{N}]+/u);
      const inInk = (t: string) => ink.includes(t) || (t.length > 3 && words.some(w => close(t, w, t.length > 7 ? 2 : 1)));
      if (!terms.every(t => title.includes(t) || text.includes(t) || inInk(t))) continue;
      const typed = !terms.length || terms.some(t => text.includes(t)), src = typed || !e.ink ? e.text : e.ink, low = typed || !e.ink ? text : ink;
      const at = Math.max(0, Math.min(...terms.map(t => { const i = low.indexOf(t); return i < 0 ? Infinity : i; }).concat(typed ? low.length : 0)) - 30);
      out.push({ path: id, snippet: src.normalize('NFC').slice(at, at + 140).replace(at ? /^\S*\s/ : /^/, '').replace(/\s+/g, ' ').trim(), score: terms.filter(t => title.includes(t)).length * 1e14 + (typed ? 1e13 : 0) + e.info.mtime });
    }
    return out.sort((a, b) => b.score - a.score).slice(0, 60).map(({ path, snippet }) => ({ path, snippet }));
  }

  /** Find and replace in many notes. Without `paths` it only reports what would change. */
  replace(o: Replace, paths?: string[]): Promise<Change[]> {
    let swap: ReturnType<typeof replacer>;
    try { swap = replacer(o); } catch (e) { throw new VaultError(400, (e as Error).message); }
    return this.lock(async () => {
      const out: Change[] = [], only = paths && new Set(paths);
      for (const id of [...(await this.scan()).keys()].sort((a, b) => a.localeCompare(b))) {
        if (only && !only.has(id)) continue;
        const disk = await this.raw(id);
        let board: Board | null = null;
        // A damaged canvas is left alone, page included.
        try { board = disk.ink === null ? null : this.parseBoard(disk.ink, id); } catch { continue; }
        let count = 0, inBoard = 0, sample: Change['sample'] = ['', '', ''];
        const run = (s: string) => {
          const r = swap(s);
          if (r.count && !count) sample = [s.slice(Math.max(0, r.at - 40), r.at), s.slice(r.at, r.at + r.len), s.slice(r.at + r.len, r.at + r.len + 60)].map(x => x.replace(/\s+/g, ' ')) as Change['sample'];
          count += r.count;
          return r.text;
        };
        const md = disk.md === null ? null : run(disk.md), before = count;
        const items = board?.items.map(i => { const n = { ...i }; if (n.t === 'card') n.text = run(n.text); if (n.label) n.label = run(n.label); return n; });
        inBoard = count - before;
        if (!count) continue;
        if (only) { await this.snapshot(id, disk, true); await this.write(id, before ? md! : undefined, inBoard ? { ...board!, items: items! } : undefined); }
        out.push({ path: id, count, sample });
      }
      return out;
    });
  }

  // ---- copies left by Syncthing ----------------------------------------------------
  private async copies(): Promise<Copy[]> { return (await (await this.store()).copies()).filter(c => /(\.md|\.ink\.json)$/.test(c.rel) && !/(^|\/)\.|^assets\//.test(c.rel)); }
  private clash(c: Copy) { const kind = c.rel.endsWith(INK) ? 'ink' as const : 'md' as const; return { file: c.file, at: c.at, kind, path: c.rel.slice(0, kind === 'ink' ? -INK.length : -3) }; }
  async clashes(): Promise<Clash[]> { return Promise.all((await this.copies()).map(async c => { const k = this.clash(c); return { ...k, exists: await this.exists(k.path) }; })); }
  async clashed(file: string): Promise<{ md: string; board: Board }> {
    const c = (await this.copies()).find(c => c.file === file);
    if (!c) throw new VaultError(404, 'That copy is gone');
    const raw = (await (await this.store()).readCopy(c)).toString('utf8'), k = this.clash(c);
    return k.kind === 'md' ? { md: raw, board: emptyBoard() } : { md: '', board: this.parseBoard(raw, k.path) };
  }
  /** Settle one copy. Whatever loses stays in the note's version history. */
  settle(file: string, how: Settle): Promise<{ path: string }> {
    return this.lock(async () => {
      const store = await this.store(), c = (await this.copies()).find(c => c.file === file);
      if (!c) throw new VaultError(404, 'That copy is gone');
      const { path: id, kind, at } = this.clash(c), raw = (await store.readCopy(c)).toString('utf8'), disk = await this.raw(id);
      const theirs = kind === 'ink' && how !== 'discard' ? this.parseBoard(raw, id) : undefined, md = kind === 'md' ? raw : undefined;
      let to = id;
      if (how === 'both') { to = await this.freeName(`${id} (conflict ${at.slice(0, 10)})`); await this.write(to, md ?? '', theirs); }
      else if (how === 'take') { await this.snapshot(id, disk, true); await this.write(id, md, theirs); }
      else if (how === 'combine' && theirs) {
        const mine = this.parseBoard(disk.ink, id);
        await this.snapshot(id, disk, true); await this.write(id, undefined, mergeBoard(emptyBoard(), mine, theirs));
      } else if (how === 'discard') await this.snapshot(id, { ...disk, [kind]: raw }, true);
      else throw new VaultError(400, 'Invalid choice');
      await store.dropCopy(c);
      return { path: to };
    });
  }

  async addAsset(type: string, data: Buffer): Promise<string> {
    const ext = ({ 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif', 'image/avif': 'avif', 'application/pdf': 'pdf' } as Record<string, string>)[type];
    if (!ext) throw new VaultError(415, 'Only PDF, PNG, JPEG, WebP, GIF and AVIF files are supported');
    const rel = `assets/${createHash('sha256').update(data).digest('hex').slice(0, 16)}.${ext}`;
    const store = await this.store();
    await this.lock(async () => { if (!(await store.read(rel))) await store.write(rel, data); });
    return rel;
  }
  /** Text of a PDF, kept beside it so search can find the note. */
  async addPdfText(src: string, text: string) {
    if (!/^assets\/[0-9a-f]{16}\.pdf$/.test(src)) throw new VaultError(400, 'Invalid path');
    await this.lock(async () => (await this.store()).write(src + '.txt', Buffer.from(text)));
  }
  async asset(rel: string): Promise<Buffer | null> { this.checkPath(rel); return (await this.store()).read(rel); }

  /** What a plugin remembers. It can hold note text, so it is encrypted with the vault. */
  async pluginData(id: string): Promise<unknown> { const raw = await this.text(this.pluginFile(id)); try { return raw === null ? null : JSON.parse(raw); } catch { return null; } }
  savePluginData(id: string, data: unknown) {
    const file = this.pluginFile(id), raw = Buffer.from(JSON.stringify(data ?? null));
    if (raw.length > 2 * 1024 * 1024) throw new VaultError(413, 'A plugin can keep at most 2 MB');
    return this.lock(async () => (await this.store()).write(file, raw));
  }
  private pluginFile(id: string) { if (!/^[a-z0-9][a-z0-9-]{0,40}$/.test(id)) throw new VaultError(400, 'Invalid plugin'); return `${PLUGINS}/${id}.json`; }
  async layout(): Promise<MapLayout> { try { return JSON.parse((await this.text(LAYOUT)) ?? '{}'); } catch (e) { if (e instanceof VaultError) throw e; return {}; } }
  private async writeLayout(l: MapLayout) { await (await this.store()).write(LAYOUT, Buffer.from(JSON.stringify(l))); }
  saveLayout(l: MapLayout) { return this.lock(() => this.writeLayout(l)); }
}

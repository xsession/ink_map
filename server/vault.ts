import { createHash, randomBytes } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { bounds } from '../src/ink.ts';
import { baseName, boardLinks, boardText, isMark, MARKS, parseLinks, parseMarks, parseTags, pageText, parseTasks, replacer, resolveLink, rewriteBoard, rewriteLinks, frontList } from '../src/links.ts';
import { KINDS, propsOf } from '../src/props.ts';
import { fold, meets, parseQuery, type Term } from '../src/query.ts';
import { FOLDER, templateUses } from '../src/templates.ts';
import { everyPage, emptyBoard, type Board, type Change, type Clash, type Hit, type Index, type MapLayout, type Marked, type NoteData, type NoteInfo, type Replace, type Rev, type Settle, type Shelf, type Task, type Trashed, type Unfinished, type Version } from '../src/types.ts';
import { mergeBoard } from './merge.ts';
import { isSealed, seal, unseal } from './seal.ts';
import { makeRecovery, openRecovery, parseCopy, PlainStore, SecretStore, unwrapKey, VaultError, wrapKey, type Copy, type KeyFile, type Store } from './store.ts';
export { VaultError };

const hash = (s: string | null) => (s === null ? '' : createHash('sha256').update(s).digest('hex').slice(0, 20));
import { cleanProjects } from '../src/tracker.ts';
import { cleanPlan } from '../src/planner.ts';
import { cleanLibraries } from '../src/library.ts';
import { mentionsIn } from '../src/people.ts';
const INK = '.ink.json', KEYS = '.inkmap/vault.json', LAYOUT = '.inkmap/map.json', SHELF = '.inkmap/shelf.json', SOUND = '.inkmap/recording', HISTORY = '.inkmap/history', PLUGINS = '.inkmap/plugins';
const SNAP_EVERY = 10 * 60_000, SNAP_KEEP = 60;
const EMPTY_KEY = Buffer.alloc(0);
interface Cached { stamp: string; info: NoteInfo; text: string; ink: string; tasks: Task[] }

/** Drop anything of the wrong kind; the file may come from another program or device. */
function tidyShelf(s: Shelf): Shelf {
  const texts = (v: unknown) => (Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === 'string'))] : []), obj = (v: unknown) => (v && typeof v === 'object' ? Object.entries(v) : []);
  return {
    pins: texts(s.pins), order: Object.fromEntries(obj(s.order).map(([k, v]) => [k, texts(v)])), colors: Object.fromEntries(obj(s.colors).filter(([, v]) => typeof v === 'string' && /^[a-z]{2,10}$/.test(v))),
    sort: ['name', 'new', 'made'].includes(s.sort) ? s.sort : 'name',
    marks: (Array.isArray(s.marks) ? s.marks : []).filter(m => Array.isArray(m) && isMark(String(m[0])) && !MARKS.some(d => d[0] === m[0])).map((m): [string, string] => [m[0], String(m[1] ?? '').slice(0, 40)]).slice(0, 40),
    searches: (Array.isArray(s.searches) ? s.searches : []).filter(x => typeof x?.name === 'string' && typeof x.q === 'string' && x.q.trim()).map(x => ({ name: x.name.slice(0, 80), q: x.q.slice(0, 500) })).slice(0, 60),
    kinds: Object.fromEntries(obj(s.kinds).filter(([, k]) => KINDS.some(x => x[0] === k))) as Shelf['kinds'],
    projects: cleanProjects(s.projects),
    plan: cleanPlan(s.plan),
    libraries: cleanLibraries(s.libraries),
  };
}
export { fold };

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
    for (const f of [LAYOUT, SHELF]) if (await from.read(f)) all.push(f);
    return all;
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
  /** A file InkMap keeps for itself beside the notes, such as a chat: its text, or null if there is none. Encrypted with the notes where they are. */
  async kept(name: string): Promise<string | null> { if (!/^[a-z0-9][a-z0-9/._-]{0,120}$/.test(name) || name.includes('..')) throw new VaultError(400, 'Invalid name'); return this.text(`.inkmap/${name}`); }
  setKept(name: string, text: string): Promise<void> { return this.lock(async () => { if (!/^[a-z0-9][a-z0-9/._-]{0,120}$/.test(name) || name.includes('..')) throw new VaultError(400, 'Invalid name'); await (await this.store()).write(`.inkmap/${name}`, Buffer.from(text)); }); }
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
    if (isSealed(md)) return { path: id, md: '', board: emptyBoard(), rev: { md: hash(md), ink: hash(ink) }, locked: true };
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
      if (isSealed(disk.md)) throw new VaultError(403, 'This note is locked with its own password');
      if ((md !== undefined && now.md !== rev.md) || (board && now.ink !== rev.ink)) {
        const copy = await this.freeName(`${id} (conflict ${new Date().toISOString().slice(0, 10)})`);
        await this.write(copy, md ?? disk.md ?? '', board ?? (disk.ink ? this.parseBoard(disk.ink, id) : undefined));
        return { rev: now, conflict: copy };
      }
      await this.snapshot(id, disk);
      return { rev: { ...now, ...(await this.write(id, md, board)) } };
    });
  }

  // ---- notes with their own password -----------------------------------------------
  /** Lock a note. Its history goes too, since that holds the text in the clear. */
  lockNote(id: string, password: string): Promise<{ rev: Rev }> {
    if (typeof password !== 'string' || password.length < 8) throw new VaultError(400, 'Use at least 8 characters');
    return this.lock(async () => {
      const n = await this.read(id), store = await this.store();
      if (n.locked) throw new VaultError(409, 'This note is already locked');
      const md = await seal({ md: n.md, board: n.board }, password);
      await unseal(md, password);
      await this.write(id, md); await store.remove(id + INK);
      for (const v of await this.versions(id)) await store.remove(`${HISTORY}/${id}/${v.at}.json`);
      this.snapped.delete(id);
      return { rev: { md: hash(md), ink: hash(null) } };
    });
  }
  private async sealed(id: string): Promise<string> {
    const { md } = await this.raw(id);
    if (!md || !isSealed(md)) throw new VaultError(409, 'This note is not locked');
    return md;
  }
  async openNote(id: string, password: string): Promise<NoteData> { const md = await this.sealed(id); return { path: id, ...(await unseal(md, password)), rev: { md: hash(md), ink: hash(null) }, locked: true }; }
  saveLocked(id: string, password: string, rev: Rev, md: string, board: Board): Promise<{ rev: Rev; conflict?: string }> {
    return this.lock(async () => {
      const was = await this.sealed(id), next = await seal({ md, board }, password, was);
      const to = hash(was) === rev.md ? id : await this.freeName(`${id} (conflict ${new Date().toISOString().slice(0, 10)})`);
      await this.write(to, next);
      return to === id ? { rev: { md: hash(next), ink: hash(null) } } : { rev: { md: hash(was), ink: hash(null) }, conflict: to };
    });
  }
  /** Take the password off again. */
  unlockNote(id: string, password: string): Promise<NoteData> {
    return this.lock(async () => { const c = await unseal(await this.sealed(id), password); await this.write(id, undefined, c.board); await this.write(id, c.md); return this.read(id); });
  }

  // ---- whole vault ---------------------------------------------------------------------
  /** Files for a backup, as they lie on disk: an encrypted vault stays encrypted. */
  async *files(): AsyncGenerator<{ name: string; data: Buffer; at: number }> {
    for (const e of [...(await this.plain.list()), ...(await this.plain.list('.inkmap')), ...(await this.plain.list('.trash'))]) {
      const data = e.rel.startsWith(SOUND + '/') ? null : await this.plain.read(e.rel);
      if (data) yield { name: e.rel, data, at: e.mtime };
    }
  }
  /** A notebook in the clear, with the pictures and files its notes use. */
  async *notebook(dir: string): AsyncGenerator<{ name: string; data: Buffer }> {
    const store = await this.store(), used = new Set<string>();
    for (const id of (await this.scan()).keys()) {
      if (dir && id !== dir && !id.startsWith(dir + '/')) continue;
      for (const ext of ['.md', INK]) {
        const data = await store.read(id + ext);
        if (!data) continue;
        for (const m of data.toString('utf8').matchAll(/assets\/[0-9a-f]{16}\.[a-z0-9]{1,8}/g)) used.add(m[0]);
        yield { name: id + ext, data };
      }
    }
    for (const rel of used) { const data = await store.read(rel); if (data) yield { name: rel, data }; }
  }

  /** Rename a note. Its subpages, the notes in a folder of the same name, move along. */
  rename(from: string, to: string): Promise<{ path: string; updated: number }> {
    this.checkName(to);
    return this.lock(async () => {
      if (!(await this.exists(from))) throw new VaultError(404, 'Note not found');
      if (from === to) return { path: to, updated: 0 };
      if (to.startsWith(from + '/')) throw new VaultError(400, 'A note cannot move into itself');
      if (from.toLowerCase() !== to.toLowerCase() && (await this.exists(to))) throw new VaultError(409, 'A note with that name already exists');
      const moves = [...(await this.scan()).keys()].filter(i => i.startsWith(from + '/')).map(i => [i, to + i.slice(from.length)]);
      for (const [, t] of moves) { this.checkName(t); if (from.toLowerCase() !== to.toLowerCase() && (await this.exists(t))) throw new VaultError(409, `There is already a note “${t}”`); }
      let updated = await this.move(from, to);
      for (const [f, t] of moves) updated += await this.move(f, t);
      const s = await this.shelf(), at = (p: string) => (p === from || p.startsWith(from + '/') ? to + p.slice(from.length) : p);
      const keys = <T,>(o: Record<string, T>, f: (v: T) => T = v => v) => Object.fromEntries(Object.entries(o).map(([k, v]) => [at(k), f(v)]));
      const next: Shelf = { ...s, pins: s.pins.map(at), colors: keys(s.colors), order: keys(s.order, v => v.map(at)) };
      if (JSON.stringify(next) !== JSON.stringify(s)) await this.writeShelf(next);
      return { path: to, updated };
    });
  }
  private async move(from: string, to: string): Promise<number> {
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
    return updated;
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
    let v: { md?: string; ink?: unknown };
    try { v = JSON.parse(raw); } catch { throw new VaultError(422, 'That version is damaged and cannot be shown'); }
    return { md: v.md ?? '', board: this.parseBoard(v.ink as string, id) };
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
      const { md: file, ink } = await this.raw(id), locked = isSealed(file), md = locked ? '' : file;
      let board = emptyBoard();
      // For the list of notes, what lies on any page of the canvas counts.
      try { board = everyPage(this.parseBoard(ink, id)); } catch { /* still list the note; opening it reports the damage */ }
      const body = md ?? '', props = propsOf(body), aliases = frontList(body, 'aliases'), holds = [...(board.items.some(i => i.t === 'image') || /!\[/.test(body) ? ['picture'] : []), ...(board.items.some(i => i.t === 'pdf') ? ['pdf'] : []), ...(board.items.some(i => i.t === 'file') || /(?<!!)\[[^\]]*\]\(assets\//.test(body) ? ['file'] : [])], typed = boardText(board), files = [...new Set(board.items.flatMap(i => (i.t === 'pdf' || i.t === 'image' ? [i.src] : [])).concat([...body.matchAll(/assets\/[0-9a-f]{16}\.(?:png|jpg|webp|gif|avif)/g)].map(m => m[0])))];
      const texts = await Promise.all(files.map(p => this.text(p + '.txt'))), pdfText = texts.filter(Boolean).join('\n'), unread = files.filter((_, k) => texts[k] === null);
      const written = (board.ocr ?? []).map(l => l.text).join('\n'), tasks = parseTasks(body, id);
      const said = (Array.isArray(board.comments) ? board.comments : []).filter(c => typeof c?.text === 'string'), mentions = mentionsIn(`${pageText(body)}\n${typed}\n${said.map(c => c.text).join('\n')}`);
      const watchers = (Array.isArray(board.watchers) ? board.watchers : []).filter((w): w is string => typeof w === 'string' && !!w.trim()).slice(0, 100), openSaid = said.filter(c => !c.done).length;
      next.set(id, { stamp, tasks, text: `${body}\n${typed}\n${(board.audio ?? []).map(r => r.name ?? '').join('\n')}\n${said.map(c => c.text).join('\n')}\n${pdfText}`, ink: written, info: {
        path: id, mtime, tags: parseTags(`${body}\n${typed}`), links: [...new Set([...parseLinks(body), ...boardLinks(board)])],
        ...(locked && { locked }), ...(Object.keys(props).length && { props }), ...(aliases.length && { aliases }), ...(holds.length && { holds }), ...(unread.length && { unread }), ...(mentions.length && { mentions }), ...(watchers.length && { watchers }), ...(openSaid && { comments: openSaid }), sound: board.audio?.length ?? 0, strokes: board.items.filter(i => i.t === 'stroke').length, items: board.items.length,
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
    const groups = parseQuery(q), out: (Hit & { score: number })[] = [];
    if (!groups.length) return [];
    for (const [id, e] of await this.scan()) {
      const title = fold(id), text = fold(e.text), ink = fold(e.ink), written = ink.split(/[^\p{L}\p{N}]+/u);
      const inInk = (t: string) => ink.includes(t) || (t.length > 3 && written.some(w => close(t, w, t.length > 7 ? 2 : 1)));
      const names = (t: string) => title.includes(t) || !!e.info.aliases?.some(a => fold(a).includes(t));
      // Words to leave out must stand there exactly; a misread word should not hide a note.
      const has = (t: Term) => (t.kind === 'text' ? ((v: string) => names(v) || text.includes(v) || (t.not ? ink.includes(v) : inInk(v)))(fold(t.value)) : meets(t, e.info, e.tasks));
      const group = groups.find(g => g.every(t => has(t) !== t.not));
      if (!group) continue;
      const terms = group.filter(t => t.kind === 'text' && !t.not).map(t => fold(t.value));
      const seen = (where: string) => terms.filter(t => where.includes(t)).length, typed = !terms.length || (seen(text) > 0 && seen(text) >= seen(ink)), src = typed || !e.ink ? e.text : e.ink, low = typed || !e.ink ? text : ink;
      const at = !terms.length ? 0 : Math.max(0, Math.min(...terms.map(t => { const i = low.indexOf(t); return i < 0 ? Infinity : i; }).concat(typed ? low.length : 0)) - 30);
      out.push({ path: id, snippet: (terms.length ? src.normalize('NFC') : pageText(src).normalize('NFC')).slice(at, at + 140).replace(at ? /^\S*\s/ : /^/, '').replace(/\s+/g, ' ').trim(), score: terms.filter(names).length * 1e14 + (typed ? 1e13 : 0) + e.info.mtime });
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
        if (isSealed(disk.md)) continue;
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

  async addAsset(type: string, data: Buffer, name = ''): Promise<string> {
    const own = /\.([a-z0-9]{1,8})$/i.exec(name)?.[1].toLowerCase(), ext = ({ 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif', 'image/avif': 'avif', 'application/pdf': 'pdf', 'audio/webm': 'weba', 'audio/ogg': 'ogg', 'audio/mp4': 'm4a' } as Record<string, string>)[type.split(';')[0]] ?? (name ? (own && !/^(svg|txt|md|json)$/.test(own) ? own : 'bin') : undefined);
    if (!ext) throw new VaultError(415, 'Only PDF, PNG, JPEG, WebP, GIF and AVIF files are supported');
    const rel = `assets/${createHash('sha256').update(data).digest('hex').slice(0, 16)}.${ext}`;
    const store = await this.store();
    await this.lock(async () => { if (!(await store.read(rel))) await store.write(rel, data); });
    return rel;
  }
  /** Text of a PDF or picture, kept beside it so search can find the note. */
  async addPdfText(src: string, text: string) {
    if (!/^assets\/[0-9a-f]{16}\.(pdf|png|jpg|webp|gif|avif)$/.test(src)) throw new VaultError(400, 'Invalid path');
    await this.lock(async () => { await (await this.store()).write(src + '.txt', Buffer.from(text)); this.cache.clear(); });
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
  async shelf(): Promise<Shelf> {
    const none: Shelf = { pins: [], order: {}, colors: {}, sort: 'name', marks: [], searches: [], kinds: {}, projects: [], plan: [], libraries: [] };
    try { return tidyShelf({ ...none, ...JSON.parse((await this.text(SHELF)) ?? '{}') }); } catch (e) { if (e instanceof VaultError) throw e; return none; }
  }
  private async writeShelf(s: Shelf) { await (await this.store()).write(SHELF, Buffer.from(JSON.stringify(s, null, 1))); }
  /** Change part of the arrangement. */
  saveShelf(o: Partial<Shelf>): Promise<Shelf> { return this.lock(async () => { const s = tidyShelf({ ...(await this.shelf()), ...o }); await this.writeShelf(s); return s; }); }

  /** Every marked paragraph, card and drawing. */
  async marked(): Promise<Marked[]> {
    const icons = [...MARKS, ...(await this.shelf()).marks].map(m => m[0]), out: Marked[] = [];
    for (const id of (await this.scan()).keys()) {
      if (id.startsWith(FOLDER)) continue;
      const { md, ink } = await this.raw(id);
      if (isSealed(md)) continue;
      for (const m of parseMarks(md ?? '', icons)) out.push({ path: id, ...m });
      if (!ink) continue;
      let b: Board; try { b = this.parseBoard(ink, id); } catch { continue; }
      for (const i of b.items) {
        if (i.t === 'card') for (const m of parseMarks(i.text, icons)) out.push({ path: id, icon: m.icon, text: m.text, item: i.id });
        if (i.mark) {
          const box = bounds(i), near = (b.ocr ?? []).find(l => l.text && l.x <= box.x + box.w && l.x + l.w >= box.x && l.y <= box.y + box.h && l.y + l.h >= box.y);
          out.push({ path: id, icon: i.mark, text: i.label ?? near?.text ?? '', item: i.id });
        }
      }
    }
    return out;
  }

  // ---- recordings ------------------------------------------------------------------
  /** Keep one piece of a running recording, so a crash loses only seconds. */
  addSound(id: string, n: number, data: Buffer, info: { path: string; at: number; type: string }) {
    if (!/^[a-z0-9]{6,24}$/.test(id) || !Number.isInteger(n) || n < 0 || n > 1e6) throw new VaultError(400, 'Invalid recording');
    return this.lock(async () => { const s = await this.store(); if (!n) await s.write(`${SOUND}/${id}/info.json`, Buffer.from(JSON.stringify(info))); await s.write(`${SOUND}/${id}/${String(n).padStart(7, '0')}.part`, data); });
  }
  async unfinished(): Promise<Unfinished[]> {
    const all = new Map<string, number>(), out: Unfinished[] = [];
    for (const e of await (await this.store()).list(SOUND)) { const id = /recording\/([a-z0-9]+)\/\d+\.part$/.exec(e.rel)?.[1]; if (id) all.set(id, (all.get(id) ?? 0) + 1); }
    for (const [id, parts] of all) try { out.push({ id, parts, ...JSON.parse((await this.text(`${SOUND}/${id}/info.json`)) ?? '') }); } catch { /* without its first piece the sound cannot be played */ }
    return out;
  }
  async sound(id: string): Promise<Buffer> {
    if (!/^[a-z0-9]{6,24}$/.test(id)) throw new VaultError(400, 'Invalid recording');
    const s = await this.store(), parts = (await s.list(`${SOUND}/${id}`)).map(e => e.rel).filter(r => r.endsWith('.part')).sort();
    return Buffer.concat((await Promise.all(parts.map(p => s.read(p)))).filter(b => b !== null));
  }
  dropSound(id: string) {
    if (!/^[a-z0-9]{6,24}$/.test(id)) throw new VaultError(400, 'Invalid recording');
    return this.lock(async () => { const s = await this.store(); for (const e of await s.list(`${SOUND}/${id}`)) await s.remove(e.rel); });
  }
  async layout(): Promise<MapLayout> { try { return JSON.parse((await this.text(LAYOUT)) ?? '{}'); } catch (e) { if (e instanceof VaultError) throw e; return {}; } }
  private async writeLayout(l: MapLayout) { await (await this.store()).write(LAYOUT, Buffer.from(JSON.stringify(l))); }
  saveLayout(l: MapLayout) { return this.lock(() => this.writeLayout(l)); }
}

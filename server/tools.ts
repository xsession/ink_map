import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Marked, type Token } from 'marked';
import { bounds, union } from '../src/ink.ts';
import { baseName, cleanTag, folderOf, FRONT, frontTags, pageText, resolveLink, setFrontList, toggleTask, underTag } from '../src/links.ts';
import { dayName, FOLDER, JOURNAL, weekName } from '../src/templates.ts';
import { emptyBoard, uid, type Board, type Card, type Edge, type NoteData, type Skill } from '../src/types.ts';
import { VaultError } from './store.ts';
import { fold, type Vault } from './vault.ts';

type Prop = { type: 'string' | 'integer' | 'boolean' | 'array'; description?: string; enum?: string[]; items?: Prop | Schema };
export interface Schema { type: 'object'; properties: Record<string, Prop>; required?: string[] }
export interface Tool { description: string; schema: Schema; changes?: true }
export type Answer = { ok: boolean; error?: string } & Record<string, unknown>;
type Args = Record<string, any>;
class ToolError extends Error {}

export const SKILLS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'skills', 'inkmap');
const OWN = 'Skills/', PAGE = 6000, COLOURS = ['ink', 'blue', 'red', 'green', 'orange', 'violet', 'yellow', 'pink'];
const s = (description: string): Prop => ({ type: 'string', description }), n = (description: string): Prop => ({ type: 'integer', description }), list = (description: string): Prop => ({ type: 'array', items: { type: 'string' }, description });
const PATH = s("the note's path as other tools give it, e.g. 'Work/Plan'");

const TOOLS: Record<string, Tool> = {
  skill: { description: 'Read how to do a kind of task. Without a name: the list of skills.', schema: { type: 'object', properties: { name: s("e.g. 'draw-a-map'") } } },
  vault_info: { description: "Today's date, and the vault's notebooks, tags and templates.", schema: { type: 'object', properties: {} } },
  notes_list: { description: 'List notes, the last changed first.', schema: { type: 'object', properties: { folder: s('only this notebook and those in it'), tag: s('only notes with this tag'), days: n('only notes changed in the last so many days'), limit: n('at most so many; 30 if left out') } } },
  notes_search: { description: 'Search names, pages, cards, PDFs and recognised handwriting. All words must be in the note; #tag finds a tag. Also: "exact words", -without, OR, in:notebook, name:x, has:ink|sound|picture|pdf|task, task:open, due:7d, due:overdue, changed:7d, changed:>2026-12-01, [property], [property:value], [property:>3].', schema: { type: 'object', properties: { query: s('a few words') }, required: ['query'] } },
  note_read: { description: 'Read a note: its page, cards, recognised handwriting, links and tags.', schema: { type: 'object', properties: { path: PATH, from: n('go on at this character, as `more` of the last answer says') }, required: ['path'] } },
  note_create: { description: 'Make a new note. Fails if there is one with this path.', changes: true, schema: { type: 'object', properties: { path: s("e.g. 'Work/Plan'; a new notebook is made if needed"), text: s('the page, in Markdown') }, required: ['path', 'text'] } },
  note_append: { description: 'Add Markdown to the end of a page.', changes: true, schema: { type: 'object', properties: { path: PATH, text: s('what to add') }, required: ['path', 'text'] } },
  note_edit: { description: 'Replace one passage of a page. The old text must be there exactly once.', changes: true, schema: { type: 'object', properties: { path: PATH, old: s('the passage, copied exactly from note_read'), new: s('what stands there instead; empty removes it') }, required: ['path', 'old', 'new'] } },
  note_rewrite: { description: 'Replace the whole page. Only if the user wants all of it changed, e.g. translated. The canvas stays.', changes: true, schema: { type: 'object', properties: { path: PATH, text: s('the complete new page') }, required: ['path', 'text'] } },
  note_tags: { description: "Add or remove tags in a note's properties.", changes: true, schema: { type: 'object', properties: { path: PATH, add: list("e.g. ['work/plans']"), remove: list('tags to take away') }, required: ['path'] } },
  note_move: { description: 'Rename a note or move it to another notebook. Links to it are updated.', changes: true, schema: { type: 'object', properties: { path: PATH, to: s('the complete new path') }, required: ['path', 'to'] } },
  tasks_list: { description: 'Tasks of all notes, by due date.', schema: { type: 'object', properties: { folder: s('only this notebook'), due_before: s('only tasks due before this date, YYYY-MM-DD'), done: { type: 'boolean', description: 'true: the finished ones instead of the open ones' } } } },
  task_set: { description: 'Tick a task, or open it again.', changes: true, schema: { type: 'object', properties: { path: PATH, text: s('the text of the task, as tasks_list gives it'), done: { type: 'boolean' } }, required: ['path', 'text', 'done'] } },
  canvas_map: { description: "Draw cards and arrows on a note's canvas. They are placed for you, beside what is there.", changes: true, schema: { type: 'object', properties: { path: PATH,
    cards: { type: 'array', items: { type: 'object', properties: { key: s('a short name for the arrows'), text: s('Markdown, best 1 to 8 words'), colour: { type: 'string', enum: COLOURS } }, required: ['key', 'text'] } },
    arrows: { type: 'array', items: { type: 'object', properties: { from: s('key of a card'), to: s('key of a card') }, required: ['from', 'to'] } } }, required: ['path', 'cards'] } },
  card_edit: { description: 'Change the text of one card on the canvas.', changes: true, schema: { type: 'object', properties: { path: PATH, card: s('id of the card, from note_read'), text: s('its new text') }, required: ['path', 'card', 'text'] } },
};

/** Check what a model sent, and turn text into numbers, lists and so on where that is clearly meant. */
function fit(p: Prop | Schema, v: unknown, at: string): unknown {
  const bad = (what: string): never => { throw new ToolError(`${at} must be ${what}`); };
  if (p.type !== 'string' && typeof v === 'string') try { v = JSON.parse(v); } catch { /* reported below */ }
  if (p.type === 'string') { if (typeof v === 'number') v = String(v); if (typeof v !== 'string') return bad('text'); if ('enum' in p && p.enum && !p.enum.includes(v)) return bad(`one of ${p.enum.join(', ')}`); return v; }
  if (p.type === 'integer') return Number.isInteger(v) ? v : bad('a whole number');
  if (p.type === 'boolean') return typeof v === 'boolean' ? v : bad('true or false');
  if (p.type === 'array') return Array.isArray(v) ? v.map((x, i) => fit(p.items!, x, `${at}[${i}]`)) : bad('a list');
  if (!v || typeof v !== 'object' || Array.isArray(v)) return bad('an object');
  const o = p as Schema, out: Args = {};
  for (const [k, x] of Object.entries(v)) {
    if (!Object.hasOwn(o.properties, k)) throw new ToolError(`${at} has no field "${k}". It has: ${Object.keys(o.properties).join(', ') || 'none'}`);
    if (x !== null) out[k] = fit(o.properties[k], x, k);
  }
  for (const k of o.required ?? []) if (!(k in out)) throw new ToolError(`"${k}" is missing`);
  return out;
}

const md = new Marked({ gfm: true });
/** Addresses a page would load by itself when it is shown. */
function loads(text: string): string[] {
  const out: string[] = [];
  md.walkTokens(md.lexer(pageText(text)), (t: Token) => {
    if (t.type === 'image' && /^\s*(https?:)?\/\//i.test(t.href)) out.push(t.href);
    if (t.type === 'html' && /\b(src|srcset|poster|background|data|href|xlink:href)\s*=/i.test(t.raw)) out.push(t.raw);
  });
  return out;
}
/** A picture's address could carry note text to another computer, so none may be added. */
function safe(text: string, before = '') {
  const old = loads(before);
  if (loads(text).some(x => !old.includes(x))) throw new ToolError('Pictures from the web and HTML that loads something cannot be added. Write a normal link instead');
  return text;
}

/** Columns from left to right along the arrows; without arrows, a block. Heights are estimates. */
export function arrange(cards: { key: string; text: string }[], arrows: { from: string; to: string }[], W = 260): Map<string, { x: number; y: number; h: number }> {
  const tall = (t: string) => 28 + 24 * t.split('\n').reduce((n, l) => n + Math.max(1, Math.ceil(l.length / 28)), 0), level = new Map<string, number>(), out = new Map<string, { x: number; y: number; h: number }>();
  if (!arrows.length) { const across = Math.ceil(Math.sqrt(cards.length)); cards.forEach((c, i) => level.set(c.key, i % across)); }
  else {
    const into = new Set(arrows.map(a => a.to));
    // Start at cards nothing points to; in a circle, at its first card.
    for (const c of [...cards.filter(c => !into.has(c.key)), ...cards]) {
      if (level.has(c.key)) continue;
      const line = [c.key]; level.set(c.key, 0);
      for (const k of line) for (const a of arrows) if (a.from === k && !level.has(a.to)) { level.set(a.to, level.get(k)! + 1); line.push(a.to); }
    }
  }
  const cols: { key: string; h: number }[][] = [];
  for (const [key, l] of level) (cols[l] ??= []).push({ key, h: tall(cards.find(c => c.key === key)!.text) });
  const height = (c: { h: number }[]) => c.reduce((n, x) => n + x.h + 28, -28), most = Math.max(...cols.map(height));
  cols.forEach((col, i) => { let y = arrows.length ? (most - height(col)) / 2 : 0; for (const c of col) { out.set(c.key, { x: i * (W + (arrows.length ? 90 : 28)), y, h: c.h }); y += c.h + 28; } });
  return out;
}

interface Step { path: string; undo(): Promise<boolean> }
/** What a model can do with the notes. The assistant and the MCP server share it. */
export class Tools {
  /** How to take back what was changed, the oldest first. */
  steps: Step[] = [];
  private vault: Vault;
  private write: boolean;
  constructor(vault: Vault, write = true) { this.vault = vault; this.write = write; }

  offered(): Record<string, Tool> { return Object.fromEntries(Object.entries(TOOLS).filter(([, t]) => this.write || !t.changes)); }
  async call(name: string, args: unknown): Promise<Answer> {
    try {
      const all = this.offered();
      if (!Object.hasOwn(all, name)) throw new ToolError(Object.hasOwn(TOOLS, name) ? 'Changing notes is switched off' : `There is no tool "${name}". The tools are: ${Object.keys(all).join(', ')}`);
      const a = fit(all[name].schema, args === undefined || args === '' ? {} : args, 'The arguments') as Args;
      return { ok: true, ...(await (this as unknown as Record<string, (a: Args) => Promise<object>>)[name](a)) };
    } catch (e) {
      if (e instanceof ToolError || e instanceof VaultError) return { ok: false, error: e.message };
      console.error(`Tool ${name}:`, e);
      return { ok: false, error: 'InkMap could not do this' };
    }
  }

  // ---- helpers ---------------------------------------------------------------
  private async find(p: string): Promise<string> {
    const paths = (await this.vault.index()).notes.map(n => n.path), hit = resolveLink(p.replace(/^\[\[|\]\]$/g, ''), paths);
    if (hit) return hit;
    const words = fold(baseName(p)).split(/\s+/), near = paths.filter(x => words.some(w => w.length > 2 && fold(x).includes(w))).slice(0, 5);
    throw new ToolError(`There is no note "${p}". ${near.length ? `Did you mean: ${near.join(', ')}?` : 'Find it with notes_search or notes_list'}`);
  }
  private async save(was: NoteData, md?: string, board?: Board): Promise<{ note?: string }> {
    const r = await this.vault.save(was.path, was.rev, md, board);
    if (r.conflict) { const copy = r.conflict; this.steps.push({ path: copy, undo: () => this.drop(copy) }); return { note: `The note was changed by somebody else at the same moment. This version was saved as "${copy}"` }; }
    if (md !== undefined) this.steps.push({ path: was.path, undo: async () => {
      const now = await this.vault.read(was.path);
      if (now.rev.md !== r.rev.md) return false;
      return !(await this.vault.save(was.path, now.rev, was.md)).conflict;
    } });
    return {};
  }
  private async drop(p: string) { await this.vault.trash(p); return true; }
  private async edit(p: string, f: (md: string) => string) {
    const was = await this.vault.read(await this.find(p)), next = safe(f(was.md), was.md);
    if (next === was.md) throw new ToolError('This changes nothing');
    return { path: was.path, ...(await this.save(was, next)) };
  }
  /** Take back the changes, the last one first. Leaves alone what was changed again since. */
  async undo(steps: Step[]): Promise<{ undone: number; kept: string[] }> {
    let undone = 0; const kept = new Set<string>();
    for (const s of steps.toReversed()) { const ok = await s.undo().catch(e => { if (e instanceof VaultError && e.status !== 423) return false; throw e; }); if (ok) undone++; else kept.add(s.path); }
    return { undone, kept: [...kept] };
  }
  async skills(): Promise<(Skill & { text: string })[]> {
    const out: (Skill & { text: string })[] = [];
    const add = (name: string, raw: string, own: boolean) => {
      const front = FRONT.exec(raw)?.[0] ?? '', text = pageText(raw).trim();
      out.push({ name, own, text, about: (/^description:\s*(.+)$/m.exec(front)?.[1] ?? text.split('\n')[0].replace(/^#+\s*/, '')).trim().replace(/^"(.*)"$/, '$1').slice(0, 300) });
    };
    for (const d of (await fs.readdir(SKILLS).catch(() => [])).sort()) { const raw = await fs.readFile(path.join(SKILLS, d, 'SKILL.md'), 'utf8').catch(() => null); if (raw) add(d, raw, false); }
    for (const x of (await this.vault.index()).notes) if (x.path.startsWith(OWN)) {
      const name = x.path.slice(OWN.length).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '');
      if (name && !out.some(o => o.name === name)) add(name, (await this.vault.read(x.path)).md, true);
    }
    return out;
  }

  // ---- the tools; their names are those in TOOLS --------------------------------
  protected async skill({ name }: Args) {
    const all = await this.skills();
    if (!name) return { skills: Object.fromEntries(all.map(k => [k.name, k.about])) };
    const k = all.find(k => k.name === name.toLowerCase());
    if (!k) throw new ToolError(`There is no skill "${name}". The skills are: ${all.map(k => k.name).join(', ')}`);
    return { name: k.name, text: k.text };
  }
  protected async vault_info() {
    const { notes } = await this.vault.index(), now = new Date(), folders = new Map<string, number>(), tags = new Map<string, number>(), top = (m: Map<string, number>, k: number) => Object.fromEntries([...m].sort((a, b) => b[1] - a[1]).slice(0, k));
    for (const x of notes) { const f = folderOf(x.path); if (f) folders.set(f, (folders.get(f) ?? 0) + 1); for (const t of x.tags) tags.set(t, (tags.get(t) ?? 0) + 1); }
    return { today: dayName(now), weekday: now.toLocaleDateString('en', { weekday: 'long' }), journal_today: `${JOURNAL}/${dayName(now)}`, journal_week: `${JOURNAL}/${weekName(now)}`, notes: notes.length, notebooks: top(folders, 60), tags: top(tags, 60), templates: notes.filter(x => x.path.startsWith(FOLDER)).map(x => x.path) };
  }
  protected async notes_list({ folder, tag, days, limit = 30 }: Args) {
    const f = folder?.replace(/^\/+|\/+$/g, '').toLowerCase(), t = tag?.replace(/^#/, '').toLowerCase(), since = days === undefined ? 0 : Date.now() - days * 864e5;
    const all = (await this.vault.index()).notes.filter(x => (!f || x.path.toLowerCase().startsWith(f + '/')) && (!t || x.tags.some(y => underTag(y, t))) && x.mtime >= since).sort((a, b) => b.mtime - a.mtime);
    return { total: all.length, notes: all.slice(0, Math.max(1, Math.min(100, limit))).map(x => ({ path: x.path, changed: dayName(new Date(x.mtime)), ...(x.tags.length && { tags: x.tags }), ...(x.strokes && { handwritten: true }), excerpt: x.excerpt.replace(/\s+/g, ' ').slice(0, 100) })) };
  }
  protected async notes_search({ query }: Args) { const hits = await this.vault.search(query); return { total: hits.length, notes: hits.slice(0, 20), ...(!hits.length && { hint: 'Try fewer words, or the word in another form or language' }) }; }
  protected async note_read({ path: p, from = 0 }: Args) {
    const x = await this.vault.read(await this.find(p)), { notes } = await this.vault.index(), paths = notes.map(y => y.path), me = notes.find(y => y.path === x.path), items = x.board.items;
    const cards = items.flatMap(i => (i.t === 'card' ? [{ id: i.id, text: i.text.slice(0, 400) }] : [])), ink = (x.board.ocr ?? []).map(l => l.text).filter(Boolean).join('\n');
    const page = { path: x.path, page: x.md.slice(from, from + PAGE), ...(x.md.length > from + PAGE && { more: from + PAGE, length: x.md.length }) };
    if (from) return page;
    return { ...page, changed: me && dayName(new Date(me.mtime)), tags: me?.tags, ...(cards.length && { cards: cards.slice(0, 40), ...(cards.length > 40 && { more_cards: cards.length - 40 }) }), ...(ink && { handwriting: ink.slice(0, 3000) }), ...(me?.strokes && { strokes: me.strokes }),
      ...(items.some(i => i.t === 'pdf') && { pdf_pages: items.filter(i => i.t === 'pdf').length }), links: me?.links.slice(0, 40), linked_from: notes.filter(y => y.path !== x.path && y.links.some(l => resolveLink(l, paths, y.path) === x.path)).map(y => y.path).slice(0, 40) };
  }
  protected async note_create({ path: p, text }: Args) {
    const name = p.trim().replace(/\.md$/i, '').replace(/^\/+/, '');
    const x = await this.vault.create(name, safe(text), { ...emptyBoard(), ...(name.startsWith(JOURNAL + '/') && { paper: 'lines' as const }) });
    this.steps.push({ path: x.path, undo: async () => { const now = await this.vault.read(x.path); return now.rev.md === x.rev.md && !now.board.items.some(i => i.t !== 'doc') && this.drop(x.path); } });
    return { path: x.path };
  }
  protected note_append({ path: p, text }: Args) { return this.edit(p, md => (md.trim() ? `${md.trimEnd()}\n\n${text.trim()}\n` : text.trim() + '\n')); }
  protected note_edit({ path: p, old, new: next }: Args) {
    return this.edit(p, md => {
      if (!old) throw new ToolError('"old" is empty. To add text use note_append');
      const at = md.indexOf(old);
      if (at < 0) throw new ToolError('The old text is not on the page. Copy it exactly from note_read. Text on a card is changed with card_edit');
      if (md.indexOf(old, at + 1) >= 0) throw new ToolError('The old text is there more than once. Take more of the text around it');
      return md.slice(0, at) + next + md.slice(at + old.length);
    });
  }
  protected note_rewrite({ path: p, text }: Args) { return this.edit(p, md => (FRONT.test(text) ? '' : (FRONT.exec(md)?.[0] ?? '')) + text.trim() + '\n'); }
  protected note_tags({ path: p, add = [], remove = [] }: Args) {
    const clean = (l: string[]) => l.map(t => cleanTag(t.trim().replace(/\s+/g, '-')) ?? (() => { throw new ToolError(`"${t}" cannot be a tag. Tags have letters, numbers, _, - and /`); })());
    const plus = clean(add), minus = clean(remove).map(t => t.toLowerCase());
    return this.edit(p, md => { const own = frontTags(md), low = own.map(t => t.toLowerCase()); return setFrontList(md, 'tags', [...own, ...plus.filter(t => !low.includes(t.toLowerCase()))].filter(t => !minus.includes(t.toLowerCase()))); });
  }
  protected async note_move({ path: p, to }: Args) {
    const from = await this.find(p), r = await this.vault.rename(from, to.trim().replace(/\.md$/i, '').replace(/^\/+/, ''));
    if (r.path !== from) this.steps.push({ path: r.path, undo: async () => { await this.vault.rename(r.path, from); return true; } });
    return { path: r.path, links_updated_in: r.updated };
  }
  protected async tasks_list({ folder, due_before, done = false }: Args) {
    const f = folder?.replace(/\/+$/, '').toLowerCase();
    if (due_before && !/^\d{4}-\d{2}-\d{2}$/.test(due_before)) throw new ToolError('due_before must look like 2026-12-31');
    const all = (await this.vault.tasks()).filter(t => t.done === done && !t.path.startsWith(FOLDER) && !t.path.startsWith(OWN) && (!f || t.path.toLowerCase().startsWith(f + '/')) && (!due_before || (t.due && t.due < due_before))).sort((a, b) => (a.due ?? '9').localeCompare(b.due ?? '9'));
    return { today: dayName(new Date()), total: all.length, tasks: all.slice(0, 80).map(({ path, text, due }) => ({ path, text, ...(due && { due }) })) };
  }
  protected async task_set({ path: p, text, done }: Args) {
    const at = await this.find(p), all = (await this.vault.tasks()).filter(t => t.path === at), hits = all.filter(t => t.text === text.trim());
    if (!hits.length) throw new ToolError(`There is no such task in "${at}". Its tasks are: ${all.slice(0, 20).map(t => t.text).join('; ') || 'none'}`);
    if (hits.every(t => t.done === done)) throw new ToolError(`The task is already ${done ? 'done' : 'open'}`);
    return this.edit(at, md => toggleTask(md, hits.find(t => t.done !== done)!.n));
  }
  protected async canvas_map({ path: p, cards, arrows = [] }: Args) {
    const keys = new Set<string>(cards.map((c: Args) => c.key));
    if (!cards.length || cards.length > 60) throw new ToolError('Give 1 to 60 cards');
    if (keys.size !== cards.length) throw new ToolError('Two cards have the same key');
    for (const a of arrows) for (const k of [a.from, a.to]) if (!keys.has(k)) throw new ToolError(`An arrow uses "${k}", but no card has this key`);
    cards.forEach((c: Args) => safe(c.text));
    const was = await this.vault.read(await this.find(p)), box = union(was.board.items.filter(i => i.t !== 'edge').map(bounds)), spots = arrange(cards, arrows), ids = new Map<string, string>();
    const x0 = box ? Math.round(box.x + box.w + 80) : 0, y0 = box ? Math.round(box.y) : 0;
    const made: (Card | Edge)[] = cards.map((c: Args): Card => { const id = uid(), at = spots.get(c.key)!; ids.set(c.key, id); return { id, t: 'card', x: x0 + at.x, y: y0 + Math.round(at.y), w: 260, h: at.h, text: c.text, c: c.colour ?? 'ink' }; });
    for (const a of arrows) if (a.from !== a.to) made.push({ id: uid(), t: 'edge', from: ids.get(a.from)!, to: ids.get(a.to)!, c: 'ink' });
    const r = await this.save(was, undefined, { ...was.board, items: [...was.board.items, ...made] }), mine = new Set(made.map(i => i.id));
    if (!r.note) this.steps.push({ path: was.path, undo: () => this.board(was.path, b => ({ ...b, items: b.items.filter(i => !mine.has(i.id) && !(i.t === 'edge' && (mine.has(i.from) || mine.has(i.to)))) })) });
    return { path: was.path, cards: cards.length, arrows: arrows.length, ...r };
  }
  protected async card_edit({ path: p, card, text }: Args) {
    const was = await this.vault.read(await this.find(p)), old = was.board.items.find((i): i is Card => i.t === 'card' && i.id === card);
    if (!old) throw new ToolError('No card has this id. note_read gives the ids');
    safe(text, old.text);
    const put = (b: Board, t: string): Board => ({ ...b, items: b.items.map(i => (i.id === card ? { ...i, text: t } as Card : i)) });
    const r = await this.save(was, undefined, put(was.board, text));
    if (!r.note) this.steps.push({ path: was.path, undo: () => this.board(was.path, b => (b.items.some(i => i.t === 'card' && i.id === card && i.text === text) ? put(b, old.text) : null)) });
    return { path: was.path, ...r };
  }
  private async board(p: string, f: (b: Board) => Board | null): Promise<boolean> {
    const now = await this.vault.read(p), next = f(now.board);
    return !!next && !(await this.vault.save(p, now.rev, undefined, next)).conflict;
  }
}

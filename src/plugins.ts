import { api, ApiError } from './api.ts';
import { ask, h, iconBtn, toast } from './dom.ts';
import type { Item, NoteInfo, PluginInfo } from './types.ts';
import { uid } from './types.ts';

interface Opts {
  notes(): NoteInfo[];
  current(): string | null;
  before(): Promise<void>;
  after(): Promise<void>;
  open(path: string): void;
  insert(md: string): void;
  place(items: Item[]): void;
  /** Panels, commands or blocks changed. */
  changed(): void;
}
interface Live { info: PluginInfo; frame: HTMLIFrameElement; port: MessagePort; commands: Map<string, string>; blocks: Set<string>; panel: string; ready: boolean; jobs: Map<number, (r: { v?: unknown; e?: string }) => void> }
const LOADING = 'inkmap.plugin-loading', COLORS = ['ink', 'blue', 'red', 'green', 'orange', 'violet', 'yellow', 'pink'];

/** Accept only plain strokes, shapes and cards from a plugin, with sane numbers. */
export function cleanItems(raw: unknown): Item[] {
  if (!Array.isArray(raw) || raw.length > 5000) throw new Error('place() needs a list of at most 5000 items');
  const num = (v: unknown, lo = -1e6, hi = 1e6) => { if (typeof v !== 'number' || !Number.isFinite(v)) throw new Error('A position or size is not a number'); return Math.max(lo, Math.min(hi, v)); };
  const color = (v: unknown, d = 'ink') => (COLORS.includes(v as string) ? (v as string) : d);
  return raw.map((r): Item => {
    const i = (r ?? {}) as Record<string, unknown>, id = uid();
    if (i.t === 'card') return { id, t: 'card', x: num(i.x), y: num(i.y), w: num(i.w ?? 260, 60, 4000), h: 60, c: color(i.c), text: String(i.text ?? '').slice(0, 100_000) };
    if (i.t === 'stroke') {
      const p = i.p;
      if (!Array.isArray(p) || !p.length || p.length % 3 || p.length > 60_000) throw new Error('A stroke needs p: [x, y, pressure, …]');
      const marker = i.tool === 'marker';
      return { id, t: 'stroke', tool: marker ? 'marker' : 'pen', c: color(i.c), w: num(i.w ?? 4, 0.5, 100), p: p.map((v, n) => (n % 3 === 2 ? num(v, 0, 1) : num(v))) };
    }
    if (i.t === 'shape' && ['rect', 'ellipse', 'line', 'arrow'].includes(i.kind as string)) return { id, t: 'shape', kind: i.kind as 'rect', x: num(i.x), y: num(i.y), w: num(i.w), h: num(i.h), c: color(i.c), sw: num(i.sw ?? 2.5, 0.5, 100), ...(i.fill === true && { fill: true }) };
    throw new Error('place() accepts cards, strokes and shapes');
  });
}

/** Runs plugins in sandboxed frames. They have no access to the page and can only send requests here. */
export class PluginHost {
  /** The frames live here for good; moving one would restart it. */
  el = h('aside', { cls: 'plugins', 'aria-label': 'Plugin', hidden: true });
  private head = h('b', {});
  private live = new Map<string, Live>();
  private shown = '';
  private job = 0;
  private round = 0;
  private o: Opts;
  constructor(o: Opts) { this.o = o; this.el.append(h('header', {}, this.head, iconBtn('plus', 'Close', () => this.open('')))); }

  private theme() { const s = getComputedStyle(document.documentElement), out: Record<string, string> = { mode: document.documentElement.dataset.theme ?? 'light' }; for (const k of ['paper', 'raised', 'text', 'muted', 'line', 'hover']) out[k] = s.getPropertyValue('--' + k).trim(); for (const c of COLORS) out[c] = s.getPropertyValue('--c-' + c).trim(); return out; }
  retheme() { for (const p of this.live.values()) p.port.postMessage({ theme: this.theme() }); }
  stop(id?: string) {
    if (!id) this.round++;
    for (const [k, p] of this.live) if (!id || k === id) { p.port.close(); p.frame.remove(); for (const f of p.jobs.values()) f({ e: 'The plugin stopped' }); this.live.delete(k); }
    if (!this.live.has(this.shown)) this.open('');
    this.o.changed();
  }
  /** Bring what runs in line with what is switched on. */
  async start() {
    const round = ++this.round, { list } = await api.plugins();
    if (round !== this.round) return;
    // A plugin that froze the page while loading is left out the next time.
    const stuck = localStorage.getItem(LOADING); localStorage.removeItem(LOADING);
    for (const k of [...this.live.keys()]) if (!list.some(p => p.id === k && p.on)) this.stop(k);
    for (const p of list) {
      if (!p.on || this.live.has(p.id)) continue;
      if (p.id === stuck) { toast(`The plugin “${p.name}” did not finish loading last time, so it was skipped.`, { label: 'Try again', run: () => void this.start().catch(() => {}) }); continue; }
      try { await this.load(p, round); } catch (e) { toast(`${p.name}: ${(e as Error).message}`); }
      if (round !== this.round) return;
    }
    this.o.changed();
  }
  private async load(info: PluginInfo, round: number) {
    const { code } = await api.pluginCode(info.id);
    if (round !== this.round) return;
    const { port1: port, port2 } = new MessageChannel(), frame = h('iframe', { sandbox: 'allow-scripts', title: info.name, hidden: true, referrerpolicy: 'no-referrer' });
    const p: Live = { info, frame, port, commands: new Map(), blocks: new Set(), panel: '', ready: false, jobs: new Map() };
    this.live.set(info.id, p);
    localStorage.setItem(LOADING, info.id);
    let loads = 0;
    const done = new Promise<void>((ok, no) => {
      const late = setTimeout(() => no(new Error('It took too long to start.')), 8000);
      frame.onload = () => {
        // A second load means the plugin sent its frame elsewhere.
        if (loads++) { this.stop(info.id); toast(`The plugin “${info.name}” tried to leave its page and was stopped.`); return; }
        frame.contentWindow!.postMessage({ code, theme: this.theme() }, '*', [port2]);
      };
      port.onmessage = e => void this.message(p, e.data, () => { clearTimeout(late); ok(); }, m => { clearTimeout(late); no(new Error(m)); });
    });
    frame.src = '/plugin-frame'; this.el.append(frame);
    try { await done; p.ready = true; } catch (e) { this.stop(info.id); throw e; } finally { localStorage.removeItem(LOADING); }
  }
  private async message(p: Live, d: { id?: number; m?: string; a?: unknown[]; done?: number; v?: unknown; e?: string }, ok: () => void, bad: (m: string) => void) {
    if (d.done !== undefined) { p.jobs.get(d.done)?.(d); p.jobs.delete(d.done); return; }
    const { id, m, a = [] } = d, s = (n: number, max = 200) => String(a[n] ?? '').slice(0, max);
    if (m === 'ready') { ok(); return; }
    if (m === 'failed') { console.error(`Plugin ${p.info.id}:`, a[0]); if (a[1]) bad(s(0)); else toast(`${p.info.name}: ${s(0)}`); p.port.postMessage({ id }); return; }
    try { p.port.postMessage({ id, v: await this.answer(p, String(m), a, s) }); }
    catch (e) { p.port.postMessage({ id, e: e instanceof ApiError || e instanceof Error ? e.message : 'That did not work' }); }
  }
  private async answer(p: Live, m: string, a: unknown[], s: (n: number, max?: number) => string): Promise<unknown> {
    const need = (k: 'read' | 'write') => { if (!p.info.permissions.includes(k)) throw new Error(`${m}() needs the "${k}" permission`); };
    const name = p.info.name;
    switch (m) {
      case 'command': p.commands.set(s(0, 60), s(1, 80)); return;
      case 'panel': p.panel = s(0, 60) || name; if (p.ready) this.o.changed(); return;
      case 'openPanel': this.open(p.info.id); return;
      case 'block': { const l = s(0, 40).toLowerCase(); if (!/^[a-z][\w-]*$/.test(l)) throw new Error('Invalid block name'); p.blocks.add(l); return; }
      case 'toast': toast(`${name}: ${s(0, 300)}`); return;
      // The name in the title shows who is asking.
      case 'ask': return ask({ title: `${name}: ${s(0)}`, value: s(1, 2000), ok: 'OK' });
      case 'load': return (await api.pluginData(p.info.id)).data;
      case 'save': await api.savePluginData(p.info.id, a[0] ?? null); return;
      case 'list': need('read'); return this.o.notes().map(({ path, mtime, tags, links, tasks, done }) => ({ path, mtime, tags, links, tasks, done }));
      case 'current': need('read'); return this.o.current();
      case 'open': this.o.open(s(0, 400)); return;
      case 'search': need('read'); return api.search(s(0));
      case 'read': {
        need('read'); await this.o.before();
        const n = await api.read(s(0, 400));
        return { path: n.path, md: n.md, rev: n.rev.md, cards: n.board.items.flatMap(i => (i.t === 'card' ? [i.text] : [])), handwriting: (n.board.ocr ?? []).map(l => l.text).filter(Boolean) };
      }
      case 'create': { need('write'); const n = await api.create(s(0, 400), { md: s(1, 5e6) }); await this.o.after(); return n.path; }
      case 'write': {
        need('write');
        const n = a[0] as { path?: unknown; md?: unknown; rev?: unknown };
        if (typeof n?.path !== 'string' || typeof n.md !== 'string' || typeof n.rev !== 'string') throw new Error('write() needs a note from read(), with its md changed');
        await this.o.before();
        const r = await api.save(n.path, { md: n.rev, ink: '' }, n.md); await this.o.after();
        return { path: n.path, rev: r.rev.md, conflict: r.conflict };
      }
      case 'insert': need('write'); this.o.insert(s(0, 1e6)); return;
      case 'place': need('write'); this.o.place(cleanItems(a[0])); return;
    }
    throw new Error(`inkmap.${m} does not exist`);
  }
  private ask(p: Live, run: string, a: unknown[] = []): Promise<unknown> {
    const id = ++this.job;
    return new Promise((ok, no) => { p.jobs.set(id, r => (r.e ? no(new Error(r.e)) : ok(r.v))); p.port.postMessage({ run, id, a }); });
  }

  commands(): { label: string; hint: string; run: () => void }[] {
    return [...this.live.values()].filter(p => p.ready).flatMap(p => [
      ...(p.panel ? [{ label: `Show ${p.panel}`, hint: p.info.name, run: () => this.open(p.info.id) }] : []),
      ...[...p.commands].map(([id, label]) => ({ label, hint: p.info.name, run: () => void this.ask(p, 'command:' + id).catch(e => toast(`${p.info.name}: ${e.message}`)) })),
    ]);
  }
  open(id: string) {
    const p = this.live.get(id);
    this.shown = p?.panel ? id : ''; this.el.hidden = !this.shown; this.head.textContent = p?.panel ?? '';
    for (const [k, x] of this.live) x.frame.hidden = k !== this.shown;
    if (this.shown) void this.ask(p!, 'panel').catch(e => toast(`${p!.info.name}: ${e.message}`));
  }
  event(event: 'open' | 'save', path: string) { for (const p of this.live.values()) if (p.ready && p.info.permissions.includes('read')) p.port.postMessage({ event, data: path }); }
  /** A plugin's picture for a code block, or null if none handles it. */
  block(lang: string, code: string): Promise<HTMLElement> | null {
    const p = [...this.live.values()].find(p => p.ready && p.blocks.has(lang.toLowerCase()));
    if (!p) return null;
    return this.ask(p, 'block:' + lang.toLowerCase(), [code]).then(svg => {
      // Shown as an image, an SVG cannot run scripts or load anything from the web.
      const im = h('img', { alt: code.slice(0, 400), cls: 'plugin-block' });
      im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(String(svg));
      return im;
    });
  }
}

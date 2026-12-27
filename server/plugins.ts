import { randomBytes } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Permission, PluginInfo } from '../src/types.ts';
import { VaultError, writeAtomic } from './store.ts';
import { dataDir } from './sync.ts';

const ID = /^[a-z0-9][a-z0-9-]{0,40}$/, KINDS: Permission[] = ['read', 'write'], MAX = 2 * 1024 * 1024;
/**
 * Plugins are folders with a manifest.json and a main.js. They come with InkMap or from a
 * folder on this computer; never from the vault, so a synced vault cannot bring code along.
 * Each is off until the user turns it on, and again if it later asks for more.
 */
export class Plugins {
  readonly dir: string;
  private bundled: string;
  private file: string;
  private allowed: Record<string, Permission[]> | null = null;
  constructor(data = dataDir(), bundled = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'plugins')) { this.dir = path.join(data, 'plugins'); this.file = path.join(data, 'plugins.json'); this.bundled = bundled; }
  private async approvals() {
    if (this.allowed) return this.allowed;
    const raw = await fs.readFile(this.file, 'utf8').catch(() => '{}');
    try { return (this.allowed = Object.assign(Object.create(null), JSON.parse(raw))); } catch { return (this.allowed = Object.create(null)); }
  }
  private async read(root: string, id: string): Promise<PluginInfo> {
    const own = root === this.dir, info: PluginInfo = { id, name: id, version: '', description: '', permissions: [], on: false, bundled: !own };
    try {
      const m = JSON.parse(await fs.readFile(path.join(root, id, 'manifest.json'), 'utf8')), text = (v: unknown, n: number) => (typeof v === 'string' ? v.slice(0, n) : '');
      const permissions = m.permissions ?? [];
      if (!Array.isArray(permissions) || !permissions.every(p => KINDS.includes(p))) throw new Error(`It asks for something InkMap does not know. Possible permissions: ${KINDS.join(', ')}.`);
      const allowed = (await this.approvals())[own ? id : `inkmap/${id}`];
      return { ...info, name: text(m.name, 60) || id, version: text(m.version, 20), description: text(m.description, 300), permissions, on: Array.isArray(allowed) && permissions.every(p => allowed.includes(p)) };
    } catch (e) { return { ...info, error: (e as NodeJS.ErrnoException).code === 'ENOENT' ? 'It has no manifest.json.' : e instanceof SyntaxError ? 'Its manifest.json is not valid JSON.' : (e as Error).message }; }
  }
  async list(): Promise<PluginInfo[]> {
    const out: PluginInfo[] = [];
    for (const root of [this.bundled, this.dir])
      for (const d of await fs.readdir(root, { withFileTypes: true }).catch(() => []))
        if ((d.isDirectory() || d.isSymbolicLink()) && ID.test(d.name)) {
          const p = await this.read(root, d.name), twin = out.some(o => o.id === p.id);
          if (!twin) out.push(p); else console.error(`Skipped the plugin ${d.name}: InkMap already has one with that name`);
        }
    return out.sort((a, b) => a.name.localeCompare(b.name));
  }
  private async get(id: string) { const p = (await this.list()).find(p => p.id === id); if (!p) throw new VaultError(404, 'Plugin not found'); return p; }
  async set(id: string, on: boolean) {
    const p = await this.get(id), all = await this.approvals(), key = p.bundled ? `inkmap/${id}` : id;
    if (on && p.error) throw new VaultError(400, p.error);
    if (on) all[key] = p.permissions; else delete all[key];
    await writeAtomic(this.file, JSON.stringify(all), 0o600);
  }
  async code(id: string): Promise<string> {
    const p = await this.get(id);
    if (!p.on) throw new VaultError(403, 'This plugin is off');
    const s = await fs.readFile(path.join(p.bundled ? this.bundled : this.dir, id, 'main.js')).catch(() => null);
    if (!s) throw new VaultError(404, `${p.name} has no main.js`);
    if (s.length > MAX) throw new VaultError(413, `${p.name} is larger than 2 MB`);
    return s.toString('utf8');
  }
}

/** Runs inside the sandboxed frame and gives a plugin its `inkmap` object. */
function boot() {
  addEventListener('message', first => {
    if (first.source !== parent || !first.ports[0]) return;
    const port = first.ports[0], waits = new Map<number, [(v: unknown) => void, (e: Error) => void]>(), runs = new Map<string, (...a: any[]) => unknown>(), subs: Record<string, ((v: unknown) => void)[]> = { open: [], save: [] };
    let n = 0;
    const call = (m: string, ...a: unknown[]) => new Promise((ok, no) => { waits.set(++n, [ok, no]); port.postMessage({ id: n, m, a }); });
    const why = (e: unknown) => String((e as Error)?.message ?? e);
    const theme = (t: Record<string, string>) => { for (const k in t) document.documentElement.style.setProperty('--' + k, t[k]); inkmap.theme = t; };
    const inkmap: Record<string, any> = {
      command(id: string, name: string, run: () => unknown) { runs.set('command:' + id, run); return call('command', id, name); },
      panel(name: string, draw?: (el: HTMLElement) => unknown) { runs.set('panel', () => draw?.(document.body)); return call('panel', name); },
      openPanel: () => call('openPanel'),
      block(lang: string, render: (code: string) => unknown) { runs.set('block:' + lang, render); return call('block', lang); },
      on(event: string, run: (v: unknown) => void) { (subs[event] ??= []).push(run); },
      notes: { list: () => call('list'), read: (p: string) => call('read', p), search: (q: string) => call('search', q), create: (p: string, md?: string) => call('create', p, md), write: (note: unknown) => call('write', note) },
      current: () => call('current'), open: (p: string) => call('open', p), insert: (md: string) => call('insert', md), place: (items: unknown) => call('place', items),
      toast: (s: string) => call('toast', s), ask: (q: string, value?: string) => call('ask', q, value), load: () => call('load'), save: (v: unknown) => call('save', v),
    };
    port.onmessage = async ({ data: d }) => {
      if (d.theme) theme(d.theme);
      else if (d.event) for (const f of subs[d.event] ?? []) try { await f(d.data); } catch (e) { void call('failed', why(e)); }
      else if (d.run) try { port.postMessage({ done: d.id, v: await runs.get(d.run)?.(...(d.a ?? [])) }); } catch (e) { port.postMessage({ done: d.id, e: why(e) }); }
      else { const w = waits.get(d.id); waits.delete(d.id); if (d.e) w?.[1](new Error(d.e)); else w?.[0](d.v); }
    };
    addEventListener('unhandledrejection', e => void call('failed', why(e.reason)));
    addEventListener('error', e => void call('failed', e.message));
    theme(first.data.theme);
    void (async () => {
      try { await new (Object.getPrototypeOf(async () => {}).constructor)('inkmap', first.data.code + '\n//# sourceURL=plugin.js')(inkmap); await call('ready'); }
      catch (e) { await call('failed', why(e), true); }
    })();
  }, { once: true });
}
/** The frame's page. Its policy blocks every request, and the sandbox gives it no origin. */
export function frame(): { html: string; csp: string } {
  const nonce = randomBytes(16).toString('base64');
  return {
    csp: `default-src 'none'; script-src 'nonce-${nonce}' 'unsafe-eval'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; form-action 'none'; base-uri 'none'; frame-ancestors 'self'; sandbox allow-scripts`,
    html: `<!doctype html><meta charset="utf-8"><title>Plugin</title><style>
:root{color-scheme:light dark}*{box-sizing:border-box}body{margin:0;padding:14px;font:14px/1.5 system-ui,sans-serif;color:var(--text);background:var(--paper)}h1,h2,h3{font-size:15px;margin:0 0 8px}p{margin:0 0 10px}
button{font:inherit;padding:7px 12px;border:1px solid var(--line);border-radius:7px;background:var(--raised);color:inherit;cursor:pointer}button:hover{background:var(--hover)}:focus-visible{outline:2px solid var(--blue)}input,textarea,select{font:inherit;color:inherit;background:var(--raised);border:1px solid var(--line);border-radius:7px;padding:7px 9px;width:100%}small,.muted{color:var(--muted)}
</style><body><script nonce="${nonce}">(${boot})()</script>`,
  };
}

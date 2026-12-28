import { api, ApiError } from './api.ts';
import { h, icon, toast } from './dom.ts';
import { renderSVG } from 'uqr';
import { ACTIONS, combo, type Keys } from './keys.ts';
import { isMark, MARKS } from './links.ts';
import type { AiShown, LanState, PluginInfo, Provider, Shelf, Status, SyncResult } from './types.ts';

type Child = Node | string | null | undefined | false;
/** Modal with a title and a close button. Resolves when it closes. */
export function modal(title: string, body: (close: () => void) => Child[], wide = false, leave?: () => Promise<boolean>): Promise<void> {
  return new Promise(done => {
    const close = () => { d.close(); d.remove(); done(); };
    // With unsaved work, ask before closing and ignore clicks beside the window.
    const dismiss = () => { if (leave) void leave().then(ok => { if (ok) close(); }); else close(); };
    const d = h('dialog', { cls: `ask${wide ? ' wide' : ''}`, 'aria-label': title, oncancel: (e: Event) => { e.preventDefault(); if (e.target === d) dismiss(); }, onclick: (e: MouseEvent) => { if (e.target === d && !leave) close(); } },
      h('div', { cls: 'modal-head' }, h('h2', {}, title), h('button', { type: 'button', cls: 'txt', onclick: dismiss }, 'Close')), h('div', { cls: 'modal-body' }));
    d.querySelector('.modal-body')!.append(...body(close).filter((x): x is Node | string => !!x));
    document.body.append(d); d.showModal();
  });
}
/** Ask before something that cannot be undone. */
export function confirmBox(title: string, text: string, ok: string, danger = true): Promise<boolean> {
  let yes = false;
  return modal(title, close => [h('p', {}, text), h('div', { cls: 'row' }, h('button', { type: 'button', onclick: close }, 'Cancel'), h('button', { type: 'button', cls: danger ? 'danger' : 'primary', onclick: () => { yes = true; close(); } }, ok))]).then(() => yes);
}
const field = (label: string, type: string, props: Record<string, unknown> = {}) => { const input = h('input', { type, ...props }); return { input, el: h('label', { cls: 'field' }, h('span', {}, label), input) }; };

/** Form whose button shows progress and whose error appears next to it. */
function form(ok: string, fields: HTMLElement[], run: () => Promise<unknown>, danger = false) {
  const err = h('p', { cls: 'error', role: 'alert' }), btn = h('button', { cls: danger ? 'danger' : 'primary' }, ok);
  return h('form', { onsubmit: async (e: Event) => {
    e.preventDefault(); err.textContent = ''; btn.disabled = true; btn.textContent = 'Working…';
    try { await run(); } catch (x) { err.textContent = x instanceof ApiError || x instanceof Error ? x.message : 'Something went wrong'; if (!(x instanceof ApiError)) console.error(x); }
    finally { btn.disabled = false; btn.textContent = ok; }
  } }, ...fields, err, h('div', { cls: 'row' }, btn));
}

/** Ask for a password; `run` gets it and may throw to show an error. With `twice` it is a new one. */
export async function passwordBox(title: string, text: string, ok: string, run: (password: string) => Promise<void>, twice = false): Promise<void> {
  await modal(title, close => {
    const a = field('Password', 'password', { required: true, autocomplete: 'off' }), b = field('The same again', 'password', { required: true, autocomplete: 'off' });
    setTimeout(() => a.input.focus());
    return [h('p', {}, text), form(ok, twice ? [a.el, b.el] : [a.el], async () => { if (twice && a.input.value !== b.input.value) throw new Error('The two passwords differ'); await run(a.input.value); close(); })];
  });
}
export function lockScreen(open: () => Promise<void>): HTMLElement {
  const pass = field('Password', 'password', { autocomplete: 'current-password', required: true });
  const el = h('div', { cls: 'lock' }, h('div', {}, icon('lock'), h('h1', {}, 'This vault is locked'),
    form('Unlock', [pass.el], async () => { await api.unlock(pass.input.value); pass.input.value = ''; await open(); })));
  setTimeout(() => pass.input.focus());
  void api.status().then(s => {
    if (!s.recovery) return;
    const code = field('Recovery key', 'text', { autocomplete: 'off', spellcheck: 'false', required: true }), next = field('New password', 'password', { autocomplete: 'new-password', required: true, minlength: '8' });
    el.firstElementChild!.append(h('details', {}, h('summary', {}, 'Forgot your password?'), form('Set a new password', [code.el, next.el], async () => { await api.recover(code.input.value, next.input.value); await api.unlock(next.input.value); code.input.value = next.input.value = ''; await open(); })));
  }).catch(() => {});
  return el;
}

export interface SettingsHooks {
  flush(): Promise<void>;
  /** Encryption was switched on or off, or notes came in from a sync. */
  changed(what: 'encrypted' | 'decrypted' | 'files'): Promise<void>;
  lock(): Promise<void>;
  keys: Keys;
  rekeyed(): void;
  replugged(): Promise<void>;
  /** The style of the window; with a value it is changed. */
  look(v?: string): string;
  /** Switches of the layout: `calm`, `dim` and `was`. */
  want(k: string, v?: boolean): boolean;
  /** The most tabs that stay open; 0 for any number. */
  tabs(v?: number): number;
  remind: { on: boolean; blocked: string; set(v: boolean): Promise<void> };
  shelf(): Shelf;
  setShelf(o: Partial<Shelf>): Promise<void>;
  /** The assistant's model was changed. */
  retrained(): void;
  reading: { on(): boolean; set(v: boolean): void; all(progress: (n: number, of: number) => void): Promise<number> };
}
export const describe = (r: SyncResult) => {
  const parts = [r.sent && `${r.sent} sent`, r.received && `${r.received} received`, r.merged && `${r.merged} merged`, r.removed && `${r.removed} deleted`].filter(Boolean);
  return (parts.length ? `Synced: ${parts.join(', ')}.` : 'Everything is up to date.') + (r.conflicts.length ? ` ${r.conflicts.length} changed in both places; your version was kept as a conflict copy.` : '');
};
export async function syncNow(k: Pick<SettingsHooks, 'flush' | 'changed'>): Promise<void> {
  await k.flush();
  let r: SyncResult;
  try { r = await api.sync(); }
  catch (e) {
    if (!(e instanceof ApiError) || e.status !== 428) throw e;
    if (!(await confirmBox('Delete many files?', `${e.message} This is expected after you delete a lot of notes or turn encryption on or off. If not, cancel and check the server.`, 'Sync and delete'))) return;
    r = await api.sync(true);
  }
  await k.changed('files'); toast(describe(r));
}

export async function settings(k: SettingsHooks, at = '') {
  let s: Status = await api.status();
  const { dir, list: plugged } = await api.plugins();
  let ai = await api.ai(), lan: LanState | null = s.near ? await api.lan() : null, host = '';
  const root = h('div', { cls: 'settings' });
  const redraw = async () => { s = await api.status(); draw(); };
  const draw = () => {
    root.replaceChildren(
      h('section', {}, h('h3', {}, 'Style'), h('label', { cls: 'check' }, h('input', { type: 'checkbox', checked: k.look() === 'dense', onchange: (e: Event) => { k.look((e.target as HTMLInputElement).checked ? 'dense' : 'plain'); } }), 'Dense, industrial'), h('p', { cls: 'muted' }, 'Small controls, thin lines and little empty space, for large screens and a mouse. It works in light and dark.')),
      h('section', { cls: 'focus-set' }, h('h3', {}, 'Focus'),
        ...([['calm', 'Short sidebar', 'Shows Now, Today, Tasks and search. “More” brings the rest back.'], ['was', 'Say when a note was last open', 'Only after a break of half an hour or more.'], ['dim', 'Dim all paragraphs but the one I write', 'In the Markdown editor.']] as const).map(([id, name, about]) => h('label', { cls: 'check' }, h('input', { type: 'checkbox', checked: k.want(id), onchange: (e: Event) => { k.want(id, (e.target as HTMLInputElement).checked); } }), h('span', {}, name, h('small', { cls: 'muted' }, ' ' + about)))),
        h('label', { cls: 'field' }, h('span', {}, 'Tabs that stay open'), h('select', { onchange: (e: Event) => { k.tabs(Number((e.target as HTMLSelectElement).value)); } }, ...[1, 3, 4, 6, 8, 10, 0].map(n => h('option', { value: String(n), selected: k.tabs() === n }, n ? String(n) : 'Any number')))),
        h('p', { cls: 'muted' }, 'When there are more, the one you have not used for longest is put away. It stays in the list at the end of the tab row. Pinned tabs do not count.')),
      h('section', {}, h('h3', {}, 'Handwriting'), ...handwriting()),
      h('section', {}, h('h3', {}, 'Encryption'), ...encryption()),
      h('section', { cls: 'lan-set' }, h('h3', {}, 'Other devices'), ...devices()),
      h('section', {}, h('h3', {}, 'Sync'), ...sync()),
      h('section', { cls: 'ai-set' }, h('h3', {}, 'Assistant'), ...assistant()),
      h('section', {}, h('h3', {}, 'Plugins'), ...plugins()),
      h('section', {}, h('h3', {}, 'Shortcuts'), ...shortcuts()),
      h('section', {}, h('h3', {}, 'Reminders'), h('label', { cls: 'check' }, h('input', { type: 'checkbox', checked: k.remind.on, onchange: (e: Event) => { void k.remind.set((e.target as HTMLInputElement).checked).then(draw); } }), 'Remind me of tasks when they are due'),
        h('p', { cls: 'muted' }, 'Write “@2027-01-31 14:30” in a task; without a time you are reminded at 9:00. InkMap must be open, in the background is enough.'), k.remind.on && k.remind.blocked && h('p', { cls: 'error' }, k.remind.blocked)),
      h('section', {}, h('h3', {}, 'Markers'), ...markers()),
      h('section', {}, h('h3', {}, 'Web clipper'), ...clipper()),
      h('section', { cls: 'backup-set' }, h('h3', {}, 'Vault folder and backups'), h('p', {}, s.vault), ...backups()));
  };
  const devices = (): Child[] => {
    const l = lan; if (!l) return [h('p', { cls: 'muted' }, 'Devices are managed on the computer where InkMap runs.'), h('button', { type: 'button', cls: 'txt', onclick: () => { location.assign('/capture.html'); } }, 'Open the page for quick notes')];
    const turn = async (on: boolean) => { try { lan = await api.setLan(on); } catch (e) { toast((e as Error).message); } draw(); }, day = (n: number) => new Date(n).toLocaleDateString();
    const out: Child[] = [h('label', { cls: 'check' }, h('input', { type: 'checkbox', checked: l.on, disabled: l.forced, onchange: (e: Event) => void turn((e.target as HTMLInputElement).checked) }), 'Let paired devices in this network use InkMap'),
      h('p', { cls: 'muted' }, l.on ? `The connection is encrypted. InkMap must run on this computer.${l.forced ? ' It was started with --lan.' : ''}` : 'For a tablet or phone in the same network. It stays on until you turn it off here.'), l.error && h('p', { cls: 'error' }, `${l.error}.`)];
    if (!l.running) return out;
    if (!l.hosts.includes(host)) host = l.hosts[0];
    const at = h('select', { onchange: () => { host = at.value; draw(); root.querySelector<HTMLElement>('.lan-set select')?.focus(); } }, ...l.hosts.map(x => h('option', { value: x }, x.endsWith('.local') ? `${x} (name, keeps working when the address changes)` : x))); at.value = host;
    const qr = (link: string, label: string) => h('img', { cls: 'qr', alt: label, src: 'data:image/svg+xml,' + encodeURIComponent(renderSVG(link, { border: 2 })) }), web = `${host}:${l.port}`;
    const code = h('div', { cls: 'pair-code' });
    const pair = h('button', { type: 'button', cls: 'primary', onclick: async () => {
      let c: { code: string; until: number }; try { c = await api.lanCode(); } catch (e) { toast((e as Error).message); return; }
      const known = l.devices.length, link = `https://${web}/pair.html`;
      code.replaceChildren(qr(`${link}#${c.code}`, 'Link for pairing'), h('div', {}, h('p', {}, 'Scan this with the device, or open ', h('b', {}, link), ' and type'), h('p', { cls: 'big' }, `${c.code.slice(0, 5)} ${c.code.slice(5)}`), h('p', { cls: 'muted' }, 'Works once, for 10 minutes. Show it to nobody else.')));
      // Notice when the device has arrived.
      const wait = async () => { if (!code.isConnected || !code.firstChild) return; if (Date.now() > c.until) { code.replaceChildren(h('p', { cls: 'muted' }, 'The code has expired.')); return; } const now = await api.lan().catch(() => null); if (now && now.devices.length > known) { lan = now; draw(); toast(`“${now.devices.at(-1)!.name}” is paired.`); return; } setTimeout(() => void wait(), 2000); };
      void wait();
    } }, 'Pair a device');
    out.push(h('label', { cls: 'field' }, h('span', {}, 'Address of this computer'), at),
      h('details', {}, h('summary', {}, '1. Trust this computer, once for each device'), h('div', { cls: 'pair-code' }, qr(`http://${web}/`, 'Link to the setup page'), h('div', {}, h('p', {}, 'Scan this, or open ', h('b', {}, `http://${web}`), ', and follow the steps. You can pair without this, but then the browser warns, and InkMap cannot be installed as an app.'),
        h('p', {}, 'The certificate on the device must show this SHA-256 fingerprint:'), h('code', {}, l.fingerprint), h('p', {}, h('a', { href: '/inkmap.crt', download: 'inkmap.crt' }, 'Save the certificate here'), ' to carry it over another way.')))),
      h('div', { cls: 'pair-step' }, h('p', {}, h('b', {}, '2. Pair the device')), pair, code),
      ...(l.devices.length ? [h('p', {}, h('b', {}, 'Paired devices')), ...l.devices.map(d => h('div', { cls: 'mark-row' }, h('span', {}, d.name, h('small', { cls: 'muted' }, ` paired ${day(d.made)}, last used ${day(d.seen)}`)), h('button', { type: 'button', cls: 'txt', 'aria-label': `Remove ${d.name}`, onclick: async () => { if (await confirmBox(`Remove “${d.name}”?`, 'It can no longer open your notes and has to be paired again.', 'Remove')) { lan = await api.dropDevice(d.id); draw(); } } }, 'Remove')))] : []));
    return out;
  };
  const markers = () => {
    const own = k.shelf().marks, sign = field('Emoji', 'text', { required: true, maxlength: '12' }), name = field('Meaning', 'text', { required: true, maxlength: '40' });
    return [h('p', {}, `Start a paragraph with a marker, or select it and press Alt+1 to Alt+9. “Marked” in the sidebar lists them all. ${MARKS.map((m, i) => `${i + 1} ${m[0]} ${m[1]}`).join(', ')}.`),
      ...own.map(m => h('div', { cls: 'mark-row' }, `${m[0]} ${m[1]}`, h('button', { type: 'button', cls: 'txt', onclick: async () => { await k.setShelf({ marks: own.filter(x => x !== m) }); draw(); } }, 'Remove'))),
      form('Add a marker', [sign.el, name.el], async () => {
        const v = sign.input.value.trim();
        if (!isMark(v)) throw new Error('Use a single emoji');
        if ([...MARKS, ...own].some(m => m[0] === v)) throw new Error('This marker is already there');
        await k.setShelf({ marks: [...own, [v, name.input.value.trim()]] }); draw();
      })];
  };
  const clipper = () => {
    // Runs on the page being saved: takes the selection or the main part and hands it to a new window.
    const code = `(()=>{const s=getSelection(),d=document.createElement('div');if(s&&!s.isCollapsed)for(let i=0;i<s.rangeCount;i++)d.append(s.getRangeAt(i).cloneContents());const h=d.innerHTML||(document.querySelector('article,main,[role=main]')||document.body).innerHTML,w=open('${location.origin}/clip','inkmapclip','width=760,height=720');addEventListener('message',function f(e){if(e.source===w&&e.data==='inkmap-ready'){removeEventListener('message',f);w.postMessage({inkmapClip:{title:document.title,url:location.href,html:h}},'${location.origin}')}})})()`;
    return [h('p', {}, 'Drag this to your bookmarks bar. On any page, click it to save the selected part, or the article, as a note. InkMap asks before it saves.'), h('a', { href: 'javascript:' + encodeURIComponent(code), cls: 'clipper', onclick: (e: Event) => { e.preventDefault(); toast('Drag it to the bookmarks bar instead of clicking it here.'); } }, 'Save to InkMap'),
      h('p', { cls: 'muted' }, 'Pictures stay on their website and are loaded from there.')];
  };
  const backups = () => {
    const b = s.backup, dir = field('Folder for a copy each day', 'text', { value: b.dir, placeholder: 'Off. For example ~/Backups/notes', spellcheck: 'false', autocomplete: 'off' }), keep = field('Copies to keep', 'number', { value: String(b.keep), min: '1', max: '365' });
    return [h('p', { cls: b.error ? 'error' : 'muted' }, b.error ?? (b.last ? `Last copy: ${b.last}` : 'A backup is a zip file with the whole vault. Unpack it to get everything back. An encrypted vault stays encrypted in it.')),
      h('button', { type: 'button', cls: 'txt', onclick: async () => { await k.flush(); h('a', { href: '/export.zip', download: 'inkmap-backup.zip' }).click(); } }, 'Download a backup now'),
      form('Save', [dir.el, keep.el], async () => { await k.flush(); try { await api.backup(dir.input.value, Number(keep.input.value)); } finally { await redraw(); } })];
  };
  const handwriting = () => {
    if (!s.model) return [h('p', {}, 'Handwriting can be read so that search finds it. This works on your computer, without sending anything out, but needs a model from Hugging Face (21 MB, one time).'), form('Download the model', [], async () => { await api.fetchModel(); k.reading.set(true); await redraw(); })];
    const box = h('input', { type: 'checkbox', checked: k.reading.on(), onchange: () => k.reading.set(box.checked) }), note = h('p', { cls: 'muted' }, 'Expect mistakes. Search allows for small ones, and captions always work.');
    return [h('label', { cls: 'check' }, box, 'Read handwriting as I write'), note, form('Read all notes now', [], async () => { const n = await k.reading.all((i, of) => { note.textContent = `Reading note ${i} of ${of}…`; }); note.textContent = n ? `Done. ${n} ${n === 1 ? 'note' : 'notes'} updated.` : 'Every note was already read.'; })];
  };
  const PROVIDERS: [Provider, string][] = [['off', 'Off'], ['network', 'LM Studio or another server'], ['ollama', 'Ollama'], ['llamacpp', 'llama.cpp, run by InkMap'], ['claude', 'Claude (Anthropic)']];
  const away = (url: string) => { try { return !/^(localhost|127\..*|\[::1\])$/.test(new URL(url).hostname); } catch { return false; } };
  const assistant = () => {
    const kind = h('select', { 'aria-label': 'Where the model runs', onchange: () => { ai = { ...ai, provider: kind.value as Provider }; draw(); } }, ...PROVIDERS.map(([v, l]) => h('option', { value: v }, l)));
    kind.value = ai.provider;
    const p = ai.provider, out: HTMLElement[] = [h('label', { cls: 'field' }, h('span', {}, 'Where the model runs'), kind)];
    const save: Record<string, () => unknown> = { provider: () => p }, note = h('p', { cls: 'muted', role: 'status' });
    const text = (name: keyof AiShown, label: string, props: Record<string, unknown> = {}) => { const f = field(label, 'text', { value: String(ai[name] ?? ''), autocomplete: 'off', spellcheck: 'false', ...props }); save[name] = () => f.input.value; return f; };
    const number = (name: keyof AiShown, label: string, props: Record<string, unknown> = {}) => { const f = field(label, 'number', { value: String(ai[name] ?? ''), ...props }); save[name] = () => (f.input.value === '' ? null : Number(f.input.value)); return f.el; };
    const secret = (name: 'netKey' | 'claudeKey', label: string, saved: boolean, empty: string) => {
      const f = field(label, 'password', { autocomplete: 'off', placeholder: saved ? 'Saved' : empty }); let drop = false; save[name] = () => (drop ? null : f.input.value);
      return [f.el, ...(saved ? [h('button', { type: 'button', cls: 'txt', onclick: (e: Event) => { drop = true; f.input.placeholder = empty; f.input.value = ''; (e.target as HTMLElement).remove(); } }, 'Forget the saved key')] : [])];
    };
    /** A name to type, with what the server has as suggestions. */
    const model = (name: 'netModel' | 'ollamaModel' | 'llamaModel', label: string, placeholder: string) => {
      const id = 'models-' + name, all = h('datalist', { id }), f = text(name, label, { list: id, placeholder });
      void api.ai().then(now => (now.provider === p ? api.aiModels() : [])).then(rows => all.replaceChildren(...rows.map(m => h('option', { value: m.id }, m.loaded ? 'loaded' : ''))), () => {});
      f.el.append(all); return f.el;
    };
    if (p === 'network') {
      const url = text('netUrl', 'Address');
      out.push(url.el, h('button', { type: 'button', cls: 'txt', onclick: async () => { note.textContent = 'Looking…'; const found = await api.aiNearby().catch(() => []); if (found[0]) url.input.value = found[0]; note.textContent = found.length ? `Found ${found.join(', ')}.` : 'No model server answers on this computer. In LM Studio, start it under Developer.'; } }, 'Look on this computer'),
        model('netModel', 'Model', 'The loaded one'), ...secret('netKey', 'Key', ai.netKeySaved, 'Only if the server wants one'));
      if (away(ai.netUrl)) out.push(h('p', {}, h('b', {}, 'This server is not on this computer.'), ' Your questions and the notes it reads are sent there.'));
    }
    if (p === 'ollama') { out.push(text('ollamaUrl', 'Address').el, model('ollamaModel', 'Model', 'The first one that can use tools')); if (away(ai.ollamaUrl)) out.push(h('p', {}, h('b', {}, 'This server is not on this computer.'), ' Your questions and the notes it reads are sent there.')); }
    if (p === 'llamacpp') out.push(text('llamaBinary', 'llama-server program', { placeholder: 'llama-server from the PATH' }).el, text('modelsDir', 'Folder with .gguf models', { placeholder: '/home/you/.lmstudio/models' }).el, model('llamaModel', 'Model file', 'Save the folder first, then choose'), number('gpuLayers', 'Layers on the graphics card', { placeholder: 'Automatic', min: '0', max: '999' }),
      ...(ai.log.length ? [h('details', {}, h('summary', {}, 'Log of llama.cpp'), h('pre', {}, ai.log.join('\n')))] : []));
    if (p === 'claude') {
      const pick = h('select', {}, ...ai.claudeModels.map(m => h('option', { value: m }, m))); pick.value = ai.claudeModel; save.claudeModel = () => pick.value;
      out.push(h('p', {}, h('b', {}, 'Your questions and the notes Claude reads are sent to Anthropic'), ', also from an encrypted vault. Use is billed to your Claude Console account.'), h('label', { cls: 'field' }, h('span', {}, 'Model'), pick), ...secret('claudeKey', 'API key', ai.claudeKeySaved, 'Empty: use “ant auth login” or ANTHROPIC_API_KEY'));
    }
    if (p !== 'off') {
      const may = h('input', { type: 'checkbox', checked: ai.mayChange }), own = h('textarea', { rows: '2', maxlength: '8000', placeholder: 'For example: Answer in Hungarian.' }); own.value = ai.instructions; save.mayChange = () => may.checked; save.instructions = () => own.value;
      out.push(h('label', { cls: 'check' }, may, h('span', {}, 'It may change notes', h('small', { cls: 'muted' }, ' It cannot delete any. Each question can be undone.'))), h('label', { cls: 'field' }, h('span', {}, 'Your instructions, sent with every conversation'), own),
        h('details', {}, h('summary', {}, 'Fine tuning'), ...(p !== 'claude' ? [number('context', 'Context in tokens, if the server does not say', { min: '4096' }), number('temperature', 'Temperature', { min: '0', max: '2', step: '0.1' })] : []), number('maxSteps', 'Most steps for one question', { min: '1', max: '200' })));
    }
    return [h('p', {}, 'Ask about your notes, or let a language model sort, summarise and draw. The model can run on this computer, so nothing leaves it.'), form(p === 'off' ? 'Save' : 'Save and test', out, async () => {
      ai = await api.setAi(Object.fromEntries(Object.entries(save).map(([n, f]) => [n, f()]))); k.retrained();
      if (p === 'off') { draw(); return; }
      note.textContent = 'Saved. Asking the model to use a tool. The first answer can take a while…';
      let said: string;
      try { const r = await api.aiTest(); said = r.note ? `Saved. ${r.note}` : `Saved. The model works (${r.seconds} seconds).`; } catch (e) { note.textContent = 'Saved, but the test failed.'; ai = await api.ai(); throw e; }
      ai = await api.ai(); draw(); root.querySelector('.ai-set [role=status]')!.textContent = said;
    }), note];
  };
  const plugins = () => {
    const can = (p: PluginInfo) => (p.permissions.includes('write') ? 'It can read all your notes and change them.' : p.permissions.includes('read') ? 'It can read all your notes but not change them.' : 'It cannot see your notes, except the blocks it draws.');
    return [h('p', {}, 'Plugins add commands, panels and blocks. They run closed off from the page and the web.'), h('div', { cls: 'plugin-list' }, ...plugged.map(p => {
      const box: HTMLInputElement = h('input', { type: 'checkbox', checked: p.on, disabled: !!p.error, onchange: async () => {
        const on = box.checked;
        if (on && !p.bundled && !(await confirmBox(`Turn on “${p.name}”?`, `${can(p)} InkMap has not checked it, and the protection around plugins is not perfect. Turn it on only if you trust where it came from.`, 'Turn on', false))) { box.checked = false; return; }
        try { await api.setPlugin(p.id, on); p.on = on; await k.replugged(); } catch (e) { box.checked = p.on; toast((e as Error).message); }
      } });
      return h('label', { cls: 'check' }, box, h('span', {}, p.name, h('small', {}, p.error ? `Cannot be used. ${p.error}` : `${p.description} ${can(p)}`)));
    })), h('p', { cls: 'muted' }, `To add one, put its folder in ${dir} and reopen Settings.`)];
  };
  const shortcuts = () => {
    const err = h('p', { cls: 'error', role: 'alert' }), rows = h('div', { cls: 'keys' });
    const list = () => rows.replaceChildren(...ACTIONS.map(a => {
      const b = h('button', { type: 'button', 'aria-label': `${a.label}: ${k.keys.get(a.id) || 'no shortcut'}. Change`, onclick: () => { b.textContent = 'Press keys…'; b.setAttribute('aria-pressed', 'true'); err.textContent = ''; }, onblur: () => { b.textContent = k.keys.get(a.id) || 'None'; b.setAttribute('aria-pressed', 'false'); },
        onkeydown: (e: KeyboardEvent) => {
          if (b.getAttribute('aria-pressed') !== 'true' || e.key === 'Tab') return;
          e.preventDefault(); e.stopPropagation();
          const key = combo(e);
          if (!key) return;
          if (key !== 'Escape') { const why = k.keys.set(a.id, key === 'Backspace' || key === 'Delete' ? '' : key); if (why) { err.textContent = why + '.'; return; } err.textContent = ''; k.rekeyed(); }
          const n = [...rows.children].indexOf(b.parentElement!); list(); rows.children[n].querySelector('button')!.focus();
        } }, k.keys.get(a.id) || 'None');
      return h('div', {}, h('span', {}, a.label, a.canvas && h('small', {}, ' canvas')), b);
    }));
    list();
    return [h('details', {}, h('summary', {}, 'Change shortcuts'), h('p', { cls: 'muted' }, 'Choose one and press the new keys. Backspace removes it, Escape cancels. Kept in this browser.'), err, rows, h('button', { type: 'button', cls: 'txt', onclick: () => { k.keys.reset(); err.textContent = ''; k.rekeyed(); list(); } }, 'Reset all'))];
  };
  const recovery = () => {
    const pass = field('Password', 'password', { autocomplete: 'current-password', required: true }), out = h('div', {});
    return h('details', { open: !s.recovery }, h('summary', {}, 'Recovery key'), h('p', {}, s.recovery ? 'This vault has a recovery key. A new one replaces it.' : 'Make a recovery key to get back in if you forget your password. Without one, a forgotten password means the notes are lost.'),
      form(s.recovery ? 'Make a new recovery key' : 'Make a recovery key', [pass.el], async () => {
        const { code } = await api.recovery(pass.input.value); pass.input.value = ''; s.recovery = true;
        out.replaceChildren(h('p', {}, h('b', {}, 'Write this down and keep it away from this computer.'), ' It opens the vault like the password does, and it is not shown again.'), h('p', { cls: 'code' }, code),
          h('button', { type: 'button', cls: 'txt', onclick: () => void navigator.clipboard.writeText(code).then(() => toast('Copied.'), () => toast('Copying was blocked. Select the key and copy it.')) }, 'Copy'));
      }), out);
  };
  const autoLock = () => {
    const pick = h('select', { onchange: async () => { try { await api.autoLock(Number(pick.value)); s.autoLock = Number(pick.value); } catch (e) { toast((e as Error).message); pick.value = String(s.autoLock); } } },
      ...[...new Set([5, 15, 30, 60, 0, s.autoLock])].map(n => h('option', { value: String(n) }, n ? `After ${n} minutes` : 'Never')));
    pick.value = String(s.autoLock);
    return h('label', { cls: 'check' }, 'Lock when not used', pick);
  };
  const encryption = () => {
    if (s.state === 'plain') {
      const a = field('Password', 'password', { autocomplete: 'new-password', required: true, minlength: '8' }), b = field('Password again', 'password', { autocomplete: 'new-password', required: true });
      return [h('p', {}, 'Encrypts notes, drawings, attachments, history and names. The files can then be read only through InkMap, not by Obsidian or a text editor.'), h('p', {}, h('b', {}, 'A forgotten password cannot be recovered'), ' unless you make a recovery key, which InkMap offers next. The unencrypted files are deleted afterwards; copies in your backups or on a sync server’s version history stay as they are.'),
        form('Encrypt this vault', [a.el, b.el], async () => { if (a.input.value !== b.input.value) throw new Error('The passwords do not match'); await k.flush(); await api.encrypt(a.input.value); await k.changed('encrypted'); toast('The vault is encrypted.'); await redraw(); })];
    }
    const old = field('Current password', 'password', { autocomplete: 'current-password', required: true }), next = field('New password', 'password', { autocomplete: 'new-password', required: true, minlength: '8' }), off = field('Current password', 'password', { autocomplete: 'current-password', required: true });
    return [h('p', {}, 'This vault is encrypted. It also locks when InkMap’s server stops.'), autoLock(), h('div', { cls: 'row' }, h('button', { type: 'button', cls: 'primary', onclick: () => void k.lock() }, 'Lock now')), recovery(),
      h('details', {}, h('summary', {}, 'Change password'), form('Change password', [old.el, next.el], async () => { await api.password(old.input.value, next.input.value); toast('Password changed.'); draw(); })),
      h('details', {}, h('summary', {}, 'Turn encryption off'), h('p', {}, 'Writes all notes back as ordinary files.'), form('Decrypt this vault', [off.el], async () => { await k.flush(); await api.decrypt(off.input.value); await k.changed('decrypted'); toast('The vault is no longer encrypted.'); await redraw(); }, true))];
  };
  const sync = () => {
    const url = field('Folder address', 'url', { placeholder: 'https://cloud.example.org/remote.php/dav/files/you/InkMap', required: true, value: s.sync?.url ?? '' }), user = field('User name', 'text', { autocomplete: 'username', value: s.sync?.user ?? '' }),
      pass = field('Password', 'password', { autocomplete: 'off', placeholder: s.sync ? 'Unchanged' : 'Use an app password if you can' }), auto = h('input', { type: 'checkbox', checked: s.sync?.auto ?? true });
    const setup = form(s.sync ? 'Save' : 'Connect', [url.el, user.el, pass.el, h('label', { cls: 'check' }, auto, 'Sync every 5 minutes')], async () => {
      await api.setSync({ url: url.input.value.trim(), user: user.input.value, pass: pass.input.value, auto: auto.checked });
      await syncNow(k); await redraw();
    });
    if (!s.sync) return [h('p', {}, 'Keeps this vault the same on several computers through any WebDAV folder, such as Nextcloud. The password is stored on this computer in a file only you can read.'), setup];
    return [h('p', {}, s.sync.error ? `Last sync failed: ${s.sync.error}` : s.sync.last ? `Last synced ${new Date(s.sync.last).toLocaleString()}.` : 'Not synced yet.'), form('Sync now', [], async () => { await syncNow(k); await redraw(); }),
      h('details', {}, h('summary', {}, 'Connection'), setup, h('button', { type: 'button', cls: 'txt', onclick: async () => { await api.syncOff().catch(e => toast(e.message)); await redraw(); } }, 'Stop syncing on this computer'))];
  };
  draw();
  if (at) setTimeout(() => root.querySelector(at)?.scrollIntoView());
  await modal('Settings', () => [root], true);
}

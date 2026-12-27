import { api, ApiError } from './api.ts';
import { h, icon, toast } from './dom.ts';
import type { Status, SyncResult } from './types.ts';

type Child = Node | string | null | undefined | false;
/** Modal with a title and a close button. Resolves when it closes. */
export function modal(title: string, body: (close: () => void) => Child[], wide = false): Promise<void> {
  return new Promise(done => {
    const close = () => { d.close(); d.remove(); done(); };
    const d = h('dialog', { cls: `ask${wide ? ' wide' : ''}`, 'aria-label': title, oncancel: (e: Event) => { e.preventDefault(); close(); }, onclick: (e: MouseEvent) => { if (e.target === d) close(); } },
      h('div', { cls: 'modal-head' }, h('h2', {}, title), h('button', { type: 'button', cls: 'txt', onclick: close }, 'Close')), h('div', { cls: 'modal-body' }));
    d.querySelector('.modal-body')!.append(...body(close).filter((x): x is Node | string => !!x));
    document.body.append(d); d.showModal();
  });
}
/** Ask before something that cannot be undone. */
export function confirmBox(title: string, text: string, ok: string): Promise<boolean> {
  let yes = false;
  return modal(title, close => [h('p', {}, text), h('div', { cls: 'row' }, h('button', { type: 'button', onclick: close }, 'Cancel'), h('button', { type: 'button', cls: 'danger', onclick: () => { yes = true; close(); } }, ok))]).then(() => yes);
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

export function lockScreen(open: () => Promise<void>): HTMLElement {
  const pass = field('Password', 'password', { autocomplete: 'current-password', required: true });
  const el = h('div', { cls: 'lock' }, h('div', {}, icon('lock'), h('h1', {}, 'This vault is locked'),
    form('Unlock', [pass.el], async () => { await api.unlock(pass.input.value); pass.input.value = ''; await open(); })));
  setTimeout(() => pass.input.focus());
  return el;
}

export interface SettingsHooks {
  flush(): Promise<void>;
  /** Encryption was switched on or off, or notes came in from a sync. */
  changed(what: 'encrypted' | 'decrypted' | 'files'): Promise<void>;
  lock(): Promise<void>;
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

export async function settings(k: SettingsHooks) {
  let s: Status = await api.status();
  const root = h('div', { cls: 'settings' });
  const redraw = async () => { s = await api.status(); draw(); };
  const draw = () => {
    root.replaceChildren(
      h('section', {}, h('h3', {}, 'Handwriting'), ...handwriting()),
      h('section', {}, h('h3', {}, 'Encryption'), ...encryption()),
      h('section', {}, h('h3', {}, 'Sync'), ...sync()),
      h('section', {}, h('h3', {}, 'Vault folder'), h('p', {}, s.vault)));
  };
  const handwriting = () => {
    if (!s.model) return [h('p', {}, 'Handwriting can be read so that search finds it. This works on your computer, without sending anything out, but needs a model from Hugging Face (21 MB, one time).'), form('Download the model', [], async () => { await api.fetchModel(); k.reading.set(true); await redraw(); })];
    const box = h('input', { type: 'checkbox', checked: k.reading.on(), onchange: () => k.reading.set(box.checked) }), note = h('p', { cls: 'muted' }, 'Expect mistakes. Search allows for small ones, and captions always work.');
    return [h('label', { cls: 'check' }, box, 'Read handwriting as I write'), note, form('Read all notes now', [], async () => { const n = await k.reading.all((i, of) => { note.textContent = `Reading note ${i} of ${of}…`; }); note.textContent = n ? `Done. ${n} ${n === 1 ? 'note' : 'notes'} updated.` : 'Every note was already read.'; })];
  };
  const encryption = () => {
    if (s.state === 'plain') {
      const a = field('Password', 'password', { autocomplete: 'new-password', required: true, minlength: '8' }), b = field('Password again', 'password', { autocomplete: 'new-password', required: true });
      return [h('p', {}, 'Encrypts notes, drawings, attachments, history and names. The files can then be read only through InkMap, not by Obsidian or a text editor.'), h('p', {}, h('b', {}, 'A forgotten password cannot be recovered.'), ' The unencrypted files are deleted afterwards; copies in your backups or on a sync server’s version history stay as they are.'),
        form('Encrypt this vault', [a.el, b.el], async () => { if (a.input.value !== b.input.value) throw new Error('The passwords do not match'); await k.flush(); await api.encrypt(a.input.value); await k.changed('encrypted'); toast('The vault is encrypted.'); await redraw(); })];
    }
    const old = field('Current password', 'password', { autocomplete: 'current-password', required: true }), next = field('New password', 'password', { autocomplete: 'new-password', required: true, minlength: '8' }), off = field('Current password', 'password', { autocomplete: 'current-password', required: true });
    return [h('p', {}, 'This vault is encrypted. It locks when InkMap’s server stops.'), h('div', { cls: 'row' }, h('button', { type: 'button', cls: 'primary', onclick: () => void k.lock() }, 'Lock now')),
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
  await modal('Settings', () => [root], true);
}

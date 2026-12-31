import { qrSections, visualSection, type QrHooks } from './qrsetui.ts';
import { api, ApiError } from './api.ts';
import { h, icon, toast } from './dom.ts';
import { renderSVG } from 'uqr';
import { DAYS_AS, sayDay, showDay, showMoment } from './dates.ts';
import { cleanName, FONTS, hasFont, SIZES, WIDTHS, type Part } from './fonts.ts';
import { readPrefs, writePrefs } from './prefs.ts';
import { reader } from './proof.ts';
import { micError, micOf, mics, setMic, tryMic } from './dictate.ts';
import { languageName, languagePicker, languages, windowSpelling, type Spelling } from './spell.ts';
import { saveFile } from './stage.ts';
import { ACTIONS, combo, type Keys } from './keys.ts';
import { isMark, MARKS } from './links.ts';
import type { FolderList, AiShown, LanState, PluginInfo, Provider, Shelf, Status, SyncResult, SpeechState } from './types.ts';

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
/** A window to walk through the folders of the computer InkMap runs on, and choose a folder or a file. Null when it is closed without a choice. */
export function browse(o: { title: string; start?: string; file?: boolean; about?: string }): Promise<string | null> {
  let picked: string | null = null;
  return modal(o.title, close => {
    const at = h('input', { type: 'text', spellcheck: 'false', autocomplete: 'off', 'aria-label': o.file ? 'File or folder' : 'Folder' }), list = h('div', { cls: 'folders' }), err = h('p', { cls: 'error', role: 'alert' }), use = h('button', { type: 'button', cls: 'primary' }, o.file ? 'Use this file' : 'Use this folder');
    let run = 0, folder = '';
    const size = (n: number) => (n < 1e6 ? `${Math.max(1, Math.round(n / 1e3))} kB` : n < 1e9 ? `${(n / 1e6).toFixed(1)} MB` : `${(n / 1e9).toFixed(1)} GB`);
    const take = (p = at.value.trim()) => { if (!p || (o.file && p === folder)) { err.textContent = o.file ? 'Choose a file in the list, or type its path.' : 'Choose a folder first.'; return; } picked = p; close(); };
    const go = async (p: string, fallBack = false): Promise<void> => {
      const id = ++run; err.textContent = '';
      let f: FolderList;
      try { f = await api.folders(p, !!o.file); } catch (e) {
        if (id !== run) return;
        // What is set may be a file, or gone: begin in the folder above it, or at home.
        const up = p.replace(/[\\/]+[^\\/]*[\\/]*$/, '');
        if (fallBack && p) return go(up && up !== p ? up : '', true);
        err.textContent = (e as Error).message; return;
      }
      if (id !== run) return;
      folder = at.value = f.path; list.scrollTop = 0;
      const into = (name: string) => f.path.replace(/[\\/]$/, '') + (f.path.includes('\\') ? '\\' : '/') + name;
      const files = (f.files ?? []).map(x => { const b = h('button', { type: 'button', 'aria-pressed': 'false', onclick: () => { for (const y of list.querySelectorAll('[aria-pressed]')) y.setAttribute('aria-pressed', String(y === b)); at.value = into(x.name); }, ondblclick: () => take(into(x.name)) }, icon('note'), x.name, h('small', {}, size(x.size))); return b; });
      list.replaceChildren(...(f.up ? [h('button', { type: 'button', onclick: () => void go(f.up) }, icon('prev'), 'One folder up')] : []), ...f.dirs.map(d => h('button', { type: 'button', onclick: () => void go(into(d.name)) }, icon('folder'), d.name, d.git && h('small', {}, 'Git repository'))), ...files,
        ...(f.dirs.length + files.length ? [] : [h('p', { cls: 'muted' }, o.file ? 'Nothing in here.' : 'No folders in here.')]));
    };
    use.onclick = () => take();
    void go(o.start?.trim() ?? '', true);
    return [h('p', { cls: 'muted' }, o.about ?? (o.file ? 'Open folders with a click, then choose the file.' : 'Open folders with a click until you are in the one you want.')),
      h('form', { cls: 'row-left go', onsubmit: (e: Event) => { e.preventDefault(); void go(at.value); } }, at, h('button', { cls: 'txt' }, 'Go')), list, err, h('div', { cls: 'row' }, h('button', { type: 'button', onclick: close }, 'Cancel'), use)];
  }).then(() => picked);
}
/** A path field with a Browse button beside it. The button is left out where InkMap runs on another computer, whose folders must not be shown. */
function withBrowse(f: { input: HTMLInputElement; el: HTMLElement }, o: { title: string; file?: boolean; about?: string }, near = true): HTMLElement {
  if (!near) return f.el;
  return h('div', { cls: 'with-browse' }, f.el, h('button', { type: 'button', cls: 'txt browse', onclick: async () => { const p = await browse({ ...o, start: f.input.value }); if (p !== null) { f.input.value = p; f.input.dispatchEvent(new Event('input', { bubbles: true })); } } }, icon('folder'), 'Browse…'));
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
  /** Time tracking was turned on or off. */
  activityChanged?(): void;
  /** Encryption was switched on or off, or notes came in from a sync. */
  changed(what: 'encrypted' | 'decrypted' | 'files'): Promise<void>;
  lock(): Promise<void>;
  keys: Keys;
  rekeyed(): void;
  replugged(): Promise<void>;
  /** `light`, `dark` or `system`. */
  theme(v?: string): string;
  /** The font of the interface or of the notes; see fonts.ts. */
  font(part: Part, v?: string): string;
  /** Text size of notes in percent, and the width of a line; see fonts.ts. */
  size(v?: number): number;
  width(v?: string): string;
  /** How dates are shown; see dates.ts. */
  dates(k: 'date' | 'clock' | 'week', v?: string): string;
  /** Spell check in a browser. */
  spelling(v?: boolean): boolean;
  /** Grammar check while writing. */
  grammar(v?: boolean): boolean;
  /** Clean up dictated text with the assistant's model. */
  cleanUp(v?: boolean): boolean;
  /** Save everything; then the result loads the window again. */
  reload(): Promise<() => void>;
  /** Show the notes of another folder. The window loads again. */
  openFolder(path: string, make: boolean): Promise<void>;
  /** The style of the window; with a value it is changed. */
  look(v?: string): string;
  /** The visual editor: whether this InkMap has it, and whether pages open in it. */
  visual(v?: boolean): { there: boolean; on: boolean };
  /** The settings of the visual editor were changed: it starts anew to take them. */
  visualChanged(): void;
  /** QR copies of the open note or of a file. */
  qr: QrHooks;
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

/** The groups of the Settings window. Each section has the words people may search for that are not in it. */
const GROUPS: { name: string; has: Record<string, string> }[] = [
  { name: 'Look', has: { 'look-set': 'colour color dark mode night zoom bigger smaller typeface margin column compact', 'date-set': 'calendar format clock hour first day monday', 'focus-set': 'sidebar adhd distraction calm' } },
  { name: 'Writing', has: { 'spell-set': 'spelling grammar dictionary proofread language autocorrect', 'dictation-set': 'speech voice microphone talk recognition parakeet', 'handwriting-set': 'ocr recognition ink pen', 'markers-set': 'emoji icon tag', 'shortcuts-set': 'keyboard hotkey key binding' } },
  { name: 'Notes', has: { 'folder-set': 'vault git repository location path directory storage', 'backup-set': 'zip export restore copy', 'folders-set': 'path directory disk space room disc image iso temporary work folder storage full', 'activity-set': 'activitywatch time tracking hours spent issue project timer watcher', 'github-set': 'github token issues repository sync projects tracker', 'sync-set': 'webdav nextcloud cloud', 'encryption-set': 'password lock security recovery key privacy' } },
  { name: 'Devices', has: { 'lan-set': 'phone tablet network pair qr code wifi mobile', 'prefs-set': 'export import transfer move preferences json', 'reminders-set': 'notification alert due', 'clip-set': 'browser bookmark web page save' } },
  { name: 'QR copies', has: { 'qr-set': 'qr code repo2qr paper print sheet error correction chunk size square module disc', 'qr-note-set': 'page canvas ink properties front matter paper disc copy', 'qr-repo-set': 'repo2qr repository git folder archive zip bundle history files' } },
  { name: 'Visual editor', has: { 'visual-set': 'wysiwyg rich text markdown word processor vscode-markdown-wysiwyg', 'visual-write-set': 'wysiwyg markdown italic bullet list table autoformat paste office word tags links colour' } },
  { name: 'Add-ons', has: { 'ai-set': 'ai assistant model claude ollama lm studio llama chat', 'plugins-set': 'extension addon' } },
];
const groupOf = (section: string): string => GROUPS.find(g => section in g.has)?.name ?? GROUPS[0].name;
/** Text without case and accents, for searching. */
const plain = (s: string): string => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
/** The group shown last; it stays while the window is open. */
let group = GROUPS[0].name;
export async function settings(k: SettingsHooks, at = '') {
  let s: Status = await api.status();
  const { dir, list: plugged } = await api.plugins();
  let spell: Spelling | null = (await windowSpelling()?.get().catch(() => null)) ?? null;
  let ai = await api.ai(), lan: LanState | null = s.near ? await api.lan() : null, host = '';
  const sections = h('div', { cls: 'sections' }), tabs = h('nav', { 'aria-label': 'Groups of settings' }), none = h('p', { cls: 'muted', role: 'status', hidden: true });
  const find = h('input', { type: 'search', placeholder: 'Search settings', 'aria-label': 'Search settings', autocomplete: 'off', spellcheck: 'false', autofocus: matchMedia('(pointer: fine)').matches, oninput: () => { sort(); root.parentElement?.scrollTo(0, 0); },
    onkeydown: (e: KeyboardEvent) => { if (e.key === 'Escape' && find.value) { e.preventDefault(); e.stopPropagation(); find.value = ''; sort(); } } });
  const root = h('div', { cls: 'settings' }, h('div', { cls: 'settings-head' }, find, tabs), none, sections);
  if (at) group = groupOf(at.slice(1));
  tabs.append(...GROUPS.map(g => h('button', { type: 'button', onclick: () => { group = g.name; find.value = ''; sort(); root.parentElement?.scrollTo(0, 0); } }, g.name)));
  /** Show the sections of the chosen group, or those of all groups that hold every word searched for. */
  function sort() {
    const words = plain(find.value).split(/\s+/).filter(Boolean); let shown = 0;
    for (const x of [...sections.children] as HTMLElement[]) {
      const id = x.className, g = GROUPS.find(g => id in g.has)!, text = plain(`${g.name} ${x.textContent} ${g.has[id]}`), title = plain(x.querySelector('h3')!.textContent!);
      x.hidden = words.length ? !words.every(w => text.includes(w)) : g.name !== group;
      // What is named so comes before what only mentions it.
      x.style.order = String(words.length && !words.every(w => title.includes(w)) ? 100 + GROUPS.indexOf(g) : GROUPS.indexOf(g));
      if (!x.hidden) shown++;
      if (words.length) for (const d of x.querySelectorAll('details')) if (!d.open && !words.every(w => plain(d.querySelector('summary')!.textContent!).includes(w)) && words.some(w => plain(d.textContent!).includes(w) && !plain(x.textContent!.replace(d.textContent!, '')).includes(w))) d.open = true;
    }
    none.hidden = shown > 0; none.textContent = `No setting has “${find.value.trim()}” in it.`;
    [...tabs.children].forEach((b, i) => { if (!words.length && GROUPS[i].name === group) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); });
  }
  const redraw = async () => { s = await api.status(); draw(); };
  const draw = () => {
    sections.replaceChildren(
      h('section', { cls: 'folder-set' }, h('h3', {}, 'Notes folder'), ...folder()),
      h('section', { cls: 'look-set' }, h('h3', {}, 'Appearance'), ...appearance(), h('label', { cls: 'check' }, h('input', { type: 'checkbox', checked: k.look() === 'dense', onchange: (e: Event) => { k.look((e.target as HTMLInputElement).checked ? 'dense' : 'plain'); } }), 'Dense, industrial'), h('p', { cls: 'muted' }, 'Small controls, thin lines and little empty space, for large screens and a mouse. It works in light and dark.')),
      h('section', { cls: 'date-set' }, h('h3', {}, 'Dates'), ...dates()),
      h('section', { cls: 'spell-set' }, h('h3', {}, 'Spell check'), ...spelling()),
      h('section', { cls: 'visual-set' }, h('h3', {}, 'Visual editor'), ...(k.visual().there
        ? [h('label', { cls: 'check' }, h('input', { type: 'checkbox', checked: k.visual().on, onchange: (e: Event) => { k.visual((e.target as HTMLInputElement).checked); } }), 'Write pages in the visual editor'), h('p', { cls: 'muted' }, 'Shows a page as it will look. It is still saved as Markdown. “Visual” above the page switches too.')]
        : [h('p', { cls: 'muted' }, 'This InkMap was built without it, so pages are written as Markdown. To add it, run this in InkMap’s folder and start InkMap again:'), h('pre', { cls: 'path' }, 'git submodule update --init\nnpm run build')]),
        h('p', { cls: 'muted' }, 'The editor is that of the project vscode-markdown-wysiwyg, built into InkMap.')),
      ...(k.visual().there ? [visualSection(() => k.visualChanged())] : []),
      ...qrSections({ note: k.qr.note, copyNote: as => k.qr.copyNote(as), copyFile: (name, data, as) => k.qr.copyFile(name, data, as) }, s.near),
      h('section', { cls: 'focus-set' }, h('h3', {}, 'Focus'),
        ...([['calm', 'Short sidebar', 'Shows Now, Today, Tasks and search. “More” brings the rest back.'], ['was', 'Say when a note was last open', 'Only after a break of half an hour or more.'], ['dim', 'Dim all paragraphs but the one I write', 'In the Markdown editor.']] as const).map(([id, name, about]) => h('label', { cls: 'check' }, h('input', { type: 'checkbox', checked: k.want(id), onchange: (e: Event) => { k.want(id, (e.target as HTMLInputElement).checked); } }), h('span', {}, name, h('small', { cls: 'muted' }, ' ' + about)))),
        h('label', { cls: 'field' }, h('span', {}, 'Tabs that stay open'), h('select', { onchange: (e: Event) => { k.tabs(Number((e.target as HTMLSelectElement).value)); } }, ...[1, 3, 4, 6, 8, 10, 0].map(n => h('option', { value: String(n), selected: k.tabs() === n }, n ? String(n) : 'Any number')))),
        h('p', { cls: 'muted' }, 'When there are more, the one you have not used for longest is put away. It stays in the list at the end of the tab row. Pinned tabs do not count.')),
      h('section', { cls: 'dictation-set' }, h('h3', {}, 'Dictation'), ...dictation()),
      h('section', { cls: 'handwriting-set' }, h('h3', {}, 'Handwriting'), ...handwriting()),
      h('section', { cls: 'encryption-set' }, h('h3', {}, 'Encryption'), ...encryption()),
      h('section', { cls: 'lan-set' }, h('h3', {}, 'Other devices'), ...devices()),
      h('section', { cls: 'sync-set' }, h('h3', {}, 'Sync'), ...sync()),
      h('section', { cls: 'ai-set' }, h('h3', {}, 'Assistant'), ...assistant()),
      h('section', { cls: 'plugins-set' }, h('h3', {}, 'Plugins'), ...plugins()),
      h('section', { cls: 'shortcuts-set' }, h('h3', {}, 'Shortcuts'), ...shortcuts()),
      h('section', { cls: 'reminders-set' }, h('h3', {}, 'Reminders'), h('label', { cls: 'check' }, h('input', { type: 'checkbox', checked: k.remind.on, onchange: (e: Event) => { void k.remind.set((e.target as HTMLInputElement).checked).then(draw); } }), 'Remind me of tasks when they are due'),
        h('p', { cls: 'muted' }, 'Write “@2027-01-31 14:30” in a task; without a time you are reminded at 9:00. InkMap must be open, in the background is enough.'), k.remind.on && k.remind.blocked && h('p', { cls: 'error' }, k.remind.blocked)),
      h('section', { cls: 'markers-set' }, h('h3', {}, 'Markers'), ...markers()),
      h('section', { cls: 'clip-set' }, h('h3', {}, 'Web clipper'), ...clipper()),
      h('section', { cls: 'prefs-set' }, h('h3', {}, 'Settings as a file'), ...prefs()),
      h('section', { cls: 'backup-set' }, h('h3', {}, 'Backups'), ...backups()),
      h('section', { cls: 'folders-set' }, h('h3', {}, 'Folders for large files'), ...folders()),
      h('section', { cls: 'activity-set' }, h('h3', {}, 'Time tracking with ActivityWatch'), ...tracking()),
      h('section', { cls: 'github-set' }, h('h3', {}, 'GitHub'), ...githubSet()));
    sort();
  };
  const pickFolder = () => modal('Choose a notes folder', close => {
    const at = h('input', { type: 'text', spellcheck: 'false', autocomplete: 'off', 'aria-label': 'Folder' }), list = h('div', { cls: 'folders' }), about = h('p', { cls: 'muted', role: 'status' }), err = h('p', { cls: 'error', role: 'alert' }), use = h('button', { type: 'button', cls: 'primary' }, 'Use this folder');
    let shown = '', run = 0;
    const go = async (p: string) => {
      const id = ++run; err.textContent = '';
      let f: FolderList; try { f = await api.folders(p); } catch (e) { if (id === run) err.textContent = (e as Error).message; return; }
      if (id !== run) return;
      shown = at.value = f.path; list.scrollTop = 0;
      const into = (name: string) => f.path.replace(/[\\/]$/, '') + (f.path.includes('\\') ? '\\' : '/') + name;
      list.replaceChildren(...(f.up ? [h('button', { type: 'button', onclick: () => void go(f.up) }, icon('prev'), 'One folder up')] : []), ...f.dirs.map(d => h('button', { type: 'button', onclick: () => void go(into(d.name)) }, icon('folder'), d.name, d.git && h('small', {}, 'Git repository'))), ...(f.dirs.length ? [] : [h('p', { cls: 'muted' }, 'No folders in here.')]));
      about.textContent = [f.git && `${f.git.root === f.path ? 'This is a Git repository' : `Inside the Git repository ${f.git.root}`}${f.git.branch ? `, branch ${f.git.branch}` : ''}.`, f.notes ? `It has ${f.notes} Markdown ${f.notes === 1 ? 'file' : 'files'}.` : ''].filter(Boolean).join(' ');
    };
    const take = async () => {
      err.textContent = ''; const want = at.value.trim(); let make = false;
      if (want !== shown) { try { await api.folders(want); } catch (e) { if (!(e instanceof ApiError) || e.status !== 404) { err.textContent = (e as Error).message; return; } if (!(await confirmBox('Create this folder?', want, 'Create', false))) return; make = true; } }
      use.disabled = true;
      try { await k.openFolder(want, make); } catch (e) { err.textContent = (e as Error).message; use.disabled = false; }
    };
    use.onclick = () => void take();
    void go(s.vault);
    return [h('p', { cls: 'muted' }, 'Notes, drawings and files are kept in this folder. A Git repository or an Obsidian vault works too. To make a new folder, type its path.'),
      h('form', { cls: 'row-left go', onsubmit: (e: Event) => { e.preventDefault(); void go(at.value); } }, at, h('button', { cls: 'txt' }, 'Go')), list, about, err, h('div', { cls: 'row' }, h('button', { type: 'button', onclick: close }, 'Cancel'), use)];
  });
  const folder = (): Child[] => {
    if (!s.near) return [h('p', { cls: 'path' }, s.vault), h('p', { cls: 'muted' }, 'Choose another folder on the computer where InkMap runs.')];
    const { git, recent, given } = s.folder, open = async (p: string) => { try { await k.openFolder(p, false); } catch (e) { toast((e as Error).message); } };
    return [h('p', { cls: 'path' }, h('b', {}, s.vault)), git && h('p', { cls: 'muted path' }, `${git.root === s.vault ? 'A Git repository' : `Inside the Git repository ${git.root}`}${git.branch ? `, branch ${git.branch}` : ''}. InkMap saves the files; you commit them.`),
      h('div', { cls: 'row-left' }, h('button', { type: 'button', cls: 'primary', onclick: () => void pickFolder() }, icon('folder'), 'Browse…')),
      recent.length > 0 && h('div', { cls: 'recent' }, h('p', { cls: 'muted' }, 'Used before:'), ...recent.map(p => h('button', { type: 'button', cls: 'txt', onclick: () => void open(p) }, p))),
      h('p', { cls: 'muted' }, `Notes stay in the folder they are in; nothing is moved. Devices, sync and backups are set for each folder.${given ? ' InkMap was started with a folder of its own, so that one opens again next time.' : ''}`)];
  };
  const choice = (label: string, all: [string, string][], now: string, set: (v: string) => void) => { const p = h('select', { onchange: () => set(p.value) }, ...all.map(([v, l]) => h('option', { value: v }, l))); p.value = now; return h('label', { cls: 'field' }, h('span', {}, label), p); };
  const text = (): Child[] => {
    const out = h('output', {}), step = (n: number) => { k.size(SIZES[Math.max(0, Math.min(SIZES.length - 1, SIZES.indexOf(k.size()) + n))]); show(); };
    const less = h('button', { type: 'button', cls: 'txt', 'aria-label': 'Smaller text', onclick: () => step(-1) }, 'A−'), more = h('button', { type: 'button', cls: 'txt', 'aria-label': 'Larger text', onclick: () => step(1) }, 'A+'), back = h('button', { type: 'button', cls: 'txt', onclick: () => { k.size(100); show(); } }, 'Standard size');
    const show = () => { out.textContent = `${k.size()} %`; less.disabled = k.size() === SIZES[0]; more.disabled = k.size() === SIZES.at(-1); back.hidden = k.size() === 100; }; show();
    return [h('div', { cls: 'field', role: 'group', 'aria-label': 'Text size of the notes' }, h('span', {}, 'Text size of the notes'), h('div', { cls: 'stepper' }, less, out, more, back)),
      choice('Line width on a page', [['', 'Standard'], ...Object.entries(WIDTHS).map(([v, w]): [string, string] => [v, w.name])], k.width(), v => { k.width(v); })];
  };
  const dates = (): Child[] => {
    const now = new Date();
    return [choice('Show dates as', [['', 'Standard'], ...DAYS_AS.map((v): [string, string] => [v, sayDay(now, v)])], k.dates('date'), v => { k.dates('date', v); }),
      choice('Time of day', [['', 'Like this device'], ['24', '14:30'], ['12', '2:30 PM']], k.dates('clock'), v => { k.dates('clock', v); }),
      choice('A week starts on', [['1', 'Monday'], ['0', 'Sunday'], ['6', 'Saturday']], k.dates('week') || '1', v => { k.dates('week', v === '1' ? '' : v); }),
      h('p', { cls: 'muted' }, 'Your notes keep dates such as 2026-12-28, in due dates, properties and names of journal notes, so that sorting and other programs work. Only what you see changes, and the date that “Insert date and time” writes. Week numbers stay those of the ISO calendar.')];
  };
  const GRAMMAR = (): HTMLElement => {
    const off = ai.provider === 'off', box = h('input', { type: 'checkbox', checked: k.grammar(), disabled: off && !k.grammar(), onchange: () => { k.grammar(box.checked); } });
    return h('div', { cls: 'grammar' }, h('label', { cls: 'check' }, box, 'Mark grammar mistakes too'),
      h('p', { cls: 'muted' }, `After a pause, the assistant’s model reads the paragraph you just wrote. ${off ? 'No model is chosen yet: see Add-ons, Assistant.' : reader(ai)} Click a marked place to fix it, or press Ctrl+. there. This works on a page in Markdown, not in the visual editor, on cards or in notes with their own password.`),
      h('p', { cls: 'muted' }, '“Check spelling and grammar” in the note menu reads a whole page once. Both expect the languages chosen here.'));
  };
  const spelling = (): Child[] => {
    const bridge = windowSpelling(), s = spell;
    if (!bridge || !s) return [h('label', { cls: 'check' }, h('input', { type: 'checkbox', checked: k.spelling(), onchange: (e: Event) => { k.spelling((e.target as HTMLInputElement).checked); } }), 'Mark misspelled words while I write'), h('p', { cls: 'muted' }, 'Your browser marks the words. Choose its languages in the settings of the browser.'), languagePicker([], () => {}), GRAMMAR()];
    const said = h('p', { cls: 'muted', role: 'status' }), bad = h('p', { cls: 'error', role: 'alert' }), names = (l: string[]) => l.map(languageName).join(', '); let turn = 0;
    const show = (s: Spelling) => {
      said.textContent = !s.on ? '' : s.system ? 'This computer finds out the language by itself.' : [s.active.length ? `Words are marked in ${names(s.active)}.` : '', s.loading.length ? `The dictionary is still being fetched for ${names(s.loading)}.` : ''].filter(Boolean).join(' ');
      bad.textContent = s.failed.length ? `The dictionary could not be fetched for ${names(s.failed)}. Check the internet connection, then switch spell check off and on.` : '';
    };
    const set = async (on: boolean) => { const id = ++turn; said.textContent = 'One moment…'; bad.textContent = ''; try { const next = await bridge.set({ on, languages: languages() }); spell = next; if (id === turn) show(next); } catch { if (id === turn) { said.textContent = ''; bad.textContent = 'The languages could not be changed.'; } } };
    const box = h('input', { type: 'checkbox', checked: s.on, onchange: () => void set(box.checked) }); show(s);
    return [h('label', { cls: 'check' }, box, 'Mark misspelled words while I write'), languagePicker(s.known, () => void set(box.checked)), said, bad,
      h('p', { cls: 'muted' }, `${s.system ? '' : 'A word is right if it is right in any of these languages. Without a choice, those of this computer and English are used. The first time a language is used, its dictionary is fetched from Google. '}Checking happens on this computer; your text is not sent. Right-click a marked word for corrections.`), GRAMMAR()];
  };
  const prefs = (): Child[] => {
    const err = h('p', { cls: 'error', role: 'alert' }), f = h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: async () => {
      const file = f.files?.[0]; f.value = ''; err.textContent = ''; if (!file) return;
      try {
        if (file.size > 1e6) throw new Error('This is not a settings file from InkMap.');
        const r = readPrefs(await file.text(), localStorage), left = r.bad.length ? ` These cannot be used and stay as they are: ${r.bad.join(', ')}.` : '';
        if (!r.changes.length) { toast(`Nothing to change: this device already has these settings.${left}`); return; }
        if (!(await confirmBox('Use the settings from this file?', `This changes: ${r.changes.join(', ')}.${left} The window loads again. Your notes are not changed.`, 'Use them', false))) return;
        const go = await k.reload(); r.apply(); go();
      } catch (e) { err.textContent = (e as Error).message; }
    } });
    return [h('div', { cls: 'row-left' }, h('button', { type: 'button', cls: 'txt', onclick: () => saveFile(writePrefs(localStorage), 'InkMap settings.json', 'application/json') }, 'Save to a file'), h('button', { type: 'button', cls: 'txt', onclick: () => f.click() }, 'Load from a file…')), f, err,
      h('p', { cls: 'muted' }, 'Takes the look, fonts, text size, dates, languages, pens, shortcuts and layout switches of this device to another one. Not in the file: the notes folder, sync, backups, the assistant, paired devices, passwords, plugins, and reminders.')];
  };
  const appearance = (): Child[] => {
    const theme = h('select', { onchange: () => { k.theme(theme.value); } }, ...[['system', 'Like this device'], ['light', 'Light'], ['dark', 'Dark']].map(([v, l]) => h('option', { value: v }, l))); theme.value = k.theme();
    const font = (part: Part, label: string, plain: string): Child[] => {
      const now = k.font(part), note = h('p', { cls: 'muted', role: 'status', hidden: true }), name = h('input', { type: 'text', spellcheck: 'false', autocomplete: 'off', placeholder: 'For example: Atkinson Hyperlegible', onchange: () => {
        const n = cleanName(name.value); if (!n) return;
        name.value = n; k.font(part, '=' + n); note.hidden = hasFont(n); note.textContent = `“${n}” was not found on this device, so a similar font is shown.`;
      } });
      name.value = now.startsWith('=') ? now.slice(1) : '';
      const own = h('label', { cls: 'field', hidden: !name.value }, h('span', {}, 'Name of a font installed on this device'), name);
      const pick = h('select', { onchange: () => { own.hidden = pick.value !== '='; note.hidden = true; if (pick.value !== '=') k.font(part, pick.value); else name.focus(); } }, h('option', { value: '' }, plain), ...FONTS.map(f => h('option', { value: f.id }, f.name)), h('option', { value: '=' }, 'Another installed font…'));
      pick.value = name.value ? '=' : FONTS.some(f => f.id === now) ? now : '';
      return [h('label', { cls: 'field' }, h('span', {}, label), pick), own, note];
    };
    return [h('label', { cls: 'field' }, h('span', {}, 'Theme'), theme), ...font('ui', 'Font of the interface', 'Standard'), ...font('read', 'Font of the notes', 'Standard'), ...text(),
      h('div', { cls: 'sample' }, 'Your notes look like this: árvíztűrő tükörfúrógép 0123.', h('small', {}, 'Buttons and lists look like this.'))];
  };
  const devices = (): Child[] => {
    const l = lan; if (!l) return [h('p', { cls: 'muted' }, 'Devices are managed on the computer where InkMap runs.'), h('button', { type: 'button', cls: 'txt', onclick: () => { location.assign('/capture.html'); } }, 'Open the page for quick notes')];
    const turn = async (on: boolean) => { try { lan = await api.setLan(on); } catch (e) { toast((e as Error).message); } draw(); }, day = (n: number) => showDay(new Date(n));
    const out: Child[] = [h('label', { cls: 'check' }, h('input', { type: 'checkbox', checked: l.on, disabled: l.forced, onchange: (e: Event) => void turn((e.target as HTMLInputElement).checked) }), 'Let paired devices in this network use InkMap'),
      h('p', { cls: 'muted' }, l.on ? `The connection is encrypted. InkMap must run on this computer.${l.forced ? ' It was started with --lan.' : ''}` : 'For a tablet or phone in the same network. It stays on until you turn it off here.'), l.error && h('p', { cls: 'error' }, `${l.error}.`)];
    out.push(h('label', { cls: 'check' }, h('input', { type: 'checkbox', checked: l.tools, onchange: async (e: Event) => { try { lan = await api.setLanTools((e.target as HTMLInputElement).checked); } catch (x) { toast((x as Error).message); } draw(); } }), 'Blog, book, catalogs and disc writer on paired devices'),
      h('p', { cls: 'muted' }, 'With this, a paired phone or tablet can also write the blog and the book, make and search catalogs, write discs in the drive of this computer, and look through the folders of this computer to choose files. Without it, paired devices reach the notes only.'));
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
      ...(l.devices.length ? [h('p', {}, h('b', {}, 'Paired devices')), ...l.devices.map(d => h('div', { cls: 'mark-row device-row' }, h('span', {}, d.name, h('small', { cls: 'muted' }, ` paired ${day(d.made)}, last used ${day(d.seen)}`)),
        (() => { const i = h('input', { type: 'text', maxLength: 60, value: d.person ?? '', placeholder: 'Who uses it', 'aria-label': `Who uses ${d.name}`, title: 'This name signs the comments written on that device, and is who issues are given to', onchange: async () => { try { lan = await api.setDevice(d.id, { person: i.value }); } catch (x) { toast((x as Error).message); } } }); return i; })(),
        h('label', { cls: 'check', title: 'It can open and search everything, and change nothing' }, h('input', { type: 'checkbox', checked: !!d.read, onchange: async (e: Event) => { try { lan = await api.setDevice(d.id, { read: (e.target as HTMLInputElement).checked }); } catch (x) { toast((x as Error).message); } draw(); } }), 'May only read'),
        h('button', { type: 'button', cls: 'txt', 'aria-label': `Remove ${d.name}`, onclick: async () => { if (await confirmBox(`Remove “${d.name}”?`, 'It can no longer open your notes and has to be paired again.', 'Remove')) { lan = await api.dropDevice(d.id); draw(); } } }, 'Remove')))] : []));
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
      form('Save', [withBrowse(dir, { title: 'Folder for the daily copies' }, s.near), keep.el], async () => { await k.flush(); try { await api.backup(dir.input.value, Number(keep.input.value)); } finally { await redraw(); } })];
  };
  // The folders InkMap writes large things into. Each can be put on a disk that has the room.
  let work: { work: string; own: boolean; free: number } | null = s.near ? await api.workFolder().catch(() => null) : null;
  const gb = (n: number) => (n < 0 ? 'an unknown amount' : n >= 1e9 ? `${(n / 1e9).toFixed(1)} GB` : `${Math.round(n / 1e6)} MB`);
  const folders = (): Child[] => {
    if (!s.near || !work) return [h('p', { cls: 'muted' }, 'Folders are chosen on the computer where InkMap runs.')];
    const dir = field('Folder for disc images and the files of a burn', 'text', { value: work.own ? work.work : '', placeholder: work.own ? '' : `InkMap’s own: ${work.work}`, spellcheck: 'false', autocomplete: 'off' });
    return [h('p', { cls: 'muted' }, 'InkMap writes large files in a few places. Each of them can lie on any disk.'),
      h('p', { cls: work.free >= 0 && work.free < 5e9 ? 'error' : 'muted' }, `Disc tracks and images have 800 MB for a CD, 4.7 GB for a DVD and 25 GB for a Blu-ray. The disk of this folder has ${gb(work.free)} free${work.free >= 0 && work.free < 5e9 ? ', which is not enough for a DVD image' : ''}. InkMap looks at the room before it writes one, and refuses when it would not fit.`),
      form('Save', [withBrowse(dir, { title: 'Folder for disc images', about: 'Disc copies start here when they ask for a folder, and what a burn needs for a while is written here. Leave it empty for InkMap’s own folder.' }, true)], async () => { try { work = await api.setWorkFolder(dir.input.value.trim()); localStorage.removeItem('inkmap.disc.dir'); } finally { draw(); } }),
      h('p', { cls: 'muted' }, 'The other folders are set where they are used: the notes folder and the daily backups in this group, the speech model under Writing, the blog, the book and the catalogs each in their own view.')];
  };
  let gh = await api.github().catch(() => null);
  const githubSet = (): Child[] => {
    const about = h('p', { cls: 'muted' }, 'A project under Projects can keep its issues in step with the issues of a repository on GitHub. For that InkMap needs a token: on github.com under Settings, Developer settings, make a fine-grained token for the repository with the right to read and write Issues. It is kept on this computer in a file only you can read, outside the notes folder, and is sent to GitHub and nowhere else.');
    if (!s.near) return [about, h('p', { cls: 'muted' }, gh?.token ? 'A token is given. It is set on the computer where InkMap runs.' : 'The token is given on the computer where InkMap runs.')];
    const token = field(gh?.token ? 'A new token, to replace the one that is kept' : 'Token', 'password', { autocomplete: 'off', spellcheck: 'false', placeholder: gh?.token ? 'A token is kept' : 'github_pat_…' });
    return [about, form(gh?.token ? 'Replace' : 'Save', [token.el], async () => { try { gh = await api.setGithubToken(token.input.value.trim()); toast('The token is kept.'); } finally { draw(); } }),
      gh?.token ? h('div', { cls: 'row-left' }, h('button', { type: 'button', cls: 'txt', onclick: async () => { try { gh = await api.setGithubToken(''); } catch (x) { toast((x as Error).message); } draw(); } }, 'Forget the token')) : null];
  };
  let act = await api.activity().catch(() => null);
  const tracking = (): Child[] => {
    const about = h('p', { cls: 'muted' }, 'ActivityWatch is a free program that records on your own computer what you spend time on. With this on, InkMap tells it which note is open while you work in it, and Projects shows how long each issue took: in InkMap, and in other windows whose title names the key of the issue, such as INK-12 in an editor or a browser. Nothing leaves this computer.');
    if (!act) return [about, h('p', { cls: 'muted' }, 'It could not be asked about just now.')];
    if (!s.near) return [about, h('p', { cls: 'muted' }, act.on ? 'It is on. It is set on the computer where InkMap runs.' : 'It is turned on at the computer where InkMap runs.')];
    const url = field('Address of ActivityWatch', 'text', { value: act.url, spellcheck: 'false', autocomplete: 'off' });
    const set = async (o: { on?: boolean; url?: string }) => { try { act = await api.setActivity(o); k.activityChanged?.(); } catch (x) { toast((x as Error).message); } draw(); };
    return [about, h('label', { cls: 'check' }, h('input', { type: 'checkbox', checked: act.on, onchange: (e: Event) => void set({ on: (e.target as HTMLInputElement).checked }) }), 'Report the open note to ActivityWatch, and show the time spent on issues'),
      act.on ? h('p', { cls: act.reachable ? 'muted' : 'error', role: 'status' }, act.reachable ? `ActivityWatch ${act.version} answers at ${act.url}.` : `${act.error} It is free at activitywatch.net.`) : null,
      form('Save', [url.el], () => set({ url: url.input.value.trim() }))];
  };
  let hear: SpeechState | null = null;
  const dictation = (): HTMLElement[] => {
    const box = h('div', { cls: 'dictation' }), mb = (n: number) => Math.round(n / 1e6);
    const show = () => {
      const v = hear!, key = k.keys.get('dictate') || 'the key you choose under Shortcuts';
      if (!v.able) { box.replaceChildren(h('p', { cls: 'muted' }, 'Dictation is not available: the program for it, sherpa-onnx, has no build for this system or was left out by “npm install”.')); return; }
      if (v.busy) {
        box.replaceChildren(h('p', { role: 'status' }, `Downloading the speech model: ${mb(v.busy.done)} of ${mb(v.busy.of)} MB…`), h('progress', { value: String(v.busy.done), max: String(v.busy.of) }));
        setTimeout(() => { if (box.isConnected) void load(); }, 1000); return;
      }
      const dir = field('Folder of the model', 'text', { value: v.dir, placeholder: 'For example ~/models', spellcheck: 'false', autocomplete: 'off' });
      const choose = s.near ? h('details', {}, h('summary', {}, 'Use a model that is already here'), form('Use this folder', [withBrowse(dir, { title: 'Folder of the speech model', about: 'Choose the folder that holds the model, or one above it.' })], async () => { if (!dir.input.value.trim()) throw new Error('Give the folder first'); await api.speechDir(dir.input.value); await load(); }), h('p', { cls: 'muted' }, 'A folder above it will do; InkMap looks three levels deep.'), ...(v.dir ? [h('button', { type: 'button', cls: 'txt', onclick: async () => { await api.speechDir(''); await load(); } }, 'Go back to InkMap’s own folder')] : [])) : null;
      if (!v.ready) {
        box.replaceChildren(h('p', {}, `Hold ${key}, speak, and the text appears at the cursor. Your voice is recognised on this computer and never sent anywhere. It needs the speech model Parakeet Redux from Hugging Face (${mb(v.size)} MB, one time). It knows 25 European languages, English, Hungarian and German among them, and finds out by itself which one you speak.`),
          ...(v.error ? [h('p', { cls: 'error' }, `${v.error}.`)] : []), ...(s.near ? [form('Download the model', [], async () => { await api.fetchSpeech(); await load(); }), choose!] : [h('p', { cls: 'muted' }, 'Set it up on the computer where InkMap runs.')]));
        return;
      }
      const clean = h('input', { type: 'checkbox', checked: k.cleanUp(), disabled: !v.local && !k.cleanUp(), onchange: () => { k.cleanUp(clean.checked); } });
      box.replaceChildren(h('p', {}, `Hold ${key}, speak, and let go. A short press keeps listening until you press again; Escape discards. The text goes where the cursor is, or on a new card on the canvas. Sound is recognised on this computer and not kept.`),
        h('label', { cls: 'check' }, clean, 'Clean up what I say'),
        h('p', { cls: 'muted' }, `The assistant’s model leaves out “um”, repeated words and slips of the tongue, and makes lists of what you count off. It takes a few seconds more. ${v.local ? 'It runs on this computer, so nothing is sent out.' : 'This needs a model that runs on this computer: see Add-ons, Assistant.'} Notes with their own password are left out.`),
        mic(), ...(choose ? [choose] : []), happened());
    };
    /** What the last tries did, for finding out why one failed. */
    const happened = (): HTMLElement => {
      const out = h('pre', { cls: 'happened' }), d = h('details', { ontoggle: async () => { if (d.open) out.textContent = (await api.speechNoted().catch(() => ({ text: '' }))).text || 'Nothing yet.'; } },
        h('summary', {}, 'What the last tries did'), h('p', { cls: 'muted' }, 'Each try is noted step by step in a file on this computer: the microphone, how loud it was, how long the model took. Neither the sound nor the words are kept.'), out);
      return d;
    };
    /** Which microphone listens, and a way to find out whether it hears. */
    const mic = (): HTMLElement => {
      const pick = h('select', { 'aria-label': 'Microphone', onchange: () => setMic(pick.value) }, h('option', { value: '' }, 'The one of the system')), bar = h('progress', { max: '1', value: '0', hidden: true, 'aria-label': 'Loudness' }), out = h('p', { cls: 'muted', role: 'status' });
      void mics().then(list => { pick.append(...list.map(m => h('option', { value: m.id, selected: m.id === micOf() }, m.name))); if (micOf() && !list.some(m => m.id === micOf())) pick.append(h('option', { value: micOf(), selected: true }, 'A microphone that is not connected now')); });
      const go = h('button', { type: 'button', cls: 'txt', onclick: async () => {
        go.disabled = true; bar.hidden = false; out.className = 'muted'; out.textContent = 'Say a sentence now…';
        try {
          const r = await tryMic(5000, m => { bar.value = m; });
          bar.hidden = true; out.textContent = 'Writing it down…';
          out.className = r.text ? '' : 'error';
          out.textContent = r.text ? `Understood: “${r.text}”` : r.alive ? 'Sound came in, but no words. Speak closer, or choose another microphone.' : 'No sound came from this microphone. It may be muted in the system’s sound settings, or it is the wrong one.';
          // Names of microphones are only told after the first use.
          if (pick.options.length < 2) void mics().then(list => pick.append(...list.map(m => h('option', { value: m.id }, m.name))));
        } catch (e) { bar.hidden = true; out.className = 'error'; out.textContent = e instanceof ApiError ? e.message : micError(e); }
        finally { go.disabled = false; }
      } }, 'Try it for five seconds');
      return h('div', { cls: 'mic' }, h('label', { cls: 'field' }, h('span', {}, 'Microphone'), pick), h('div', { cls: 'row-left' }, go, bar), out);
    };
    const load = async () => { try { hear = await api.speech(); show(); } catch (e) { box.replaceChildren(h('p', { cls: 'error' }, (e as Error).message)); } };
    if (hear) show(); void load();
    return [box];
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
    if (p === 'llamacpp') out.push(withBrowse(text('llamaBinary', 'llama-server program', { placeholder: 'llama-server from the PATH' }), { title: 'The llama-server program', file: true }, s.near), withBrowse(text('modelsDir', 'Folder with .gguf models', { placeholder: '/home/you/.lmstudio/models' }), { title: 'Folder with .gguf models' }, s.near), model('llamaModel', 'Model file', 'Save the folder first, then choose'), number('gpuLayers', 'Layers on the graphics card', { placeholder: 'Automatic', min: '0', max: '999' }),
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
    return [h('p', {}, s.sync.error ? `Last sync failed: ${s.sync.error}` : s.sync.last ? `Last synced ${showMoment(new Date(s.sync.last))}.` : 'Not synced yet.'), form('Sync now', [], async () => { await syncNow(k); await redraw(); }),
      h('details', {}, h('summary', {}, 'Connection'), setup, h('button', { type: 'button', cls: 'txt', onclick: async () => { await api.syncOff().catch(e => toast(e.message)); await redraw(); } }, 'Stop syncing on this computer'))];
  };
  draw();
  if (at) setTimeout(() => sections.querySelector(at)?.scrollIntoView({ block: 'center' }));
  await modal('Settings', () => [root], true);
}

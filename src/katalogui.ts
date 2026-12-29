/** Catalogs of files on discs and other devices: the list of catalogs, searching in them, looking around and counting. */
import { api } from './api.ts';
import { h, icon, toast } from './dom.ts';
import { folderOf, nameOf, sizeText, type Criteria, type FileRow, type Found, type Storage, type TextHow, type TextIn } from './katalog.ts';
import { browse, confirmBox, modal } from './settings.ts';
import type { KatalogState } from './types.ts';

type Tab = 'catalogs' | 'search' | 'explore' | 'statistics' | 'devices' | 'tags';
const KINDS = ['', 'Image', 'Audio', 'Video', 'Text'] as const;
const day = (ms: number) => new Date(ms).toLocaleDateString([], { dateStyle: 'medium' });
const select = <T extends string>(all: readonly (readonly [T, string])[], value: T, on: (v: T) => void, label: string) => { const s = h('select', { 'aria-label': label, onchange: () => on(s.value as T) }, ...all.map(([v, text]) => h('option', { value: v, selected: v === value }, text))); return s; };
const put = (el: HTMLElement, ...kids: (Node | string | false | null)[]) => el.replaceChildren(...kids.filter((k): k is Node | string => !!k));
const field = (label: string, input: HTMLElement) => h('label', { cls: 'field' }, h('span', {}, label), input);

export class KatalogView {
  el = h('section', { cls: 'katalog', 'aria-label': 'Catalogs' });
  private fail: (e: unknown) => void;
  private state: KatalogState | null = null;
  private tab: Tab = 'catalogs';
  private body = h('div', { cls: 'katalog-body' });
  /** What the search form holds, kept while other tabs are looked at. */
  private c: Criteria = { how: 'All Words', where: 'File names only' };
  private within = ''; private dup = false; private found: { rows: Found[]; total: number; size?: number; what: string } | null = null;
  private at = { name: '', folder: '' };
  private busy = false;
  constructor(fail: (e: unknown) => void) { this.fail = fail; }
  async load() {
    try { this.state = await api.katalog(); } catch (e) { this.state = null; this.el.replaceChildren(h('div', { cls: 'blog-empty' }, h('h1', {}, 'Catalogs'), h('p', {}, (e as Error).message))); return; }
    this.draw();
  }
  private names() { return this.state?.catalogs.map(c => c.name) ?? []; }
  private draw() {
    const s = this.state; if (!s) return;
    if (!s.dir) {
      this.el.replaceChildren(h('div', { cls: 'blog-empty' }, icon('catalog'), h('h1', {}, 'Know what is on every disc'), h('p', {}, 'A catalog is the list of files on a disc, stick or folder. With catalogs you search what you have while the devices are in a drawer. Choose a folder to keep the catalogs in; a collection made with Katalog works as it is.'),
        h('button', { type: 'button', cls: 'primary', onclick: () => void this.choose() }, icon('folder'), 'Browse…')));
      return;
    }
    const tabs = h('div', { cls: 'blog-chips', role: 'tablist' }, ...([['catalogs', 'Catalogs'], ['search', 'Search'], ['explore', 'Explore'], ['statistics', 'Statistics'], ['devices', 'Devices'], ['tags', 'Tags']] as [Tab, string][]).map(([v, label]) => h('button', { type: 'button', role: 'tab', 'aria-selected': String(this.tab === v), 'aria-pressed': String(this.tab === v), onclick: () => { this.tab = v; this.draw(); } }, label)));
    this.el.replaceChildren(h('header', { cls: 'blog-bar' }, h('h1', {}, 'Catalogs'), h('button', { type: 'button', cls: 'txt blog-dir', title: `${s.dir}\nChoose another folder`, onclick: () => void this.choose() }, icon('folder'), h('span', {}, s.dir.split(/[\\/]/).pop()!)), tabs, h('span', { cls: 'grow' }),
      h('button', { type: 'button', cls: 'primary', onclick: () => void this.create() }, icon('plus'), 'New catalog')), this.body);
    if (this.tab === 'catalogs') this.drawCatalogs(); else if (this.tab === 'search') this.drawSearch(); else if (this.tab === 'explore') void this.drawExplore(); else if (this.tab === 'devices') this.drawDevices(); else if (this.tab === 'tags') this.drawTags(); else void this.drawStatistics();
  }
  private rows(files: (FileRow & { catalog?: string })[], withCatalog: boolean): HTMLElement {
    return h('table', { cls: 'katalog-table' }, h('thead', {}, h('tr', {}, h('th', {}, 'Name'), h('th', {}, 'Folder'), h('th', { cls: 'num' }, 'Size'), h('th', {}, 'Changed'), withCatalog && h('th', {}, 'Catalog'))),
      h('tbody', {}, ...files.map(f => h('tr', {}, h('td', {}, nameOf(f.path)), h('td', { cls: 'muted' }, folderOf(f.path)), h('td', { cls: 'num' }, sizeText(f.size)), h('td', { cls: 'muted' }, f.date.slice(0, 16)), withCatalog && h('td', {}, f.catalog ?? '')))));
  }

  // ---- the list of catalogs ---------------------------------------------------
  private drawCatalogs() {
    const s = this.state!, total = s.catalogs.reduce((n, c) => n + c.totalFileSize, 0), count = s.catalogs.reduce((n, c) => n + c.fileCount, 0);
    if (!s.catalogs.length) { this.body.replaceChildren(h('p', { cls: 'muted katalog-none' }, 'No catalogs yet. Connect a disc or a stick and choose “New catalog”.')); return; }
    const act = (label: string, title: string, run: () => void) => h('button', { type: 'button', cls: 'txt', title, disabled: this.busy, onclick: run }, label);
    this.body.replaceChildren(h('p', { cls: 'muted' }, `${s.catalogs.length} ${s.catalogs.length === 1 ? 'catalog' : 'catalogs'}, ${count.toLocaleString()} files, ${sizeText(total)}.`),
      h('table', { cls: 'katalog-table' }, h('thead', {}, h('tr', {}, h('th', {}, 'Catalog'), h('th', {}, 'Lists'), h('th', { cls: 'num' }, 'Files'), h('th', { cls: 'num' }, 'Size'), h('th', {}, 'Kind'), h('th', {}, 'Device'), h('th', {}, 'Listed on'), h('th', {}))),
        h('tbody', {}, ...s.catalogs.map(c => h('tr', {}, h('td', {}, h('b', {}, c.name)), h('td', { cls: 'muted' }, c.sourcePath), h('td', { cls: 'num' }, c.fileCount.toLocaleString()), h('td', { cls: 'num' }, sizeText(c.totalFileSize)), h('td', {}, c.fileType || 'All files'), h('td', {}, c.storage), h('td', { cls: 'muted' }, day(c.updated)),
          h('td', { cls: 'katalog-acts' }, act('Explore', 'Look into its folders', () => { this.at = { name: c.name, folder: '' }; this.tab = 'explore'; this.draw(); }), act('Update', 'List its folder again; the device has to be connected', () => void this.update(c.name)), act('Remove', 'Take it out of the collection', () => void this.remove(c.name))))))));
  }
  private async work(what: string, run: () => Promise<KatalogState>) {
    if (this.busy) return;
    this.busy = true; toast(what);
    try { this.state = await run(); } catch (e) { this.fail(e); } finally { this.busy = false; this.draw(); }
  }
  private update(name: string) { return this.work(`Listing the files of “${name}” again…`, () => api.katalogScan({ name, again: true })); }
  private async remove(name: string) {
    if (!(await confirmBox(`Remove the catalog “${name}”?`, 'The files it lists are not touched. The catalog file is moved to the folder “removed” inside the collection, from where you can put it back.', 'Remove'))) return;
    await this.work('Removing…', () => api.katalogRemove(name));
  }
  private async choose() {
    const dir = await browse({ title: 'Folder for your catalogs', start: this.state?.dir, about: 'One file is kept here for every catalog. A collection folder of Katalog can be chosen as it is.' });
    if (dir === null) return;
    try { this.state = await api.katalogDir(dir); this.found = null; this.at = { name: '', folder: '' }; this.draw(); } catch (e) { this.fail(e); }
  }
  private create() {
    return modal('New catalog', close => {
      const source = h('input', { type: 'text', spellcheck: 'false', autocomplete: 'off', placeholder: 'The disc, stick or folder to list' }), name = h('input', { type: 'text', placeholder: 'For example: Photos 2024, disc 3' }), storage = h('input', { type: 'text', placeholder: 'Where it is kept, for example: blue box' });
      const kind = select(KINDS.map(k => [k, k || 'All files'] as const), '', () => {}, 'Kind of files'), hidden = h('input', { type: 'checkbox' }), links = h('input', { type: 'checkbox' }), error = h('p', { cls: 'error' }), go = h('button', { type: 'button', cls: 'primary' }, 'List the files');
      const pick = h('button', { type: 'button', cls: 'txt browse', onclick: async () => { const p = await browse({ title: 'What to list', start: source.value }); if (p !== null) { source.value = p; if (!name.value.trim()) name.value = p.split(/[\\/]/).filter(Boolean).pop() ?? ''; } } }, icon('folder'), 'Browse…');
      go.onclick = async () => {
        error.textContent = ''; if (!source.value.trim() || !name.value.trim()) { error.textContent = 'Choose what to list, and give the catalog a name.'; return; }
        go.disabled = true; go.textContent = 'Listing the files…';
        try { this.state = await api.katalogScan({ name: name.value.trim(), source: source.value.trim(), fileType: kind.value, includeHidden: hidden.checked, includeSymblinks: links.checked, storage: storage.value.trim() }); close(); this.tab = 'catalogs'; this.draw(); }
        catch (e) { error.textContent = (e as Error).message; go.disabled = false; go.textContent = 'List the files'; }
      };
      return [h('p', { cls: 'muted' }, 'InkMap reads the names, sizes and dates of the files, never what is in them, and writes them into the catalog.'),
        h('div', { cls: 'with-browse' }, field('What to list', source), pick), field('Name of the catalog', name), field('Device', storage), field('Kind of files', kind),
        h('label', { cls: 'check' }, hidden, 'Also hidden files and folders'), h('label', { cls: 'check' }, links, 'Follow links to other folders'), error, h('div', { cls: 'row' }, h('button', { type: 'button', onclick: close }, 'Cancel'), go)];
    });
  }

  // ---- searching ----------------------------------------------------------------------
  private drawSearch() {
    const c = this.c, names = this.names(), tagNames = [...new Set((this.state?.tags ?? []).map(t => t.tag))].sort(), past = this.state?.searches ?? [];
    const describe = (p: Criteria) => [p.text?.trim(), p.type, p.tag && `tag ${p.tag}`, p.duplicates && 'duplicates', (p.sizeMin !== undefined || p.sizeMax !== undefined) && 'by size', (p.dateMin || p.dateMax) && 'by date'].filter(Boolean).join(', ') || 'everything';
    const text = h('input', { type: 'search', value: c.text ?? '', placeholder: 'Words in the name', 'aria-label': 'Words to find', oninput: () => { c.text = text.value; } });
    const num = (v: number | undefined, on: (n: number | undefined) => void, label: string) => { const i = h('input', { type: 'number', min: '0', step: 'any', value: v === undefined ? '' : String(v / 1e6), 'aria-label': label, placeholder: 'MB', oninput: () => on(i.value === '' ? undefined : Math.round(Number(i.value) * 1e6)) }); return i; };
    const date = (v: string | undefined, on: (s: string | undefined) => void, label: string) => { const i = h('input', { type: 'date', value: (v ?? '').replace(/\//g, '-'), 'aria-label': label, oninput: () => on(i.value ? i.value.replace(/-/g, '/') : undefined) }); return i; };
    const dup = h('input', { type: 'checkbox', checked: this.dup, onchange: () => { this.dup = dup.checked; } });
    const a = h('select', { 'aria-label': 'First catalog' }, ...names.map(n => h('option', {}, n))), b = h('select', { 'aria-label': 'Second catalog' }, ...names.map((n, i) => h('option', { selected: i === 1 }, n)));
    const run = async () => {
      try { const r = await api.katalogSearch({ ...c, ...(this.dup && { duplicates: { name: true, size: true } }) }, this.within ? [this.within] : []); this.found = { ...r, what: this.dup ? 'files that are there more than once, with the same name and size' : 'files' }; this.state = await api.katalog().catch(() => this.state); this.drawSearch(); } catch (e) { this.fail(e); }
    };
    const compare = async () => { try { const r = await api.katalogDifferences(a.value, b.value, { name: true, size: true }); this.found = { ...r, what: `files that only one of “${a.value}” and “${b.value}” has, by name and size` }; this.drawSearch(); } catch (e) { this.fail(e); } };
    const f = this.found;
    put(this.body,
      h('form', { cls: 'katalog-form', onsubmit: (e: Event) => { e.preventDefault(); void run(); } }, text,
        select<TextHow>([['All Words', 'All words'], ['Any Word', 'Any word'], ['Exact Phrase', 'Exact phrase'], ['Begins With', 'Begins with']], c.how ?? 'All Words', v => { c.how = v; }, 'How the words have to fit'),
        select<TextIn>([['File names only', 'In file names'], ['Folder path only', 'In folder paths'], ['Files and Folder paths', 'In both']], c.where ?? 'File names only', v => { c.where = v; }, 'Where to look'),
        select(KINDS.map(k => [k, k || 'Any kind'] as const), c.type ?? '', v => { c.type = v; }, 'Kind of files'),
        select([['', 'All catalogs'] as const, ...names.map(n => [n, n] as const)], this.within, v => { this.within = v; }, 'Which catalog'),
        h('span', { cls: 'katalog-range' }, 'Size', num(c.sizeMin, n => { c.sizeMin = n; }, 'Smallest size in MB'), '–', num(c.sizeMax, n => { c.sizeMax = n; }, 'Largest size in MB')),
        h('span', { cls: 'katalog-range' }, 'Changed', date(c.dateMin, s => { c.dateMin = s; }, 'From this day'), '–', date(c.dateMax, s => { c.dateMax = s; }, 'To this day')),
        tagNames.length > 0 && select([['', 'Any tag'] as const, ...tagNames.map(t => [t, `Tag: ${t}`] as const)], c.tag ?? '', v => { c.tag = v || undefined; }, 'Tag on the folder'),
        h('label', { cls: 'check' }, dup, 'Only duplicates'), h('button', { cls: 'primary' }, icon('search'), 'Search')),
      past.length > 0 && h('div', { cls: 'katalog-form' }, h('span', { cls: 'muted' }, 'Searched before:'), ...past.slice(0, 8).map(p => h('button', { type: 'button', cls: 'txt', onclick: () => { this.c = { how: 'All Words', where: 'File names only', ...p, duplicates: undefined }; this.dup = !!p.duplicates; this.drawSearch(); void run(); } }, describe(p)))),
      names.length > 1 && h('div', { cls: 'katalog-form' }, h('span', { cls: 'muted' }, 'What two catalogs do not share:'), a, b, h('button', { type: 'button', cls: 'txt', onclick: () => void compare() }, 'Compare')),
      f ? h('p', { cls: 'muted' }, `${f.total.toLocaleString()} ${f.what}${f.size !== undefined ? `, ${sizeText(f.size)}` : ''}${f.total > f.rows.length ? `. The first ${f.rows.length.toLocaleString()} are shown.` : '.'}`) : h('p', { cls: 'muted' }, 'Search finds files by name in every catalog, also while their devices are not connected.'),
      f && f.rows.length ? this.rows(f.rows, true) : null);
  }

  // ---- looking around ----------------------------------------------------------------
  private async drawExplore() {
    const names = this.names();
    if (!names.length) { this.body.replaceChildren(h('p', { cls: 'muted katalog-none' }, 'No catalogs yet.')); return; }
    if (!names.includes(this.at.name)) this.at = { name: names[0], folder: '' };
    const { name } = this.at, pick = select(names.map(n => [n, n] as const), name, v => { this.at = { name: v, folder: '' }; void this.drawExplore(); }, 'Catalog');
    try {
      const l = await api.katalogExplore(name, this.at.folder), here = this.at.folder || l.root, inside = here.startsWith(l.root) ? here.slice(l.root.length).split('/').filter(Boolean) : [];
      if (this.tab !== 'explore' || this.at.name !== name) return;
      const go = (folder: string) => { this.at = { name, folder }; void this.drawExplore(); };
      const crumbs = h('nav', { cls: 'katalog-crumbs', 'aria-label': 'Where you are' }, h('button', { type: 'button', cls: 'txt', onclick: () => go('') }, l.root), ...inside.flatMap((part, i) => [h('span', { cls: 'muted' }, '/'), h('button', { type: 'button', cls: 'txt', onclick: () => go(`${l.root.replace(/\/$/, '')}/${inside.slice(0, i + 1).join('/')}`) }, part)]));
      put(this.body, h('div', { cls: 'katalog-form' }, pick, crumbs),
        h('div', { cls: 'katalog-folders' }, ...l.folders.map(d => h('button', { type: 'button', onclick: () => go(d.path) }, icon('folder'), h('span', {}, d.name), h('small', {}, `${d.files.toLocaleString()} files · ${sizeText(d.size)}`)))),
        l.files.length ? this.rows(l.files, false) : !l.folders.length ? h('p', { cls: 'muted' }, 'Nothing is listed in this folder.') : null);
    } catch (e) { this.body.replaceChildren(h('div', { cls: 'katalog-form' }, pick), h('p', { cls: 'error' }, (e as Error).message)); }
  }

  // ---- the devices the catalogs lie on ----------------------------------------------------------
  private drawDevices() {
    const list = this.state?.storage ?? [];
    const edit = (d?: Storage) => modal(d ? `Device “${d.name}”` : 'New device', close => {
      const f = (label: string, value: string, placeholder = '') => { const i = h('input', { type: 'text', value, placeholder }); return { i, el: field(label, i) }; };
      const name = f('Name', d?.name ?? '', 'For example: Backup disc 3'), type = f('Kind', d?.type ?? '', 'DVD, USB stick, hard disk …'), location = f('Where it is kept', d?.location ?? '', 'Blue box, shelf 2'), where = f('Path when it is connected', d?.path ?? '', 'So that its free room can be measured'), label = f('Label', d?.label ?? ''), comment = f('Note', d?.comment ?? ''), error = h('p', { cls: 'error' });
      const pick = h('button', { type: 'button', cls: 'txt browse', onclick: async () => { const p = await browse({ title: 'Where the device is connected', start: where.i.value }); if (p !== null) where.i.value = p; } }, icon('folder'), 'Browse…');
      const save = async () => { try { this.state = await api.katalogStorage({ id: d?.id, name: name.i.value, type: type.i.value, location: location.i.value, path: where.i.value.trim(), label: label.i.value, comment: comment.i.value }); close(); this.draw(); } catch (e) { error.textContent = (e as Error).message; } };
      return [name.el, type.el, location.el, h('div', { cls: 'with-browse' }, where.el, pick), label.el, comment.el, error, h('div', { cls: 'row' }, h('button', { type: 'button', onclick: close }, 'Cancel'), h('button', { type: 'button', cls: 'primary', onclick: () => void save() }, 'Save'))];
    });
    const remove = async (d: Storage) => { if (!(await confirmBox(`Remove the device “${d.name}” from the list?`, 'Its catalogs stay as they are.', 'Remove'))) return; try { this.state = await api.katalogStorage({ id: d.id, remove: true }); this.draw(); } catch (e) { this.fail(e); } };
    put(this.body, h('div', { cls: 'katalog-form' }, h('span', { cls: 'muted' }, 'The discs, sticks and drives your catalogs lie on, with where each is kept and how much room it has.'), h('button', { type: 'button', cls: 'txt', onclick: () => void edit() }, 'Add a device…')),
      list.length > 0 && h('table', { cls: 'katalog-table' }, h('thead', {}, h('tr', {}, h('th', {}, 'Device'), h('th', {}, 'Kind'), h('th', {}, 'Kept'), h('th', { cls: 'num' }, 'Size'), h('th', { cls: 'num' }, 'Free'), h('th', {}, 'Catalogs'), h('th', {}))),
        h('tbody', {}, ...list.map(d => h('tr', {}, h('td', {}, h('b', {}, d.name), d.comment && h('div', { cls: 'muted' }, d.comment)), h('td', {}, d.type), h('td', {}, d.location), h('td', { cls: 'num' }, d.total ? sizeText(d.total) : ''), h('td', { cls: 'num' }, d.total ? sizeText(d.free) : ''),
          h('td', { cls: 'muted' }, (this.state?.catalogs ?? []).filter(c => c.storage === d.name).map(c => c.name).join(', ')),
          h('td', { cls: 'katalog-acts' }, h('button', { type: 'button', cls: 'txt', onclick: () => void edit(d) }, 'Change'), h('button', { type: 'button', cls: 'txt', title: 'Measure its room again; it has to be connected', onclick: async () => { try { this.state = await api.katalogStorage(d); this.draw(); } catch (e) { this.fail(e); } } }, 'Measure'), h('button', { type: 'button', cls: 'txt', onclick: () => void remove(d) }, 'Remove')))))));
  }

  // ---- tags on folders --------------------------------------------------------------------------
  private drawTags() {
    const tags = this.state?.tags ?? [], folder = h('input', { type: 'search', placeholder: 'A folder as a catalog lists it, for example /media/disc/photos', 'aria-label': 'Folder' }), tag = h('input', { type: 'search', placeholder: 'Tag', 'aria-label': 'Tag', list: 'katalog-tags' });
    const add = async () => { try { this.state = await api.katalogTag(folder.value, tag.value); this.draw(); } catch (e) { this.fail(e); } };
    put(this.body, h('p', { cls: 'muted' }, 'A tag on a folder marks every file under it. Search can then be kept to one tag, across all catalogs.'),
      h('form', { cls: 'katalog-form', onsubmit: (e: Event) => { e.preventDefault(); void add(); } }, folder, tag, h('datalist', { id: 'katalog-tags' }, ...[...new Set(tags.map(t => t.tag))].map(t => h('option', { value: t }))), h('button', { cls: 'primary' }, 'Add the tag')),
      tags.length > 0 && h('table', { cls: 'katalog-table' }, h('thead', {}, h('tr', {}, h('th', {}, 'Tag'), h('th', {}, 'Folder'), h('th', {}))), h('tbody', {}, ...tags.map(t => h('tr', {}, h('td', {}, h('b', {}, t.tag)), h('td', { cls: 'muted' }, t.folder),
        h('td', { cls: 'katalog-acts' }, h('button', { type: 'button', cls: 'txt', onclick: async () => { try { this.state = await api.katalogTag(t.folder, t.tag, true); this.draw(); } catch (e) { this.fail(e); } } }, 'Take off')))))));
  }

  // ---- counting ---------------------------------------------------------------------------
  private async drawStatistics() {
    const names = this.names();
    if (!names.length) { this.body.replaceChildren(h('p', { cls: 'muted katalog-none' }, 'No catalogs yet.')); return; }
    if (!names.includes(this.at.name)) this.at = { name: names[0], folder: '' };
    const name = this.at.name, pick = select(names.map(n => [n, n] as const), name, v => { this.at = { name: v, folder: '' }; void this.drawStatistics(); }, 'Catalog');
    try {
      const s = await api.katalogStatistics(name);
      if (this.tab !== 'statistics' || this.at.name !== name) return;
      const bar = (label: string, files: number, size: number) => { const b = h('i'); b.style.width = `${s.size ? Math.max(0.5, 100 * size / s.size) : 0}%`; return h('div', { cls: 'katalog-bar' }, h('span', {}, label), h('span', { cls: 'track' }, b), h('small', {}, `${files.toLocaleString()} · ${sizeText(size)}`)); };
      this.body.replaceChildren(h('div', { cls: 'katalog-form' }, pick, h('span', { cls: 'muted' }, `${s.files.toLocaleString()} files, ${sizeText(s.size)}${s.oldest ? `, changed between ${s.oldest.slice(0, 10)} and ${s.newest.slice(0, 10)}` : ''}.`)),
        h('div', { cls: 'katalog-stats' }, h('section', {}, h('h2', {}, 'By kind'), ...s.types.map(t => bar(t.type, t.files, t.size))), h('section', {}, h('h2', {}, 'By ending'), ...s.endings.map(t => bar(t.ending, t.files, t.size)))),
        h('h2', {}, 'Largest files'), this.rows(s.largest, false));
    } catch (e) { this.body.replaceChildren(h('div', { cls: 'katalog-form' }, pick), h('p', { cls: 'error' }, (e as Error).message)); }
  }
}

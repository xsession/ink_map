import '@fontsource-variable/instrument-sans';
import '@fontsource-variable/literata';
import './style.css';
import { api, ApiError } from './api.ts';
import { BoardView } from './board.ts';
import { ask, h, icon, iconBtn, menu, toast, type Choice } from './dom.ts';
import { Editor } from './editor.ts';
import { baseName, folderOf, resolveLink } from './links.ts';
import { MapView } from './map.ts';
import { renderMarkdown, toggleTask } from './markdown.ts';
import { INKS, thumbnail, toSVG } from './render.ts';
import { emptyBoard, type Board, type Index, type Item, type NoteInfo, type Rev } from './types.ts';

type Mode = 'page' | 'both' | 'canvas';
interface Current { path: string; md: string; board: Board; rev: Rev; mdDirty: boolean; inkDirty: boolean }

let index: Index = { vault: '', notes: [] };
let cur: Current | null = null;
let mode: Mode = (localStorage.getItem('inkmap.mode') as Mode) || 'canvas';
let reading = localStorage.getItem('inkmap.reading') !== '0';
let screen: 'note' | 'map' = 'note';
let filter: { tag?: string; q?: string } = {};
let hits: { path: string; snippet: string }[] = [];

const paths = () => index.notes.map(n => n.path);
const info = (p: string): NoteInfo | undefined => index.notes.find(n => n.path === p);
const resolve = (t: string) => resolveLink(t, paths(), cur?.path ?? '');
const fail = (e: unknown) => toast(e instanceof ApiError ? e.message : 'Something went wrong');
/** Wrap an async handler so failures reach the user. */
const run = <A extends unknown[]>(f: (...a: A) => Promise<unknown>) => (...a: A) => { f(...a).catch(e => { if (!(e instanceof ApiError)) console.error(e); fail(e); }); };

// ---- theme -----------------------------------------------------------------
const media = matchMedia('(prefers-color-scheme: dark)');
function applyTheme() {
  const t = localStorage.getItem('inkmap.theme'), dark = t ? t === 'dark' : media.matches, root = document.documentElement;
  root.dataset.theme = dark ? 'dark' : 'light';
  for (const [k, v] of Object.entries(INKS)) root.style.setProperty(`--c-${k}`, v[dark ? 1 : 0]);
}
applyTheme();
const rethemed = () => { applyTheme(); board.retheme(); map.retheme(); drawPage(); };
media.addEventListener('change', () => rethemed());

// ---- shared rendering --------------------------------------------------------
async function thumb(target: string, w = 236, hh = 130): Promise<HTMLCanvasElement | null> {
  const p = resolve(target);
  if (!p) return null;
  const n = cur?.path === p ? cur : await api.read(p);
  await document.fonts.ready;
  return thumbnail(n.board, n.md, w, hh);
}
const render = (md: string, check?: (n: number) => void, resized?: () => void) => renderMarkdown(md, {
  exists: t => !!resolve(t), open: t => openTarget(t), tag: t => { filter = { tag: t }; search.value = ''; showSide(true); drawSide(); },
  embed: t => thumb(t, 560, 300).catch(() => null), check, resized });

// ---- saving ------------------------------------------------------------------
let timer = 0, saving: Promise<void> | null = null;
const status = h('span', { cls: 'status', role: 'status' });
const dirty = () => !!cur && (cur.mdDirty || cur.inkDirty);
function touch(wait = 500) { status.textContent = 'Saving…'; clearTimeout(timer); timer = window.setTimeout(() => void flush().catch(() => {}), wait); }

/** Write pending changes. Rejects if they could not be saved. */
async function flush(): Promise<void> {
  clearTimeout(timer);
  while (saving) await saving.catch(() => {});
  const n = cur;
  if (!n || !dirty()) return;
  const md = n.mdDirty ? n.md : undefined, ink = n.inkDirty ? n.board : undefined;
  n.mdDirty = n.inkDirty = false;
  saving = (async () => {
    try {
      const r = await api.save(n.path, n.rev, md, ink);
      n.rev = r.rev;
      status.textContent = dirty() ? 'Saving…' : 'Saved';
      if (r.conflict) {
        const copy = r.conflict;
        toast(`“${baseName(n.path)}” was changed by another program. Your version was saved as “${baseName(copy)}”.`, { label: 'Open mine', run: () => openTarget(copy) });
        await refresh(); show(await api.read(n.path));
      } else refreshSoon();
    } catch (e) {
      n.mdDirty ||= md !== undefined; n.inkDirty ||= ink !== undefined;
      status.textContent = 'Not saved. Retrying…';
      clearTimeout(timer); timer = window.setTimeout(() => void flush().catch(() => {}), 3000);
      throw e;
    }
  })();
  try { await saving; } finally { saving = null; }
  if (dirty()) await flush();
}
addEventListener('beforeunload', e => {
  board.finishEditing();
  if (!dirty() && !saving) return;
  if (cur && dirty()) void api.save(cur.path, cur.rev, cur.mdDirty ? cur.md : undefined, cur.inkDirty ? cur.board : undefined, true).then(() => { }, () => {});
  if (cur) { cur.mdDirty = cur.inkDirty = false; }
  e.preventDefault();
});

let refreshTimer = 0;
function refreshSoon() { clearTimeout(refreshTimer); refreshTimer = window.setTimeout(() => void refresh().catch(() => {}), 400); }
async function refresh() { index = await api.index(); drawSide(); drawPanel(); }
/** Pick up edits made by other programs or devices. */
addEventListener('focus', () => void (async () => {
  await refresh();
  const n = cur;
  if (!n || dirty() || saving) return;
  if (!info(n.path)) return;
  const disk = await api.read(n.path);
  if (cur === n && !dirty() && !saving && (disk.rev.md !== n.rev.md || disk.rev.ink !== n.rev.ink)) show(disk);
})().catch(() => {}));

// ---- opening and creating ------------------------------------------------------
/** Show the open note's name in the header, tab and address. */
function named(path: string, push = false) {
  localStorage.setItem('inkmap.last', path);
  title.value = baseName(path); crumb.textContent = folderOf(path);
  document.title = `${baseName(path)} · InkMap`;
  const hash = '#' + encodeURIComponent(path);
  if (location.hash !== hash) history[push ? 'pushState' : 'replaceState'](null, '', hash);
}
function show(n: { path: string; md: string; board: Board; rev: Rev }) {
  cur = { ...n, mdDirty: false, inkDirty: false };
  named(n.path, true);
  screen = 'note'; layout();
  editor.load(n.md);
  // load() may place the page on the canvas; that alone is not an edit.
  board.load(n.path, n.board, n.md); status.textContent = '';
  drawPage(); drawSide(); drawPanel();
}
async function openNote(path: string) {
  board.finishEditing();
  await flush();
  if (cur?.path === path) { screen = 'note'; layout(); drawSide(); return; }
  show(await api.read(path));
  if (innerWidth < 800) showSide(false);
}
/** Open a link; a note that does not exist yet is created. */
const openTarget = run(async (t: string) => {
  const p = resolve(t);
  if (p) return openNote(p);
  await make(t.trim());
});
async function make(path: string, o: { md?: string; board?: Board; unique?: boolean } = {}) {
  board.finishEditing();
  await flush();
  const n = await api.create(path, o);
  await refresh(); show(n);
}
const newNote = run(async (folder?: string) => {
  const f = folder ?? (cur ? folderOf(cur.path) : '');
  await make((f ? f + '/' : '') + 'Untitled', { unique: true });
  title.focus(); title.select();
});
const journal = run(async () => {
  const d = new Date(), day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`, p = `Journal/${day}`;
  if (info(p)) await openNote(p); else await make(p, { board: { ...emptyBoard(), paper: 'lines' } });
});
async function rename(to: string) {
  const n = cur;
  if (!n || to === n.path) return;
  await flush();
  if (cur !== n) return;
  const from = n.path;
  // Hold saves until the files have moved; drawing can go on meanwhile.
  const job = api.rename(from, to);
  saving = job.then(() => {}, () => {});
  try {
    const r = await job, disk = await api.read(r.path);
    n.path = r.path;
    const v = localStorage.getItem('inkmap.view:' + from);
    if (v) { localStorage.setItem('inkmap.view:' + r.path, v); localStorage.removeItem('inkmap.view:' + from); }
    board.renamed(r.path);
    saving = null;
    await refresh();
    if (disk.rev.md !== n.rev.md || disk.rev.ink !== n.rev.ink) {
      // The note linked to itself, so its own text changed too.
      if (!dirty()) { show(disk); return; }
    }
    if (cur === n) named(n.path);
    if (r.updated) toast(`Renamed. Links updated in ${r.updated} ${r.updated === 1 ? 'note' : 'notes'}.`);
  } catch (e) { if (cur === n) title.value = baseName(from); throw e; }
  finally { saving = null; }
}
const trash = run(async () => {
  if (!cur) return;
  const p = cur.path;
  board.finishEditing(); await flush();
  await api.trash(p);
  cur = null; await refresh();
  toast(`“${baseName(p)}” moved to the .trash folder in your vault.`);
  const next = index.notes.toSorted((a, b) => b.mtime - a.mtime)[0];
  if (next) await openNote(next.path); else { layout(); drawPage(); }
});

// ---- quick switcher --------------------------------------------------------------
function fuzzy(q: string, s: string): number {
  q = q.toLowerCase(); s = s.toLowerCase();
  const at = s.indexOf(q);
  if (at >= 0) return 1000 - at - s.length / 100;
  let i = 0, score = 0, prev = -2;
  for (let k = 0; k < s.length && i < q.length; k++) if (s[k] === q[i]) { score += prev === k - 1 ? 3 : 1; prev = k; i++; }
  return i === q.length ? score : -1;
}
function choices(q: string): Choice[] {
  const out: Choice[] = (q ? index.notes.map(n => ({ n, s: Math.max(fuzzy(q, baseName(n.path)), fuzzy(q, n.path) - 1) })).filter(x => x.s > 0).sort((a, b) => b.s - a.s).map(x => x.n)
    : index.notes.toSorted((a, b) => b.mtime - a.mtime)).slice(0, 30).map(n => ({ label: baseName(n.path), hint: folderOf(n.path), value: n.path }));
  if (q && !paths().some(p => p.toLowerCase() === q.toLowerCase())) out.push({ label: `Create “${q}”`, value: q });
  return out;
}
async function pick(title: string): Promise<string | null> {
  const p = await ask({ title, placeholder: 'Find or create a note', choices });
  if (p === null || info(p)) return p;
  await api.create(p); await refresh();
  return p;
}
const switcher = run(async () => { const p = await ask({ title: 'Go to note', placeholder: 'Find or create a note', choices }); if (p) await (info(p) ? openNote(p) : make(p)); });

// ---- views -----------------------------------------------------------------------
const board = new BoardView({
  changed: b => { if (cur) { cur.board = b; cur.inkDirty = true; touch(); } },
  open: t => openTarget(t), openPage: () => { setMode('both'); }, pick: t => pick(t).catch(e => { fail(e); return null; }),
  caption: v => ask({ title: 'Caption for search', value: v, placeholder: 'What does this say?' }),
  extract: async items => {
    const name = await ask({ title: 'Move to a new note', placeholder: 'Note name', ok: 'Move' });
    if (!name) return null;
    const f = cur ? folderOf(cur.path) : '';
    try { const n = await api.create(name.includes('/') || !f ? name : `${f}/${name}`, { board: { ...emptyBoard(), items: items as Item[] } }); await refresh(); return n.path; }
    catch (e) { fail(e); return null; }
  },
  upload: f => api.upload(f).catch(e => { fail(e); throw e; }),
  render: md => render(md, undefined, () => board.remeasure()), thumb: t => thumb(t).catch(() => null),
});
const editor = new Editor({
  change: md => { if (!cur || md === cur.md) return; cur.md = md; cur.mdDirty = true; touch(); clearTimeout(docTimer); docTimer = window.setTimeout(() => board.setDoc(cur?.md ?? ''), 300); },
  open: t => openTarget(t), upload: f => api.upload(f).catch(e => { fail(e); throw e; }),
  notes: () => index.notes.map(n => (index.notes.filter(m => baseName(m.path) === baseName(n.path)).length > 1 ? n.path : baseName(n.path))), tags: () => tagCounts().map(t => t[0]),
});
let docTimer = 0;
const map = new MapView({ open: p => run(openNote)(p), thumb: p => thumb(p, 176, 118), save: l => void api.saveLayout(l).catch(fail) });
const openMap = run(async () => { board.finishEditing(); await flush(); const [, l] = await Promise.all([refresh(), api.layout()]); screen = 'map'; layout(); map.show(index.notes, l, cur?.path ?? ''); drawSide(); });

const pageBody = h('div', { cls: 'page-body' });
const page = h('section', { cls: 'page', 'aria-label': 'Page' }, pageBody);
function drawPage() {
  if (!cur || screen !== 'note' || mode === 'canvas') return;
  readBtn.textContent = reading ? 'Edit' : 'Done';
  if (!reading) { pageBody.replaceChildren(editor.view.dom); editor.view.requestMeasure(); return; }
  const view = cur.md.trim() ? render(cur.md, n => { if (!cur) return; cur.md = toggleTask(cur.md, n); cur.mdDirty = true; editor.load(cur.md); board.setDoc(cur.md); drawPage(); touch(); })
    : h('button', { type: 'button', cls: 'empty', onclick: () => setReading(false) }, 'Nothing typed yet. Click to write.');
  view.addEventListener('dblclick', e => { if (!(e.target as HTMLElement).closest('a,input')) setReading(false); });
  pageBody.replaceChildren(view);
}
function setReading(v: boolean) { reading = v; localStorage.setItem('inkmap.reading', v ? '1' : '0'); drawPage(); if (!v) editor.view.focus(); }
function setMode(m: Mode) { board.finishEditing(); mode = m; localStorage.setItem('inkmap.mode', m); screen = 'note'; layout(); drawPage(); drawSide(); }

const title = h('input', { cls: 'title', 'aria-label': 'Note name', spellcheck: 'false',
  onkeydown: (e: KeyboardEvent) => { if (e.key === 'Enter') title.blur(); if (e.key === 'Escape') { title.value = baseName(cur?.path ?? ''); title.blur(); } },
  onblur: () => { const v = title.value.trim(), f = cur ? folderOf(cur.path) : ''; if (!v && cur) title.value = baseName(cur.path); else if (cur && v !== baseName(cur.path)) run(rename)((f ? f + '/' : '') + v); } });
const crumb = h('span', { cls: 'crumb' });
const readBtn = h('button', { type: 'button', cls: 'txt read', title: 'Edit or read (Ctrl+E)', onclick: () => setReading(!reading) }, 'Edit');
const seg = h('div', { cls: 'seg', role: 'group', 'aria-label': 'View' }, ...(['page', 'both', 'canvas'] as Mode[]).map(m => h('button', { type: 'button', 'data-m': m, onclick: () => setMode(m) }, { page: 'Page', both: 'Both', canvas: 'Canvas' }[m])));
const panel = h('aside', { cls: 'panel', 'aria-label': 'Links' });
let panelOpen = localStorage.getItem('inkmap.panel') === '1';

function noteMenu(at: HTMLElement) {
  if (!cur) return;
  menu(at, [
    { label: 'Move or rename…', icon: 'note', run: run(async () => { const v = await ask({ title: 'Move or rename', value: cur!.path, placeholder: 'Notebook/Name', ok: 'Move' }); if (v) await rename(v); }) },
    { label: 'Export canvas as PNG', icon: 'image', run: run(() => exportCanvas('png')) }, { label: 'Export canvas as SVG', icon: 'shape', run: run(() => exportCanvas('svg')) },
    { label: 'Print page or save as PDF', icon: 'doc', run: () => { setMode('page'); setReading(true); setTimeout(print, 100); } },
    { label: 'Move to trash', icon: 'trash', run: trash },
  ]);
}
const dataURL = async (url: string) => { const b = await (await fetch(url)).blob(); return new Promise<string>(r => { const f = new FileReader(); f.onload = () => r(f.result as string); f.readAsDataURL(b); }); };
async function exportCanvas(kind: 'png' | 'svg') {
  if (!cur) return;
  const name = baseName(cur.path), b = board.current().board, pics = new Map<string, string>(), html = new Map<string, string>();
  if (!b.items.length) { toast('The canvas is empty.'); return; }
  for (const i of b.items) if (i.t === 'image') pics.set(i.src, await dataURL('/vault/' + i.src));
  for (const [id, el] of board.boxHTML()) {
    const c = el.cloneNode(true) as HTMLElement, from = el.querySelectorAll('canvas');
    c.style.cssText = ''; c.className = 'c';
    c.querySelectorAll('canvas').forEach((x, k) => { const im = new Image(); im.setAttribute('src', from[k].toDataURL()); im.setAttribute('width', '100%'); x.replaceWith(im); });
    c.querySelectorAll('svg').forEach(x => x.remove());
    for (const im of c.querySelectorAll('img')) { const s = im.getAttribute('src') ?? ''; if (s.startsWith('/vault/')) im.setAttribute('src', await dataURL(s)); else if (!s.startsWith('data:')) im.remove(); }
    html.set(id, new XMLSerializer().serializeToString(c));
  }
  const css = getComputedStyle(document.documentElement), blue = css.getPropertyValue('--c-blue');
  const svg = toSVG(b, html, pics, `.c{font:16px/1.5 Literata,Georgia,serif;color:${css.getPropertyValue('--c-ink')};padding:12px 16px;box-sizing:border-box}.c *{margin:0 0 6px}.c h1{font-size:25px;line-height:1.2}.c h2{font-size:20px}.c a{color:${blue}}`);
  let blob = new Blob([svg], { type: 'image/svg+xml' });
  if (kind === 'png') {
    const im = new Image(); im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg); await im.decode();
    const z = Math.min(2, 8000 / Math.max(im.naturalWidth, im.naturalHeight)), c = h('canvas');
    c.width = im.naturalWidth * z; c.height = im.naturalHeight * z; c.getContext('2d')!.drawImage(im, 0, 0, c.width, c.height);
    blob = await new Promise((ok, no) => c.toBlob(x => (x ? ok(x) : no(new Error('PNG export failed'))), 'image/png'));
  }
  const a = h('a', { href: URL.createObjectURL(blob), download: `${name}.${kind}` }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

// ---- sidebar -----------------------------------------------------------------------
const tagCounts = () => { const m = new Map<string, number>(); for (const n of index.notes) for (const t of n.tags) m.set(t, (m.get(t) ?? 0) + 1); return [...m].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])); };
const closed = new Set<string>(JSON.parse(localStorage.getItem('inkmap.closed') ?? '[]'));
let searchRun = 0, searchTimer = 0;
const search = h('input', { type: 'search', placeholder: 'Search notes', 'aria-label': 'Search notes', oninput: () => {
  clearTimeout(searchTimer); const id = ++searchRun;
  searchTimer = window.setTimeout(run(async () => { const q = search.value.trim(), r = q ? await api.search(q) : []; if (id === searchRun) { filter = q ? { q } : {}; hits = r; drawSide(); } }), 150);
} });
const tree = h('nav', { cls: 'tree', 'aria-label': 'Notes' }), tags = h('div', { cls: 'tags' });
const mapBtn = h('button', { type: 'button', cls: 'nav', onclick: () => (screen === 'map' && cur ? (screen = 'note', layout(), drawPage(), drawSide()) : openMap()) }, icon('map'), 'Map');
const side = h('aside', { cls: 'side', 'aria-label': 'Sidebar' },
  h('div', { cls: 'brand' }, h('img', { src: '/icon.svg', alt: '', width: '26', height: '26' }), h('b', {}, 'InkMap'), iconBtn('theme', 'Light or dark', () => { localStorage.setItem('inkmap.theme', document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'); rethemed(); })),
  h('button', { type: 'button', cls: 'nav new', onclick: () => newNote() }, icon('plus'), 'New note'),
  mapBtn, h('button', { type: 'button', cls: 'nav', onclick: () => journal() }, icon('journal'), 'Today'),
  h('div', { cls: 'search' }, icon('search'), search), tree, tags);
function showSide(v: boolean) { document.body.classList.toggle('side-off', !v); localStorage.setItem('inkmap.side', v ? '1' : '0'); }

function row(path: string, depth = 0, snippet = '') {
  const b = h('button', { type: 'button', cls: 'note', 'aria-current': cur?.path === path && screen === 'note' ? 'page' : undefined, draggable: 'true', title: path, onclick: () => run(openNote)(path),
    ondragstart: (e: DragEvent) => { e.dataTransfer?.setData('application/x-inkmap', path); e.dataTransfer?.setData('text/plain', `[[${baseName(path)}]]`); } },
    h('span', {}, baseName(path)), snippet && h('small', {}, snippet));
  b.style.paddingLeft = `${10 + depth * 14}px`;
  const n = info(path);
  if (n?.tasks && !snippet) b.append(h('em', { title: 'Tasks done' }, `${n.done}/${n.tasks}`));
  return b;
}
function drawSide() {
  mapBtn.setAttribute('aria-pressed', String(screen === 'map'));
  const top = tree.scrollTop;
  if (filter.q) tree.replaceChildren(...(hits.length ? hits.map(x => row(x.path, 0, x.snippet || folderOf(x.path))) : [h('p', { cls: 'muted' }, 'No notes match. Handwriting is found by its caption.')]));
  else if (filter.tag) tree.replaceChildren(h('button', { type: 'button', cls: 'nav', onclick: () => { filter = {}; drawSide(); } }, `#${filter.tag}  ×`), ...index.notes.filter(n => n.tags.includes(filter.tag!)).map(n => row(n.path)));
  else {
    const out: HTMLElement[] = [];
    const walk = (dir: string, depth: number) => {
      const pre = dir ? dir + '/' : '', inside = index.notes.filter(n => n.path.startsWith(pre)), subs = new Set<string>();
      for (const n of inside) { const rest = n.path.slice(pre.length); if (rest.includes('/')) subs.add(rest.split('/')[0]); }
      for (const s of subs) {
        const p = pre + s, shut = closed.has(p);
        const f = h('div', { cls: 'folder' }, h('button', { type: 'button', 'aria-expanded': String(!shut), onclick: () => { if (shut) closed.delete(p); else closed.add(p); localStorage.setItem('inkmap.closed', JSON.stringify([...closed])); drawSide(); } }, s), iconBtn('plus', `New note in ${s}`, () => newNote(p)));
        f.style.paddingLeft = `${depth * 14}px`; out.push(f);
        if (!shut) walk(p, depth + 1);
      }
      for (const n of inside) if (folderOf(n.path) === dir) out.push(row(n.path, depth));
    };
    walk('', 0); tree.replaceChildren(...out);
  }
  tree.scrollTop = top;
  tags.replaceChildren(...tagCounts().slice(0, 24).map(([t, n]) => h('button', { type: 'button', 'aria-pressed': String(filter.tag === t), onclick: () => { filter = filter.tag === t ? {} : { tag: t }; search.value = ''; drawSide(); } }, `#${t}`, h('small', {}, ` ${n}`))));
}
function drawPanel() {
  if (!cur || !panelOpen) return;
  const me = cur.path, back = index.notes.filter(n => n.path !== me && n.links.some(l => resolveLink(l, paths(), n.path) === me)), out = info(me)?.links ?? [];
  const link = (label: string, sub: string, missing: boolean, go: () => void) => h('button', { type: 'button', cls: missing ? 'missing' : '', onclick: go }, h('span', {}, label), sub && h('small', {}, sub));
  panel.replaceChildren(
    h('h2', {}, 'Linked from'), ...(back.length ? back.map(n => link(baseName(n.path), n.excerpt.replace(/[#*[\]`]/g, '').slice(0, 90), false, () => run(openNote)(n.path))) : [h('p', { cls: 'muted' }, 'No notes link here yet.')]),
    h('h2', {}, 'Links to'), ...(out.length ? out.map(l => link(baseName(l), resolve(l) ? '' : 'Not created yet', !resolve(l), () => openTarget(l))) : [h('p', { cls: 'muted' }, 'Type [[ on the page, or select ink and choose Link.')]));
}

// ---- shell ------------------------------------------------------------------------
const linksBtn = iconBtn('links', 'Links and backlinks', () => { panelOpen = !panelOpen; localStorage.setItem('inkmap.panel', panelOpen ? '1' : '0'); layout(); drawPanel(); });
const blank = h('div', { cls: 'blank' }, h('p', {}, 'No note is open.'), h('button', { type: 'button', cls: 'primary', onclick: () => newNote('') }, 'New note'));
const head = h('header', { cls: 'head' }, iconBtn('menu', 'Show or hide the sidebar', () => showSide(document.body.classList.contains('side-off'))),
  h('div', { cls: 'names' }, crumb, title), status, readBtn, seg, linksBtn, iconBtn('more', 'Note actions', e => noteMenu(e.currentTarget as HTMLElement)));
const mainEl = h('main', {}, page, board.el, map.el, blank, panel);
document.getElementById('app')!.append(side, h('div', { cls: 'work' }, head, mainEl));
function layout() {
  const note = screen === 'note' && !!cur;
  page.hidden = !note || mode === 'canvas'; board.el.hidden = !note || mode === 'page';
  map.el.hidden = screen !== 'map'; blank.hidden = screen === 'map' || !!cur; panel.hidden = !note || !panelOpen;
  head.classList.toggle('bare', !note); readBtn.hidden = !note || mode === 'canvas';
  linksBtn.setAttribute('aria-pressed', String(panelOpen));
  for (const b of seg.children) b.setAttribute('aria-pressed', String((b as HTMLElement).dataset.m === mode));
}
const typing = (e: Event) => !!(e.target as HTMLElement).closest?.('input,textarea,select,[contenteditable=true],dialog');
const onBoard = () => screen === 'note' && !!cur && mode !== 'page' && !document.querySelector('dialog[open]');
addEventListener('keydown', e => {
  const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
  if (document.querySelector('dialog[open]')) return;
  if (mod && (k === 'k' || k === 'p')) { e.preventDefault(); switcher(); return; }
  if (mod && k === 'e') { e.preventDefault(); if (mode === 'canvas') setMode('page'); setReading(!reading); return; }
  if (mod && k === 'm') { e.preventDefault(); openMap(); return; }
  if (mod && k === 's') { e.preventDefault(); board.finishEditing(); run(flush)(); return; }
  if (e.altKey && k === 'n') { e.preventDefault(); newNote(); return; }
  if (typing(e) || !onBoard()) return;
  // Space must still press a focused button.
  if (e.key === ' ' && (e.target as HTMLElement).closest('button')) return;
  if (board.keydown(e)) e.preventDefault();
});
addEventListener('keyup', e => board.keyup(e));
addEventListener('blur', () => board.keyup(new KeyboardEvent('keyup', { key: ' ' })));
addEventListener('copy', e => { if (!typing(e) && onBoard()) board.copy(e, false); });
addEventListener('cut', e => { if (!typing(e) && onBoard()) board.copy(e, true); });
addEventListener('paste', e => { if (!typing(e) && onBoard()) board.paste(e); });
addEventListener('popstate', () => { const p = decodeURIComponent(location.hash.slice(1)); if (p && info(p)) run(openNote)(p); });

showSide(localStorage.getItem('inkmap.side') !== '0' && innerWidth >= 800);
layout();
run(async () => {
  await refresh();
  const want = [decodeURIComponent(location.hash.slice(1)), localStorage.getItem('inkmap.last') ?? '', 'Welcome'].find(p => info(p)) ?? index.notes[0]?.path;
  if (want) await openNote(want);
  await document.fonts.ready; board.remeasure();
})();

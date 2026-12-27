import '@fontsource-variable/instrument-sans';
import '@fontsource-variable/literata';
import './style.css';
import { AssistantPanel } from './assistant.ts';
import { api, ApiError, presence } from './api.ts';
import { BoardView } from './board.ts';
import { ask, h, icon, iconBtn, menu, toast, type Choice } from './dom.ts';
import { Editor } from './editor.ts';
import { Keys } from './keys.ts';
import { baseName, cleanTag, folderOf, frontTags, pageText, parseTags, resolveLink, setFrontList, toggleTask, underTag } from './links.ts';
import { JournalView } from './journal.ts';
import { ACTIONS, type ActionId } from './keys.ts';
import { PluginHost } from './plugins.ts';
import { dayName, DAYS, EVERYWHERE, fill, FOLDER, FOR, JOURNAL, journalDate, questions, templateFor, templateUses, weekName, WEEKS } from './templates.ts';
import { MapView } from './map.ts';
import { renderMarkdown, tablesIn } from './markdown.ts';
import { clashDialog, replaceDialog } from './notes.ts';
import { readItems, recogniseBoard } from './ocr.ts';
import { closePdfs, importPdf, renderPdf } from './pdf.ts';
import { confirmBox, lockScreen, modal, settings, syncNow, type SettingsHooks } from './settings.ts';
import { exportPDF, exportSVG, svgToPNG } from './export.ts';
import { INKS, thumbnail } from './render.ts';
import { blankTable, gridEditor } from './table.ts';
import { emptyBoard, type Board, type Index, type Item, type NoteInfo, type Replace, type Rev, type Task } from './types.ts';

type Mode = 'page' | 'both' | 'canvas';
interface Current { path: string; md: string; board: Board; rev: Rev; mdDirty: boolean; inkDirty: boolean }

let index: Index = { vault: '', encrypted: false, notes: [], clashes: 0 };
const keys = new Keys(localStorage);
let cur: Current | null = null;
let mode: Mode = (localStorage.getItem('inkmap.mode') as Mode) || 'canvas';
let reading = localStorage.getItem('inkmap.reading') !== '0';
let screen: 'note' | 'map' | 'tasks' | 'journal' = 'note';
let hasModel = false;
let filter: { tag?: string; q?: string } = {};
let hits: { path: string; snippet: string }[] = [];

/** Note names must not outlive the session in an encrypted vault. */
const memory = () => (index.encrypted ? sessionStorage : localStorage);
const newBoard = (): Board => ({ ...emptyBoard(), paper: (localStorage.getItem('inkmap.paper') as Board['paper']) || 'dots' });
const paths = () => index.notes.map(n => n.path);
const info = (p: string): NoteInfo | undefined => index.notes.find(n => n.path === p);
const resolve = (t: string) => resolveLink(t, paths(), cur?.path ?? '');
const fail = (e: unknown) => { if (e instanceof ApiError && e.status === 423) { showLock(); return; } toast(e instanceof ApiError ? e.message : 'Something went wrong'); };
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
const rethemed = () => { applyTheme(); board.retheme(); map.retheme(); drawPage(); plugins.retheme(); if (screen === 'journal') journalView.show(...journalArgs()); };
media.addEventListener('change', () => rethemed());

// ---- shared rendering --------------------------------------------------------
async function thumb(target: string, w = 236, hh = 130): Promise<HTMLCanvasElement | null> {
  const p = resolve(target);
  if (!p) return null;
  const n = cur?.path === p ? cur : await api.read(p);
  await document.fonts.ready;
  const pics = new Map<string, CanvasImageSource>(), first = n.board.items.find(i => i.t === 'pdf');
  if (first?.t === 'pdf') await renderPdf(first.src, first.page, w * 2).then(c => pics.set(first.id, c)).catch(() => {});
  else await Promise.all(n.board.items.filter(i => i.t === 'image').slice(0, 12).map(async i => { const im = new Image(); im.src = '/vault/' + i.src; await im.decode().then(() => pics.set(i.id, im)).catch(() => {}); }));
  return thumbnail(n.board, n.md, w, hh, pics);
}
const render = (md: string, check?: (n: number) => void, resized?: () => void, table?: (n: number) => void) => renderMarkdown(md, {
  exists: t => !!resolve(t), open: t => openTarget(t), tag: t => { filter = { tag: t }; search.value = ''; showSide(true); drawSide(); },
  embed: t => thumb(t, 560, 300).catch(() => null), check, resized, table, block: (l, c) => plugins.block(l, c) });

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
      } else { refreshSoon(); plugins.event('save', n.path); }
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
async function refresh() { index = await api.index(); board.memory = memory(); drawSide(); drawPanel(); }
/** Pick up edits made by other programs or devices. */
addEventListener('focus', () => void (async () => {
  if (locked || document.querySelector('dialog[open]')) return;
  await reload();
})().catch(e => { if (e instanceof ApiError && e.status === 423) showLock(); }));

// ---- opening and creating ------------------------------------------------------
/** Show the open note's name in the header, tab and address. */
function named(path: string, push = false) {
  memory().setItem('inkmap.last', path);
  title.value = baseName(path); crumb.textContent = folderOf(path);
  // Titles and addresses end up in the browser's history, so an encrypted vault keeps them neutral.
  document.title = index.encrypted ? 'InkMap' : `${baseName(path)} · InkMap`;
  if (history.state?.note === path && index.encrypted && location.hash) history.replaceState({ note: path }, '', '/');
  if (history.state?.note !== path) history[push ? 'pushState' : 'replaceState']({ note: path }, '', index.encrypted ? '/' : '#' + encodeURIComponent(path));
}
function show(n: { path: string; md: string; board: Board; rev: Rev }) {
  cur = { ...n, mdDirty: false, inkDirty: false };
  named(n.path, true);
  screen = 'note'; layout();
  editor.load(n.md);
  // load() may place the page on the canvas; that alone is not an edit.
  board.load(n.path, n.board, n.md); status.textContent = '';
  drawPage(); drawSide(); drawPanel(); drawTags();
  plugins.event('open', n.path);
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
  const n = await api.create(path, { board: newBoard(), ...o });
  await refresh(); show(n);
}
const newNote = run(async (folder?: string) => {
  let f = folder ?? (cur ? folderOf(cur.path) : '');
  // Templates and journal days are made in their own way, so do not add there by accident.
  if (folder === undefined && (f === JOURNAL || (f + '/').startsWith(FOLDER))) f = '';
  const t = (f + '/').startsWith(FOLDER) ? null : templateFor(f, templates());
  if (t) { await fromTemplate(t, f); return; }
  await make((f ? f + '/' : '') + 'Untitled', { unique: true });
  title.focus(); title.select();
});
/** Open a journal note, starting it from the template set for days or weeks. */
async function openDay(date: Date, week = false) {
  const name = week ? weekName(date) : dayName(date), p = `${JOURNAL}/${name}`;
  if (info(p)) { await openNote(p); return; }
  const t = templateFor(week ? WEEKS : DAYS, templates());
  if (t) await fromTemplate(t, JOURNAL, name, date); else await make(p, { board: { ...emptyBoard(), paper: 'lines' } });
}
const journal = run(() => openDay(new Date()));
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
    const v = memory().getItem('inkmap.view:' + from);
    if (v) { memory().setItem('inkmap.view:' + r.path, v); memory().removeItem('inkmap.view:' + from); }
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
  toast(`“${baseName(p)}” moved to the trash.`, { label: 'Open trash', run: openTrash });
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

// ---- handwriting -------------------------------------------------------------------
const readingOn = () => hasModel && localStorage.getItem('inkmap.read') !== '0';
let readTimer = 0, readingNow = false;
/** Read changed lines once the pen has rested for a while. */
function readSoon(wait = 2500) { clearTimeout(readTimer); if (readingOn()) readTimer = window.setTimeout(() => void readCurrent(), wait); }
async function readCurrent() {
  const n = cur;
  if (!n || screen !== 'note' || readingNow) return;
  if (!board.idle) { readSoon(); return; }
  readingNow = true;
  try {
    const items = n.board.items, ocr = await recogniseBoard(n.board);
    if (!ocr || cur !== n) return;
    if (n.board.items === items && board.idle) board.setOcr(ocr); else readSoon();
  } catch (e) { console.error('Handwriting was not read:', e); }
  finally { readingNow = false; }
}
async function readAll(progress: (n: number, of: number) => void): Promise<number> {
  await flush();
  const todo = index.notes.filter(n => n.strokes); let done = 0, i = 0;
  for (const n of todo) {
    progress(++i, todo.length);
    if (n.path === cur?.path) { const ocr = await recogniseBoard(cur.board); if (ocr) { board.setOcr(ocr); done++; } continue; }
    const d = await api.read(n.path).catch(() => null), ocr = d && (await recogniseBoard(d.board));
    if (d && ocr) { await api.save(n.path, d.rev, undefined, { ...d.board, ocr }); done++; }
  }
  await flush(); await refresh();
  return done;
}

// ---- views -----------------------------------------------------------------------
const board = new BoardView({
  changed: b => { if (cur) { cur.board = b; cur.inkDirty = true; touch(); readSoon(); } },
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
  importPdf: async f => {
    const t = h('p', {}, 'Reading the PDF…'); let close = () => {};
    void modal('Import PDF', c => { close = c; return [t]; });
    try { return await importPdf(f, (n, of) => { t.textContent = `Reading page ${n} of ${of}…`; }); }
    catch (e) { console.error(e); toast(e instanceof ApiError ? e.message : (e as Error)?.name === 'PasswordException' ? 'This PDF needs a password. Save an unprotected copy and import that.' : 'This PDF could not be read.'); return null; }
    finally { close(); }
  },
  pdfPage: (p, w) => renderPdf(p.src, p.page, w),
  read: async items => {
    if (!hasModel) { toast('Reading handwriting needs a model.', { label: 'Set up', run: openSettings }); return null; }
    try { const t = await readItems(items); if (!t) toast('No writing was recognised.'); return t || null; } catch (e) { console.error(e); toast('The handwriting could not be read.'); return null; }
  },
  placeName: () => ask({ title: 'Name this spot', placeholder: 'For example: Budget sketch' }),
  keys,
  table: text => {
    if (text === undefined) return gridEditor(blankTable(), 'New table');
    const { src, tables: [t, more] } = tablesIn(text);
    return t && !more && !src.slice(0, t.at).trim() && !src.slice(t.end).trim() ? gridEditor(t, 'Table', true) : undefined;
  },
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
  drawTags();
  if (!cur || screen !== 'note' || mode === 'canvas') return;
  readBtn.textContent = reading ? 'Edit' : 'Done';
  if (!reading) { pageBody.replaceChildren(editor.view.dom); editor.view.requestMeasure(); return; }
  const view = pageText(cur.md).trim() ? render(cur.md, n => { if (cur) setMd(toggleTask(cur.md, n)); }, undefined, n => run(editTable)(n))
    : h('button', { type: 'button', cls: 'empty', onclick: () => setReading(false) }, 'Nothing typed yet. Click to write.');
  view.addEventListener('dblclick', e => { if (!(e.target as HTMLElement).closest('a,input')) setReading(false); });
  pageBody.replaceChildren(view);
}
function setMd(md: string) { if (!cur) return; cur.md = md; cur.mdDirty = true; editor.load(md); board.setDoc(md); drawPage(); touch(); }
/** Edit a table in the text through the grid. */
async function editTable(n: number) {
  const c = cur, was = c?.md ?? '', { src, tables } = tablesIn(was), t = tables[n];
  if (!t) return;
  const out = await gridEditor(t, 'Table', true);
  if (out === false && cur === c) { setReading(false); return; }
  if (!out) return;
  if (cur !== c || cur?.md !== was) { toast('The page changed meanwhile, so the table was not saved.'); return; }
  setMd(src.slice(0, t.at) + out + src.slice(t.end));
}
/** Add Markdown at the cursor, or at the end when the page is not being edited. */
function addText(text: string) {
  if (!cur) return;
  if (mode !== 'canvas' && !reading) editor.block(text); else setMd(cur.md.trim() ? `${cur.md.trimEnd()}\n\n${text}\n` : text + '\n');
}
async function insertTable() {
  const c = cur;
  if (!c || screen !== 'note') return;
  if (mode === 'canvas') { await board.addTable(); return; }
  if (!reading) {
    // With the cursor in a table, edit that one.
    const was = editor.text, at = editor.cursor, t = tablesIn(was).tables.find(t => at >= t.at && at <= t.end), out = await gridEditor(t ?? blankTable(), t ? 'Table' : 'New table');
    if (out && cur === c && editor.text === was) editor.block(out, t?.at, t?.end);
    return;
  }
  const out = await gridEditor(blankTable(), 'New table');
  if (out && cur === c) addText(out);
}
function setReading(v: boolean) { reading = v; localStorage.setItem('inkmap.reading', v ? '1' : '0'); drawPage(); if (!v) editor.view.focus(); }
function setMode(m: Mode) { board.finishEditing(); mode = m; localStorage.setItem('inkmap.mode', m); screen = 'note'; layout(); drawPage(); drawSide(); }

const title = h('input', { cls: 'title', 'aria-label': 'Note name', spellcheck: 'false',
  onkeydown: (e: KeyboardEvent) => { if (e.key === 'Enter') title.blur(); if (e.key === 'Escape') { title.value = baseName(cur?.path ?? ''); title.blur(); } },
  onblur: () => { const v = title.value.trim(), f = cur ? folderOf(cur.path) : ''; if (!v && cur) title.value = baseName(cur.path); else if (cur && v !== baseName(cur.path)) run(rename)((f ? f + '/' : '') + v); } });
const crumb = h('span', { cls: 'crumb' }), tagRow = h('div', { cls: 'tag-row' }), days = h('div', { cls: 'days' });
/** Tags of the open note, and arrows between journal notes. */
function drawTags() {
  const c = cur;
  if (!c) { tagRow.replaceChildren(); days.replaceChildren(); return; }
  const own = frontTags(c.md), low = new Set(own.map(t => t.toLowerCase())), typed = parseTags(pageText(c.md)).filter(t => !low.has(t));
  const show = (t: string) => { filter = { tag: t.toLowerCase() }; search.value = ''; showSide(true); drawSide(); };
  tagRow.replaceChildren(...own.map(t => h('span', {}, h('button', { type: 'button', onclick: () => show(t) }, '#' + t), h('button', { type: 'button', cls: 'x', title: `Remove #${t}`, 'aria-label': `Remove #${t}`, onclick: () => setTags(own.filter(x => x !== t)) }, '×'))),
    ...typed.map(t => h('span', {}, h('button', { type: 'button', onclick: () => show(t) }, '#' + t))), iconBtn('tag', 'Add or remove a tag', () => editTags()));
  const at = journalDate(c.path), same = at && index.notes.map(n => n.path).filter(p => journalDate(p) && baseName(p).includes('W') === baseName(c.path).includes('W')).sort();
  const go = (p: string | undefined, icon: string, label: string) => iconBtn(icon, p ? `${label}: ${baseName(p)}` : label, () => run(openNote)(p!), { disabled: !p });
  days.replaceChildren(...(same ? [go(same.filter(p => p < c.path).at(-1), 'prev', 'Earlier'), go(same.find(p => p > c.path), 'next', 'Later'), iconBtn('calendar', 'Journal calendar', () => openJournal(at!))] : []));
}
function setTags(tags: string[]) { if (cur) setMd(setFrontList(cur.md, 'tags', tags)); }
const editTags = run(async () => {
  const c = cur;
  if (!c) return;
  const own = frontTags(c.md), has = (t: string) => own.some(o => o.toLowerCase() === t.toLowerCase());
  const t = await ask({ title: 'Add or remove a tag', placeholder: 'Tag, such as work/plans', choices: q => {
    const tag = cleanTag(q), known = tagCounts().map(x => x[0]).filter(x => !has(x));
    const list = [...own, ...known].filter(x => !q || fuzzy(q.replace(/^#/, ''), x) > 0).map(x => ({ label: '#' + x, value: x, hint: has(x) ? 'Remove' : '' }));
    // A tag typed in full comes first, so Enter adds it.
    return tag && !list.some(x => x.value.toLowerCase() === tag.toLowerCase()) ? [{ label: `Add #${tag}`, value: tag }, ...list] : list;
  } });
  if (t && cur === c) setTags(has(t) ? own.filter(o => o.toLowerCase() !== t.toLowerCase()) : [...own, t]);
});
const readBtn = h('button', { type: 'button', cls: 'txt read', title: 'Edit or read' + keys.hint('page'), onclick: () => setReading(!reading) }, 'Edit');
const seg = h('div', { cls: 'seg', role: 'group', 'aria-label': 'View' }, ...(['page', 'both', 'canvas'] as Mode[]).map(m => h('button', { type: 'button', 'data-m': m, onclick: () => setMode(m) }, { page: 'Page', both: 'Both', canvas: 'Canvas' }[m])));
const panel = h('aside', { cls: 'panel', 'aria-label': 'Links' });
let panelOpen = localStorage.getItem('inkmap.panel') === '1';

function noteMenu(at: HTMLElement) {
  if (!cur) return;
  menu(at, [
    { label: 'Move or rename…', icon: 'note', run: run(async () => { const v = await ask({ title: 'Move or rename', value: cur!.path, placeholder: 'Notebook/Name', ok: 'Move' }); if (v) await rename(v); }) },
    { label: 'Insert table…', icon: 'table', run: run(insertTable) },
    { label: 'Version history…', icon: 'history', run: run(versions) },
    { label: 'Tags…', icon: 'tag', run: () => editTags() },
    ...(cur.path.startsWith(FOLDER) ? [{ label: 'New note from this template', icon: 'template', run: run(() => fromTemplate(cur!.path)) }, { label: 'Use for new notes in…', icon: 'template', run: run(assignTemplate) }] : []),
    { label: 'Export canvas as PDF', icon: 'doc', run: run(() => exportCanvas('pdf')) }, { label: 'Export canvas as PNG', icon: 'image', run: run(() => exportCanvas('png')) }, { label: 'Export canvas as SVG', icon: 'shape', run: run(() => exportCanvas('svg')) },
    { label: 'Print page or save as PDF', icon: 'doc', run: () => { setMode('page'); setReading(true); setTimeout(print, 100); } },
    { label: 'Move to trash', icon: 'trash', run: trash },
  ]);
}
function download(blob: Blob, name: string) {
  const a = h('a', { href: URL.createObjectURL(blob), download: name });
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
async function exportCanvas(kind: 'png' | 'svg' | 'pdf') {
  if (!cur) return;
  const name = baseName(cur.path), b = board.current().board;
  if (!b.items.length) { toast('The canvas is empty.'); return; }
  if (kind === 'pdf') { download(await exportPDF(b, board.boxHTML()), `${name}.pdf`); return; }
  const svg = await exportSVG(b, board.boxHTML());
  download(kind === 'png' ? await svgToPNG(svg) : new Blob([svg], { type: 'image/svg+xml' }), `${name}.${kind}`);
}

// ---- templates, history, trash, tasks ------------------------------------------------
const today = () => dayName(new Date());
const templates = () => index.notes.filter(n => n.path.startsWith(FOLDER)).map(n => ({ path: n.path, uses: n.uses ?? [] }));
/** Fill in a template, asking its questions first. Null if the user stops. */
async function filled(path: string, title: string, date: Date): Promise<{ md: string; board: Board } | null> {
  const t = await api.read(path), md = setFrontList(t.md, FOR, []), answers = new Map<string, string>();
  for (const q of questions([md, ...t.board.items.map(i => (i.t === 'card' ? i.text : ''))].join('\n'))) { const a = await ask({ title: q, ok: 'Next' }); if (a === null) return null; answers.set(q, a); }
  const put = (s: string) => fill(s, { title, date, answers });
  return { md: put(md), board: { ...t.board, ocr: undefined, items: t.board.items.map(i => (i.t === 'card' ? { ...i, text: put(i.text) } : i)) } };
}
async function fromTemplate(path: string, folder = '', name?: string, day?: Date) {
  name ??= (await ask({ title: `New note from “${baseName(path)}”`, value: folder ? '' : today(), placeholder: 'Note name', ok: 'Create' })) ?? undefined;
  if (!name) return;
  board.finishEditing(); await flush();
  const now = new Date(), date = day ? new Date(day.getFullYear(), day.getMonth(), day.getDate(), now.getHours(), now.getMinutes()) : now, t = await filled(path, baseName(name), date);
  if (t) await make((folder && !name.includes('/') ? folder + '/' : '') + name, t);
}
/** Add a template's text and drawing to the open note. */
async function insertTemplate() {
  const c = cur, all = templates();
  if (!c) return;
  const p = await ask({ title: 'Insert a template', choices: q => all.filter(t => !q || fuzzy(q, baseName(t.path)) > 0).map(t => ({ label: baseName(t.path), value: t.path })) });
  if (!p) return;
  const t = await filled(p, baseName(c.path), new Date());
  if (!t || cur !== c) return;
  if (pageText(t.md).trim()) addText(pageText(t.md).trim());
  board.place(t.board.items);
}
async function saveTemplate() {
  if (!cur) return;
  const name = await ask({ title: 'Save as a template', value: baseName(cur.path), ok: 'Save' });
  if (!name) return;
  await flush();
  await api.create(FOLDER + name, { md: cur.md, board: { ...cur.board, ocr: undefined }, unique: true });
  await refresh(); toast(`“${name}” is now a template.`, { label: 'Open', run: () => openTarget(FOLDER + name) });
}
/** Choose which new notes start from the open template. */
async function assignTemplate() {
  const c = cur;
  if (!c) return;
  const folders = new Set<string>();
  for (const n of index.notes) if (!n.path.startsWith(FOLDER)) for (let f = folderOf(n.path); f; f = folderOf(f)) if (f !== JOURNAL) folders.add(f);
  const uses = templateUses(c.md), all: [string, string][] = [[DAYS, 'Journal days'], [WEEKS, 'Journal weeks'], [EVERYWHERE, 'All notebooks without their own template'], ...[...folders].sort().map((f): [string, string] => [f, f])];
  const has = (v: string) => uses.some(u => u.toLowerCase() === v.toLowerCase());
  const v = await ask({ title: 'New notes that start from this template', choices: q => all.filter(x => !q || fuzzy(q, x[1]) > 0).map(([value, label]) => ({ label, value, hint: has(value) ? 'On. Choose to turn off' : '' })) });
  if (!v || cur !== c) return;
  setMd(setFrontList(c.md, FOR, has(v) ? uses.filter(u => u.toLowerCase() !== v.toLowerCase()) : [...uses, v]));
  await flush(); await refresh();
  toast(has(v) ? 'This template is no longer used there.' : 'New notes there now start from this template.');
}
const useName = (u: string) => ({ [EVERYWHERE]: 'all notebooks' })[u] ?? u;
function newMenu(at: HTMLElement) {
  const all = templates();
  menu(at, [...all.map(n => ({ label: baseName(n.path) + (n.uses.length ? ` (${n.uses.map(useName).join(', ')})` : ''), icon: 'template', run: run(() => fromTemplate(n.path)) })),
    ...(cur && all.length ? [{ label: 'Insert into this note…', icon: 'keep', run: run(insertTemplate) }] : []), ...(cur ? [{ label: 'Save this note as a template…', icon: 'copy', run: run(saveTemplate) }] : []),
    { label: all.length ? 'Add a template' : 'Create your first template', icon: 'plus', run: run(async () => { await make(FOLDER + 'Template', { unique: true, md: all.length ? '' : '# {{title}}\n\n{{date}} {{time}}\n\n- [ ] ' }); toast('Notes in the Templates folder are templates. {{title}}, {{date}}, {{time}} and {{prompt:Question}} are filled in.'); }) }]);
}
async function versions() {
  if (!cur) return;
  await flush();
  const n = cur, list = await api.versions(n.path);
  await modal(`Versions of “${baseName(n.path)}”`, close => {
    if (!list.length) return [h('p', {}, 'No earlier versions yet. InkMap keeps one at most every ten minutes while you edit.')];
    const view = h('div', { cls: 'version' }), pick = async (at: number, b: HTMLElement) => {
      for (const x of b.parentElement!.children) x.setAttribute('aria-pressed', String(x === b));
      const v = await api.version(n.path, at);
      view.replaceChildren(v.board.items.length ? thumbnail(v.board, v.md, 460, 260) : '', render(v.md),
        h('div', { cls: 'row' }, h('button', { type: 'button', cls: 'primary', onclick: run(async () => { await flush(); show(await api.revert(n.path, at)); await refresh(); close(); toast('Restored. The version you had is in the history too.'); }) }, 'Restore this version')));
    };
    const side = h('div', { cls: 'version-list' }, ...list.map(v => h('button', { type: 'button', onclick: (e: Event) => run(pick)(v.at, e.currentTarget as HTMLElement) }, new Date(v.at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }))));
    void pick(list[0].at, side.firstElementChild as HTMLElement).catch(fail);
    return [h('div', { cls: 'versions' }, side, view)];
  }, true);
}
const openTrash = run(async () => {
  const list = await api.trashed();
  await modal('Trash', close => list.length ? [
    h('div', { cls: 'trash' }, ...list.map(t => h('div', {}, h('span', {}, t.path, h('small', {}, new Date(t.at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }))), h('button', { type: 'button', cls: 'txt', onclick: run(async () => { const r = await api.restore(t); close(); await refresh(); await openNote(r.path); }) }, 'Restore')))),
    h('div', { cls: 'row' }, h('button', { type: 'button', cls: 'danger', onclick: run(async () => { if (await confirmBox('Empty the trash?', `${list.length} ${list.length === 1 ? 'note' : 'notes'} will be deleted for good. This cannot be undone.`, 'Delete for good')) { await api.emptyTrash(); close(); toast('The trash is empty.'); } }) }, 'Empty trash')),
  ] : [h('p', {}, 'The trash is empty.')]);
});
const tasksEl = h('section', { cls: 'tasks', 'aria-label': 'Tasks' });
async function drawTasks() {
  const all = (await api.tasks()).filter(t => !t.done && !t.path.startsWith(FOLDER)), now = today();
  const groups: [string, Task[]][] = [['Overdue', all.filter(t => t.due && t.due < now)], ['Today', all.filter(t => t.due === now)], ['Later', all.filter(t => t.due && t.due > now)], ['No date', all.filter(t => !t.due)]];
  tasksEl.replaceChildren(h('div', {}, h('h1', {}, 'Tasks'), ...(all.length ? groups.filter(g => g[1].length).flatMap(([name, list]) => [h('h2', {}, name), ...list.sort((a, b) => (a.due ?? '').localeCompare(b.due ?? '')).map(taskRow)]) : [h('p', { cls: 'muted' }, 'No open tasks. Write “- [ ] something” on a page to add one, with a date like @2027-01-31 if it is due.')])));
}
function taskRow(t: Task) {
  const text = render(t.text), box = h('input', { type: 'checkbox', 'aria-label': t.text, onchange: run(async () => {
    await flush();
    const n = await api.read(t.path), next = toggleTask(n.md, t.n);
    await api.save(t.path, n.rev, next);
    if (cur?.path === t.path) { const d = await api.read(t.path); cur.md = d.md; cur.rev = d.rev; editor.load(d.md); board.setDoc(d.md); }
    await refresh(); await drawTasks();
  }) });
  return h('div', { cls: 'task-row' }, box, text, t.due && h('time', {}, t.due), h('button', { type: 'button', cls: 'txt', onclick: () => run(openNote)(t.path) }, baseName(t.path)));
}
// ---- journal, plugins, commands --------------------------------------------------------------
const journalView = new JournalView({ open: d => run(openDay)(d), openWeek: d => run(openDay)(d, true), thumb: p => thumb(p, 150, 92) });
let dueDays = new Map<string, number>();
const journalArgs = (): [string[], Map<string, number>] => [index.notes.map(n => n.path).filter(journalDate), dueDays];
const openJournal = run(async (at?: Date) => {
  board.finishEditing(); await flush();
  const [tasks] = await Promise.all([api.tasks(), refresh()]);
  dueDays = new Map(); for (const t of tasks) if (!t.done && t.due && !t.path.startsWith(FOLDER)) dueDays.set(t.due, (dueDays.get(t.due) ?? 0) + 1);
  screen = 'journal'; layout(); journalView.show(...journalArgs(), at ?? new Date()); drawSide();
  if (innerWidth < 800) showSide(false);
});
const plugins = new PluginHost({
  notes: () => index.notes, current: () => cur?.path ?? null, before: () => hooks.flush(), after: () => reload(), open: p => { if (info(p)) run(openNote)(p); },
  insert: md => { if (!cur) throw new Error('No note is open'); addText(md); }, place: items => { if (!cur) throw new Error('No note is open'); if (mode === 'page') setMode('both'); board.place(items); },
  changed: () => { drawPage(); board.rerender(); },
});
const talk = new AssistantPanel({
  note: () => (cur && screen === 'note' ? cur.path : ''), before: () => hooks.flush(), after: () => reload(), fail,
  render: md => renderMarkdown(md, { closed: true, exists: t => !!resolve(t), open: t => { if (resolve(t)) openTarget(t); else toast('There is no such note.'); }, tag: t => { filter = { tag: t }; search.value = ''; showSide(true); drawSide(); }, embed: t => thumb(t, 280, 160).catch(() => null) }),
  settings: () => openSettings('.ai-set'), toggled: on => aiBtn.setAttribute('aria-pressed', String(on)),
});
const goes: Partial<Record<ActionId, () => void>> = {
  switcher: () => switcher(), commands: () => openCommands(), map: () => openMap(), new: () => newNote(), tasks: () => openTasks(), today: () => journal(), journal: () => openJournal(), tag: () => editTags(), assistant: () => talk.toggle(),
  replace: () => openReplace(), table: run(insertTable), lock: () => { if (index.encrypted) run(hooks.lock)(); }, page: () => { if (mode === 'canvas') setMode('page'); setReading(!reading); },
};
const openCommands = run(async () => {
  const all: { label: string; hint?: string; run: () => void }[] = [
    ...plugins.commands(), ...ACTIONS.filter(a => goes[a.id] && a.id !== 'commands' && (a.id !== 'lock' || index.encrypted)).map(a => ({ label: a.label, hint: keys.get(a.id), run: goes[a.id]! })),
    ...templates().map(t => ({ label: `New note from “${baseName(t.path)}”`, hint: 'Template', run: run(() => fromTemplate(t.path)) })),
    ...(cur ? [{ label: 'Insert a template', run: run(insertTemplate) }, { label: 'Save this note as a template', run: run(saveTemplate) }, { label: 'Version history', run: run(versions) }] : []),
    ...(cur?.path.startsWith(FOLDER) ? [{ label: 'Use this template for new notes in…', run: run(assignTemplate) }] : []),
    { label: 'Settings', run: () => openSettings() }, { label: 'Sync now', run: run(async () => { if ((await api.status()).sync) await syncNow(hooks); else openSettings(); }) }, { label: 'Trash', run: () => openTrash() },
  ];
  const v = await ask({ title: 'All commands', placeholder: 'Find a command', choices: q => (q ? all.map((a, i) => ({ a, i, s: fuzzy(q, a.label) })).filter(x => x.s > 0).sort((x, y) => y.s - x.s) : all.map((a, i) => ({ a, i }))).map(({ a, i }) => ({ label: a.label, hint: a.hint, value: String(i) })) });
  if (v) all[Number(v)].run();
});
const openTasks = run(async () => { board.finishEditing(); await flush(); await drawTasks(); screen = 'tasks'; layout(); drawSide(); });

// ---- settings and locking ---------------------------------------------------------------
let locked: HTMLElement | null = null;
/** Writing that could not be saved before the vault locked. It is saved after unlocking. */
let unsaved: Current | null = null;
function showLock() {
  if (locked) return;
  board.finishEditing();
  if (dirty()) unsaved = cur;
  clearTimeout(timer); clearTimeout(readTimer);
  cur = null; index = { vault: '', encrypted: true, notes: [], clashes: 0 }; hits = []; filter = {}; search.value = '';
  // Clear what was on screen, not just cover it.
  editor.load(''); board.load('', emptyBoard(), ''); pageBody.replaceChildren(); panel.replaceChildren(); tasksEl.replaceChildren(); map.show([], {}, ''); journalView.clear(); plugins.stop(); talk.forget(); drawTags(); closePdfs();
  title.value = ''; crumb.textContent = ''; document.title = 'InkMap'; document.querySelectorAll('dialog').forEach(d => d.remove());
  screen = 'note'; layout(); drawSide();
  locked = lockScreen(async () => { locked?.remove(); locked = null; await start(); });
  document.body.append(locked);
}
/** Re-read the open note after its file may have changed. */
async function reload() {
  await refresh();
  const n = cur;
  if (!n || dirty() || saving) return;
  if (!info(n.path)) { cur = null; layout(); drawSide(); return; }
  const disk = await api.read(n.path);
  if (cur === n && !dirty() && !saving && (disk.rev.md !== n.rev.md || disk.rev.ink !== n.rev.ink)) show(disk);
}
const hooks: SettingsHooks = {
  flush: async () => { board.finishEditing(); await flush(); },
  lock: async () => { board.finishEditing(); await flush(); await api.lock(); showLock(); },
  changed: async what => {
    if (what === 'encrypted') for (const k of Object.keys(localStorage)) if (/^inkmap\.(view:|last|closed)/.test(k)) localStorage.removeItem(k);
    if ((await api.status()).state === 'locked') { showLock(); return; }
    await reload();
    if (cur) named(cur.path);
  },
  replugged: () => plugins.start(), retrained: () => talk.restart(),
  keys, rekeyed: () => { board.relabel(); readBtn.title = 'Edit or read' + keys.hint('page'); },
  reading: { on: readingOn, set: v => { localStorage.setItem('inkmap.read', v ? '1' : '0'); void api.status().then(s => { hasModel = s.model; readSoon(0); }); }, all: readAll },
};
const openSettings = run(async (at?: string) => { await settings(hooks, at); });
const editing = { before: () => hooks.flush(), after: () => reload() };
const openReplace = (o: Partial<Replace> = {}) => run(() => replaceDialog(o, editing))();
const openClashes = run(() => clashDialog({ ...editing, view: n => h('div', {}, n.board.items.length ? thumbnail(n.board, n.md, 420, 240) : '', n.md && render(n.md)) }));

// The server locks an unused vault. Tell it about use that needs no request, such as reading.
let lastUse = Date.now(), lastPing = 0;
presence.away = () => Date.now() - lastUse > 60_000;
const used = () => {
  const now = lastUse = Date.now();
  if (!index.encrypted || locked || now - lastPing < 30_000) return;
  lastPing = now; void api.ping().then(async () => { if ((await api.status()).state === 'locked') showLock(); }).catch(() => {});
};
for (const k of ['pointerdown', 'pointermove', 'keydown', 'wheel']) addEventListener(k, used, { capture: true, passive: true });
setInterval(() => void (async () => {
  const idle = Date.now() - lastUse;
  if (!index.encrypted || locked || idle < 20_000) return;
  const s = await api.status();
  if (s.state === 'locked') showLock();
  else if (s.autoLock && idle > s.autoLock * 60_000 - 30_000) { board.finishEditing(); await flush(); }
})().catch(() => {}), 10_000);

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
const tasksBtn = h('button', { type: 'button', cls: 'nav', onclick: () => openTasks() }, icon('tasks'), 'Tasks');
const calBtn = iconBtn('calendar', 'Journal calendar', () => openJournal());
const aiBtn = h('button', { type: 'button', cls: 'nav', title: 'Ask about your notes' + keys.hint('assistant'), onclick: () => talk.toggle() }, icon('ai'), 'Assistant');
const clashBtn = h('button', { type: 'button', cls: 'nav clash', onclick: () => openClashes() });
const side = h('aside', { cls: 'side', 'aria-label': 'Sidebar' },
  h('div', { cls: 'brand' }, h('img', { src: '/icon.svg', alt: '', width: '26', height: '26' }), h('b', {}, 'InkMap'), iconBtn('theme', 'Light or dark', () => { localStorage.setItem('inkmap.theme', document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'); rethemed(); })),
  h('div', { cls: 'nav-row' }, h('button', { type: 'button', cls: 'nav new', onclick: () => newNote() }, icon('plus'), 'New note'), iconBtn('template', 'New from a template', e => newMenu(e.currentTarget as HTMLElement))),
  mapBtn, h('div', { cls: 'nav-row' }, h('button', { type: 'button', cls: 'nav', onclick: () => journal() }, icon('journal'), 'Today'), calBtn), tasksBtn, aiBtn,
  h('div', { cls: 'search-row' }, h('div', { cls: 'search' }, icon('search'), search), iconBtn('replace', 'Find and replace in all notes', () => openReplace({ find: search.value.trim() }))), clashBtn, tree, tags,
  h('div', { cls: 'foot' }, iconBtn('command', 'All commands' + keys.hint('commands'), () => openCommands()), iconBtn('gear', 'Settings: handwriting, encryption, sync, assistant, plugins, shortcuts', () => openSettings()), iconBtn('sync', 'Sync now', run(async () => { if ((await api.status()).sync) await syncNow(hooks); else openSettings(); })), iconBtn('trash', 'Trash', () => openTrash())));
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
  calBtn.setAttribute('aria-pressed', String(screen === 'journal')); mapBtn.setAttribute('aria-pressed', String(screen === 'map')); tasksBtn.setAttribute('aria-pressed', String(screen === 'tasks'));
  const top = tree.scrollTop;
  clashBtn.hidden = !index.clashes; clashBtn.replaceChildren(icon('warn'), `${index.clashes} conflicting ${index.clashes === 1 ? 'copy' : 'copies'}`);
  if (filter.q) tree.replaceChildren(...(hits.length ? hits.map(x => row(x.path, 0, x.snippet || folderOf(x.path))) : [h('p', { cls: 'muted' }, hasModel ? 'No notes match.' : 'No notes match. To search handwriting, set it up in Settings.')]));
  else if (filter.tag) tree.replaceChildren(h('button', { type: 'button', cls: 'nav', onclick: () => { filter = {}; drawSide(); } }, `#${filter.tag}  ×`), h('button', { type: 'button', cls: 'nav', onclick: () => openReplace({ kind: 'tag', find: filter.tag, to: filter.tag }) }, icon('replace'), 'Rename this tag…'), ...index.notes.filter(n => n.tags.some(t => underTag(t, filter.tag!))).map(n => row(n.path)));
  else {
    const out: HTMLElement[] = [];
    const walk = (dir: string, depth: number) => {
      const pre = dir ? dir + '/' : '', inside = index.notes.filter(n => n.path.startsWith(pre)), subs = new Set<string>();
      for (const n of inside) { const rest = n.path.slice(pre.length); if (rest.includes('/')) subs.add(rest.split('/')[0]); }
      for (const s of subs) {
        const p = pre + s, shut = closed.has(p);
        const f = h('div', { cls: 'folder' }, h('button', { type: 'button', 'aria-expanded': String(!shut), onclick: () => { if (shut) closed.delete(p); else closed.add(p); memory().setItem('inkmap.closed', JSON.stringify([...closed])); drawSide(); } }, s), iconBtn('plus', `New note in ${s}`, () => newNote(p)));
        f.style.paddingLeft = `${depth * 14}px`; out.push(f);
        if (!shut) walk(p, depth + 1);
      }
      for (const n of inside) if (folderOf(n.path) === dir) out.push(row(n.path, depth));
    };
    walk('', 0); tree.replaceChildren(...out);
  }
  tree.scrollTop = top;
  // Top-level tags, or the tags directly below the chosen one.
  const under = filter.tag ? filter.tag + '/' : '', level = new Map<string, number>();
  for (const n of index.notes) for (const t of new Set(n.tags.filter(t => t.startsWith(under)).map(t => under + t.slice(under.length).split('/')[0]))) level.set(t, (level.get(t) ?? 0) + 1);
  const chip = (t: string, label: string, n: number | null) => h('button', { type: 'button', 'aria-pressed': String(filter.tag === t), onclick: () => { filter = { tag: t }; search.value = ''; drawSide(); } }, label, n !== null && h('small', {}, ` ${n}`));
  tags.replaceChildren(...(filter.tag?.includes('/') ? [chip(folderOf(filter.tag), `‹ #${folderOf(filter.tag)}`, null)] : []), ...[...level].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 60).map(([t, n]) => chip(t, `#${t}`, n)));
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
  h('div', { cls: 'names' }, crumb, title, days), tagRow, status, readBtn, seg, linksBtn, iconBtn('more', 'Note actions', e => noteMenu(e.currentTarget as HTMLElement)));
const mainEl = h('main', {}, page, board.el, map.el, tasksEl, journalView.el, blank, panel, plugins.el, talk.el);
document.getElementById('app')!.append(side, h('div', { cls: 'work' }, head, mainEl));
function layout() {
  const note = screen === 'note' && !!cur;
  page.hidden = !note || mode === 'canvas'; board.el.hidden = !note || mode === 'page';
  map.el.hidden = screen !== 'map'; tasksEl.hidden = screen !== 'tasks'; journalView.el.hidden = screen !== 'journal'; blank.hidden = screen !== 'note' || !!cur; panel.hidden = !note || !panelOpen;
  head.classList.toggle('bare', !note); readBtn.hidden = !note || mode === 'canvas';
  linksBtn.setAttribute('aria-pressed', String(panelOpen));
  for (const b of seg.children) b.setAttribute('aria-pressed', String((b as HTMLElement).dataset.m === mode));
}
const typing = (e: Event) => !!(e.target as HTMLElement).closest?.('input,textarea,select,[contenteditable=true],dialog');
const onBoard = () => screen === 'note' && !!cur && mode !== 'page' && !document.querySelector('dialog[open]');
addEventListener('keydown', e => {
  const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
  if (locked || document.querySelector('dialog[open]')) return;
  if (mod && k === 's') { e.preventDefault(); board.finishEditing(); run(flush)(); return; }
  const act = keys.action(e), go = act && goes[act];
  if (go) { e.preventDefault(); if (!e.repeat) go(); return; }
  if (!act && mod && k === 'p') { e.preventDefault(); switcher(); return; }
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
addEventListener('popstate', e => { const p = e.state?.note ?? decodeURIComponent(location.hash.slice(1)); if (p && info(p)) run(openNote)(p); });

showSide(localStorage.getItem('inkmap.side') !== '0' && innerWidth >= 800);
layout();
async function start() {
  const st = await api.status();
  hasModel = st.model;
  if (st.state === 'locked') { showLock(); return; }
  if (unsaved) {
    const u = unsaved, r = await api.save(u.path, u.rev, u.mdDirty ? u.md : undefined, u.inkDirty ? u.board : undefined);
    unsaved = null;
    if (r.conflict) toast(`Your last changes were saved as “${baseName(r.conflict)}”.`);
  }
  await refresh();
  const want = [history.state?.note, decodeURIComponent(location.hash.slice(1)), memory().getItem('inkmap.last') ?? '', 'Welcome'].find(p => p && info(p)) ?? index.notes[0]?.path;
  if (want) await openNote(want);
  await document.fonts.ready; board.remeasure(); readSoon();
  await plugins.start();
  talk.start();
}
run(start)();

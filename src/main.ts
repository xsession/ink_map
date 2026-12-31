import '@fontsource-variable/inter';
import '@fontsource-variable/inter/wght-italic.css';
import '@fontsource-variable/instrument-sans';
import '@fontsource-variable/literata';
import './style.css';
import { AssistantPanel } from './assistant.ts';
import { api, ApiError, presence } from './api.ts';
import { BoardView } from './board.ts';
import { ask, h, icon, iconBtn, menu, toast, type Choice } from './dom.ts';
import { Editor } from './editor.ts';
import { Visual } from './visual.ts';
import { Keys } from './keys.ts';
import { awaitClip, cropPicture, fileToMarkdown, keepPicture, speech } from './extra.ts';
import { toMarkdown } from './richtext.ts';
import { Sound } from './sound.ts';
import { baseName, cleanTag, folderOf, frontTags, headings, MARKS, pageText, parseTags, resolveNote, setFrontList, toggleTask, underTag } from './links.ts';
import { JournalView } from './journal.ts';
import { ACTIONS, type ActionId } from './keys.ts';
import { PluginHost } from './plugins.ts';
import { proofDialog } from './proofui.ts';
import { Dictate, type Put } from './dictate.ts';
import { grammarOn, setGrammar } from './grammar.ts';
import { fit } from './spoken.ts';
import { applySpelling, languages, matchSpelling, setSpelling, spellOn } from './spell.ts';
import { dayStyle, showDay, showMoment, showStored, showTime } from './dates.ts';
import { dayName, DAYS, EVERYWHERE, fill, FOLDER, FOR, JOURNAL, journalDate, questions, templateFor, templateUses, weekName, WEEKS } from './templates.ts';
import { MapView } from './map.ts';
import { renderMarkdown, tablesIn } from './markdown.ts';
import { clashDialog, replaceDialog } from './notes.ts';
import { readItems, readPicture, recogniseBoard } from './ocr.ts';
import { closePdfs, importPdf, pdfText, renderPdf } from './pdf.ts';
import { confirmBox, lockScreen, modal, passwordBox, settings, syncNow, type SettingsHooks } from './settings.ts';
import { exportPDF, exportSVG, SHEETS, svgToPNG } from './export.ts';
import { INKS, thumbnail } from './render.ts';
import { blankTable, gridEditor } from './table.ts';
import { blocksIn, swapBlock } from './base.ts';
import { editMachine, machineView, newMachine } from './machineui.ts';
import { editMap, mapView, newMap } from './mindmapui.ts';
import { parseMap } from './mindmap.ts';
import { diagram } from './diagram.ts';
import { propsOf, setProp, showValue } from './props.ts';
import { PropPanel } from './propui.ts';
import { noteFile } from './paper.ts';
import { readQr } from './qrset.ts';
import { appReady } from './appready.ts';
import { catchDownloads, saveBlob, saveUrl } from './savefile.ts';
import { notesIn, unzip } from './zipfile.ts';
import { BlogView } from './blog.ts';
import { BookView } from './book.ts';
import { KatalogView } from './katalogui.ts';
import { TrackerView } from './trackerui.ts';
import { CRAFT, craftFor, openCraft, type Craft } from './craft.ts';
import { noteHtml, sheetsToMarkdown, tablesHtml, tablesOf } from './office.ts';
import { folded, sizers, unfold } from './sizer.ts';
import { addIdea, dropIdea, IDEAS, ideasOf, ideaText, tickIdea, type Idea } from './ideas.ts';
import { issuesOf, newIssue, nextNumber } from './tracker.ts';
import { ChatView } from './chatui.ts';
import { LiveClient } from './liveclient.ts';
import { Transaction } from '@codemirror/state';
import { BurnView } from './burnui.ts';
import { cutAt } from './parts.ts';
import { bounds } from './ink.ts';
import { FILTERS } from './query.ts';
import { Reminders } from './remind.ts';
import { flushOutbox, worker } from './outbox.ts';
import { NowBar } from './now.ts';
import { applyFonts, fontOf, setFont, setSize, setWidth, SIZES, sizeOf, usedFont, widthOf } from './fonts.ts';
import { Tabs, howOf, type How } from './tabs.ts';
import { baseView, newBase, redrawViews } from './views.ts';
import { emptyBoard, everyPage, pageWith, sheets, uid, type Board, type Index, type Item, type Marked, type NoteData, type NoteInfo, type PropValue, type Recording, type Replace, type Rev, type Remark, type Shelf, type Task } from './types.ts';

declare const __APP__: boolean;
// In the Android app the vault runs inside the app; it has to be in place before the first request.
if (__APP__) { document.documentElement.classList.add('in-app'); await appReady(); catchDownloads(e => toast(`It could not be saved: ${(e as Error)?.message ?? e}`)); }

type Mode = 'page' | 'both' | 'canvas';
interface Current { path: string; md: string; board: Board; rev: Rev; mdDirty: boolean; inkDirty: boolean;
  /** Password of a note that has its own. It is kept only while the note is open. */
  secret?: string }

let index: Index = { vault: '', encrypted: false, notes: [], clashes: 0 };
const keys = new Keys(localStorage);
let cur: Current | null = null;
/** The pane beside is a second InkMap in a frame, without sidebar and tabs. The two talk through these. */
interface Beside { path(): string; dirty(): boolean; open(path: string): Promise<void>; flush(): Promise<void>; reload(): Promise<void>; restart(): Promise<void>; lock(): void; theme(): void; focus(): void }
interface Main { at(): string; go(id: ActionId): void; open(path: string, how: How): Promise<boolean>; lock(): void; close(): Promise<void>; tag(t: string): void; changed(path: string): void }
type Linked = Window & { inkmapMain?: Main; inkmapBeside?: Beside };
const PANE = new URLSearchParams(location.search).has('beside') && parent !== window, OWN = PANE ? '.beside' : '';
const mainPane = (): Main | undefined => (PANE ? (parent as Linked).inkmapMain : undefined);
let mode: Mode = (localStorage.getItem('inkmap.mode' + OWN) as Mode) || (PANE ? 'page' : 'canvas');
let reading = localStorage.getItem('inkmap.reading' + OWN) !== '0';
let screen: 'note' | 'map' | 'tasks' | 'journal' | 'marked' | 'blog' | 'book' | 'katalog' | 'burn' | 'projects' | 'chat' = 'note';
let hasOffice = false;
let shelf: Shelf = { pins: [], order: {}, colors: {}, sort: 'name', marks: [], searches: [], kinds: {}, projects: [], plan: [], libraries: [] };
const marks = (): [string, string][] => [...MARKS, ...shelf.marks];
async function setShelf(o: Partial<Shelf>) { shelf = await api.setShelf(o); drawSide(); }
let hasModel = false;
let filter: { tag?: string; q?: string } = {};
let hits: { path: string; snippet: string }[] = [];

/** Note names must not outlive the session in an encrypted vault. */
const memory = () => (index.encrypted ? sessionStorage : localStorage);
const newBoard = (): Board => ({ ...emptyBoard(), paper: (localStorage.getItem('inkmap.paper') as Board['paper']) || 'dots' });
const paths = () => index.notes.map(n => n.path);
const info = (p: string): NoteInfo | undefined => index.notes.find(n => n.path === p);
const resolve = (t: string) => resolveNote(t, index.notes, cur?.path ?? '');
const fail = (e: unknown) => { if (e instanceof ApiError && e.status === 423) { showLock(); return; } toast(e instanceof ApiError ? e.message : 'Something went wrong'); };
/** Wrap an async handler so failures reach the user. */
const run = <A extends unknown[]>(f: (...a: A) => Promise<unknown>) => (...a: A) => { f(...a).catch(e => { if (!(e instanceof ApiError)) console.error(e); fail(e); }); };

// ---- theme -----------------------------------------------------------------
const media = matchMedia('(prefers-color-scheme: dark)');
function applyTheme() {
  const t = localStorage.getItem('inkmap.theme'), dark = t ? t === 'dark' : media.matches, root = document.documentElement;
  root.dataset.theme = dark ? 'dark' : 'light'; root.dataset.look = localStorage.getItem('inkmap.look') === 'plain' ? 'plain' : 'dense';
  for (const [k, v] of Object.entries(INKS)) root.style.setProperty(`--c-${k}`, v[dark ? 1 : 0]);
  applyFonts();
}
applyTheme();
const rethemed = () => { applyTheme(); board.retheme(); map.retheme(); drawPage(); plugins.retheme(); if (screen === 'journal') journalView.show(...journalArgs()); beside()?.theme(); };
/** Text has another size in another font, so measure the canvas again. */
async function refonted() { applyFonts(); await Promise.all((['ui', 'read'] as const).flatMap(p => [400, 600].map(w => document.fonts.load(`${w} 16px ${usedFont(p)}`)))).catch(() => {}); rethemed(); board.rerender(); }
media.addEventListener('change', () => rethemed());

// ---- shared rendering --------------------------------------------------------
async function thumb(target: string, w = 236, hh = 130): Promise<HTMLCanvasElement | null> {
  const p = resolve(target);
  if (!p) return null;
  const n = cur?.path === p ? cur : await api.read(p);
  if (info(p)?.locked) return null;
  await document.fonts.ready;
  const pics = new Map<string, CanvasImageSource>(), first = n.board.items.find(i => i.t === 'pdf');
  if (first?.t === 'pdf') await renderPdf(first.src, first.page, w * 2).then(c => pics.set(first.id, c)).catch(() => {});
  else await Promise.all(n.board.items.filter(i => i.t === 'image').slice(0, 12).map(async i => { const im = new Image(); im.src = '/vault/' + i.src; await im.decode().then(() => pics.set(i.id, im)).catch(() => {}); }));
  return thumbnail(n.board, n.md, w, hh, pics);
}
const render = (md: string, check?: (n: number) => void, resized?: () => void, table?: (n: number) => void) => renderMarkdown(md, {
  exists: t => !!resolve(t), open: (t, head) => openAt(t, head), folded: check ? folds : undefined, tag: t => showTag(t),
  embed: (t, head) => (head.startsWith('^') ? frameView(t, head.slice(1)) : thumb(t, 560, 300)).catch(() => null), check, resized, table, block: (l, c) => plugins.block(l, c) ?? (l === 'mermaid' ? diagram(c) : null),
  drawing: (lang, code, n) => drawingView(lang, code, n, md, !!check),
  base: (code, n) => baseView(code, { notes: () => index.notes, kinds: () => shelf.kinds, here: cur?.path ?? '', id: `${check ? cur?.path : 'card'}\n${n}${check ? '' : code}`, open: p => run(openNote)(p), edit: editNote, create: createIn, fail, thumb: p => thumb(p, 220, 110),
    ...(check && cur?.md === md && { save: next => { visual.settle(); const out = cur && swapBlock(cur.md, 'base', n, code, next); if (out) setMd(out); else toast('Change this view in the text of the page.'); } }) }) });
/** A mind map or state machine in a page. It can be edited where the page itself is shown, not in cards and previews. */
function drawingView(lang: string, code: string, n: number, md: string, live: boolean): HTMLElement {
  const edit = live && cur?.md === md ? () => editDrawing(lang, code, n) : undefined;
  return lang === 'mindmap' ? mapView(code, live ? { open: (t, head) => openAt(t, head), exists: t => !!resolve(t), edit } : {}) : machineView(code, edit);
}
/** Open the editor for a drawing: the `n`th of its kind in the page, or a new one for `n` null. */
function editDrawing(lang: string, code: string, n: number | null) {
  const c = cur; if (!c) return;
  const put = (md: string) => { setMd(md); }, block = (next: string) => `\`\`\`${lang}\n${next}\n\`\`\``;
  const save = (next: string): string | null => {
    if (cur !== c) return 'Another note is open now, so this could not be saved.';
    visual.settle();
    if (n === null) { addText(block(next)); if (mode === 'canvas') setMode('page'); if (!reading) setReading(true); return null; }
    const out = swapBlock(c.md, lang, n, code, next);
    if (out) { put(out); return null; }
    // The text around it changed while the window was open. Nothing drawn may be lost.
    put(`${c.md.trimEnd()}\n\n${block(next)}\n`); toast('The page changed meanwhile, so the drawing was added at its end.'); return null;
  };
  const shut = () => { if (!reading) focusPage(); };
  if (lang === 'mindmap') void editMap(code, { save, exists: t => !!resolve(t), names: index.notes.map(x => (index.notes.some(y => y !== x && baseName(y.path) === baseName(x.path)) ? x.path : baseName(x.path))) }).then(shut, fail);
  else try { void editMachine(code, { save }).then(shut, fail); } catch (e) { toast(`This state machine cannot be opened. ${(e as Error).message}`); }
}
const newDrawing = (lang: string) => { if (cur) editDrawing(lang, lang === 'mindmap' ? newMap(baseName(cur.path)) : newMachine(baseName(cur.path)), null); };
/** The drawings of the page, to edit them without leaving the way of writing, and new ones. */
function drawingMenu(at: HTMLElement) {
  if (!cur) return; visual.settle(); const md = cur.md, maps = blocksIn(md, 'mindmap'), machines = blocksIn(md, 'statemachine');
  menu(at, [...maps.map((c, n) => ({ label: `Edit “${parseMap(c).text.slice(0, 40) || 'Mind map'}”`, icon: 'mind', run: () => editDrawing('mindmap', c, n) })), ...machines.map((c, n) => ({ label: `Edit “${/^\s*machine[ \t]+(\S+)/.exec(c)?.[1] ?? 'State machine'}”`, icon: 'states', run: () => editDrawing('statemachine', c, n) })),
    { label: 'New mind map…', icon: 'mind', run: () => newDrawing('mindmap') }, { label: 'New state machine…', icon: 'states', run: () => newDrawing('statemachine') }]);
}
/** List the notes with a tag in the sidebar. */
function showTag(t: string) { const m = mainPane(); if (m) { m.tag(t); return; } filter = { tag: t }; search.value = ''; showSide(true); drawSide(); }
/** Change the text of any note, the open one included. */
async function editNote(path: string, f: (md: string) => string) {
  if (cur?.path === path) { visual.settle(); setMd(f(cur.md)); await flush(); await refresh(); return; }
  await flushAll();
  const n = await api.read(path);
  if (n.locked) { toast('This note has its own password. Open it to change it.'); return; }
  const next = f(n.md); if (next === n.md) return;
  const r = await api.save(path, n.rev, next);
  if (r.conflict) toast(`“${baseName(path)}” was changed meanwhile. Your change is in “${baseName(r.conflict)}”.`);
  await refresh(); await beside()?.reload();
}
/** Make a note that belongs to a view, and stay where we are. */
async function createIn(folder: string, props: Record<string, PropValue>, tags: string[]) {
  const name = await ask({ title: folder ? `New note in ${folder}` : 'New note', placeholder: 'Name', ok: 'Create' });
  if (!name) return;
  await flush();
  const t = templateFor(folder, templates()), from = t ? await filled(t, baseName(name), new Date()) : { md: '', board: newBoard() };
  if (!from) return;
  let md = from.md; for (const [k, v] of Object.entries(props)) md = setProp(md, k, v);
  if (tags.length) md = setFrontList(md, 'tags', [...new Set([...frontTags(md), ...tags])]);
  const n = await api.create((folder ? folder + '/' : '') + name, { md, board: from.board, unique: true });
  await refresh(); toast(`“${baseName(n.path)}” was made.`, { label: 'Open', run: () => run(openNote)(n.path) });
}

// ---- saving ------------------------------------------------------------------
let timer = 0, saving: Promise<void> | null = null;
const status = h('span', { cls: 'status', role: 'status' });
/** Who else has the open note open, shown beside the state of saving. */
const peersEl = h('span', { cls: 'peers', hidden: true });
function drawPeers(peers: { id: string; name: string }[]) {
  peersEl.hidden = !peers.length;
  const names = peers.map(p => p.name || 'Someone');
  peersEl.title = peers.length ? `${names.join(', ')} ${peers.length === 1 ? 'has' : 'have'} this note open too. What each of you writes on the page appears for the other at once.` : '';
  peersEl.replaceChildren(...names.slice(0, 4).map(n => h('i', {}, n.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join('') || '?')), names.length === 1 ? ` ${names[0]} is here too` : ` ${names.length} others are here too`);
}
const live = new LiveClient({
  name: () => localStorage.getItem('inkmap.me') ?? '',
  text: p => (cur?.path === p ? cur.md : null),
  saveOwn: async () => { await flush(); },
  peers: (p, peers) => { if (cur?.path === p) drawPeers(peers); },
  settled: p => { if (cur?.path === p && !dirty() && !saving) { status.textContent = 'Saved'; status.classList.remove('bad'); } },
  lost: p => { if (cur?.path !== p) return; const c = cur; void api.read(p).then(disk => { if (cur !== c) return; c.rev = disk.rev; if (disk.md !== c.md) { c.mdDirty = true; touch(); } }, () => {}); },
  apply: (p, text, change) => {
    if (cur?.path !== p) return;
    cur.md = text;
    // Where Markdown is written the change goes into the text as it stands, so the cursor stays; elsewhere the page is drawn again.
    let done = false;
    if (screen === 'note' && mode !== 'canvas' && !reading && !visualOn()) try { editor.view.dispatch({ changes: change, annotations: [Transaction.addToHistory.of(false), Transaction.remote.of(true)] }); done = editor.text === text; } catch { /* the text shown had fallen behind */ }
    if (!done) { editor.load(text); drawPage(); }
    clearTimeout(docTimer); docTimer = window.setTimeout(() => board.setDoc(cur?.md ?? ''), 300); drawPanel();
  },
  event: e => chatView.on(e),
});
const dirty = () => !!cur && (cur.mdDirty || cur.inkDirty);
/** What the last save failed with, so that it is said once and not every three seconds. */
let saveFail = '';
function touch(wait = 500) { if (cur && live.isLive(cur.path)) live.changed(cur.path, cur.md); status.textContent = 'Saving…'; clearTimeout(timer); timer = window.setTimeout(() => void flush().catch(() => {}), wait); }

/** Write pending changes. Rejects if they could not be saved. */
/** This device may look and not change: set once the server says so. */
let readOnly = false;
/** Whether the open note is reported to ActivityWatch, as set on the computer where InkMap runs. */
let tracking = false;
const loadTracking = () => void api.activity().then(a => { tracking = a.on; }, () => { tracking = false; });
// A report every half minute while a note is open, this window is in front and someone is at it.
setInterval(() => {
  if (!tracking || readOnly || screen !== 'note' || !cur || cur.secret || document.hidden || !document.hasFocus() || Date.now() - lastUse > 120_000) return;
  const p = cur.path, key = info(p)?.props?.key, project = shelf.projects.find(x => p.startsWith(x.folder + '/'));
  void api.beat({ path: p, title: baseName(p), project: project?.name ?? (p.includes('/') ? p.slice(0, p.indexOf('/')) : ''), ...(typeof key === 'string' && /^[A-Z][A-Z0-9]{1,9}-\d+$/.test(key) && { issue: key }) }).catch(() => {});
}, 30_000);
async function flush(): Promise<void> {
  visual.settle();
  clearTimeout(timer);
  if (readOnly) { if (cur) cur.mdDirty = cur.inkDirty = false; return; }
  while (saving) await saving.catch(() => {});
  // A note that is written together with another window sends its text change by change; only its drawing is saved here.
  if (cur && !cur.secret && live.isLive(cur.path)) { const c = cur; live.changed(c.path, c.md); c.mdDirty = false; await live.settle(c.path); if (live.waiting(c.path)) { status.textContent = 'Not saved yet: no connection to InkMap'; status.classList.add('bad'); } else if (!c.inkDirty) { status.textContent = 'Saved'; status.classList.remove('bad'); } }
  const n = cur;
  if (!n || !dirty()) return;
  const md = n.mdDirty ? n.md : undefined, ink = n.inkDirty ? n.board : undefined;
  n.mdDirty = n.inkDirty = false;
  const before = n.rev;
  saving = (async () => {
    try {
      const r = n.secret ? await api.saveLocked(n.path, n.secret, n.rev, n.md, n.board) : await api.save(n.path, n.rev, md, ink);
      n.rev = r.rev;
      status.textContent = dirty() ? 'Saving…' : 'Saved'; status.classList.remove('bad');
      if (saveFail) { saveFail = ''; toast('Your changes are saved again.'); }
      if (r.conflict) {
        const copy = r.conflict;
        toast(`“${baseName(n.path)}” was changed by another program. Your version was saved as “${baseName(copy)}”.`, { label: 'Open mine', run: () => openTarget(copy) });
        await refresh(); const disk = n.secret ? await api.openNote(n.path, n.secret) : await api.read(n.path);
        // What was written meanwhile is in neither version. Keep it on screen; its save will not fit the file and so gets a copy of its own.
        if (cur !== n) { /* another note is open by now */ } else if (dirty()) n.rev = before; else show(disk, n.secret);
      } else { refreshSoon(); plugins.event('save', n.path); }
    } catch (e) {
      n.mdDirty ||= md !== undefined; n.inkDirty ||= ink !== undefined;
      // Some refusals will be the same next time: a full disk is not one of them, another folder being open is.
      const code = e instanceof ApiError ? e.status : -1, final = code >= 400 && code < 500 && ![408, 423, 429].includes(code), why = e instanceof ApiError ? e.message.replace(/\.$/, '') : 'something went wrong';
      status.textContent = final ? 'Not saved' : 'Not saved. Retrying…'; status.classList.add('bad');
      if (code !== 423 && saveFail !== why) { saveFail = why; toast(final ? `Not saved: ${why}. Copy what you wrote to a safe place.` : `Not saved yet: ${why}. InkMap keeps trying; your writing stays here meanwhile.`); }
      clearTimeout(timer); if (!final) timer = window.setTimeout(() => void flush().catch(() => {}), 3000);
      throw e;
    }
  })();
  try { await saving; } finally { saving = null; }
  if (dirty()) await flush();
}
addEventListener('beforeunload', e => {
  board.finishEditing(); visual.settle();
  if (cur && !cur.secret && live.waiting(cur.path)) cur.mdDirty = true;
  if (!dirty() && !saving) return;
  // A last try while the window goes. Browsers send at most 64 KB this way, and a save that is under way must end first:
  // then the question whether to leave is all there is. The changes count as unsaved until the server has said otherwise.
  const n = cur, md = n?.mdDirty ? n.md : undefined, ink = n?.inkDirty ? n.board : undefined;
  if (n && dirty() && !saving && (md?.length ?? 0) + (ink ? JSON.stringify(ink).length : 0) + (n.secret ? n.md.length + JSON.stringify(n.board).length : 0) < 20_000) {
    const sent = n.secret ? api.saveLocked(n.path, n.secret, n.rev, n.md, n.board, true) : api.save(n.path, n.rev, md, ink, true);
    saving = sent.then(r => { n.rev = r.rev; if (!r.conflict) { if (n.md === (md ?? n.md) && (md !== undefined || n.secret)) n.mdDirty = false; if (ink !== undefined && n.board === ink) n.inkDirty = false; } }, () => {}).finally(() => { saving = null; });
  }
  e.preventDefault();
});

let refreshTimer = 0;
function refreshSoon() { clearTimeout(refreshTimer); refreshTimer = window.setTimeout(() => void refresh().catch(() => {}), 400); }
async function refresh() { [index, shelf] = await Promise.all([api.index(), api.shelf()]); board.memory = memory(); if (!PANE) { tabs.prune(p => !!info(p)); drawTabs(); } if (cur) markSeen(cur.path); drawSide(); drawPanel(); redrawViews(); if (screen === 'projects') trackerView.refresh(); if (!PANE && nowBar.on) void nowBar.draw(); if (cur && info(cur.path)?.unread?.some(x => !triedPictures.has(x))) readSoon(); }
/** Pick up edits made by other programs or devices. */
addEventListener('focus', () => void (async () => {
  if (locked || document.querySelector('dialog[open]')) return;
  await reload();
})().catch(e => { if (e instanceof ApiError && e.status === 423) showLock(); }));

// ---- opening and creating ------------------------------------------------------
/** Show the open note's name in the header, tab and address. */
function named(path: string, push = false) {
  memory().setItem('inkmap.last' + OWN, path);
  setTitle(baseName(path)); crumb.textContent = folderOf(path);
  // The pane beside must not add steps to the browser's history.
  if (PANE) { mainPane()?.changed(path); return; }
  // Titles and addresses end up in the browser's history, so an encrypted vault keeps them neutral.
  document.title = index.encrypted ? 'InkMap' : `${baseName(path)} · InkMap`;
  if (history.state?.note === path && index.encrypted && location.hash) history.replaceState({ note: path }, '', '/');
  if (history.state?.note !== path) history[push ? 'pushState' : 'replaceState']({ note: path }, '', index.encrypted ? '/' : '#' + encodeURIComponent(path));
}
const folds = new Set<string>();
// ---- where I was ----
interface Place { at: number; top?: number; off?: number; cursor?: number }
const wants = { calm: true, dim: false, was: true };
type Want = keyof typeof wants;
const want = (k: Want): boolean => { const v = localStorage.getItem('inkmap.want.' + k); return v === null ? wants[k] : v === '1'; };
function setWant(k: Want, v: boolean) { localStorage.setItem('inkmap.want.' + k, v ? '1' : '0'); applyWants(); drawWas(); beside()?.theme(); }
function applyWants() {
  applySpelling(); document.body.classList.toggle('calm', want('calm')); document.body.classList.toggle('dim', want('dim')); moreBtn.setAttribute('aria-expanded', String(!want('calm'))); moreBtn.lastChild!.textContent = want('calm') ? 'More' : 'Less'; }
const placeOf = (p: string): Place | null => { try { return JSON.parse(memory().getItem('inkmap.place:' + p) ?? 'null'); } catch { return null; } };
/** Remember the part of the page that is on screen, by its paragraph, so that a resized window does not matter. */
function keepPlace() {
  if (!cur) return;
  const old = placeOf(cur.path), out: Place = { ...old, at: Date.now() };
  if (screen === 'note' && mode !== 'canvas') {
    if (!reading && !visualOn()) out.cursor = editor.cursor;
    else if (reading) { const y = page.getBoundingClientRect().top, kids = [...(pageBody.firstElementChild?.children ?? [])], i = kids.findIndex(k => k.getBoundingClientRect().bottom > y + 1); if (i >= 0) { out.top = page.scrollTop > 2 ? i : 0; out.off = page.scrollTop > 2 ? Math.round(y - kids[i].getBoundingClientRect().top) : 0; } }
  }
  try { memory().setItem('inkmap.place:' + cur.path, JSON.stringify(out)); } catch { /* storage is full; the place is only a comfort */ }
}
/** How long ago a note was last open, if that is long enough to have forgotten. */
let away = 0;
function backTo(path: string) {
  const p = placeOf(path); away = p && Date.now() - p.at > 30 * 60_000 ? p.at : 0;
  page.scrollTop = 0;
  if (!p) return;
  if (reading && p.top !== undefined) { const el = pageBody.firstElementChild?.children[p.top]; if (el && (p.top || p.off)) page.scrollTop += el.getBoundingClientRect().top - page.getBoundingClientRect().top + (p.off ?? 0); }
  if (p.cursor !== undefined) editor.put(p.cursor);
}
const wasBar = h('div', { cls: 'was', hidden: true });
let hiddenWas = '';
/** One quiet line: the next step left in this note, and when it was last open. */
function drawWas() {
  const c = cur, next = c ? nextIn(c.md) : '', show = !!c && screen === 'note' && (!!next || (away > 0 && want('was'))) && hiddenWas !== c.path + next;
  wasBar.hidden = !show; if (!show) return;
  const d = new Date(away), days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(away).setHours(0, 0, 0, 0)) / 864e5), when = `${days < 1 ? 'today' : days === 1 ? 'yesterday' : showDay(d, { day: 'numeric', month: 'long' })}, ${showTime(d)}`;
  wasBar.replaceChildren(...[next && h('span', {}, h('b', {}, 'Next step: '), next), next && h('button', { type: 'button', cls: 'txt', onclick: () => { if (cur === c) setMd(setProp(c.md, NEXT, null)); drawWas(); } }, 'Done'), away > 0 && h('span', { cls: 'muted' }, `You were last here ${when}.`),
    !next && h('button', { type: 'button', cls: 'txt', onclick: () => leaveNext() }, 'Set a next step'), h('span', { cls: 'gap' }), iconBtn('close', 'Hide this line', () => { hiddenWas = c.path + next; away = 0; drawWas(); })].filter((x): x is HTMLElement => !!x));
}
const NEXT = 'next step';
const nextIn = (md: string): string => showValue(propsOf(md)[NEXT]).trim();
/** Write down what comes next here, before turning to something else. */
const leaveNext = run(async () => {
  const c = cur; if (!c) { toast('Open a note first.'); return; }
  const v = await ask({ title: 'What is the next step here?', value: nextIn(c.md), placeholder: 'For example: compare the two offers', ok: 'Keep' });
  if (v === null || cur !== c) return;
  hiddenWas = ''; setMd(setProp(c.md, NEXT, v || null)); drawWas();
});
const THOUGHTS = 'Inbox/Thoughts';
/** Put a line on the list of thoughts, without leaving what is open. */
async function jot(text: string): Promise<string> {
  const line = `- [ ] ${text.replace(/\s+/g, ' ').trim()}`;
  if (info(THOUGHTS)) await editNote(THOUGHTS, md => `${md.trimEnd()}${md.trim() ? '\n' : ''}${line}\n`); else { await flush(); await api.create(THOUGHTS, { md: line + '\n', board: newBoard() }); await refresh(); }
  return THOUGHTS;
}
const thought = run(async () => { const t = await ask({ title: 'Keep a thought for later', placeholder: 'Write it and go on', ok: 'Keep' }); if (t) { await jot(t); toast('Kept in Thoughts.', { label: 'Open', run: () => run(openNote)(THOUGHTS, 'tab') }); } });
const nowBar = new NowBar({ memory, tasks: () => api.tasks(), read: async p => { if (cur?.path === p) return cur.md; const n = await api.read(p); return n.locked ? null : n.md; }, edit: editNote, jot, run: f => run(f)(), plain: t => { const e = render(t); return e.querySelector('p') ?? e; },
  open: (p, text) => run(async () => { await openNote(p, 'here'); if (cur?.path !== p) return; const at = cur.md.split('\n').findIndex(l => l.includes(text)); if (at >= 0) goLine(at, text); })() });
/** When each note was last opened or changed on this device, so that “For me” can tell what changed since. */
function seenNotes(): Record<string, number> { try { return JSON.parse(localStorage.getItem('inkmap.seen') ?? '{}') ?? {}; } catch { return {}; } }
function markSeen(path: string) {
  const all = seenNotes(), keep = Object.entries({ ...all, [path]: Date.now() }).sort((a, b) => b[1] - a[1]).slice(0, 600);
  try { localStorage.setItem('inkmap.seen', JSON.stringify(Object.fromEntries(keep))); } catch { /* storage is full; nothing depends on it */ }
}
function show(n: { path: string; md: string; board: Board; rev: Rev }, secret?: string, fresh = false) {
  markSeen(n.path); live.setOpen(secret || readOnly ? '' : n.path); drawPeers([]);
  if (!PANE) toTab(n.path, fresh);
  if (cur) keepPlace();
  const moved = cur?.path !== n.path;
  if (cur?.path !== n.path) { sound.close(); speech.stop(); folds.clear(); }
  if (cur?.path !== n.path) props.wanted = false;
  cur = { path: n.path, md: n.md, board: n.board, rev: n.rev, mdDirty: false, inkDirty: false, ...(secret && { secret }) };
  named(n.path, true);
  if (moved) mode = ownMode(n.md) ?? ((localStorage.getItem('inkmap.mode' + OWN) as Mode) || mode);
  screen = 'note'; layout();
  editor.load(n.md);
  // load() may place the page on the canvas; that alone is not an edit.
  board.load(n.path, n.board, n.md); status.textContent = '';
  drawPage(); drawSide(); drawPanel(); drawTags();
  if (moved) backTo(n.path); drawWas();
  plugins.event('open', n.path);
}
async function openNote(path: string, how: How = asked()) {
  board.finishEditing();
  const m = mainPane();
  if (m && (how === 'tab' || (how === 'beside' && await m.open(path, 'here')))) { if (how === 'tab') await m.open(path, how); return; }
  if (how === 'beside' && !PANE && path !== cur?.path && wideEnough()) { await openBeside(path); return; }
  await flush();
  if (cur?.path === path) { screen = 'note'; layout(); drawSide(); return; }
  // A note is written in one place only, so the pane that has it comes forward.
  if (beside()?.path() === path) { if (wideEnough()) { beside()!.focus(); return; } await closeBeside(); }
  if (m?.at() === path) { await m.open(path, 'here'); return; }
  const n = await api.read(path);
  if (n.locked) await passwordBox(`“${baseName(path)}” is locked`, 'It has its own password.', 'Open', async p => { show(await api.openNote(path, p), p, how !== 'here'); });
  else show(n, undefined, how !== 'here');
  if (innerWidth < 800) showSide(false);
}
/** Follow a link that may point at a heading. */
const openAt = run(async (t: string, head?: string) => {
  if (t) { const p = resolve(t); if (!p) { await make(t.trim()); return; } await openNote(p); }
  if (head?.startsWith('^')) goBlock(head.slice(1)); else if (head) goHeading(head);
});
/** Show the paragraph with this id. */
function goBlock(id: string) {
  const lines = cur?.md.split('\n') ?? [], at = lines.findIndex(l => l.trimEnd().endsWith('^' + id));
  if (at < 0) {
    // The link may point at something on the canvas: a card, a frame, a drawing.
    if (cur && everyPage(cur.board).items.some(i => i.id === id)) { if (mode === 'page') setMode('canvas'); setTimeout(() => board.reveal(id), 60); } else toast('What this link points at is no longer there.');
    return;
  }
  if (mode === 'canvas') setMode('both');
  if (!reading) { goLine(at, lines[at].replace(/\s*\^\S+\s*$/, '')); return; }
  folds.clear(); drawPage();
  const el = [...pageBody.querySelectorAll<HTMLElement>('[data-block]')].find(x => x.dataset.block === id);
  if (el) { el.scrollIntoView({ block: 'center' }); el.classList.add('flash'); setTimeout(() => el.classList.remove('flash'), 1800); }
}
/** Give the paragraph with the cursor an id and copy a link to it. */
async function copyBlockLink() {
  const c = cur; if (!c || mode === 'canvas' || reading || visualOn()) { toast('Edit the page as Markdown and put the cursor into the paragraph first.'); return; }
  const v = editor.view, doc = v.state.doc; let l = doc.lineAt(v.state.selection.main.head);
  if (!l.text.trim()) { toast('Put the cursor into a paragraph first.'); return; }
  const starts = /^\s*(?:[-*+]|\d+[.)]|#{1,6}|>)\s/;
  while (l.number < doc.lines && doc.line(l.number + 1).text.trim() && !starts.test(doc.line(l.number + 1).text)) l = doc.line(l.number + 1);
  let id = /\s\^([\p{L}\p{N}-]+)\s*$/u.exec(l.text)?.[1];
  if (!id) { id = Math.random().toString(36).slice(2, 8); v.dispatch({ changes: { from: l.to, insert: ` ^${id}` } }); }
  await navigator.clipboard.writeText(`[[${baseName(c.path)}#^${id}]]`); toast('A link to this paragraph is in the clipboard.');
}
/** Show a heading of the open page. */
function goHeading(text: string) {
  const c = cur, want = text.trim().toLowerCase(), at = c && headings(c.md).find(x => x.text.toLowerCase() === want);
  if (!at) { toast(`There is no heading “${text}”.`); return; }
  goLine(at.line, at.text);
}
/** Bring a line of the page into view. */
function goLine(line: number, text: string) {
  if (mode === 'canvas') setMode('both');
  if (!reading) { if (visualOn()) visual.goto(text); else editor.goto(line); return; }
  const flat = (s: string) => s.replace(/[*_`~=[\]#]/g, '').replace(/\s+/g, ' ').trim().toLowerCase(), want = flat(text);
  folds.clear(); drawPage();
  const el = [...pageBody.querySelectorAll<HTMLElement>('h1,h2,h3,h4,h5,h6,p,li,td')].findLast(x => want && flat(x.textContent ?? '').includes(want));
  if (el) { el.scrollIntoView({ block: 'center' }); el.classList.add('flash'); setTimeout(() => el.classList.remove('flash'), 1800); }
}
/** Put the open note away, for example when its password should be asked again. */
function putAway() { live.setOpen(''); drawPeers([]); sound.close(); visual.close(); cur = null; editor.load(''); board.load('', emptyBoard(), ''); pageBody.replaceChildren(); panel.replaceChildren(); setTitle(''); crumb.textContent = ''; document.title = 'InkMap'; layout(); drawSide(); }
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
  await refresh(); show(n, undefined, true);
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
    n.path = r.path; sound.renamed(from, r.path);
    const v = memory().getItem('inkmap.view:' + from);
    if (v) { memory().setItem('inkmap.view:' + r.path, v); memory().removeItem('inkmap.view:' + from); }
    board.renamed(r.path); nowBar.renamed(from, r.path); { const w = memory().getItem('inkmap.place:' + from); if (w) { memory().setItem('inkmap.place:' + r.path, w); memory().removeItem('inkmap.place:' + from); } } await followed(from, r.path);
    saving = null;
    await refresh();
    if (disk.rev.md !== n.rev.md || disk.rev.ink !== n.rev.ink) {
      // The note linked to itself, so its own text changed too.
      if (!dirty()) { show(disk); return; }
    }
    if (cur === n) named(n.path);
    if (r.updated) toast(`Renamed. Links updated in ${r.updated} ${r.updated === 1 ? 'note' : 'notes'}.`);
  } catch (e) { if (cur === n) setTitle(baseName(from)); throw e; }
  finally { saving = null; }
}
const trash = run(async () => {
  if (!cur) return;
  const p = cur.path;
  board.finishEditing(); await flush();
  await api.trash(p);
  const near = tabs.close(p, false);
  cur = null; await refresh();
  toast(`“${baseName(p)}” moved to the trash.`, { label: 'Open trash', run: openTrash });
  const next = (near && info(near)) || index.notes.filter(n => n.path !== beside()?.path()).toSorted((a, b) => b.mtime - a.mtime)[0];
  if (PANE) { layout(); drawPage(); await mainPane()?.close(); } else if (next) await openNote(next.path, 'here'); else { layout(); drawPage(); }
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
  const out: Choice[] = (q ? index.notes.map(n => ({ n, s: Math.max(fuzzy(q, baseName(n.path)), fuzzy(q, n.path) - 1, ...(n.aliases ?? []).map(a => fuzzy(q, a) - 2)) })).filter(x => x.s > 0).sort((a, b) => b.s - a.s).map(x => x.n)
    : index.notes.toSorted((a, b) => b.mtime - a.mtime)).slice(0, 30).map(n => ({ label: baseName(n.path), hint: [q && n.aliases?.find(a => fuzzy(q, a) > fuzzy(q, baseName(n.path))), folderOf(n.path)].filter(Boolean).join(' · '), value: n.path }));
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
    if (ocr && cur === n) { if (n.board.items === items && board.idle) board.setOcr(ocr); else readSoon(); }
  } catch (e) { console.error('Handwriting was not read:', e); }
  finally { readingNow = false; }
  if (cur === n) void readPictures(n.path);
}
const triedPictures = new Set<string>();
/** Read text in the pictures and scans of a note, so that search finds it. */
async function readPictures(path: string): Promise<number> {
  let done = 0;
  for (const src of info(path)?.unread ?? []) {
    if (triedPictures.has(src)) continue;
    triedPictures.add(src);
    try {
      let text: string;
      if (src.endsWith('.pdf')) text = await pdfText(src, c => readPicture(c, c.width, c.height));
      else { const im = new Image(); im.src = '/vault/' + src; await im.decode(); text = await readPicture(im, im.naturalWidth, im.naturalHeight); }
      await api.pdfText(src, text); done++;
    } catch (e) { console.error('A picture was not read:', e); }
  }
  if (done) refreshSoon();
  return done;
}
async function readAll(progress: (n: number, of: number) => void): Promise<number> {
  await flush();
  const todo = index.notes.filter(n => n.strokes || n.unread); let done = 0, i = 0;
  triedPictures.clear();
  for (const n of todo) {
    progress(++i, todo.length);
    if (await readPictures(n.path)) done++;
    if (!n.strokes) continue;
    if (n.path === cur?.path) { const ocr = await recogniseBoard(cur.board); if (ocr) { board.setOcr(ocr); done++; } continue; }
    const d = await api.read(n.path).catch(() => null), ocr = d && (await recogniseBoard(d.board));
    if (d && ocr) { await api.save(n.path, d.rev, undefined, { ...d.board, ocr }); done++; }
  }
  await flush(); await refresh();
  return done;
}

// ---- views -----------------------------------------------------------------------
/** Keeps the cursor where it is, since the text goes there. */
const dictateBtn = iconBtn('dictate', 'Dictate' + keys.hint('dictate'), () => { void dictate.press(); });
dictateBtn.addEventListener('mousedown', e => e.preventDefault());
const sound = new Sound({
  path: () => (cur && screen === 'note' ? cur.path : ''), board: () => cur?.board ?? null, fail: e => fail(e),
  keep: async (path, change) => {
    if (cur?.path === path) { board.setAudio(change(cur.board.audio ?? [])); await flush(); return; }
    const n = await api.read(path); await api.save(path, n.rev, undefined, { ...n.board, audio: change(n.board.audio ?? []) });
  },
  tick: (r, ms) => { board.hearing(r, ms); hearText(r, ms); },
  changed: () => { recBtn.setAttribute('aria-pressed', String(sound.recording)); recBtn.classList.toggle('has', !!cur?.board.audio?.length); if (cur && info(cur.path)) refreshSoon(); },
});
// ---- dictation ---------------------------------------------------------------------
const cleanOn = () => localStorage.getItem('inkmap.dictate.clean') === '1';
/** Where dictated text goes: the text field or page the cursor is in, or else a new card in the middle of the canvas. */
function dictatePlace(): { put: Put; secret: boolean } | null {
  const el = document.activeElement as HTMLElement | null, c = cur, secret = !!c?.secret;
  const field = (el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && /^(text|search|url)$/.test(el.type))) && !el.readOnly ? el : null;
  if (field) return { secret, put: t => {
    if (!field.isConnected) return false;
    field.focus(); const s = field.selectionStart ?? field.value.length, e = field.selectionEnd ?? s;
    return document.execCommand('insertText', false, fit(field.value.slice(0, s), field instanceof HTMLInputElement ? t.replace(/\s*\n\s*/g, ' ') : t, field.value.slice(e)));
  } };
  if (el?.isContentEditable && !el.closest('.cm-editor')) return { secret, put: t => {
    if (!el.isConnected) return false;
    el.focus(); const s = getSelection(), n = s?.anchorNode; return document.execCommand('insertText', false, fit(n?.nodeType === 3 ? (n.textContent ?? '').slice(0, s!.anchorOffset) : '', t));
  } };
  if (!c || screen !== 'note' || document.querySelector('dialog[open]')) return null;
  const onPage = mode === 'page' || (mode === 'both' && !board.el.contains(el)), writing = onPage && !reading;
  return { secret, put: t => {
    if (cur !== c && cur?.path !== c.path || screen !== 'note' || locked) return false;
    if (writing && !reading && mode !== 'canvas') { if (visualOn()) { if (t.includes('\n')) visual.insert(t.trim()); else visual.type(fit(visual.before(), t)); } else { const [a, b] = editor.around(); editor.insert(fit(a, t, b)); } }
    else if (!onPage && mode !== 'page') board.place([{ id: 'x', t: 'card', x: 0, y: 0, w: 280, h: 48, text: t.trim(), c: 'ink' }]);
    else addText(t.trim());
    return true;
  } };
}
let canHear = false, nearKeys = 0;
/** A key with Alt that was not the one for dictation is noted a few times, to tell a keyboard that sends something else from a key that never arrives. */
function nearKey(e: KeyboardEvent) { if (e.altKey && !e.repeat && [...e.key].length === 1 && nearKeys < 6 && !PANE) { nearKeys++; dictate.remark(`a key with Alt that is not the dictation key (${keys.get('dictate') || 'none'}): ${e.code}${e.getModifierState?.('AltGraph') ? ', AltGr' : ''}${e.ctrlKey ? ', Ctrl' : ''}`); } }
const dictate = new Dictate({ place: dictatePlace, ready: async () => (canHear ||= (await api.speech()).ready), setup: () => openSettings('.dictation-set'), clean: cleanOn });
/** Whether a key was meant for dictation. It works in every text field, so it comes before all others. */
function dictateKey(e: KeyboardEvent): boolean {
  if (e.type === 'keyup') { dictate.release(e); return false; }
  if (locked || (e.target as Element | null)?.closest?.('.shortcuts-set')) return false;
  if (dictate.busy && e.key === 'Escape') dictate.cancel(); else if (keys.action(e) !== 'dictate') { nearKey(e); return false; } else if (!e.repeat) void dictate.press(e);
  e.preventDefault(); e.stopImmediatePropagation(); return true;
}
addEventListener('keydown', dictateKey, true); addEventListener('keyup', dictateKey, true);
addEventListener('blur', () => dictate.release());
/** Underline what was typed at this point of a recording. */
function hearText(r: Recording | null, ms: number) {
  const line = r?.typed?.findLast(t => t[0] <= ms)?.[1], flat = (s: string) => s.replace(/[^\p{L}\p{N}]+/gu, ' ').trim(), want = line && flat(line);
  for (const el of pageBody.querySelectorAll<HTMLElement>('p,li,h1,h2,h3,h4')) el.classList.toggle('now', !!want && flat(el.textContent ?? '').includes(want));
}
/** Frames shown in the page follow the canvas a moment after it changes. */
let frameTimer = 0;
const board = new BoardView({
  page: md => { visual.settle(); setMd(md); },
  attach: f => api.attach(f).catch(e => { fail(e); throw e; }), crop: src => cropPicture(src).catch(e => { fail(e); return null; }), marks, playing: () => sound.playing, hear: (r, ms) => run(() => sound.play(r, ms))(),
  print: async f => {
    if (!hasOffice || !/\.(docx?|pptx?|xlsx?|od[tps]|rtf|csv)$/i.test(f.name)) return null;
    if (!(await confirmBox(`Show the pages of “${f.name}”?`, 'LibreOffice on this computer prints it onto the canvas, so you can write on it. Open only files you trust. If the file changes later, the pages stay as they are.', 'Show pages', false))) return null;
    toast('Printing the file…');
    try { const src = await api.print(f); return new File([await (await fetch('/vault/' + src)).blob()], f.name + '.pdf', { type: 'application/pdf' }); } catch (e) { fail(e); return null; }
  },
  changed: b => { if (cur) { cur.board = b; cur.inkDirty = true; touch(); readSoon(); if (mode === 'both' && reading && cur.md.includes('![[#^')) { clearTimeout(frameTimer); frameTimer = window.setTimeout(drawPage, 700); } } },
  open: t => openTarget(t), openPage: () => { setMode('both'); }, pick: t => pick(t).catch(e => { fail(e); return null; }),
  caption: v => ask({ title: 'Caption for search', value: v, placeholder: 'What does this say?' }),
  libraries: () => shelf.libraries, saveLibraries: async l => { await setShelf({ libraries: l }); }, saveAs: (file, name) => download(file, name),
  canEdit: name => { const a = craftFor(name); return !!a && !!crafts[a]; }, editFile: i => void run(() => editOffice(i.name, i.src))(),
  firstPage: (name, src) => firstPage(name, src).catch(e => { fail(e); return null; }),
  layerName: v => ask({ title: v ? 'Name of the layer' : 'New layer', value: v, placeholder: 'For example: Notes, Wiring, Sketch', ok: v ? 'Rename' : 'Create' }),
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
    try { return await importPdf(f, (n, of) => { t.textContent = `Reading page ${n} of ${of}…`; }, readingOn()); }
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
function wrote(md: string) { if (!cur || md === cur.md) return; cur.md = md; cur.mdDirty = true; touch(); clearTimeout(docTimer); docTimer = window.setTimeout(() => board.setDoc(cur?.md ?? ''), 300); }
const uploadAny = (f: File) => (/^(image\/(png|jpeg|webp|gif|avif)|application\/pdf)$/.test(f.type) ? api.upload(f) : api.attach(f)).catch(e => { fail(e); throw e; });
/** The visual editor of vscode-markdown-wysiwyg, if this InkMap was built with it. */
let hasVisual = false, wantVisual = localStorage.getItem('inkmap.visual') === '1';
const visualOn = () => hasVisual && wantVisual;
const visual = new Visual({
  change: wrote, upload: uploadAny, icons: () => marks().map(m => m[0]), used: () => used(), say: t => toast(t), moved: () => drawTools(), files: f => run(attachToPage)(f),
  // The wish for the visual editor stays, so the next start tries it again.
  fail: why => { toast(why); setVisual(false, false); },
  open: (t, head) => openAt(t, head), typed: (line, text) => { if (cur) sound.typed(line, text, cur.path); },
  dictate: e => dictateKey(e),
  key: e => { if (locked || document.querySelector('dialog[open]')) return; if (globalKey(e)) return; if (e.altKey && /^[0-9]$/.test(e.key)) { e.preventDefault(); visual.mark(e.key === '0' ? '' : marks()[Number(e.key) - 1]?.[0] ?? ''); } },
});
const editor = new Editor({
  change: md => wrote(md), open: t => openTarget(t), upload: f => uploadAny(f),
  grammar: {
    // A note with its own password is only read when that is asked for.
    may: () => !!cur && !cur.secret, check: async (text, signal) => (await api.proof(text, languages(), signal)).corrected,
    failed: m => toast(`Grammar is not being checked: ${m.replace(/\.$/, '')}.`),
  },
  rich: html => toMarkdown(html, keepPicture()), icons: () => marks().map(m => m[0]), typed: (line, text) => { if (cur) sound.typed(line, text, cur.path); },
  notes: () => index.notes.map(n => (index.notes.filter(m => baseName(m.path) === baseName(n.path)).length > 1 ? n.path : baseName(n.path))), tags: () => tagCounts().map(t => t[0]),
});
let docTimer = 0;
const map = new MapView({ open: p => run(openNote)(p), thumb: p => thumb(p, 176, 118), save: l => void api.saveLayout(l).catch(fail) });
const openMap = run(async () => { board.finishEditing(); await flush(); const [, l] = await Promise.all([refresh(), api.layout()]); screen = 'map'; layout(); map.show(index.notes, l, cur?.path ?? ''); drawSide(); });

const pageBody = h('div', { cls: 'page-body' });
const tool = (label: string, name: string, go: () => void) => h('button', { type: 'button', cls: 'txt', title: name, 'aria-label': name, onmousedown: (e: Event) => e.preventDefault(), onclick: go }, label);
/** One bar for both ways to write: a tool puts signs into the Markdown, or runs a command of the visual editor. */
interface Tool { el: HTMLButtonElement; cmd?: string; value?: string; seen?: boolean }
const tools: Tool[] = [], sep = () => h('span', { cls: 'sep' }), only = new Set<HTMLElement>();
function both(face: string, name: string, plain: (() => void) | null, see: string | (() => void), o: { icon?: boolean; value?: string } = {}): HTMLButtonElement {
  const cmd = typeof see === 'string' ? see : undefined, go = () => { if (!visualOn()) plain?.(); else if (cmd) visual.run(cmd, o.value ? { value: o.value } : undefined); else (see as () => void)(); };
  const el = tool(o.icon ? '' : face, name, go); if (o.icon) { el.className = 'ib'; el.append(icon(face)); }
  tools.push({ el, cmd, value: o.value }); if (!plain) only.add(el);
  return el;
}
const levels = h('select', { 'aria-label': 'Kind of paragraph', title: 'Kind of paragraph (Ctrl+1 to Ctrl+6)', onchange: () => { if (levels.value === 'paragraph') visual.run('paragraph'); else visual.run('heading', { value: levels.value }); } }, h('option', { value: 'paragraph' }, 'Text'), ...[1, 2, 3, 4, 5, 6].map(n => h('option', { value: `heading${n}` }, `Heading ${n}`)));
only.add(levels);
const face = (name: string, title: string, go: () => void) => { const el = tool('', title, go); el.className = 'ib'; el.append(icon(name)); return el; };
const plainHeads = [face('h1', 'Heading', () => editor.prefix('# ')), face('h2', 'Smaller heading', () => editor.prefix('## '))];
const seenSep = sep(), I = { icon: true }; only.add(seenSep);
const pageTools = h('span', { cls: 'tools' }, both('undo', 'Undo (Ctrl+Z)', null, 'undo', { icon: true }), both('redo', 'Redo (Ctrl+Y)', null, 'redo', { icon: true }), seenSep, levels, ...plainHeads, sep(),
  both('bold', 'Bold (Ctrl+B)', () => editor.wrap('**'), 'bold', I), both('italic', 'Italic (Ctrl+I)', () => editor.wrap('*'), 'italic', I), both('underline', 'Underlined (Ctrl+U)', null, 'underline', I), both('strike', 'Struck out (Ctrl+Shift+X)', () => editor.wrap('~~'), 'strikethrough', I), both('marker', 'Highlight (Ctrl+Shift+H)', () => editor.wrap('=='), () => visual.wrap('=='), I), both('code', 'Code in the line', () => editor.wrap('`'), 'code', I), sep(),
  both('list', 'List', () => editor.prefix('- '), 'bulletedList', I), both('numbered', 'Numbered list', () => editor.prefix('1. '), 'numberedList', I), both('tasks', 'Tasks', () => editor.prefix('- [ ] '), 'todoList', I), both('quote', 'Quote', () => editor.prefix('> '), 'blockQuote', I), both('codeblock', 'Block of code', null, 'codeBlock', I), both('table', 'Table', () => run(insertTable)(), () => visual.table(), { icon: true }), both('rule', 'Line across the page', null, 'horizontalLine', I), sep(),
  both('weblink', 'Link to a web page', null, () => visual.link(), { icon: true }));
/** Show which tools apply at the cursor of the visual editor. */
function drawTools() {
  const seen = !reading && visualOn();
  for (const el of only) el.hidden = !seen;
  for (const el of plainHeads) el.hidden = seen;
  for (const t of tools) {
    if (!seen || !t.cmd) { t.el.disabled = false; t.el.removeAttribute('aria-pressed'); continue; }
    const c = visual.at(t.cmd); t.el.disabled = !c.on;
    if (/^(undo|redo|horizontalLine)$/.test(t.cmd)) continue;
    t.el.setAttribute('aria-pressed', String(!!c.value));
  }
  if (seen) { const l = visual.at('heading'); levels.disabled = !l.on && !visual.at('paragraph').on; levels.value = typeof l.value === 'string' ? l.value : 'paragraph'; }
}
const setMark = (icon: string) => (visualOn() ? visual.mark(icon) : editor.mark(icon));
const visualBtn = h('button', { type: 'button', cls: 'txt', title: 'Write as in a word processor, without signs of Markdown', onclick: () => setVisual(!wantVisual) }, 'Visual');
const linkBtn = face('notelink', 'Link a note', () => run(linkNote)());
const writeBar = h('div', { cls: 'write-bar', role: 'toolbar', 'aria-label': 'Formatting' }, visualBtn, pageTools, linkBtn, iconBtn('star', 'Marker', e => menu(e.currentTarget as HTMLElement, [...marks().map(([m, name], i) => ({ label: `${m}  ${name}${i < 9 ? `  (Alt+${i + 1})` : ''}`, run: () => setMark(m) })), { label: 'No marker  (Alt+0)', run: () => setMark('') }])),
  dictateBtn, iconBtn('spell', 'Check spelling and grammar', () => proof()), iconBtn('mind', 'Mind map or state machine', e => drawingMenu(e.currentTarget as HTMLElement)), iconBtn('clip', 'Picture or any file', () => { const f = h('input', { type: 'file', multiple: true, onchange: () => run(attachToPage)([...(f.files ?? [])]) }); f.click(); }));
/** Pick a note and put a link to it at the cursor. */
async function linkNote() {
  const names = index.notes.map(n => (index.notes.some(m => m !== n && baseName(m.path) === baseName(n.path)) ? n.path : baseName(n.path)));
  let picked = '';
  await modal('Link a note', close => {
    const f = h('input', { type: 'text', list: 'note-names', 'aria-label': 'Note', autocomplete: 'off', required: true }); setTimeout(() => f.focus());
    return [h('form', { onsubmit: (e: Event) => { e.preventDefault(); picked = f.value.replace(/[[\]\n]/g, '').trim(); close(); } }, f, h('datalist', { id: 'note-names' }, ...names.map(value => h('option', { value }))), h('div', { cls: 'row' }, h('button', { type: 'button', onclick: close }, 'Cancel'), h('button', { type: 'submit', cls: 'primary' }, 'Link')))];
  });
  if (picked && !reading) { if (visualOn()) visual.type(`[[${picked}]]`); else editor.insert(`[[${picked}]]`); }
}
/** Switch between the visual editor and Markdown. */
function setVisual(v: boolean, keep = true) { visual.settle(); wantVisual = v; if (keep) localStorage.setItem('inkmap.visual', v ? '1' : '0'); if (!v && cur) editor.load(cur.md); drawPage(); if (!reading) focusPage(); }
const focusPage = () => { if (visualOn()) visual.focus(); else editor.view.focus(); };
async function attachToPage(files: File[]) {
  for (const f of files) { const pic = /^image\/(png|jpeg|webp|gif|avif)$/.test(f.type), src = await (pic ? api.upload(f) : api.attach(f)); (visualOn() ? visual : editor).insert(pic ? `![](${src})\n` : `[${f.name.replace(/[[\]]/g, '')}](${src})\n`); }
}
const props = new PropPanel({ md: () => { visual.settle(); return cur?.md ?? ''; }, notes: () => index.notes, kinds: () => shelf.kinds, setKind: async (key, kind) => { await setShelf({ kinds: { ...shelf.kinds, [key]: kind } }); }, change: md => setMd(md), open: t => openTarget(t), exists: t => !!resolve(t), markdown: () => { if (wantVisual) setVisual(false); setReading(false); } });
/** The name once more, large on top of the page as a heading. Changing it renames the note like the field in the bar does. */
const bigTitle = h('input', { cls: 'doc-title', 'aria-label': 'Note name, on the page', placeholder: 'Title', spellcheck: 'false',
  onkeydown: (e: KeyboardEvent) => { if (e.key === 'Enter') bigTitle.blur(); if (e.key === 'Escape') { bigTitle.value = baseName(cur?.path ?? ''); bigTitle.blur(); } },
  onblur: () => { title.value = bigTitle.value; title.dispatchEvent(new Event('blur')); } });
const setTitle = (v: string) => { title.value = v; bigTitle.value = v; };
const page = h('section', { cls: 'page', 'aria-label': 'Page' }, writeBar, h('div', { cls: 'doc-head' }, bigTitle, props.el), pageBody);
/** Show the properties of the note, and ask for the first one if it has none. */
function openProps() { if (!cur) return; if (mode === 'canvas') setMode('page'); if (!reading && !visualOn()) setReading(true); props.wanted = true; props.show(cur.md); if (!props.el.querySelector('.key')) void props.add(); }
function drawPage() {
  drawTags();
  // A page that opens with its own name as a heading does not need the name above it once more.
  const first = cur ? pageText(cur.md).trimStart().split('\n', 1)[0] : '';
  bigTitle.hidden = !!cur && /^#\s/.test(first) && first.replace(/^#\s+/, '').trim().toLowerCase() === baseName(cur.path).toLowerCase();
  // While Markdown is written, the properties stand in the text itself.
  props.show(cur && screen === 'note' && mode !== 'canvas' && (reading || visualOn()) ? cur.md : null);
  writeBar.hidden = reading;
  if (!cur || screen !== 'note' || mode === 'canvas') { visual.close(); return; }
  readBtn.textContent = reading ? 'Edit' : 'Done';
  const seen = !reading && visualOn();
  page.classList.toggle('wide', seen); visualBtn.hidden = !hasVisual; visualBtn.setAttribute('aria-pressed', String(wantVisual)); drawTools();
  if (seen) { visual.show(pageBody, cur.md, cur.path); return; }
  visual.close();
  if (!reading) { pageBody.replaceChildren(editor.view.dom); editor.view.requestMeasure(); return; }
  const view = pageText(cur.md).trim() ? render(cur.md, n => { if (cur) setMd(toggleTask(cur.md, n)); }, undefined, n => run(editTable)(n))
    : h('button', { type: 'button', cls: 'empty', onclick: () => setReading(false) }, 'Nothing typed yet. Click to write.');
  // While a recording is open, a click on a line plays what was said when it was typed.
  view.addEventListener('click', e => {
    const r = sound.open, el = (e.target as HTMLElement).closest<HTMLElement>('p,li,h1,h2,h3,h4'), flat = (s: string) => s.replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
    const hit = r && el && !(e.target as HTMLElement).closest('a,input,button') && r.typed?.find(t => flat(t[1]) && flat(el.textContent ?? '').includes(flat(t[1])));
    if (r && hit) run(() => sound.play(r, Math.max(0, hit[0] - 3000)))();
  });
  // A link to an office file or a PDF that an editor here opens: a click opens it in that editor, inside InkMap.
  view.addEventListener('click', e => {
    const a = (e.target as HTMLElement).closest<HTMLAnchorElement>('a[href]'); if (!a || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const src = /(?:^|\/)(assets\/[^?#]+)/.exec(decodeURIComponent(a.getAttribute('href') ?? ''))?.[1], f = src && officeFiles().find(x => x.src === src);
    if (f) { e.preventDefault(); run(() => editOffice(f.name, f.src))(); }
  });
  view.addEventListener('dblclick', e => { if (!(e.target as HTMLElement).closest('a,input')) setReading(false); });
  pageBody.replaceChildren(view);
}
function setMd(md: string) { if (!cur) return; cur.md = md; cur.mdDirty = true; editor.load(md); board.setDoc(md); drawPage(); touch(); }
/** Have the page's text corrected, one mistake at a time. */
const proof = run(async () => {
  const c = cur; if (!c) return; visual.settle(); board.finishEditing();
  if (!c.md.trim()) { toast('There is no typed text on this page.'); return; }
  await proofDialog({ md: c.md, choose: () => openSettings('.ai-set'), put: (was, next) => {
    if (cur !== c || c.md !== was) return false;
    if (mode !== 'canvas' && !reading && !visualOn()) editor.swap(next); else setMd(next);
    return cur.md === next;
  } });
});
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
  if (mode !== 'canvas' && !reading) { if (visualOn()) visual.insert(text); else editor.block(text); } else setMd(cur.md.trim() ? `${cur.md.trimEnd()}\n\n${text}\n` : text + '\n');
}
async function insertTable() {
  const c = cur;
  if (!c || screen !== 'note') return;
  if (mode === 'canvas') { await board.addTable(); return; }
  if (!reading && visualOn()) { visual.table(); return; }
  if (!reading) {
    // With the cursor in a table, edit that one.
    const was = editor.text, at = editor.cursor, t = tablesIn(was).tables.find(t => at >= t.at && at <= t.end), out = await gridEditor(t ?? blankTable(), t ? 'Table' : 'New table');
    if (out && cur === c && editor.text === was) editor.block(out, t?.at, t?.end);
    return;
  }
  const out = await gridEditor(blankTable(), 'New table');
  if (out && cur === c) addText(out);
}
function setReading(v: boolean) { visual.settle(); if (reading && !v && cur && editor.text !== cur.md) editor.load(cur.md); reading = v; localStorage.setItem('inkmap.reading' + OWN, v ? '1' : '0'); drawPage(); if (!v) focusPage(); }
/** The view a note asks for with its `view` property; without one it opens as the last note was shown. */
const ownMode = (md: string): Mode | null => { const v = propsOf(md).view; return v === 'page' || v === 'both' || v === 'canvas' ? v : null; };
function openAs(at: HTMLElement) {
  const c = cur; if (!c) return;
  const own = ownMode(c.md), set = (v: Mode | undefined) => run(async () => { visual.settle(); setMd(setProp(c.md, 'view', v)); if (v) setMode(v); });
  menu(at, [...([['page', 'Page'], ['both', 'Page and canvas'], ['canvas', 'Canvas']] as [Mode, string][]).map(([v, label]) => ({ label, on: own === v, run: set(v) })), { label: 'As the note before it', on: !own, run: set(undefined) }]);
}
/** A new part of the page begins at the line with the cursor. */
function cutHere() {
  const c = cur; if (!c || mode === 'canvas' || reading || visualOn()) { toast('Edit the page as Markdown and put the cursor where the new part should begin.'); return; }
  const v = editor.view, md = cutAt(c.md, v.state.doc.lineAt(v.state.selection.main.head).number - 1, uid().slice(0, 8));
  if (!md) { toast('A part cannot begin here: it needs text before and after it, outside a code block.'); return; }
  setMd(md); toast('A new part begins here. On the canvas it is a note of its own.');
}
/** What lies in a frame of a canvas, drawn for the page. Any other item is shown by itself. */
async function frameView(target: string, id: string): Promise<HTMLElement | null> {
  const p = target ? resolve(target) : cur?.path;
  if (!p || info(p)?.locked) return null;
  const n0 = cur?.path === p ? cur : await api.read(p), n = { ...n0, board: { ...n0.board, items: pageWith(n0.board, id) } }, f = n.board.items.find(i => i.id === id);
  if (!f || f.t === 'edge') return null;
  const b = bounds(f), frame = f.t === 'shape' && f.frame, inside = new Set(n.board.items.filter(i => { if (i === f || i.t === 'edge') return false; const c = bounds(i); return c.x + c.w / 2 >= b.x && c.x + c.w / 2 <= b.x + b.w && c.y + c.h / 2 >= b.y && c.y + c.h / 2 <= b.y + b.h; }).map(i => i.id));
  const items = frame ? n.board.items.filter(i => inside.has(i.id) || (i.t === 'edge' && inside.has(i.from) && inside.has(i.to))) : [f];
  await document.fonts.ready;
  const pics = new Map<string, CanvasImageSource>();
  await Promise.all(items.filter(i => i.t === 'image').slice(0, 12).map(async i => { const im = new Image(); im.src = '/vault/' + (i as { src: string }).src; await im.decode().then(() => pics.set(i.id, im)).catch(() => {}); }));
  const w = Math.round(Math.min(720, Math.max(260, b.w))), cv = thumbnail({ ...n.board, items }, n.md, w, Math.round(Math.min(900, Math.max(80, w * b.h / b.w))), pics);
  cv.style.cssText = `width:${w}px;max-width:100%;height:auto`;
  return h('figure', { cls: 'frame-ref', title: 'Open on the canvas' }, items.length ? cv : h('p', { cls: 'muted' }, 'Nothing is inside this frame yet.'), h('figcaption', {}, icon('shape'), `${f.label ?? 'From the canvas'}${target ? ` · ${baseName(p)}` : ''}`));
}
function setMode(m: Mode) { board.finishEditing(); mode = m; if (!cur || !ownMode(cur.md)) localStorage.setItem('inkmap.mode' + OWN, m); screen = 'note'; layout(); drawPage(); drawSide(); }

const title = h('input', { cls: 'title', 'aria-label': 'Note name', spellcheck: 'false',
  onkeydown: (e: KeyboardEvent) => { if (e.key === 'Enter') title.blur(); if (e.key === 'Escape') { setTitle(baseName(cur?.path ?? '')); title.blur(); } },
  onblur: () => { const v = title.value.trim(), f = cur ? folderOf(cur.path) : ''; if (!v && cur) setTitle(baseName(cur.path)); else if (cur && v !== baseName(cur.path)) run(rename)((f ? f + '/' : '') + v); else bigTitle.value = title.value; } });
const crumb = h('span', { cls: 'crumb' }), tagRow = h('div', { cls: 'tag-row' }), days = h('div', { cls: 'days' });
/** Tags of the open note, and arrows between journal notes. */
function drawTags() {
  const c = cur;
  if (!c) { tagRow.replaceChildren(); days.replaceChildren(); return; }
  const own = frontTags(c.md), low = new Set(own.map(t => t.toLowerCase())), typed = parseTags(pageText(c.md)).filter(t => !low.has(t));
  const show = (t: string) => showTag(t.toLowerCase());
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
const seg = h('div', { cls: 'seg', role: 'group', 'aria-label': 'View' }, ...(['page', 'both', 'canvas'] as Mode[]).map(m => { const [i, short, long] = { page: ['doc', 'Page', 'Page: the text of the note'], both: ['both', 'Both', 'Page and canvas side by side'], canvas: ['shape', 'Canvas', 'Canvas: draw and arrange'] }[m]; return h('button', { type: 'button', 'data-m': m, title: long, 'aria-label': long, onclick: () => setMode(m) }, icon(i), h('span', {}, short)); }));
const panel = h('aside', { cls: 'panel', 'aria-label': 'Links' });
// The right sidebar, with the calendar, the quick ideas and the links, is there unless it was closed.
let panelOpen = localStorage.getItem('inkmap.panel') !== '0';

function noteMenu(at: HTMLElement) {
  if (!cur) return;
  menu(at, [
    { label: 'Move or rename…', icon: 'note', run: run(async () => { const v = await ask({ title: 'Move or rename', value: cur!.path, placeholder: 'Notebook/Name', ok: 'Move' }); if (v) await rename(v); }) },
    { label: 'Insert table…', icon: 'table', run: run(insertTable) },
    { label: 'Leave a next step…', icon: 'next', run: () => leaveNext() },
    ...(PANE ? [] : [{ label: frame ? 'Close the note beside' : 'Open another note beside…', icon: 'views', run: () => chooseBeside() }]),
    { label: 'Version history…', icon: 'history', run: run(versions) },
    { label: 'Tags…', icon: 'tag', run: () => editTags() },
    { label: 'Properties…', icon: 'props', run: openProps },
    { label: 'Open this note as…', icon: 'both', run: () => openAs(at) },
    { label: 'Insert a table, board or calendar of notes…', icon: 'views', run: () => viewMenu(at, true) },
    { label: 'Mind map or state machine…', icon: 'mind', run: () => drawingMenu(at) },
    ...(__APP__ ? [] : [{ label: 'Dictate', icon: 'dictate', run: () => void dictate.press() }]),
    { label: 'Check spelling and grammar…', icon: 'spell', run: () => proof() },
    { label: 'New subpage', icon: 'plus', run: run(async () => { await make(cur!.path + '/Untitled', { unique: true }); title.focus(); title.select(); }) },
    { label: shelf.pins.includes(cur.path) ? 'Remove from favourites' : 'Add to favourites', icon: 'pin', run: run(() => togglePin(cur!.path)) },
    { label: speech.bar.hidden ? 'Read aloud' : 'Stop reading aloud', icon: 'speak', run: readAloud },
    ...(cur.board.items.some(i => i.t === 'stroke') ? [{ label: 'Replay the drawing', icon: 'play', run: () => { if (mode === 'page') setMode('canvas'); setTimeout(() => board.replay(), 60); } }] : []),
    ...(__APP__ ? [] : [{ label: cur.secret ? 'Remove the password' : 'Lock with a password…', icon: 'lock', run: run(cur.secret ? unlockNote : lockNote) }]),
    ...(cur.path.startsWith(FOLDER) ? [{ label: 'New note from this template', icon: 'template', run: run(() => fromTemplate(cur!.path)) }, { label: 'Use for new notes in…', icon: 'template', run: run(assignTemplate) }] : []),
    ...(Object.values(crafts).some(Boolean) ? [{ label: 'Office files and PDFs: edit or begin one…', icon: 'doc', run: () => menu(at, [
      ...officeFiles().map(f => ({ label: `Edit “${f.name}” in ${CRAFT[craftFor(f.name)!].name}`, icon: 'doc', run: run(() => editOffice(f.name, f.src)) })),
      ...officeFiles().map(f => ({ label: `Put “${f.name}” on the canvas as a small page`, icon: 'fit', run: run(async () => { if (mode === 'page') setMode('both'); toast('Drawing the first page…'); await board.addMini(f.name, f.src, 0); }) })),
      ...(['wordcraft', 'gridcraft', 'deckcraft'] as const).filter(a => crafts[a]).map(a => ({ label: `New ${CRAFT[a].what} in ${CRAFT[a].name}`, icon: 'plus', run: run(() => editOffice(CRAFT[a].fresh, null, a)) })),
      { label: 'A file from this device…', icon: 'import', run: () => { const f = h('input', { type: 'file', accept: Object.values(CRAFT).flatMap(c => c.exts.map(e => '.' + e)).join(','), onchange: run(async () => { const file = f.files?.[0]; if (!file || !cur) return; if (!craftFor(file.name)) { toast('No editor here opens this kind of file.'); return; } const src = await api.attach(file); setMd(cur.md.replace(/\s*$/, '') + `\n\n[${file.name}](${src})\n`); await flush(); await editOffice(file.name, src); }) }); f.click(); } }]) }] : []),
    ...(hasOffice ? [{ label: 'Export as an office file…', icon: 'doc', run: () => menu(at, [
      ...([['docx', 'Word (.docx)'], ['odt', 'OpenDocument text (.odt)'], ['rtf', 'Rich text (.rtf)'], ['doc', 'Word 97 (.doc)']] as const).map(([to, label]) => ({ label: `The page as ${label}`, icon: 'doc', run: run(() => exportOffice('text', to)) })),
      ...([['xlsx', 'Excel (.xlsx)'], ['ods', 'OpenDocument table (.ods)'], ['csv', 'CSV (.csv)']] as const).map(([to, label]) => ({ label: `The tables as ${label}`, icon: 'table', run: run(() => exportOffice('sheet', to)) })),
      ...([['pptx', 'PowerPoint (.pptx)'], ['odp', 'OpenDocument slides (.odp)']] as const).map(([to, label]) => ({ label: `The canvas as ${label}`, icon: 'shape', run: run(() => exportOffice('slides', to)) }))]) }] : []),
    { label: 'Export canvas as a draw.io file', icon: 'shape', run: run(async () => { if (!cur) return; board.finishEditing(); await flush(); const { toDrawio, toDrawioPages } = await import('./drawio.ts'), { inkColor } = await import('./render.ts'), pages = sheets(cur.board).map(p => ({ name: p.name, items: p.items.filter(i => !i.off) })); download(new Blob([pages.length > 1 ? toDrawioPages(pages, c => inkColor(c, false)) : toDrawio({ ...cur.board, items: pages[0].items }, c => inkColor(c, false), baseName(cur.path))], { type: 'application/xml' }), `${baseName(cur.path)}.drawio`); }) },
    { label: 'Export canvas as PDF…', icon: 'doc', run: () => menu(at, [...Object.entries(SHEETS).map(([k, s]) => ({ label: `${s[0]} pages`, icon: 'doc', run: run(() => exportCanvas('pdf', k)) })), { label: 'One large page', icon: 'fit', run: run(() => exportCanvas('pdf')) }]) }, { label: 'Export canvas as PNG', icon: 'image', run: run(() => exportCanvas('png')) }, { label: 'Export canvas as SVG', icon: 'shape', run: run(() => exportCanvas('svg')) },
    { label: 'Print page or save as PDF', icon: 'doc', run: () => { setMode('page'); setReading(true); setTimeout(print, 100); } },
    { label: 'Paper copy as QR codes…', icon: 'qr', run: run(paperCopy) },
    { label: 'Disc copy as QR codes…', icon: 'disc', run: run(() => discCopy()) },
    { label: 'Move to trash', icon: 'trash', run: trash },
  ]);
}
const togglePin = (p: string) => setShelf({ pins: shelf.pins.includes(p) ? shelf.pins.filter(x => x !== p) : [...shelf.pins, p] });
async function lockNote() {
  const n = cur;
  if (!n) return;
  await hooks.flush();
  await passwordBox(`Lock “${baseName(n.path)}”`, 'Search, the map and the assistant will no longer see what is in it, and its version history is deleted. Its pictures, PDFs and recordings stay in the vault folder as they are, and so do older backups and copies on a sync server. Nobody can recover a forgotten password.', 'Lock', async p => {
    if (cur !== n) return;
    await hooks.flush(); const r = await api.lockNote(n.path, p); n.rev = r.rev; n.secret = p; await refresh(); toast('Locked. It asks for the password the next time you open it.');
  }, true);
}
async function unlockNote() {
  const n = cur;
  if (!n?.secret || !(await confirmBox('Remove the password?', 'The note will be stored like any other, and search will find it again.', 'Remove', false))) return;
  await hooks.flush(); show(await api.unlockNote(n.path, n.secret)); await refresh();
}
function readAloud() {
  if (!speech.bar.hidden) { speech.stop(); return; }
  const picked = getSelection()?.toString().trim(), c = cur;
  if (!c) return;
  const el = render([pageText(c.md), ...c.board.items.flatMap(i => (i.t === 'card' ? [i.text] : [])), ...(c.board.ocr ?? []).map(l => l.text)].filter(s => s.trim()).join('\n\n'));
  // One line per block, so sentences do not run into each other.
  const text = picked || [...el.querySelectorAll('h1,h2,h3,h4,h5,h6,p,li,td,th')].map(x => x.textContent?.trim()).filter(Boolean).join('\n');
  if (text) run(() => speech.start(text))(); else toast('There is no text to read.');
}
function stamp() {
  const d = new Date(), text = `${dayStyle() ? showDay(d) : dayName(d)} ${showTime(d)}`;
  if (!cur || screen !== 'note') return;
  if (mode !== 'canvas' && !reading) { if (visualOn()) visual.type(text); else editor.insert(text); } else if (mode !== 'page') board.place([{ id: 'x', t: 'card', x: 0, y: 0, w: 200, h: 48, text, c: 'ink' }]); else addText(text);
}
function focusMode() {
  const on = document.body.classList.toggle('focus');
  if (on) void document.documentElement.requestFullscreen?.().catch(() => {}); else if (document.fullscreenElement) void document.exitFullscreen();
}
// Where full screen is not allowed, Escape has to be handled here.
addEventListener('keydown', e => { if (e.key === 'Escape' && !e.defaultPrevented && document.body.classList.contains('focus') && !document.querySelector('dialog[open]')) focusMode(); });
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) document.body.classList.remove('focus'); });
/**
 * Bring in the notes of a zip file: one made with “Export as a zip file” or a backup of InkMap, or any zip of
 * Markdown files. Each note comes in under its own path; where a note of that name is there, the new one gets a number.
 */
async function importZip(f: File): Promise<string | null> {
  const { notes, assets } = notesIn(await unzip(new Uint8Array(await f.arrayBuffer())));
  if (!notes.length) { toast(`${f.name} holds no notes.`); return null; }
  // Pictures and files first. They are named by what is in them, so they keep their names; where one does not, the notes are pointed at its new name.
  const TYPES: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', avif: 'image/avif', pdf: 'application/pdf' }, moved = new Map<string, string>();
  for (const a of assets) { const name = a.name.split('/').pop()!, type = TYPES[name.split('.').pop()!.toLowerCase()], blob = new Blob([new Uint8Array(a.data)], { type: type ?? 'application/octet-stream' }); const src = type ? await api.upload(blob) : await api.attach(new File([blob], name)); if (src !== a.name) moved.set(a.name, src); }
  const fix = (s: string) => { for (const [from, to] of moved) s = s.split(from).join(to); return s; };
  let last = '';
  for (const n of notes) last = (await api.create(n.path, { md: fix(n.md), board: n.board ? JSON.parse(fix(JSON.stringify(n.board))) as Board : newBoard(), unique: true })).path;
  toast(`${notes.length} ${notes.length === 1 ? 'note' : 'notes'} brought in from ${f.name}.`);
  return last;
}
/** Add files from OneNote, Word or other programs, one note each. */
async function importFiles(files: File[]) {
  board.finishEditing(); await flush();
  let last = '', left: string[] = [];
  // A file that an editor here opens is kept as it is, linked in its note, and opened in that editor afterwards.
  const kept: { path: string; name: string; src: string }[] = [];
  const editable = (f: File) => { const a = craftFor(f.name); return !!a && !!crafts[a]; };
  const link = async (f: File) => { const src = await api.attach(f); return { src, md: `\n\n[${f.name}](${src})\n` }; };
  for (const f of files) {
    const name = f.name.replace(/\.[^.]+$/, '').replace(/[\\:*?"<>|#^[\]/\x00-\x1f]+/g, ' ').trim().slice(0, 100).replace(/[. ]+$/, '') || 'Imported';
    if (/\.zip$/i.test(f.name)) { last = (await importZip(f)) ?? last; continue; }
    if (/\.(one|onepkg|onetoc2)$/i.test(f.name)) { left.push(f.name); continue; }
    if (/\.pdf$/i.test(f.name)) {
      await make('Imported/' + name, { unique: true }); if (mode === 'page') setMode('canvas'); await board.addFiles([f], 0, 0);
      if (editable(f) && cur) { const l = await link(f); setMd(cur.md.replace(/\s*$/, '') + l.md); kept.push({ path: cur.path, name: f.name, src: l.src }); }
      await hooks.flush(); last = cur?.path ?? last; continue;
    }
    // Without LibreOffice nothing reads the file into a note, but its editor still opens it.
    if (editable(f) && !hasOffice && !/\.(docx|csv)$/i.test(f.name)) {
      const l = await link(f); last = (await api.create('Imported/' + name, { md: `---\nsource: ${JSON.stringify(f.name)}\n---\n# ${name}${l.md}`, board: newBoard(), unique: true })).path;
      kept.push({ path: last, name: f.name, src: l.src }); continue;
    }
    // A spreadsheet comes in as a note with a table for each of its sheets; slides as a note with the slides on its canvas.
    if (/\.(xlsx?|ods|csv)$/i.test(f.name)) {
      if (!hasOffice && !/\.csv$/i.test(f.name)) { left.push(f.name); continue; }
      const sheets = /\.csv$/i.test(f.name) && !hasOffice ? [{ name: 'Sheet', csv: await f.text() }] : await api.officeSheets(f), body = sheetsToMarkdown(sheets);
      if (!body) { left.push(f.name); continue; }
      const l = editable(f) ? await link(f) : null;
      last = (await api.create('Imported/' + name, { md: `---\nsource: ${JSON.stringify(f.name)}\n---\n# ${name}\n\n${body}${l?.md ?? ''}`, board: newBoard(), unique: true })).path;
      if (l) kept.push({ path: last, name: f.name, src: l.src }); continue;
    }
    if (/\.(pptx?|odp)$/i.test(f.name)) {
      if (!hasOffice) { left.push(f.name); continue; }
      await make('Imported/' + name, { md: `---\nsource: ${JSON.stringify(f.name)}\n---\n`, unique: true }); if (mode === 'page') setMode('canvas'); await board.addFiles([f], 0, 0);
      if (editable(f) && cur) { const l = await link(f); setMd(cur.md.replace(/\s*$/, '') + l.md); kept.push({ path: cur.path, name: f.name, src: l.src }); }
      await hooks.flush(); last = cur?.path ?? last; continue;
    }
    const md = await fileToMarkdown(f);
    if (md === null) { left.push(f.name); continue; }
    const l = editable(f) ? await link(f) : null;
    last = (await api.create('Imported/' + name, { md: md.replace(/\s*$/, '') + (l?.md ?? '\n'), board: newBoard(), unique: true })).path;
    if (l) kept.push({ path: last, name: f.name, src: l.src });
  }
  await refresh();
  if (last && cur?.path !== last) { if (mode === 'canvas') setMode('page'); setReading(true); await openNote(last); }
  // One document brought in opens in its editor straight away; several are a click on their link away.
  if (kept.length === 1 && !left.length) { const k = kept[0]; if (cur?.path !== k.path) await openNote(k.path); if (cur?.path === k.path) await editOffice(k.name, k.src); return; }
  if (left.length) await modal('Not imported', () => [h('p', {}, left.join(', ')), h('p', {}, 'InkMap reads .docx, .doc, .odt, .rtf, .xlsx, .xls, .ods, .csv, .pptx, .ppt, .odp, .mht, .html, .md, .txt and .pdf, and a .zip of notes. Office files need LibreOffice on the computer where InkMap runs. In OneNote for Windows, choose File, Export, and save a page or section as Word (.docx) to keep the text, or as PDF to keep handwriting as it looks.')]);
}
const importMenu = () => { const f = h('input', { type: 'file', multiple: true, onchange: () => run(importFiles)([...(f.files ?? [])]) }); f.click(); };
/** The open note as sheets of QR codes, in Repo2QR's format. */
async function paperCopy() {
  if (!cur) return;
  board.finishEditing(); await flush();
  const f = noteFile(cur.path, cur.md, cur.board, readQr().note), left = cur.board.items.some(i => i.t === 'image' || i.t === 'pdf' || i.t === 'file') || cur.board.audio?.length || /!\[[^\]]*\]\(/.test(cur.md);
  await (await import('./paperui.ts')).paperDialog(f.name, f.data, download, left ? 'Pictures, PDFs, attached files and sound are not put on paper, only the text, the ink and where things are.' : '');
}
/** The open note, or any file, as QR codes for the data side of a disc. */
async function discCopy(file?: File) {
  const near = (await api.status()).tools, ui = await import('./paperui.ts');
  const burn = (cue: string) => { burnView.offer(cue); openBurn(); };
  if (file) { await ui.discDialog(file.name, new Uint8Array(await file.arrayBuffer()), download, near, '', burn); return; }
  if (!cur) return;
  board.finishEditing(); await flush();
  const f = noteFile(cur.path, cur.md, cur.board, readQr().note);
  await ui.discDialog(f.name, f.data, download, near, cur.board.items.length ? 'A disc holds little: a note with a canvas often does not fit. Pictures, PDFs and sound are never stored.' : '', burn);
}
function discFile() { const f = h('input', { type: 'file', onchange: run(async () => { const file = f.files?.[0]; if (file) await discCopy(file); }) }); f.click(); }
/** Any file as sheets of QR codes. */
function paperFile() {
  const f = h('input', { type: 'file', onchange: run(async () => { const file = f.files?.[0]; if (file) await (await import('./paperui.ts')).paperDialog(file.name, new Uint8Array(await file.arrayBuffer()), download); }) });
  f.click();
}
const paperRestore = run(async (disc?: { dev?: string; file?: string }) => (await import('./paperui.ts')).restoreDialog({
  save: download,
  note: async r => {
    const name = r.kind === 'note' ? baseName(r.path) : (/^#\s+(.+)$/m.exec(r.md)?.[1].replace(/[\\:*?"<>|#^[\]/\x00-\x1f]+/g, ' ').trim().slice(0, 100).replace(/[. ]+$/, '') || 'Restored');
    await make('Restored/' + name, { md: r.md, board: r.kind === 'note' ? { ...newBoard(), ...r.board, version: 1 } : newBoard(), unique: true });
    toast(`Restored as “${cur ? cur.path : name}”`);
  },
}, disc));
function download(blob: Blob, name: string) { saveBlob(blob, name).catch(e => toast(`It could not be saved: ${(e as Error)?.message ?? e}`)); }
/** Which editors of the Craft family this InkMap can open, asked once at the start. */
let crafts: Record<string, boolean> = {};
/** The files attached to the open note that an editor opens: those linked in its page and those on its canvas. */
/**
 * A picture of the first page of a file of the note. A PDF is drawn as it is; an office file is printed to a PDF
 * first, by LibreOffice on the computer where InkMap runs.
 */
async function firstPage(name: string, src: string): Promise<{ pic: string; ratio: number } | null> {
  let pdf = src;
  if (!/\.pdf$/i.test(name)) {
    if (!hasOffice) { toast('A small page of this file needs LibreOffice on the computer where InkMap runs.'); return null; }
    pdf = await api.print(new File([await (await fetch('/vault/' + src)).blob()], name));
  }
  const c = await renderPdf(pdf, 1, 640), blob = await new Promise<Blob | null>(ok => c.toBlob(ok, 'image/png'));
  return blob ? { pic: await api.upload(blob), ratio: c.height / Math.max(1, c.width) } : null;
}
function officeFiles(): { name: string; src: string }[] {
  if (!cur) return [];
  const out = new Map<string, string>();
  for (const m of cur.md.matchAll(/\[([^\]\n]*)\]\((assets\/[^)\s]+)\)/g)) { const src = m[2], ext = /\.[a-z0-9]+$/i.exec(src)?.[0] ?? ''; out.set(src, /\.[a-z0-9]+$/i.test(m[1]) ? m[1] : (m[1] || 'File') + ext); }
  for (const i of everyPage(cur.board).items) if (i.t === 'file') out.set(i.src, i.name);
  return [...out].map(([src, name]) => ({ src, name })).filter(f => { const a = craftFor(f.name); return !!a && !!crafts[a]; });
}
/**
 * Edit a file of the open note in its editor, or begin a new one. What the editor saves is kept as a new file of the
 * notes folder, and the note points at it from then on; the file as it was stays where it is, for the history.
 */
async function editOffice(name: string, src: string | null, app: Craft | null = craftFor(name)) {
  const note = cur; if (!note || !app) return;
  if (!crafts[app]) { toast(`${CRAFT[app].name} is not built on the computer where InkMap runs. The manual says how, under “Editors for office files”.`); return; }
  if (readOnly) { toast('This device may only read.'); return; }
  board.finishEditing(); await flush();
  const bytes = src ? await (await fetch('/vault/' + src)).arrayBuffer() : null;
  let at = src, known = name;
  await openCraft({ app, name, bytes, author: localStorage.getItem('inkmap.me') ?? '',
    leave: () => confirmBox('Close without saving?', 'The last changes in the editor are not saved yet. Save in the editor first to keep them.', 'Close anyway'),
    save: async (saved, data, own) => {
      if (cur !== note) throw new Error('Another note is open now');
      const made = await api.attach(new File([data], saved));
      // Saved under the name it has, the file takes the place of the one before. Under a new name (Save As) it is a
      // file of its own beside it, and the editor goes on with that one.
      if (own && at && saved === known) {
        // The note goes on pointing at the file, now the new one, wherever it stood: in the page and on the canvas.
        const inPage = note.md.includes(at), onCanvas = board.swapFile(at, made, saved, data.byteLength);
        if (inPage) setMd(note.md.split(at).join(made)); else if (!onCanvas) setMd(note.md.replace(/\s*$/, '') + `\n\n[${saved}](${made})\n`);
      } else setMd(note.md.replace(/\s*$/, '') + `\n\n[${saved}](${made})\n`);
      if (own) { at = made; known = saved; }
      await flush();
    } });
  await refresh();
}
/** Write the open note as an office file: its page as a text, its tables as a spreadsheet, or its canvas as slides. LibreOffice on the computer where InkMap runs does the writing. */
async function exportOffice(what: 'text' | 'sheet' | 'slides', to: string) {
  if (!cur) return;
  board.finishEditing(); await flush();
  const name = baseName(cur.path);
  if (what === 'sheet') {
    const tables = tablesOf(pageText(cur.md));
    if (!tables.length) { toast('This page has no table. A table is made with the table button of the editor.'); return; }
    toast(`Writing ${tables.length === 1 ? 'the table' : `${tables.length} tables`}…`);
    download(await api.officeConvert(new Blob([tablesHtml(tables)]), 'tables.html', to, 'sheet'), `${name}.${to}`); return;
  }
  if (what === 'slides') {
    const b = board.current().board;
    if (!b.items.length) { toast('The canvas is empty.'); return; }
    toast('Writing the slides…');
    // Each page of the canvas as it would be printed becomes one slide: a slide that came in from a file with what was drawn on it, or the whole canvas on one.
    download(await api.officeConvert(await exportPDF(b, board.boxHTML()), 'slides.pdf', to), `${name}.${to}`); return;
  }
  const el = render(pageText(cur.md));
  // Pictures of the notes folder go into the file itself.
  let room = 12e6;
  for (const im of el.querySelectorAll('img')) {
    const src = im.getAttribute('src') ?? '';
    if (!src.startsWith('/vault/')) continue;
    try { const blob = await (await fetch(src)).blob(); if (blob.size > room) { im.remove(); continue; } room -= blob.size; im.setAttribute('src', await new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => no(r.error); r.readAsDataURL(blob); })); } catch { im.remove(); }
  }
  for (const x of el.querySelectorAll('button, input, .base, script, style')) x.remove();
  toast('Writing the document…');
  download(await api.officeConvert(new Blob([noteHtml(name, el.innerHTML)]), 'note.html', to), `${name}.${to}`);
}
async function exportCanvas(kind: 'png' | 'svg' | 'pdf', sheet?: string) {
  if (!cur) return;
  const name = baseName(cur.path), b = board.current().board;
  if (!b.items.length) { toast('The canvas is empty.'); return; }
  if (kind === 'pdf') { download(await exportPDF(b, board.boxHTML(), sheet), `${name}.pdf`); return; }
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
    const side = h('div', { cls: 'version-list' }, ...list.map(v => h('button', { type: 'button', onclick: (e: Event) => run(pick)(v.at, e.currentTarget as HTMLElement) }, showMoment(new Date(v.at)))));
    void pick(list[0].at, side.firstElementChild as HTMLElement).catch(fail);
    return [h('div', { cls: 'versions' }, side, view)];
  }, true);
}
const openTrash = run(async () => {
  const list = await api.trashed();
  await modal('Trash', close => list.length ? [
    h('div', { cls: 'trash' }, ...list.map(t => h('div', {}, h('span', {}, t.path, h('small', {}, showMoment(new Date(t.at)))), h('button', { type: 'button', cls: 'txt', onclick: run(async () => { const r = await api.restore(t); close(); await refresh(); await openNote(r.path); }) }, 'Restore')))),
    h('div', { cls: 'row' }, h('button', { type: 'button', cls: 'danger', onclick: run(async () => { if (await confirmBox('Empty the trash?', `${list.length} ${list.length === 1 ? 'note' : 'notes'} will be deleted for good. This cannot be undone.`, 'Delete for good')) { await api.emptyTrash(); close(); toast('The trash is empty.'); } }) }, 'Empty trash')),
  ] : [h('p', {}, 'The trash is empty.')]);
});
const tasksEl = h('section', { cls: 'tasks', 'aria-label': 'Tasks' });
async function drawTasks() {
  const all = (await api.tasks()).filter(t => !t.done && !t.path.startsWith(FOLDER)), now = today();
  const groups: [string, Task[]][] = [['From earlier days', all.filter(t => t.due && t.due < now)], ['Today', all.filter(t => t.due === now)], ['Later', all.filter(t => t.due && t.due > now)], ['No date', all.filter(t => !t.due)]];
  tasksEl.replaceChildren(h('div', {}, h('h1', {}, 'Tasks'), ...(all.length ? groups.filter(g => g[1].length).flatMap(([name, list]) => [h('h2', {}, name), ...list.sort((a, b) => (a.due ?? '').localeCompare(b.due ?? '')).map(taskRow)]) : [h('p', { cls: 'muted' }, 'No open tasks. Write “- [ ] something” on a page to add one, with a date like @2027-01-31 or @2027-01-31 14:30 if it is due, and @every week if it comes back.')])));
}
/** Make a note with a view, or put a view into the open one. */
function viewMenu(at: HTMLElement, here: boolean) {
  const folder = cur && screen === 'note' ? folderOf(cur.path) : '', own = folder && folder !== JOURNAL && !(folder + '/').startsWith(FOLDER) ? folder : '';
  menu(at, ([['table', 'Table', 'table'], ['kanban', 'Board', 'views'], ['calendar', 'Calendar', 'calendar'], ['cards', 'Cards', 'card']] as const).map(([type, name, icon]) => ({ label: `${name} of ${own ? `the notes in ${own}` : 'all notes'}`, icon, run: run(async () => {
    const md = newBase({ folder: own, type, name, status: type !== 'calendar' });
    if (here) { addText(md); if (!reading && !visualOn()) setReading(true); } else { await make(`${own ? own + '/' : ''}${name}`, { md: md + '\n', board: emptyBoard(), unique: true }); if (mode === 'canvas') setMode('page'); setReading(true); }
  }) })));
}
function taskRow(t: Task) {
  const text = render(t.text), box = h('input', { type: 'checkbox', 'aria-label': t.text, onchange: run(async () => {
    await editNote(t.path, md => toggleTask(md, t.n)); await drawTasks();
  }) });
  return h('div', { cls: 'task-row' }, box, text, t.repeat && h('small', { cls: 'muted' }, t.repeat), t.due && h('time', {}, showStored(t.due + (t.time ? ' ' + t.time : ''))), iconBtn('target', 'Do this now', () => run(() => nowBar.start(t))()), h('button', { type: 'button', cls: 'txt', onclick: () => run(openNote)(t.path) }, baseName(t.path)));
}
const reminders = new Reminders({ tasks: () => api.tasks(), open: p => { if (info(p)) run(openNote)(p); }, secret: () => index.encrypted, ready: () => !PANE && !locked && !!index.vault });
// ---- marked -------------------------------------------------------------------------------
const markedEl = h('section', { cls: 'tasks', 'aria-label': 'Marked' });
let markedOnly = '';
function drawMarked(all: Marked[]) {
  all = all.filter(m => !m.path.startsWith(FOLDER));
  const known = marks().filter(([i]) => all.some(m => m.icon === i));
  if (!known.some(k => k[0] === markedOnly)) markedOnly = '';
  const go = async (m: Marked) => { await openNote(m.path); if (cur?.path !== m.path) return; if (m.item) { if (mode === 'page') setMode('canvas'); board.reveal(m.item); } else if (m.line !== undefined) goLine(m.line, m.text); };
  markedEl.replaceChildren(h('div', {}, h('h1', {}, 'Marked'),
    known.length > 1 && h('div', { cls: 'mark-filter' }, ...[['', 'All'], ...known].map(([i, name]) => h('button', { type: 'button', cls: 'txt', 'aria-pressed': String(markedOnly === i), onclick: () => { markedOnly = i; drawMarked(all); } }, `${i} ${name}`))),
    ...(known.length ? known.filter(k => !markedOnly || k[0] === markedOnly).flatMap(([i, name]) => [h('h2', {}, `${i} ${name}`), ...all.filter(m => m.icon === i).map(m => h('div', { cls: 'task-row' }, m.text ? render(m.text) : h('span', { cls: 'md muted' }, 'Handwriting'), h('button', { type: 'button', cls: 'txt', onclick: () => run(go)(m) }, baseName(m.path))))])
      : [h('p', { cls: 'muted' }, 'Nothing is marked yet. Start a paragraph with an emoji such as ⭐ or ❓, press Alt+1 to Alt+9 while writing, or select ink on the canvas and choose Marker.')])));
}
const openMarked = run(async () => { board.finishEditing(); await flush(); const all = await api.marked(); await refresh(); screen = 'marked'; layout(); drawMarked(all); drawSide(); if (innerWidth < 800) showSide(false); });
// ---- journal, plugins, commands --------------------------------------------------------------
const journalView = new JournalView({ open: d => run(openDay)(d), openWeek: d => run(openDay)(d, true), thumb: p => thumb(p, 150, 92) });
let dueDays = new Map<string, number>();
/** The month in the right sidebar: the days with a note, and the way to each. */
const miniCal = new JournalView({ open: d => run(openDay)(d), openWeek: d => run(openDay)(d, true), thumb: async () => null, small: () => openJournal() });
const journalArgs = (): [string[], Map<string, number>] => [index.notes.map(n => n.path).filter(journalDate), dueDays];
const openJournal = run(async (at?: Date) => {
  board.finishEditing(); await flush();
  const [tasks] = await Promise.all([api.tasks(), refresh()]);
  dueDays = new Map(); for (const t of tasks) if (!t.done && t.due && !t.path.startsWith(FOLDER)) dueDays.set(t.due, (dueDays.get(t.due) ?? 0) + 1);
  screen = 'journal'; layout(); journalView.show(...journalArgs(), at ?? new Date()); drawSide();
  if (innerWidth < 800) showSide(false);
});
const plugins = new PluginHost({
  notes: () => index.notes, current: () => cur?.path ?? null, before: () => hooks.flush(), after: () => reloadAll(), open: p => { if (info(p)) run(openNote)(p); },
  insert: md => { if (!cur) throw new Error('No note is open'); addText(md); }, place: items => { if (!cur) throw new Error('No note is open'); if (mode === 'page') setMode('both'); board.place(items); },
  changed: () => { drawPage(); board.rerender(); },
});
const talk = new AssistantPanel({
  note: () => (cur && screen === 'note' ? cur.path : ''), before: () => hooks.flush(), after: () => reloadAll(), fail,
  render: md => renderMarkdown(md, { closed: true, drawing: (lang, code) => (lang === 'mindmap' ? mapView(code, {}) : machineView(code)), exists: t => !!resolve(t), open: t => { if (resolve(t)) openTarget(t); else toast('There is no such note.'); }, tag: t => showTag(t), embed: t => thumb(t, 280, 160).catch(() => null) }),
  settings: () => openSettings('.ai-set'), toggled: on => aiBtn.setAttribute('aria-pressed', String(on)),
});
const goes: Partial<Record<ActionId, () => void>> = {
  switcher: () => switcher(), commands: () => openCommands(), map: () => openMap(), new: () => newNote(), tasks: () => openTasks(), today: () => journal(), journal: () => openJournal(), tag: () => editTags(), assistant: () => talk.toggle(),
  dictate: () => { void dictate.press(); }, record: () => { if (sound.recording) void sound.stop(); else if (cur && screen === 'note') void sound.start(); }, marked: () => openMarked(), stamp, focus: focusMode,
  flip: () => { if (cur) setMode(mode === 'canvas' ? 'page' : 'canvas'); },
  replace: () => openReplace(), table: run(insertTable), lock: () => { if (index.encrypted) run(hooks.lock)(); }, page: () => { if (mode === 'canvas') setMode('page'); setReading(!reading); },
  now: run(() => nowBar.choose()), thought: () => thought(), next: () => leaveNext(), beside: () => chooseBeside(), tabnew: run(async () => { const p = await ask({ title: 'Open in a new tab', placeholder: 'Find or create a note', choices }); if (p) await (info(p) ? openNote(p, 'tab') : make(p)); }), tabnext: () => stepTab(1), tabprev: () => stepTab(-1), tabclose: () => { if (cur) closeTab(cur.path); }, tabback: () => { const p = tabs.away[0]; if (p) run(openNote)(p, 'tab'); else toast('Nothing was put away.'); },
  other: () => { if (PANE) window.parent.focus(); else if (beside()) beside()!.focus(); },
};
/** What the pane beside does itself. The rest happens in the main one. */
const IN_PANE = new Set<ActionId>(['switcher', 'page', 'table', 'tag', 'stamp', 'other', 'next']);
const openCommands = run(async () => {
  const all: { label: string; hint?: string; run: () => void }[] = [
    ...plugins.commands(), ...ACTIONS.filter(a => goes[a.id] && a.id !== 'commands' && (a.id !== 'lock' || index.encrypted)).map(a => ({ label: a.label, hint: keys.get(a.id), run: goes[a.id]! })),
    ...templates().map(t => ({ label: `New note from “${baseName(t.path)}”`, hint: 'Template', run: run(() => fromTemplate(t.path)) })),
    { label: 'Quick note', run: run(async () => { await flush(); location.assign('/capture.html'); }) },
    { label: 'New table, board or calendar of notes', run: () => viewMenu(head, false) },
    ...(cur ? [{ label: 'Check spelling and grammar', run: () => proof() }, { label: 'New mind map', run: () => newDrawing('mindmap') }, { label: 'New state machine', run: () => newDrawing('statemachine') }, { label: 'Properties of this note', run: openProps }, { label: 'Copy a link to this paragraph', run: run(copyBlockLink) }, { label: 'Begin a new part of the page here', hint: 'A note of its own on the canvas', run: cutHere }, { label: 'Insert a table, board or calendar of notes', run: () => viewMenu(head, true) }, { label: 'Insert a template', run: run(insertTemplate) }, { label: 'Save this note as a template', run: run(saveTemplate) }, { label: 'Version history', run: run(versions) }, { label: 'Read aloud, or stop', run: readAloud }, { label: 'Replay the drawing', run: () => { if (mode === 'page') setMode('canvas'); setTimeout(() => board.replay(), 60); } }] : []),
    { label: 'Switch between the plain and the dense style', run: () => { localStorage.setItem('inkmap.look', document.documentElement.dataset.look === 'dense' ? 'plain' : 'dense'); rethemed(); layout(); } },
    ...([['Larger text', 1], ['Smaller text', -1]] as const).map(([label, n]) => ({ label, hint: `${sizeOf()} %`, run: () => { hooks.size(SIZES[Math.max(0, Math.min(SIZES.length - 1, SIZES.indexOf(sizeOf()) + n))]); toast(`Text size ${sizeOf()} %`); } })),
    { label: 'Blog: write and publish posts', run: () => openBlog() }, { label: 'Book: write in Typst and see the pages', run: () => openBook() }, { label: 'Projects: issues, board and backlog', run: () => openProjects() }, { label: 'Chat: channels and conversations', run: () => openChat() }, { label: 'Catalogs: the files on your discs and devices', run: () => openKatalog() }, { label: 'Disc writer: burn CD, DVD and Blu-ray', run: () => openBurn() },
    { label: 'Import from OneNote, Word or the web', run: importMenu },
    ...(cur ? [{ label: 'Paper copy of this note as QR codes', run: run(paperCopy) }] : []), { label: 'Paper copy of any file as QR codes', run: paperFile }, ...(cur ? [{ label: 'Disc copy of this note as QR codes', run: run(() => discCopy()) }] : []), { label: 'Disc copy of any file as QR codes', run: discFile }, { label: 'Restore from QR pages', run: () => paperRestore() },
    ...(cur?.path.startsWith(FOLDER) ? [{ label: 'Use this template for new notes in…', run: run(assignTemplate) }] : []),
    { label: 'Settings', run: () => openSettings() }, { label: 'Sync now', run: run(async () => { if ((await api.status()).sync) await syncNow(hooks); else openSettings(); }) }, { label: 'Trash', run: () => openTrash() },
  ];
  const v = await ask({ title: 'All commands', placeholder: 'Find a command', choices: q => (q ? all.map((a, i) => ({ a, i, s: fuzzy(q, a.label) })).filter(x => x.s > 0).sort((x, y) => y.s - x.s) : all.map((a, i) => ({ a, i }))).map(({ a, i }) => ({ label: a.label, hint: a.hint, value: String(i) })) });
  if (v) all[Number(v)].run();
});
const blogView = new BlogView({ render: md => render(md), rich: html => toMarkdown(html, async () => null), fail: e => fail(e) });
const openBlog = run(async () => { board.finishEditing(); await flush(); screen = 'blog'; layout(); drawSide(); await blogView.load(); });
const bookView = new BookView({ fail: e => fail(e), save: (f, name) => download(f, name) });
const openBook = run(async () => { board.finishEditing(); await flush(); screen = 'book'; layout(); drawSide(); await bookView.load(); });
const trackerView = new TrackerView({ notes: () => index.notes, projects: () => shelf.projects, save: async p => { await setShelf({ projects: p }); },
  create: async (path, md) => { await flushAll(); await api.create(path, { md, board: newBoard() }); await refresh(); }, edit: editNote, open: p => void run(async (path: string) => { await openNote(path); openProps(); })(p),
  folders: () => [...new Set(index.notes.map(n => n.path.slice(0, n.path.lastIndexOf('/'))).filter(Boolean))].sort(), fail: e => fail(e),
  me: () => localStorage.getItem('inkmap.me') ?? '', setMe: n => localStorage.setItem('inkmap.me', n.slice(0, 60)), seen: () => seenNotes(), spent: keys => api.spent(keys), githubSync: async key => { await flushAll(); const r = await api.githubSync(key); await refresh(); await beside()?.reload(); return r; }, plan: () => shelf.plan, savePlan: async b => { await setShelf({ plan: b }); }, tasks: () => api.tasks() });
const openProjects = run(async () => { board.finishEditing(); await flush(); screen = 'projects'; layout(); drawSide(); trackerView.show(); });
const chatView = new ChatView({ me: () => localStorage.getItem('inkmap.me') ?? '', setMe: n => localStorage.setItem('inkmap.me', n.slice(0, 60)), fail: e => fail(e), open: t => openTarget(t),
  people: () => [...new Set(shelf.projects.flatMap(p => p.people))], shown: () => screen === 'chat', show: () => openChat(),
  waiting: n => { chatBtn.dataset.count = n ? String(Math.min(99, n)) : ''; chatBtn.classList.toggle('has', n > 0); } });
const openChat = run(async () => { board.finishEditing(); await flush(); screen = 'chat'; layout(); drawSide(); chatView.show(); });
const katalogView = new KatalogView(e => fail(e));
const openKatalog = run(async () => { board.finishEditing(); await flush(); screen = 'katalog'; layout(); drawSide(); await katalogView.load(); });
const burnView = new BurnView(e => fail(e), { note: () => !!cur, codes: file => void run(() => discCopy(file))(), back: d => void paperRestore(d) });
const openBurn = run(async () => { board.finishEditing(); await flush(); screen = 'burn'; layout(); drawSide(); await burnView.load(); });
const openTasks = run(async () => { board.finishEditing(); await flush(); await drawTasks(); screen = 'tasks'; layout(); drawSide(); });

// ---- settings and locking ---------------------------------------------------------------
let locked: HTMLElement | null = null;
/** Writing that could not be saved before the vault locked. It is saved after unlocking. */
let unsaved: Current | null = null;
function showLock() {
  if (locked) return;
  board.finishEditing();
  // What was written together and has not reached InkMap is kept like any unsaved change.
  if (cur && live.waiting(cur.path)) cur.mdDirty = true;
  if (dirty()) unsaved = cur;
  clearTimeout(timer); clearTimeout(readTimer);
  cur = null; index = { vault: '', encrypted: true, notes: [], clashes: 0 }; hits = []; filter = {}; search.value = '';
  // Clear what was on screen, not just cover it.
  editor.load(''); board.load('', emptyBoard(), ''); pageBody.replaceChildren(); panel.replaceChildren(); tasksEl.replaceChildren(); markedEl.replaceChildren(); sound.close(); speech.stop(); visual.close(); map.show([], {}, ''); journalView.clear(); plugins.stop(); talk.forget(); drawTags(); closePdfs();
  setTitle(''); crumb.textContent = ''; document.title = 'InkMap'; document.querySelectorAll('dialog').forEach(d => d.remove());
  screen = 'note'; layout(); drawSide();
  tabs.clear(); drawTabs(); nowBar.hide(); wasBar.hidden = true; wasBar.replaceChildren();
  // One password opens both panes, and the main one asks for it.
  if (PANE) { locked = h('div', { cls: 'lock' }); document.body.append(locked); mainPane()?.lock(); return; }
  // The text beside must go too, not only be covered.
  queueMicrotask(() => beside()?.lock());
  // Once the screen is gone its own place for errors is gone too, so they are said here.
  locked = lockScreen(async () => { locked?.remove(); locked = null; try { await start(); await beside()?.restart(); } catch (e) { if (!(e instanceof ApiError)) console.error(e); fail(e); } });
  document.body.append(locked);
}
/** Re-read the open note after its file may have changed. */
async function reload() {
  await refresh();
  const n = cur;
  if (!n || dirty() || saving) return;
  // A note that is written together has its text from InkMap as it is written, not from the file, which follows a moment later.
  if (live.isLive(n.path) || live.waiting(n.path)) return;
  if (!info(n.path)) { cur = null; layout(); drawSide(); return; }
  const disk = await api.read(n.path);
  if (n.secret || disk.locked) {
    if (disk.rev.md === n.rev.md && disk.rev.ink === n.rev.ink) return;
    // Changed elsewhere, perhaps under another password.
    const s = n.secret, next: NoteData | null = s && disk.locked ? await api.openNote(n.path, s).catch(() => null) : null;
    if (cur === n && !dirty()) { if (next) show(next, s); else putAway(); }
    return;
  }
  if (cur === n && !dirty() && !saving && (disk.rev.md !== n.rev.md || disk.rev.ink !== n.rev.ink)) show(disk);
}
const SEATED = ['inkmap.last', 'inkmap.tabs', 'inkmap.now', 'inkmap.beside', 'inkmap.last.beside', 'inkmap.closed'];
const hooks: SettingsHooks = {
  activityChanged: () => loadTracking(),
  flush: () => flushAll(),
  lock: async () => { await flushAll(); await api.lock(); showLock(); },
  changed: async what => {
    if (what === 'encrypted') for (const k of Object.keys(localStorage)) if (/^inkmap\.(view:|last|closed|tabs|place:|now|beside|kept:)/.test(k)) localStorage.removeItem(k);
    if ((await api.status()).state === 'locked') { showLock(); return; }
    await reloadAll();
    if (cur) named(cur.path);
  },
  size: v => { if (v !== undefined) { setSize(v); void refonted(); } return sizeOf(); },
  width: v => { if (v !== undefined) { setWidth(v); void refonted(); } return widthOf(); },
  dates: (k, v) => { const key = 'inkmap.' + k; if (v !== undefined) { if (v) localStorage.setItem(key, v); else localStorage.removeItem(key); redated(); } return localStorage.getItem(key) ?? ''; },
  spelling: v => { if (v !== undefined) { setSpelling(v); editor.respell(); beside()?.theme(); } return spellOn(); },
  cleanUp: v => { if (v !== undefined) { if (v) localStorage.setItem('inkmap.dictate.clean', '1'); else localStorage.removeItem('inkmap.dictate.clean'); } return cleanOn(); },
  grammar: v => { if (v !== undefined) { setGrammar(v); editor.respell(); beside()?.theme(); } return grammarOn(); },
  reload: async () => { await sound.stop(); await flushAll(); return () => { sessionStorage.setItem('inkmap.set', '1'); location.reload(); }; },
  theme: v => { if (v !== undefined) { if (v === 'system') localStorage.removeItem('inkmap.theme'); else localStorage.setItem('inkmap.theme', v); rethemed(); } return localStorage.getItem('inkmap.theme') ?? 'system'; },
  font: (part, v) => { if (v !== undefined) { setFont(part, v); void refonted(); } return fontOf(part); },
  openFolder: async (path, make) => {
    const from = (await api.status()).vault;
    await sound.stop(); await flushAll();
    // Tabs and the like belong to a folder. Names from an encrypted one are not kept.
    const kept: Record<string, string> = {}, old = memory();
    for (const k of SEATED) { const v = old.getItem(k); if (v !== null) kept[k] = v; }
    await api.openFolder(path, make);
    if (!index.encrypted) localStorage.setItem('inkmap.kept:' + from, JSON.stringify(kept));
    cur = null; clearTimeout(timer); clearTimeout(refreshTimer);
    for (const m of [localStorage, sessionStorage]) for (const k of Object.keys(m)) if (SEATED.includes(k) || /^inkmap\.(view|place):/.test(k)) m.removeItem(k);
    sessionStorage.setItem('inkmap.moved', '1'); history.replaceState(null, '', '/'); location.reload();
  },
  visual: v => { if (v !== undefined) setVisual(v); return { there: hasVisual, on: wantVisual }; },
  visualChanged: () => { if (visualOn()) { visual.settle(); visual.close(); drawPage(); } },
  qr: { note: () => !!cur, copyNote: as => void (as === 'paper' ? paperCopy() : discCopy()), copyFile: (name, data, as) => void (as === 'paper' ? import('./paperui.ts').then(ui => ui.paperDialog(name, data, download)) : discCopy(new File([data], name))) },
  want: (k, v) => { if (v !== undefined) setWant(k as Want, v); return want(k as Want); },
  tabs: v => { if (v !== undefined) { tabs.limit = v; localStorage.setItem('inkmap.tabmax', String(v)); tabs.trim(); keepTabs(); drawTabs(); } return tabs.limit; },
  look: v => { if (v) { localStorage.setItem('inkmap.look', v); rethemed(); layout(); } return document.documentElement.dataset.look!; },
  remind: { get on() { return reminders.on; }, get blocked() { return reminders.blocked; }, set: v => reminders.set(v) },
  shelf: () => shelf, setShelf: async o => { await setShelf(o); },
  replugged: () => plugins.start(), retrained: () => talk.restart(),
  keys, rekeyed: () => { board.relabel(); readBtn.title = 'Edit or read' + keys.hint('page'); },
  reading: { on: readingOn, set: v => { localStorage.setItem('inkmap.read', v ? '1' : '0'); void api.status().then(s => { hasModel = s.model; readSoon(0); }); }, all: readAll },
};
/** Dates look different now: draw again what shows some. */
function redated() { drawPage(); drawWas(); if (screen === 'journal') journalView.show(...journalArgs()); if (screen === 'tasks') void openTasks(); beside()?.theme(); }
const openSettings = run(async (at?: string) => { await settings(hooks, at); });
const editing = { before: () => hooks.flush(), after: () => reloadAll() };
const openReplace = (o: Partial<Replace> = {}) => run(() => replaceDialog(o, editing))();
const openClashes = run(() => clashDialog({ ...editing, view: n => h('div', {}, n.board.items.length ? thumbnail(n.board, n.md, 420, 240) : '', n.md && render(n.md)) }));

// The server locks an unused vault. Tell it about use that needs no request, such as reading.
let lastUse = Date.now(), lastPing = 0;
presence.away = () => !sound.recording && Date.now() - lastUse > 60_000;
const used = () => {
  const now = lastUse = Date.now();
  if (!index.encrypted || locked || now - lastPing < 30_000) return;
  lastPing = now; void api.ping().then(async () => { if ((await api.status()).state === 'locked') showLock(); }).catch(() => {});
};
for (const k of ['pointerdown', 'pointermove', 'keydown', 'wheel']) addEventListener(k, used, { capture: true, passive: true });
setInterval(() => void (async () => {
  if (sound.recording) used();
  // A note with its own password closes when nobody has used it for five minutes.
  if (cur?.secret && !sound.open && Date.now() - lastUse > 300_000) { board.finishEditing(); await flush(); putAway(); }
  const idle = Date.now() - lastUse;
  if (!index.encrypted || locked || idle < 20_000) return;
  const s = await api.status();
  if (s.state === 'locked') showLock();
  else if (s.autoLock && idle > s.autoLock * 60_000 - 30_000) { board.finishEditing(); await flush(); }
})().catch(() => {}), 10_000);

// ---- sidebar -----------------------------------------------------------------------
const tagCounts = () => { const m = new Map<string, number>(); for (const n of index.notes) for (const t of n.tags) m.set(t, (m.get(t) ?? 0) + 1); return [...m].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])); };
const closed = new Set<string>((() => { try { const v = JSON.parse(localStorage.getItem('inkmap.closed') ?? '[]'); return Array.isArray(v) ? v.filter(x => typeof x === 'string') : []; } catch { return []; } })());
let searchRun = 0, searchTimer = 0;
const search = h('input', { type: 'search', placeholder: 'Search notes', 'aria-label': 'Search notes', oninput: () => {
  clearTimeout(searchTimer); const id = ++searchRun;
  searchTimer = window.setTimeout(run(async () => { const q = search.value.trim(), r = q ? await api.search(q) : []; if (id === searchRun) { filter = q ? { q } : {}; hits = r; drawSide(); } }), 150);
} });
const tree = h('nav', { cls: 'tree', 'aria-label': 'Notes' }), tags = h('div', { cls: 'tags' });
const mapBtn = h('button', { type: 'button', cls: 'nav extra', onclick: () => (screen === 'map' && cur ? (screen = 'note', layout(), drawPage(), drawSide()) : openMap()) }, icon('map'), 'Map');
const tasksBtn = h('button', { type: 'button', cls: 'nav', onclick: () => openTasks() }, icon('tasks'), 'Tasks');
// With a note open the calendar is in the right sidebar, beside the note; otherwise it is the whole month.
const calBtn = iconBtn('calendar', 'Journal calendar', () => { if (screen !== 'note' || !cur || PANE) return openJournal(); if (!panelOpen) { panelOpen = true; localStorage.setItem('inkmap.panel', '1'); } unfold('panel'); layout(); drawPanel(); miniCal.el.scrollIntoView({ block: 'nearest' }); });
const aiBtn = h('button', { type: 'button', cls: 'nav extra not-app', title: 'Ask about your notes' + keys.hint('assistant'), onclick: () => talk.toggle() }, icon('ai'), 'Assistant');
const nowBtn = h('button', { type: 'button', cls: 'nav', title: 'Choose one thing to do now' + keys.hint('now'), onclick: () => goes.now!() }, icon('target'), 'Now');
const moreBtn = h('button', { type: 'button', cls: 'nav less', onclick: () => setWant('calm', !want('calm')) }, icon('more'), 'More');
const blogBtn = h('button', { type: 'button', cls: 'nav not-app', title: 'Write and publish the posts of your blog', onclick: () => openBlog() }, icon('blog'), 'Blog');
const bookBtn = h('button', { type: 'button', cls: 'nav not-app', title: 'Write a book in Typst and see its pages', onclick: () => openBook() }, icon('book'), 'Book');
const chatBtn = h('button', { type: 'button', cls: 'nav extra not-app chat-nav', title: 'Chat: channels and conversations with whoever uses this notes folder', onclick: () => openChat() }, icon('speak'), 'Chat');
const projectsBtn = h('button', { type: 'button', cls: 'nav extra', title: 'Projects: issues on a board, a backlog with sprints, and a list', onclick: () => openProjects() }, icon('project'), 'Projects');
const katalogBtn = h('button', { type: 'button', cls: 'nav extra not-app', title: 'Lists of the files on your discs and devices, to search while they are away', onclick: () => openKatalog() }, icon('catalog'), 'Catalogs');
const burnBtn = h('button', { type: 'button', cls: 'nav extra not-app', title: 'Burn images, files and audio to CD, DVD and Blu-ray; copy discs into images', onclick: () => openBurn() }, icon('disc'), 'Disc writer');
const markedBtn = h('button', { type: 'button', cls: 'nav extra', onclick: () => openMarked() }, icon('star'), 'Marked');
const clashBtn = h('button', { type: 'button', cls: 'nav clash', onclick: () => openClashes() });
const flipTheme = () => { localStorage.setItem('inkmap.theme', document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'); rethemed(); };
const syncSoon = run(async () => { if ((await api.status()).sync) await syncNow(hooks); else openSettings(); });
/** What belongs to all notes together, under the name on top of the sidebar. */
const spaceMenu = (at: HTMLElement) => menu(at, [...(__APP__ ? [{ label: 'Save all notes as a zip…', icon: 'keep', run: run(async () => { await flush(); await saveUrl('/export.zip', `inkmap-notes-${new Date().toISOString().slice(0, 10)}.zip`); }) }, { label: 'Bring in notes or files…', icon: 'import', run: importMenu }] : []), { label: 'Settings', icon: 'gear', run: () => openSettings() }, { label: 'All commands' + keys.hint('commands'), icon: 'command', run: () => openCommands() }, ...(__APP__ ? [] : [{ label: 'Sync now', icon: 'sync', run: syncSoon }]),
  { label: document.documentElement.dataset.theme === 'dark' ? 'Light colours' : 'Dark colours', icon: 'theme', run: flipTheme }]);
const tagsHead = h('p', { cls: 'tree-head extra' }, 'Tags');
const side = h('aside', { cls: 'side', 'aria-label': 'Sidebar' },
  h('div', { cls: 'brand' }, h('button', { type: 'button', cls: 'space', title: 'InkMap: settings, commands, sync, light or dark', onclick: (e: MouseEvent) => spaceMenu(e.currentTarget as HTMLElement) }, h('img', { src: '/icon.svg', alt: '', width: '24', height: '24' }), h('b', {}, 'InkMap'), icon('pick')), iconBtn('menu', 'Hide the sidebar', () => showSide(false))),
  h('div', { cls: 'search-row' }, h('div', { cls: 'search' }, icon('search'), search, iconBtn('filter', 'Filters, saved searches, find and replace', e => filterMenu(e.currentTarget as HTMLElement))), iconBtn('plus', 'New note', () => newNote(), { cls: 'ib new' })),
  h('div', { cls: 'navs' }, nowBtn, h('div', { cls: 'nav-row' }, h('button', { type: 'button', cls: 'nav', onclick: () => journal() }, icon('journal'), 'Journal'), calBtn), tasksBtn, blogBtn, bookBtn, projectsBtn, chatBtn, katalogBtn, burnBtn, markedBtn, mapBtn, aiBtn,
    h('button', { type: 'button', cls: 'nav', title: 'Settings: handwriting, encryption, sync, assistant, plugins, shortcuts', onclick: () => openSettings() }, icon('gear'), 'Settings'), moreBtn),
  h('div', { cls: 'scroll' }, clashBtn, tree, tagsHead, tags, h('p', { cls: 'tree-head' }, 'Others'),
    h('button', { type: 'button', cls: 'nav', title: 'New from a template, or make one', onclick: (e: MouseEvent) => newMenu(e.currentTarget as HTMLElement) }, icon('template'), 'Templates'),
    h('button', { type: 'button', cls: 'nav extra', title: 'Bring in files from other programs, or notes from QR pages', onclick: (e: MouseEvent) => menu(e.currentTarget as HTMLElement, [{ label: 'Word, OpenDocument, HTML, Markdown, text or PDF files, or a zip of notes…', icon: 'import', run: importMenu }, { label: 'Restore from QR pages…', icon: 'scan', run: () => paperRestore() }, { label: 'Any file as QR codes for paper…', icon: 'qr', run: paperFile }, { label: 'Any file as QR codes for a disc…', icon: 'disc', run: discFile }]) }, icon('import'), 'Import'),
    h('button', { type: 'button', cls: 'nav', onclick: () => openTrash() }, icon('trash'), 'Trash')));
function showSide(v: boolean) { if (PANE) return; if (v) unfold('side'); document.body.classList.toggle('side-off', !v); localStorage.setItem('inkmap.side', v ? '1' : '0'); }

function row(path: string, depth = 0, snippet = '') {
  const lead = icon(journalDate(path) ? 'journal' : 'doc'); lead.classList.add('lead');
  const b = h('button', { type: 'button', cls: 'note', 'aria-current': cur?.path === path && screen === 'note' ? 'page' : undefined, draggable: 'true', title: path, onclick: () => run(openNote)(path),
    ondragstart: (e: DragEvent) => { e.dataTransfer?.setData('application/x-inkmap', path); e.dataTransfer?.setData('text/plain', `[[${baseName(path)}]]`); } },
    lead, h('span', {}, baseName(path)), snippet && h('small', {}, snippet));
  b.style.paddingLeft = `${10 + depth * 14}px`;
  const n = info(path);
  if (n?.locked) b.append(icon('lock')); if (n?.sound && !snippet) b.append(icon('mic'));
  if (n?.tasks && !snippet) b.append(h('em', { title: 'Tasks done' }, `${n.done}/${n.tasks}`));
  return b;
}
/** Search for this now. */
const searchFor = (q: string) => { search.value = q; search.dispatchEvent(new Event('input')); };
const saveSearch = run(async () => { const q = search.value.trim(), name = q && await ask({ title: 'Save this search', value: q, ok: 'Save' }); if (name) { await setShelf({ searches: [...shelf.searches.filter(s => s.name !== name), { name, q }] }); drawSide(); } });
function filterMenu(at: HTMLElement) {
  menu(at, [{ label: 'Find and replace in all notes…', icon: 'replace', run: () => openReplace({ find: search.value.trim() }) }, ...(search.value.trim() ? [{ label: 'Save this search', icon: 'star', run: saveSearch }] : []), ...FILTERS.map(([f, about]) => ({ label: `${f} — ${about}`, run: () => { const s = search.value.trim(), v = (s ? s + ' ' : '') + f; search.focus(); searchFor(v); const i = v.lastIndexOf('words') > 0 && f.startsWith('"') ? v.length - f.length + 1 : f.startsWith('[') ? v.length - f.length + 1 : v.length; search.setSelectionRange(i, f.startsWith('"') || f.startsWith('[') ? v.length - 1 : v.length); } }))]);
}
function rowMenu(at: HTMLElement, p: string) {
  const note = !!info(p), folder = index.notes.some(n => n.path.startsWith(p + '/')), dir = folderOf(p);
  menu(at, [
    ...(note ? [{ label: shelf.pins.includes(p) ? 'Remove from favourites' : 'Add to favourites', icon: 'pin', run: run(() => togglePin(p)) }, { label: 'New subpage', icon: 'plus', run: () => newNote(p) }] : [{ label: 'New note here', icon: 'plus', run: () => newNote(p) }]),
    { label: 'Colour…', icon: 'fill', run: () => menu(at, [...['blue', 'green', 'orange', 'red', 'violet', 'pink', 'yellow'].map(c => ({ label: c[0].toUpperCase() + c.slice(1), on: shelf.colors[p] === c, run: run(() => setShelf({ colors: { ...shelf.colors, [p]: c } })) })), { label: 'No colour', run: run(() => { const { [p]: _, ...colors } = shelf.colors; return setShelf({ colors }); }) }]) },
    { label: shelf.sort === 'new' ? 'Sort everything by name' : 'Sort everything by last change', icon: 'list', run: run(() => setShelf({ sort: shelf.sort === 'new' ? 'name' : 'new' })) },
    ...(shelf.order[dir] ? [{ label: 'Forget the order set by hand here', icon: 'undo', run: run(() => { const { [dir]: _, ...order } = shelf.order; return setShelf({ order }); }) }] : []),
    ...(folder ? [{ label: 'Export as a zip file', icon: 'keep', run: run(async () => { await hooks.flush(); h('a', { href: '/export.zip?notebook=' + encodeURIComponent(p), download: baseName(p) + '.zip' }).click(); }) }] : []),
  ]);
}
/** Drag a note between others to order them, or onto a notebook or note to put it inside. */
function dropOn(el: HTMLElement, p: string, dir: string, sorted: (dir: string) => string[]) {
  const place = (e: DragEvent) => { const r = el.getBoundingClientRect(), y = (e.clientY - r.top) / r.height; return y < 0.28 ? 'above' : y > 0.72 ? 'below' : 'in'; }, clear = () => el.classList.remove('above', 'below', 'in');
  el.addEventListener('dragover', e => { if (!e.dataTransfer?.types.includes('application/x-inkmap')) return; e.preventDefault(); clear(); el.classList.add(place(e)); });
  el.addEventListener('dragleave', clear);
  el.addEventListener('drop', run(async (e: DragEvent) => {
    const from = e.dataTransfer?.getData('application/x-inkmap'), where = place(e); clear();
    if (!from) return;
    e.preventDefault(); e.stopPropagation();
    if (from === p || p.startsWith(from + '/')) return;
    const to = where === 'in' ? p : dir, next = (to ? to + '/' : '') + baseName(from);
    if (next !== from) { await hooks.flush(); if (cur?.path === from) await rename(next); else { await api.rename(from, next); await followed(from, next); if (cur) await reload(); else await refresh(); } }
    if (where !== 'in') { const list = sorted(dir).filter(x => x !== next); if (!list.includes(p)) return; list.splice(list.indexOf(p) + (where === 'below' ? 1 : 0), 0, next); await setShelf({ order: { ...shelf.order, [dir]: list } }); }
  }));
}
function drawSide() {
  calBtn.setAttribute('aria-pressed', String(screen === 'journal')); mapBtn.setAttribute('aria-pressed', String(screen === 'map')); tasksBtn.setAttribute('aria-pressed', String(screen === 'tasks')); blogBtn.setAttribute('aria-pressed', String(screen === 'blog')); bookBtn.setAttribute('aria-pressed', String(screen === 'book')); projectsBtn.setAttribute('aria-pressed', String(screen === 'projects')); chatBtn.setAttribute('aria-pressed', String(screen === 'chat')); katalogBtn.setAttribute('aria-pressed', String(screen === 'katalog')); burnBtn.setAttribute('aria-pressed', String(screen === 'burn')); markedBtn.setAttribute('aria-pressed', String(screen === 'marked'));
  const list = tree.parentElement, top = list?.scrollTop ?? 0;
  clashBtn.hidden = !index.clashes; clashBtn.replaceChildren(icon('warn'), `${index.clashes} conflicting ${index.clashes === 1 ? 'copy' : 'copies'}`);
  if (filter.q) tree.replaceChildren(...(hits.length ? hits.map(x => row(x.path, 0, x.snippet || folderOf(x.path))) : [h('p', { cls: 'muted' }, hasModel ? 'No notes match.' : 'No notes match. To search handwriting, set it up in Settings.')]));
  else if (filter.tag) tree.replaceChildren(h('button', { type: 'button', cls: 'nav', onclick: () => { filter = {}; drawSide(); } }, `#${filter.tag}  ×`), h('button', { type: 'button', cls: 'nav', onclick: () => openReplace({ kind: 'tag', find: filter.tag, to: filter.tag }) }, icon('replace'), 'Rename this tag…'), ...index.notes.filter(n => n.tags.some(t => underTag(t, filter.tag!))).map(n => row(n.path)));
  else {
    const out: HTMLElement[] = [];
    const pins = shelf.pins.filter(info);
    if (pins.length) out.push(h('p', { cls: 'tree-head' }, 'Favourites'), ...pins.map(p => row(p)), h('p', { cls: 'tree-head' }, 'Notes'));
    if (shelf.searches.length) out.splice(0, 0, h('p', { cls: 'tree-head' }, 'Saved searches'), ...shelf.searches.map(s => h('div', { cls: 'folder saved' }, h('button', { type: 'button', cls: 'note', title: s.q, onclick: () => searchFor(s.q) }, h('span', {}, s.name)), iconBtn('close', `Remove the saved search ${s.name}`, run(async () => { await setShelf({ searches: shelf.searches.filter(x => x !== s) }); drawSide(); })))), ...(pins.length ? [] : [h('p', { cls: 'tree-head' }, 'Notes')]));
    const byPath = new Map(index.notes.map(n => [n.path, n])), kids = new Map<string, Set<string>>();
    // Notebooks and notes with the same name become one entry: a note with subpages.
    for (const n of index.notes) { const parts = n.path.split('/'); for (let i = 0; i < parts.length; i++) { const dir = parts.slice(0, i).join('/'); if (!kids.has(dir)) kids.set(dir, new Set()); kids.get(dir)!.add(parts.slice(0, i + 1).join('/')); } }
    const newest = (p: string): number => Math.max(byPath.get(p)?.mtime ?? 0, ...[...(kids.get(p) ?? [])].map(newest));
    const names = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
    const sorted = (dir: string) => {
      const order = shelf.order[dir] ?? [], at = (p: string) => { const i = order.indexOf(p); return i < 0 ? Infinity : i; };
      return [...(kids.get(dir) ?? [])].sort((a, b) => (at(a) - at(b) || 0) || Number(kids.has(b) && !byPath.has(b)) - Number(kids.has(a) && !byPath.has(a)) || (shelf.sort === 'new' ? newest(b) - newest(a) : 0) || names.compare(baseName(a), baseName(b)));
    };
    const walk = (dir: string, depth: number) => {
      for (const p of sorted(dir)) {
        const sub = kids.has(p), note = byPath.has(p), shut = closed.has(p), name = baseName(p);
        const flip = () => { if (shut) closed.delete(p); else closed.add(p); memory().setItem('inkmap.closed', JSON.stringify([...closed])); drawSide(); };
        let el: HTMLElement;
        if (sub) {
          el = h('div', { cls: note ? 'folder both' : 'folder' }, note ? h('button', { type: 'button', cls: 'twist', 'aria-expanded': String(!shut), 'aria-label': `Subpages of ${name}`, onclick: flip }) : h('button', { type: 'button', 'aria-expanded': String(!shut), onclick: flip }, name),
            note && row(p), iconBtn('plus', note ? `New subpage of ${name}` : `New note in ${name}`, () => newNote(p)), iconBtn('more', `More for ${name}`, e => rowMenu(e.currentTarget as HTMLElement, p)));
          el.style.paddingLeft = `${depth * 14}px`;
        } else el = row(p, depth);
        const c = shelf.colors[p]; if (c) { el.style.setProperty('--own', `var(--c-${c})`); el.classList.add('own'); }
        el.addEventListener('contextmenu', e => { e.preventDefault(); rowMenu(el, p); });
        dropOn(el, p, dir, sorted); out.push(el);
        if (sub && !shut) walk(p, depth + 1);
      }
    };
    walk('', 0); tree.replaceChildren(...out);
  }
  if (list) list.scrollTop = top;
  // Top-level tags, or the tags directly below the chosen one.
  const under = filter.tag ? filter.tag + '/' : '', level = new Map<string, number>();
  for (const n of index.notes) for (const t of new Set(n.tags.filter(t => t.startsWith(under)).map(t => under + t.slice(under.length).split('/')[0]))) level.set(t, (level.get(t) ?? 0) + 1);
  const chip = (t: string, label: string, n: number | null) => h('button', { type: 'button', 'aria-pressed': String(filter.tag === t), onclick: () => { filter = { tag: t }; search.value = ''; drawSide(); } }, label, n !== null && h('small', {}, ` ${n}`));
  tagsHead.hidden = !level.size && !filter.tag;
  tags.replaceChildren(...(filter.tag?.includes('/') ? [chip(folderOf(filter.tag), `‹ #${folderOf(filter.tag)}`, null)] : []), ...[...level].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 60).map(([t, n]) => chip(t, `#${t}`, n)));
}
function drawPanel() {
  if (!cur || !panelOpen) return;
  const me = cur.path, back = index.notes.filter(n => n.path !== me && n.links.some(l => resolveNote(l, index.notes, n.path) === me)), out = info(me)?.links ?? [];
  const link = (label: string, sub: string, missing: boolean, go: () => void) => h('button', { type: 'button', cls: missing ? 'missing' : '', onclick: go }, h('span', {}, label), sub && h('small', {}, sub));
  const heads = headings(cur.md);
  miniCal.show(...journalArgs(), miniCal.el.isConnected ? undefined : journalDate(cur.path) ?? new Date());
  void loadIdeas();
  // Typing in the field of ideas is kept when the sidebar is drawn anew.
  const typed = panel.querySelector<HTMLInputElement>('.idea-new'), had = typed?.value ?? '', focused = document.activeElement === typed;
  panel.replaceChildren(miniCal.el, ...ideasPart(), ...(heads.length ? [h('h2', {}, 'On this page'), ...heads.map(x => { const b = link(x.text, '', false, () => goLine(x.line, x.text)); b.style.paddingLeft = `${10 + (x.level - 1) * 12}px`; return b; })] : []),
    h('h2', {}, 'Linked from'), ...(back.length ? back.map(n => link(baseName(n.path), n.excerpt.replace(/[#*[\]`]/g, '').slice(0, 90), false, () => run(openNote)(n.path))) : [h('p', { cls: 'muted' }, 'No notes link here yet.')]),
    h('h2', {}, 'Links to'), ...(out.length ? out.map(l => link(baseName(l), resolve(l) ? '' : 'Not created yet', !resolve(l), () => openTarget(l))) : [h('p', { cls: 'muted' }, 'Type [[ on the page, or select ink and choose Link.')]),
    ...commentsOf(cur.board.comments ?? []));
  const again = panel.querySelector<HTMLInputElement>('.idea-new'); if (again && had) again.value = had; if (again && focused) again.focus();
}
// ---- quick ideas ---------------------------------------------------------------------------------------------------
let ideasMd = '', ideasSeen = '';
/** Read the note of ideas again if it has changed since it was read, and draw the sidebar anew if so. */
async function loadIdeas() {
  const stamp = cur?.path === IDEAS ? 'open:' + cur.md : JSON.stringify(info(IDEAS) ?? null);
  if (stamp === ideasSeen) return; ideasSeen = stamp;
  const md = cur?.path === IDEAS ? cur.md : info(IDEAS) ? await api.read(IDEAS).then(n => (n.locked ? '' : n.md), () => '') : '';
  if (md !== ideasMd) { ideasMd = md; drawPanel(); }
}
async function changeIdeas(f: (md: string) => string) {
  if (readOnly) { toast('This device may only read.'); return; }
  if (info(IDEAS) || cur?.path === IDEAS) await editNote(IDEAS, f);
  else { const md = f(''); if (!md) return; await flushAll(); await api.create(IDEAS, { md, board: newBoard() }); await refresh(); }
  ideasSeen = ''; await loadIdeas(); drawPanel();
}
/** Make an idea an issue in the first column of a project's board, and take it off the list. */
async function ideaToBoard(i: Idea, at: HTMLElement) {
  const make = run(async (key: string) => {
    const p = shelf.projects.find(x => x.key === key); if (!p) return;
    const n = nextNumber(p, issuesOf(p, index.notes)), made = newIssue(p, n, { title: i.text });
    // The number is taken first, as the board does it: a failure in between leaves a gap and never a key used twice.
    await setShelf({ projects: shelf.projects.map(x => (x.key === p.key ? { ...x, next: n + 1 } : x)) });
    await flushAll(); await api.create(made.path, { md: made.md, board: newBoard() }); await refresh();
    await changeIdeas(md => dropIdea(md, i));
    toast(`${made.key} is on the board of ${p.name}, under ${p.statuses[0]}`, { label: 'Open', run: () => void run(openNote)(made.path) });
  });
  if (!shelf.projects.length) { toast('There is no project with a board yet.', { label: 'Projects', run: () => openProjects() }); return; }
  if (shelf.projects.length === 1) make(shelf.projects[0].key);
  else menu(at, shelf.projects.map(p => ({ label: `${p.name} (${p.key})`, icon: 'views', run: () => make(p.key) })));
}
/** The short list in the right sidebar: a field to note an idea, and each idea with its ways on. */
function ideasPart(): Node[] {
  const list = ideasOf(ideasMd), open = list.filter(i => !i.done), done = list.filter(i => i.done);
  const field = h('input', { type: 'text', cls: 'idea-new', placeholder: 'An idea, then Enter', 'aria-label': 'A new idea', maxlength: '300',
    onkeydown: (e: KeyboardEvent) => { if (e.key !== 'Enter' || !ideaText(field.value)) return; e.preventDefault(); const v = field.value; field.value = ''; run(async () => { await changeIdeas(md => addIdea(md, v)); panel.querySelector<HTMLInputElement>('.idea-new')?.focus(); })(); } });
  const row = (i: Idea) => h('div', { cls: `idea${i.done ? ' done' : ''}` },
    h('input', { type: 'checkbox', checked: i.done, 'aria-label': i.done ? `Not done after all: ${i.text}` : `Done: ${i.text}`, onchange: () => run(() => changeIdeas(md => tickIdea(md, i, !i.done)))() }),
    h('span', { title: i.text }, i.text),
    !i.done && iconBtn('views', 'Make it a task on a project board', e => void ideaToBoard(i, e.currentTarget as HTMLElement)),
    iconBtn('close', 'Take it off the list', () => run(() => changeIdeas(md => dropIdea(md, i)))()));
  return [h('h2', {}, 'Quick ideas', (open.length || done.length) ? ` (${open.length})` : ''), h('div', { cls: 'ideas' }, field, ...open.map(row), ...done.slice(-3).map(row),
    !!list.length && h('button', { type: 'button', cls: 'ideas-all', onclick: () => void run(openNote)(IDEAS) }, done.length > 3 ? `All ${list.length} in the note “${IDEAS}”` : `Open the note “${IDEAS}”`))];
}
/** What was said about the open note, with a field to add to it. Comments are kept with the note, so they travel and are found by search. */
function commentsOf(all: Remark[]): Node[] {
  const set = (next: Remark[]) => { board.setComments(next); drawPanel(); };
  const say = h('textarea', { rows: 2, placeholder: 'Write a comment', 'aria-label': 'Write a comment', oninput: () => { add.disabled = !say.value.trim(); } });
  const add = h('button', { type: 'button', cls: 'primary', disabled: true, onclick: run(async () => {
    const text = say.value.trim(); if (!text) return;
    let who = localStorage.getItem('inkmap.me') ?? '';
    if (!who) { who = (await ask({ title: 'Your name, to sign comments with', placeholder: 'Name', ok: 'Use this name' }))?.trim().slice(0, 60) ?? ''; if (!who) return; localStorage.setItem('inkmap.me', who); }
    set([...(cur?.board.comments ?? []), { id: uid(), who, at: Date.now(), text: text.slice(0, 4000), ...takeQuote() }]);
  }) }, 'Add comment');
  const open = all.filter(c => !c.done).length, me = localStorage.getItem('inkmap.me') ?? '', watchers = cur?.board.watchers ?? [], watching = !!me && watchers.includes(me);
  const watch = h('button', { type: 'button', cls: 'watch', 'aria-pressed': String(watching), title: watchers.length ? `Watched by ${watchers.join(', ')}` : 'Nobody watches this note yet', onclick: run(async () => {
    let who = me; if (!who) { who = (await ask({ title: 'Your name', placeholder: 'Name', ok: 'Use this name' }))?.trim().slice(0, 60) ?? ''; if (!who) return; localStorage.setItem('inkmap.me', who); }
    board.setWatchers(watching ? watchers.filter(w => w !== who) : [...watchers, who]); drawPanel();
  }) }, icon('bell'), watching ? 'Watching' : 'Watch');
  // A comment may be about a passage: what is selected on the page when the field is entered is taken along.
  let quote = '';
  const about = h('p', { cls: 'remark-quote', hidden: true });
  say.addEventListener('pointerdown', () => { const sel = getSelection(), t = sel && !sel.isCollapsed && sel.anchorNode && pageBody.contains(sel.anchorNode) ? sel.toString().replace(/\s+/g, ' ').trim() : ''; if (t) { quote = t.slice(0, 300); about.hidden = false; about.replaceChildren(`On: “${quote.slice(0, 80)}${quote.length > 80 ? '…' : ''}” `, h('button', { type: 'button', title: 'Comment on the whole note instead', onclick: () => { quote = ''; about.hidden = true; } }, '×')); } });
  takeQuote = () => (quote ? { quote } : {});
  return [h('h2', {}, all.length ? `Comments (${open} open${all.length > open ? `, ${all.length - open} settled` : ''})` : 'Comments'), watch,
    ...all.map(c => h('div', { cls: `remark${c.done ? ' done' : ''}` }, h('small', {}, `${c.who} · ${new Date(c.at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}`),
      c.quote ? h('button', { type: 'button', cls: 'remark-quote', title: 'Show this passage on the page', onclick: () => showPassage(c.quote!) }, `“${c.quote.slice(0, 120)}${c.quote.length > 120 ? '…' : ''}”`) : null, h('p', {}, c.text),
      h('div', { cls: 'remark-do' }, h('button', { type: 'button', onclick: () => set(all.map(x => (x.id === c.id ? { ...x, done: x.done ? undefined : true } : x))) }, c.done ? 'Open again' : 'Settle'),
        h('button', { type: 'button', onclick: run(async () => { if (await confirmBox('Remove this comment?', c.text.slice(0, 200), 'Remove')) set(all.filter(x => x.id !== c.id)); }) }, 'Remove')))),
    h('div', { cls: 'remark-new' }, about, say, add)];
}
let takeQuote: () => { quote?: string } = () => ({});
/** Find a passage on the page as it is shown, scroll to it and light it up for a moment. */
function showPassage(quote: string) {
  const norm = (t: string) => t.replace(/\s+/g, ' ');
  const blocks = [...pageBody.querySelectorAll<HTMLElement>('p, li, h1, h2, h3, h4, h5, h6, td, th, blockquote, pre')], want = norm(quote);
  // The whole passage if one block holds it, else the block where it begins.
  const hit = blocks.findLast(b => norm(b.textContent ?? '').includes(want)) ?? blocks.find(b => { const t = norm(b.textContent ?? '').trim(); return t.length > 12 && want.startsWith(t.slice(0, Math.min(t.length, 60))); });
  if (!hit) { toast('This passage is not on the page as it is shown now. It may have been changed.'); return; }
  hit.scrollIntoView({ behavior: 'smooth', block: 'center' }); hit.classList.add('remarked'); setTimeout(() => hit.classList.remove('remarked'), 2600);
}

// ---- a look at a linked note ----
let peekTimer = 0, peekEl: HTMLElement | null = null;
const unpeek = () => { clearTimeout(peekTimer); peekEl?.remove(); peekEl = null; };
document.addEventListener('mouseover', e => {
  const a = (e.target as HTMLElement).closest?.<HTMLElement>('.md a.wiki[data-note]'), p = a?.dataset.note && resolve(a.dataset.note);
  if (peekEl?.contains(e.target as Node)) { clearTimeout(peekTimer); return; }
  if (!a || !p || p === cur?.path || info(p)?.locked) { if (peekEl) { clearTimeout(peekTimer); peekTimer = window.setTimeout(unpeek, 250); } else clearTimeout(peekTimer); return; }
  clearTimeout(peekTimer);
  peekTimer = window.setTimeout(() => void (async () => {
    const n = await api.read(p), text = pageText(n.md).trim(), pic = n.board.items.length ? await thumb(p, 320, 150).catch(() => null) : null;
    if (!a.isConnected || !a.matches(':hover')) return;
    unpeek(); const box = peekEl = h('div', { cls: 'peek' }, h('b', {}, baseName(p)), pic, text ? render(text.slice(0, 1500)) : !pic && h('p', { cls: 'muted' }, 'This note is empty.')); document.body.append(box);
    const r = a.getBoundingClientRect(), b = box.getBoundingClientRect(); box.style.left = `${Math.max(8, Math.min(r.left, innerWidth - b.width - 8))}px`; box.style.top = `${r.bottom + b.height + 8 > innerHeight ? Math.max(8, r.top - b.height - 6) : r.bottom + 6}px`;
  })().catch(() => {}), 450);
});
for (const t of ['pointerdown', 'keydown', 'wheel']) addEventListener(t, e => { if (!peekEl?.contains(e.target as Node)) unpeek(); }, { capture: true, passive: true });

// ---- tabs -------------------------------------------------------------------------
const TABS = 6;
const tabs = new Tabs(Number(localStorage.getItem('inkmap.tabmax') ?? TABS));
const tabList = h('div', { cls: 'tab-list', role: 'tablist', 'aria-label': 'Open notes' }), awayBtn = h('button', { type: 'button', cls: 'txt away', onclick: () => awayMenu() });
const tabBar = h('div', { cls: 'tabs', hidden: true }, tabList, awayBtn);
const keepTabs = () => { if (!locked) memory().setItem('inkmap.tabs', tabs.save()); };
function toTab(path: string, fresh: boolean) {
  const out = tabs.open(path, fresh); keepTabs(); drawTabs();
  if (out.length) toast(`“${baseName(out[0])}” was put away to keep ${tabs.limit} tabs.`, { label: 'Take back', run: () => run(openNote)(out[0], 'tab') });
}
const closeTab = run(async (path: string) => {
  if (path === cur?.path) { board.finishEditing(); await flush(); }
  const next = tabs.close(path); keepTabs(); drawTabs();
  if (path !== cur?.path) return;
  if (next) await openNote(next, 'here'); else { cur = null; putAway(); }
});
const stepTab = (by: number) => { const p = tabs.step(by); if (p) run(openNote)(p, 'here'); };
function tabMenu(at: HTMLElement, p: string) {
  const t = tabs.list.find(x => x.path === p);
  menu(at, [{ label: t?.pin ? 'Unpin' : 'Pin, so it stays', icon: 'pin', run: () => { tabs.pin(p); keepTabs(); drawTabs(); } },
    ...(p !== cur?.path && wideEnough() ? [{ label: 'Open beside', icon: 'views', run: () => run(openNote)(p, 'beside') }] : []),
    { label: 'Move left', icon: 'prev', run: () => { tabs.move(p, -1); keepTabs(); drawTabs(); } }, { label: 'Move right', icon: 'next', run: () => { tabs.move(p, 1); keepTabs(); drawTabs(); } },
    { label: 'Put away', icon: 'close', run: () => closeTab(p) }, ...(tabs.list.length > 1 ? [{ label: 'Put all others away', icon: 'close', run: () => { tabs.others(); keepTabs(); drawTabs(); } }] : [])]);
}
function awayMenu() {
  menu(awayBtn, [...tabs.away.slice(0, 15).map(p => ({ label: baseName(p), icon: 'note', run: () => run(openNote)(p, 'tab') })), { label: 'Clear this list', icon: 'close', run: () => { tabs.away = []; keepTabs(); drawTabs(); } }]);
}
function drawTabs() {
  // One tab says nothing the title does not say, so the row appears with the second.
  tabBar.hidden = PANE || (tabs.list.length < 2 && !tabs.away.length); awayBtn.hidden = !tabs.away.length; awayBtn.textContent = `${tabs.away.length} put away`;
  if (tabBar.hidden) return;
  const twice = (p: string) => tabs.list.some(t => t.path !== p && baseName(t.path) === baseName(p)), held = tabList.contains(document.activeElement);
  tabList.replaceChildren(...tabs.list.map(t => {
    const p = t.path, on = p === tabs.at, name = twice(p) ? p : baseName(p);
    const b = h('button', { type: 'button', role: 'tab', 'aria-selected': String(on && screen === 'note'), tabindex: on ? '0' : '-1', title: p, draggable: 'true', onclick: () => run(openNote)(p, 'here'),
      onkeydown: (e: KeyboardEvent) => {
        const all = [...tabList.querySelectorAll<HTMLElement>('[role=tab]')], i = all.indexOf(b), go = { ArrowLeft: i - 1, ArrowRight: i + 1, Home: 0, End: all.length - 1 }[e.key];
        if (go !== undefined) { e.preventDefault(); all[(go + all.length) % all.length].focus(); } else if (e.key === 'Delete') { e.preventDefault(); closeTab(p); }
      },
      ondragstart: (e: DragEvent) => { e.dataTransfer?.setData('application/x-inkmap', p); e.dataTransfer?.setData('text/plain', `[[${baseName(p)}]]`); } }, t.pin && icon('pin'), h('span', {}, name));
    const el = h('div', { cls: 'tab' + (on ? ' on' : ''), role: 'presentation' }, b, iconBtn('close', `Put “${name}” away`, () => closeTab(p), { tabindex: '-1' }));
    el.addEventListener('auxclick', e => { if (e.button === 1) { e.preventDefault(); closeTab(p); } });
    el.addEventListener('contextmenu', e => { e.preventDefault(); tabMenu(b, p); });
    return el;
  }));
  if (held) tabList.querySelector<HTMLElement>('[tabindex="0"]')?.focus();
  tabList.querySelector('.on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}
tabBar.addEventListener('dragover', e => { if (e.dataTransfer?.types.includes('application/x-inkmap')) e.preventDefault(); });
tabBar.addEventListener('drop', e => {
  const p = e.dataTransfer?.getData('application/x-inkmap'); if (!p) return;
  e.preventDefault(); e.stopPropagation();
  if (!tabs.has(p)) { run(openNote)(p, 'tab'); return; }
  const all = [...tabList.children], to = all.findIndex(x => { const r = x.getBoundingClientRect(); return e.clientX < r.right; }), aim = to < 0 ? all.length - 1 : to;
  for (let i = tabs.list.findIndex(t => t.path === p); i !== aim; i += Math.sign(aim - i)) tabs.move(p, Math.sign(aim - i));
  keepTabs(); drawTabs();
});
/** How the last click asked to open a note. It counts for that click only. */
let gesture: How = 'here';
const asked = (): How => { const g = gesture; gesture = 'here'; return g; };
for (const t of ['pointerdown', 'click', 'auxclick']) addEventListener(t, e => { gesture = howOf(e as MouseEvent); }, true);
addEventListener('keydown', () => { gesture = 'here'; }, true);
// The middle button opens a note from the sidebar in a tab, instead of starting to scroll.
addEventListener('mousedown', e => { if (e.button === 1 && (e.target as HTMLElement).closest?.('.note,.md a.wiki,.tab')) e.preventDefault(); });

// ---- a second note beside --------------------------------------------------------------
let frame: HTMLIFrameElement | null = null;
const beside = (): Beside | undefined => (frame?.contentWindow as Linked | null)?.inkmapBeside;
const wideEnough = () => innerWidth >= 800;
const split = h('div', { cls: 'split', role: 'separator', tabindex: '0', 'aria-orientation': 'vertical', 'aria-label': 'Width of the note beside', 'aria-valuemin': '20', 'aria-valuemax': '80', hidden: true });
function setSplit(v: number) { v = Math.round(Math.max(20, Math.min(80, v))); localStorage.setItem('inkmap.split', String(v)); split.setAttribute('aria-valuenow', String(v)); document.documentElement.style.setProperty('--split', String(v)); }
setSplit(Number(localStorage.getItem('inkmap.split')) || 50);
split.addEventListener('pointerdown', e => { split.setPointerCapture(e.pointerId); document.body.classList.add('sizing'); e.preventDefault(); split.focus(); });
split.addEventListener('pointermove', e => { if (!split.hasPointerCapture(e.pointerId)) return; const a = work.getBoundingClientRect().left, b = innerWidth; setSplit(100 * (e.clientX - a) / (b - a)); });
split.addEventListener('lostpointercapture', () => document.body.classList.remove('sizing'));
split.addEventListener('dblclick', () => setSplit(50));
split.addEventListener('keydown', e => {
  const now = Number(split.getAttribute('aria-valuenow')), v = { ArrowLeft: now - 5, ArrowRight: now + 5, Home: 20, End: 80, Enter: 50 }[e.key];
  if (v !== undefined) { e.preventDefault(); e.stopPropagation(); setSplit(v); }
});
/** Show a note in the pane beside, without leaving the one that is open. */
async function openBeside(path: string) {
  if (path === cur?.path) return;
  if (tabs.has(path)) { tabs.close(path, false); keepTabs(); drawTabs(); }
  const pane = beside();
  if (pane) { await pane.open(path); return; }
  memory().setItem('inkmap.last.beside', path); memory().setItem('inkmap.beside', '1');
  frame?.remove(); frame = h('iframe', { cls: 'beside', title: 'Note beside', src: '/?beside' });
  split.hidden = false; document.body.classList.add('two'); split.after(frame);
}
async function closeBeside() {
  await beside()?.flush();
  frame?.remove(); frame = null; split.hidden = true; document.body.classList.remove('two'); memory().removeItem('inkmap.beside');
  if (!locked) await reload();
}
/** Pick a note for the pane beside, or close it. */
const chooseBeside = run(async () => {
  if (frame) { await closeBeside(); return; }
  if (!wideEnough()) { toast('Two notes need a wider window.'); return; }
  const p = await ask({ title: 'Open beside', placeholder: 'Find a note', choices: q => { const last = memory().getItem('inkmap.last.beside'); return choices(q).filter(c => c.value !== cur?.path && info(c.value)).sort((a, b) => (q ? 0 : Number(b.value === last) - Number(a.value === last))); } });
  if (p) await openNote(p, 'beside');
});
async function flushAll() { board.finishEditing(); await flush(); await beside()?.flush(); }
async function reloadAll() { await reload(); await beside()?.reload(); }
/** A note was renamed: tabs and the pane beside go on showing it. */
async function followed(from: string, to: string) {
  if (PANE) return;
  tabs.renamed(from, to); keepTabs();
  const p = beside()?.path();
  if (p && p !== cur?.path && (p === from || p.startsWith(from + '/'))) { await refresh(); await beside()!.open(to + p.slice(from.length)); }
}
if (PANE) (window as Linked).inkmapBeside = {
  path: () => cur?.path ?? '', dirty: () => dirty(), open: p => openNote(p, 'here'), flush: async () => { board.finishEditing(); await flush(); }, reload: () => reload(), lock: () => showLock(), theme: () => { applyWants(); editor.respell(); void refonted(); },
  restart: async () => { locked?.remove(); locked = null; await start(); }, focus: () => { window.focus(); flash(); },
};
else (window as Linked).inkmapMain = {
  at: () => (screen === 'note' ? cur?.path ?? '' : ''), go: id => { window.focus(); goes[id]?.(); }, lock: () => showLock(), tag: t => { window.focus(); showTag(t); }, changed: p => { memory().setItem('inkmap.last.beside', p); }, close: () => closeBeside(),
  open: async (p, how) => { window.focus(); if (how === 'here' && p === cur?.path) { screen = 'note'; layout(); flash(); return true; } if (beside()?.path() === p) await closeBeside(); await openNote(p, how); return true; },
};
/** Show for a moment which pane is meant. */
function flash() { head.classList.add('flash'); setTimeout(() => head.classList.remove('flash'), 900); }
const active = (on: boolean) => document.body.classList.toggle('active', on);
applyWants(); let placeTimer = 0;
page.addEventListener('scroll', () => { clearTimeout(placeTimer); placeTimer = window.setTimeout(keepPlace, 400); }, { passive: true });
document.addEventListener('visibilitychange', () => { if (document.hidden && !locked) keepPlace(); }); addEventListener('pagehide', () => { if (!locked) keepPlace(); });
addEventListener('focus', () => active(true)); addEventListener('blur', () => active(false)); active(!PANE);

// ---- shell ------------------------------------------------------------------------
const recBtn = iconBtn('mic', 'Record sound, or play it' + keys.hint('record'), e => sound.choose(e.currentTarget as HTMLElement));
const linksBtn = iconBtn('links', 'Right sidebar: calendar, quick ideas, links and comments', () => { if (panelOpen && folded('panel')) { unfold('panel'); layout(); drawPanel(); return; } panelOpen = !panelOpen; if (panelOpen) unfold('panel'); localStorage.setItem('inkmap.panel', panelOpen ? '1' : '0'); layout(); drawPanel(); });
const blank = h('div', { cls: 'blank' }, h('p', {}, 'No note is open.'), h('button', { type: 'button', cls: 'primary', onclick: () => newNote('') }, 'New note'));
const head = h('header', { cls: 'head' }, iconBtn('menu', 'Show or hide the sidebar', () => showSide(document.body.classList.contains('side-off'))),
  seg, h('div', { cls: 'names' }, crumb, title, days), tagRow, peersEl, status, h('span', { cls: 'break' }), recBtn, readBtn, linksBtn, iconBtn('more', 'Note actions', e => noteMenu(e.currentTarget as HTMLElement)),
  PANE && iconBtn('open', 'Move into a tab', () => { if (cur) void mainPane()?.open(cur.path, 'tab').catch(fail); }), PANE && iconBtn('close', 'Close this pane', () => { void mainPane()?.close().catch(fail); }));
const mainEl = h('main', {}, page, board.el, map.el, tasksEl, markedEl, journalView.el, blogView.el, bookView.el, katalogView.el, trackerView.el, chatView.el, burnView.el, blank, panel, plugins.el, talk.el);
const work = h('div', { cls: 'work' }, tabBar, h('div', { cls: 'sheet' }, nowBar.el, head, wasBar, mainEl, sound.el));
document.body.classList.toggle('pane', PANE);
document.getElementById('app')!.append(side, work, split, sound.pill, dictate.el, speech.bar, h('button', { type: 'button', cls: 'txt unfocus', onclick: () => focusMode() }, 'Show everything'));
function layout() {
  const note = screen === 'note' && !!cur;
  page.hidden = !note || mode === 'canvas'; board.el.hidden = !note || mode === 'page';
  map.el.hidden = screen !== 'map'; tasksEl.hidden = screen !== 'tasks'; markedEl.hidden = screen !== 'marked'; recBtn.hidden = !note || PANE; recBtn.classList.toggle('has', !!cur?.board.audio?.length); if (!note) sound.close(); journalView.el.hidden = screen !== 'journal'; if (screen !== 'blog' && !blogView.el.hidden) void blogView.leave(); blogView.el.hidden = screen !== 'blog'; if (screen !== 'book' && !bookView.el.hidden) void bookView.leave(); bookView.el.hidden = screen !== 'book'; katalogView.el.hidden = screen !== 'katalog'; trackerView.el.hidden = screen !== 'projects'; chatView.el.hidden = screen !== 'chat'; if (screen !== 'burn') burnView.leave(); burnView.el.hidden = screen !== 'burn'; blank.hidden = screen !== 'note' || !!cur; panel.hidden = !note || !panelOpen;
  head.classList.toggle('bare', !note); readBtn.hidden = !note || mode === 'canvas';
  linksBtn.setAttribute('aria-pressed', String(panelOpen && !folded('panel')));
  for (const b of seg.children) b.setAttribute('aria-pressed', String((b as HTMLElement).dataset.m === mode));
  drawTabs();
}
const typing = (e: Event) => !!(e.target as HTMLElement).closest?.('input,textarea,select,[contenteditable=true],dialog');
const onBoard = () => screen === 'note' && !!cur && mode !== 'page' && !document.querySelector('dialog[open]');
/** Keys that work wherever the cursor is. */
function globalKey(e: KeyboardEvent): boolean {
  const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase(), act = keys.action(e), go = act && (PANE && !IN_PANE.has(act) ? () => mainPane()?.go(act) : goes[act]);
  // Browsers keep these for their own tabs; in the desktop window and the installed app they arrive here.
  const tab: ActionId | undefined = !mod || e.altKey ? undefined : k === 'tab' ? (e.shiftKey ? 'tabprev' : 'tabnext') : k === 'w' && !e.shiftKey ? 'tabclose' : k === 't' ? (e.shiftKey ? 'tabback' : 'tabnew') : undefined;
  if (tab) { if (!e.repeat) { if (PANE) mainPane()?.go(tab); else goes[tab]?.(); } } else if (mod && k === 's') { board.finishEditing(); run(flush)(); } else if (go) { if (!e.repeat) go(); } else if (!act && mod && k === 'p') switcher(); else return false;
  e.preventDefault(); return true;
}
addEventListener('keydown', e => {
  if (locked || document.querySelector('dialog[open]') || globalKey(e)) return;
  if (typing(e) || !onBoard()) return;
  // Space must still press a focused button.
  if (e.key === ' ' && (e.target as HTMLElement).closest('button')) return;
  // Marks the selection on the canvas; the page editor handles its own lines.
  if (e.altKey && /^[0-9]$/.test(e.key)) { if (board.markItems(e.key === '0' ? '' : marks()[Number(e.key) - 1]?.[0] ?? '')) e.preventDefault(); return; }
  if (board.keydown(e)) e.preventDefault();
});
addEventListener('keyup', e => board.keyup(e));
addEventListener('blur', () => board.keyup(new KeyboardEvent('keyup', { key: ' ' })));
addEventListener('copy', e => { if (!typing(e) && onBoard()) board.copy(e, false); });
addEventListener('cut', e => { if (!typing(e) && onBoard()) board.copy(e, true); });
addEventListener('paste', e => { if (!typing(e) && onBoard()) board.paste(e); });
addEventListener('popstate', e => { const p = e.state?.note ?? decodeURIComponent(location.hash.slice(1)); if (p && info(p)) run(openNote)(p, 'here'); });

if (!PANE) showSide(localStorage.getItem('inkmap.side') !== '0' && innerWidth >= 800);
// The width the sidebar really has, for the note that stands beside another.
sizers(() => { linksBtn.setAttribute('aria-pressed', String(panelOpen && !folded('panel'))); const w = side.getBoundingClientRect().width; document.documentElement.style.setProperty('--side-w', `${Math.round(w + (w ? 0 : 12))}px`); });
layout();
if (!PANE) void matchSpelling().catch(() => {});
async function start() {
  const st = await api.status();
  // A paired device is told who uses it, and whether it may only read: then nothing here offers to change a note.
  loadTracking(); void live.start(); void api.craft().then(c => { crafts = c; }, () => {});
  if (st.me?.person) localStorage.setItem('inkmap.me', st.me.person);
  if (st.me?.read) { readOnly = true; document.documentElement.dataset.readonly = '1'; reading = true; }
  hasVisual = await Visual.there(); hasModel = st.model; hasOffice = st.office;
  if (st.state === 'locked') { showLock(); return; }
  if (unsaved) {
    const u = unsaved;
    try {
      const r = u.secret ? await api.saveLocked(u.path, u.secret, u.rev, u.md, u.board) : await api.save(u.path, u.rev, u.mdDirty ? u.md : undefined, u.inkDirty ? u.board : undefined);
      unsaved = null;
      if (r.conflict) toast(`Your last changes were saved as “${baseName(r.conflict)}”.`);
    } catch (e) {
      // A refusal would be the same at every start. Put the writing into a note of its own, so that it is safe and the start can go on.
      if (!(e instanceof ApiError) || e.status < 400 || e.status >= 500 || e.status === 423) throw e;
      const kept = await api.create(`${u.path} (not saved)`, { md: u.md, board: u.board, unique: true });
      unsaved = null; toast(`Your last changes to “${baseName(u.path)}” could not be saved there. They are in “${baseName(kept.path)}”.`);
    }
  }
  if (PANE) {
    await refresh(); const p = memory().getItem('inkmap.last.beside');
    if (p && info(p)) await openNote(p, 'here'); else await mainPane()?.close();
    await document.fonts.ready; board.remeasure(); readSoon(); return;
  }
  if (!PANE && sessionStorage.getItem('inkmap.set')) { sessionStorage.removeItem('inkmap.set'); toast('The settings from the file are in use.'); }
  if (sessionStorage.getItem('inkmap.moved')) {
    sessionStorage.removeItem('inkmap.moved');
    if (st.state === 'plain') try { for (const [k, v] of Object.entries(JSON.parse(localStorage.getItem('inkmap.kept:' + st.vault) ?? '{}'))) if (SEATED.includes(k)) localStorage.setItem(k, String(v)); } catch { /* start afresh */ }
    localStorage.removeItem('inkmap.kept:' + st.vault);
  }
  await refresh();
  // Only now is it known whether the vault is encrypted, and so where these are kept.
  tabs.load(memory().getItem('inkmap.tabs')); tabs.prune(p => !!info(p)); drawTabs(); nowBar.load();
  awaitClip(async (name, md) => { await make('Clips/' + name, { md, unique: true }); setMode('page'); setReading(true); });
  const want = [history.state?.note, decodeURIComponent(location.hash.slice(1)), memory().getItem('inkmap.last') ?? '', 'Welcome'].find(p => p && info(p)) ?? index.notes[0]?.path;
  // A note that cannot be opened, such as one with a damaged file, must not keep everything after it from starting.
  if (want) try { await openNote(want, 'here'); } catch (e) {
    toast(`“${baseName(want)}” could not be opened${e instanceof ApiError ? `: ${e.message.replace(/\.$/, '')}` : ''}.`);
    const other = index.notes.find(n => n.path !== want)?.path;
    if (other) await openNote(other, 'here').catch(() => {});
  }
  const second = memory().getItem('inkmap.beside') && memory().getItem('inkmap.last.beside');
  if (second && !frame && second !== want && info(second) && wideEnough()) await openBeside(second).catch(fail);
  await document.fonts.ready; board.remeasure(); readSoon();
  await plugins.start().catch(e => { console.error(e); toast('The plugins could not be started.'); });
  talk.start();
  void sound.rescue().catch(() => {});
  void api.speech().then(s => dictate.remark(`InkMap opened; dictation key ${keys.get('dictate') || 'none'}; model ${s.ready ? 'ready' : 'missing'}; ${navigator.mediaDevices ? 'microphone allowed here' : 'no microphone on this page'}`), () => {});
  void worker(); await sendOutbox();
}
/** Quick notes written on this device while the computer was out of reach. */
async function sendOutbox() {
  const r = await flushOutbox().catch(() => null);
  if (r?.sent) { await refresh(); toast(r.sent === 1 ? 'A quick note from this device is now in Inbox.' : `${r.sent} quick notes from this device are now in Inbox.`); }
  if (r?.left && r.why && r.why instanceof ApiError && r.why.status > 0) toast(`A quick note could not be sent: ${r.why.message}`);
}
addEventListener('online', () => { if (!locked) void sendOutbox(); });
navigator.serviceWorker?.addEventListener('message', e => { const p = e.data?.open; if (!locked && typeof p === 'string' && info(p)) run(openNote)(p); });
/** The desktop window calls this before it closes. */
(window as unknown as { inkmapClose(): Promise<void> }).inkmapClose = async () => { if (locked) { if (unsaved) throw new Error('There is writing that was not saved before the vault locked'); return; } await sound.stop(); await hooks.flush(); };
// A failure nobody waited for would otherwise pass unseen. Only what the server said is worth words; the rest is for the console.
let lastSaid = 0;
addEventListener('unhandledrejection', e => { if (e.reason instanceof ApiError && Date.now() - lastSaid > 5000) { lastSaid = Date.now(); fail(e.reason); } });
run(start)();

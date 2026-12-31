import { ask, h, icon, iconBtn, menu, toast } from './dom.ts';
import { bounds, compact, contains, edgeCurve, edgeHeads, eraseStroke, hit, inkAlpha, isBox, lassoed, nearCurve, outline, pathData, recognize, scale, scratched, sideNear, sidePoint, SIDES, translate, union } from './ink.ts';
import { baseName } from './links.ts';
import { lex } from './markdown.ts';
import { addPart, blockStarts, cutAt, joinPart, movePart, partsOf, setPart, takePart, type Part } from './parts.ts';
import type { ActionId, Keys } from './keys.ts';
import type { Imported } from './pdf.ts';
import { contentBox, drawInk, edgesOf, INKS, inkColor, isDark, linkGroups, themeAt } from './render.ts';
import { answer } from './calc.ts';
import { align, distribute, snap, type Align } from './arrange.ts';
import { fromDrawio, fromDrawioPages, unpackDrawio } from './drawio.ts';
import { flow } from './layout.ts';
import { unpackEntry } from './drawio.ts';
import { builtIn, component, fromFile, matches, place, thumb, toFile, type Component, type Library } from './library.ts';
import { CLOSED, isClosed, SHAPE_NAMES, shapeIcon, textBox } from './shapes.ts';
import { momentOf } from './sound.ts';
import { emptyBoard, uid, type Board, type Box, type BoxItem, type Card, type Attachment, type Doc, type Edge, type Layer, type Sheet, type EdgeKind, type Item, type Nib, type Paper, type Recording, type PdfPage, type Place, type Shape, type ShapeKind, type Side, type Stroke } from './types.ts';

export type Tool = 'select' | 'pen' | 'marker' | 'eraser' | 'shape' | 'card' | 'connect' | 'pan' | 'room' | 'laser';
export interface Hooks {
  changed(b: Board): void;
  open(target: string): void;
  openPage(): void;
  /** The canvas changed the text of the page: a part was written, cut, joined, moved, added or taken out. */
  page(md: string): void;
  /** Ask for a note to link to; null if cancelled. */
  pick(title: string): Promise<string | null>;
  caption(current: string): Promise<string | null>;
  /** The user's own libraries of components, and a way to keep them and to save a file. */
  libraries(): Library[]; saveLibraries(l: Library[]): Promise<void>; saveAs(file: Blob, name: string): void;
  /** Whether a file of this name can be edited inside InkMap, and the way to do so. */
  canEdit(name: string): boolean; editFile(i: Attachment): void;
  /** A picture of the first page of a file of the note, with its height over its width; null if none can be made. */
  firstPage(name: string, src: string): Promise<{ pic: string; ratio: number } | null>;
  /** Ask for the name of a layer; null if cancelled. */
  layerName(current: string): Promise<string | null>;
  extract(items: Item[]): Promise<string | null>;
  upload(f: Blob): Promise<string>;
  attach(f: File): Promise<string>;
  /** Print an office file to PDF, or null if that was declined or failed. */
  print(f: File): Promise<File | null>;
  crop(src: string): Promise<{ src: string; w: number; h: number } | null>;
  /** Markers and their names. */
  marks(): [string, string][];
  /** The recording being played and its position, to tie new ink to it. */
  playing(): [string, number] | null;
  hear(r: Recording, ms: number): void;
  render(md: string): HTMLElement;
  thumb(target: string): Promise<HTMLCanvasElement | null>;
  importPdf(f: Blob): Promise<Imported | null>;
  pdfPage(p: PdfPage, width: number): Promise<HTMLCanvasElement>;
  /** Handwriting to text; null if it is not set up. */
  read(items: Item[]): Promise<string | null>;
  placeName(): Promise<string | null>;
  keys: Keys;
  /** Open a card's table as a grid, or a new one without `text`. Undefined if the card holds more than a table; false to edit it as text. */
  table(text?: string): Promise<string | false | null> | undefined;
}
interface Action { move(e: PointerEvent, x: number, y: number): void; up(): void; cancel(): void }
/** How a new arrow looks: the way the last one was set. */
type EdgeStyle = { kind?: EdgeKind; heads?: 'both' | 'none'; dash?: true; head?: 'block' | 'diamond' | 'dot' };
const EDGE_LOOKS: ['open' | 'block' | 'diamond' | 'dot', string][] = [['open', 'Open heads'], ['block', 'Filled heads'], ['diamond', 'Diamonds'], ['dot', 'Dots']];
const EDGE_KINDS: [EdgeKind, string][] = [['curve', 'Curved'], ['straight', 'Straight'], ['elbow', 'Right angles']];
const EDGE_HEADS: ['end' | 'both' | 'none', string][] = [['end', 'Arrow at the end'], ['both', 'Arrows at both ends'], ['none', 'No arrow heads']];
interface Prefs { /** The list of components: whether it is shown, which sets are folded, and whether a component comes in as one group. */ lib?: { open?: boolean; folded?: string[]; loose?: boolean }; edge?: EdgeStyle; /** Things snap to each other and to the grid while they are moved, unless this is false. */ snap?: boolean; tool: Tool; pen: { c: string; w: number; nib?: Nib }; marker: { c: string; w: number }; shape: { c: string; w: number; kind: ShapeKind; fill: boolean }; whole: boolean; rub: number; scratch: boolean; finger: boolean; saved: Preset[] }
interface Preset { tool: 'pen' | 'marker'; c: string; w: number; nib?: Nib }

const TOOLS: [Tool & ActionId, string][] = [['select', 'Select'], ['pen', 'Pen'], ['marker', 'Highlighter'], ['eraser', 'Eraser'], ['shape', 'Shape'], ['card', 'Text card'], ['connect', 'Connect with an arrow']];
const WIDTHS = { pen: [2.5, 4, 7, 12], marker: [12, 20, 32], shape: [1.5, 2.5, 5] };
const SHAPES: [ShapeKind, string][] = ([...CLOSED, 'line', 'arrow'] as ShapeKind[]).map(k => [k, SHAPE_NAMES[k]]);
const FILLS = ['blue', 'green', 'yellow', 'orange', 'red', 'violet'];
const NIBS: [Nib | undefined, string][] = [[undefined, 'Fountain pen'], ['ball', 'Ballpoint'], ['brush', 'Brush'], ['pencil', 'Pencil']];
const TINTS: [string | undefined, string][] = [[undefined, 'No colour'], ['yellow', 'Yellow'], ['green', 'Green'], ['blue', 'Blue'], ['pink', 'Pink'], ['orange', 'Orange'], ['violet', 'Violet']];
const PAPERS: [Paper, string][] = [['dots', 'Dots'], ['grid', 'Grid'], ['lines', 'Lines'], ['plain', 'Plain']];
const CLIP = 'inkmap-items:';
export const sizeText = (n: number) => (n < 1e6 ? `${Math.max(1, Math.round(n / 1e3))} kB` : `${(n / 1e6).toFixed(1)} MB`);
const load = <T extends { shape: object },>(k: string, d: T): T => { try { const v = JSON.parse(localStorage.getItem(k) ?? '{}'); return { ...d, ...v, shape: { ...d.shape, ...v.shape } }; } catch { return d; } };

const dense = () => document.documentElement.dataset.look === 'dense';
export class BoardView {
  el = h('div', { cls: 'board', tabindex: '0', 'aria-label': 'Canvas' });
  board: Board = emptyBoard();
  private hooks: Hooks;
  private key = '';
  /** The page as it is in the file, and its parts. */
  private md = ''; private parts: Part[] = [{ text: '', from: 0 }];
  /** What each part on the canvas shows now, to redraw only those that changed. */
  private shown = new Map<string, string>(); private endCut: (() => void) | null = null;
  /** Set while the canvas has no size yet, so the fit has to wait. */
  private needFit = false;
  /** True until the user moves around, so a resized pane fits again. */
  private fitted = false;
  private view = { x: 0, y: 0, z: 1 };
  private back = h('canvas'); private front = h('canvas'); private live = h('canvas');
  private world = h('div', { cls: 'world' }); private over = h('div', { cls: 'world over' });
  private bar = h('div', { cls: 'toolbar', role: 'toolbar', 'aria-label': 'Drawing tools' });
  private sel = new Set<string>(); private selBar = h('div', { cls: 'selbar' });
  /** How large things are drawn, with steps in and out, in a corner as on a map. */
  private zoomBar = h('div', { cls: 'zoombar', role: 'group', 'aria-label': 'Zoom' }); private zoomText = h('button', { type: 'button', cls: 'txt', title: 'Back to 100%', onclick: () => this.zoomBy(1 / this.view.z) });
  private hint = h('p', { cls: 'hint' }, 'Write anywhere. Two fingers or Space to move around.');
  private nodes = new Map<string, { item: Item; el: HTMLElement }>();
  private undos: Item[][] = []; private redos: Item[][] = [];
  private action: Action | null = null; private actionId = -1;
  private touches = new Map<number, { x: number; y: number }>();
  private lastPen = -1e9; private space = false; private frame = 0; private overlay: (() => void) | null = null;
  /** Where view positions are remembered; session-only for encrypted vaults, since keys hold note names. */
  memory: Storage = localStorage;
  private held: { key: string; back: Tool; at: number; used: boolean } | null = null;
  /** How visible an item is while a recording or the drawing is played back. */
  private fade: ((i: Item) => number) | undefined;
  private laser: { x: number; y: number; t: number; first: boolean }[] = [];
  private showing = 0;
  private pdfTimer = 0; private pdfBusy = false;
  private lastTap = { t: 0, x: 0, y: 0 }; private commitEdit: (() => void) | null = null;
  private prefs = load<Prefs>('inkmap.tools', { tool: 'pen', pen: { c: 'ink', w: 4 }, marker: { c: 'yellow', w: 20 }, shape: { c: 'ink', w: 2.5, kind: 'rect', fill: false }, whole: false, rub: 9, scratch: true, finger: false, saved: [{ tool: 'pen', c: 'ink', w: 2.5 }, { tool: 'pen', c: 'red', w: 4 }, { tool: 'marker', c: 'yellow', w: 20 }] });

  constructor(hooks: Hooks) {
    this.hooks = hooks;
    this.el.append(this.back, this.world, this.front, this.live, this.over, this.bar, this.zoomBar, this.selBar, this.hint);
    // The list of components is a panel of its own: what is typed or scrolled in it stays in it.
    this.el.append(this.pageBar); this.pageBar.addEventListener('pointerdown', e => e.stopPropagation());
    this.el.append(this.libEl); for (const ev of ['keydown', 'keyup', 'wheel', 'pointerdown', 'dblclick'] as const) this.libEl.addEventListener(ev, e => e.stopPropagation());
    new ResizeObserver(() => this.resize()).observe(this.el);
    const on = <K extends keyof HTMLElementEventMap>(k: K, f: (e: HTMLElementEventMap[K]) => void) => this.live.addEventListener(k, f, { passive: false });
    on('pointerdown', e => this.down(e)); on('pointermove', e => this.moved(e));
    on('pointerup', e => this.upped(e)); on('pointercancel', e => this.cancelled(e));
    on('contextmenu', e => { e.preventDefault(); this.context(e); });
    this.live.addEventListener('wheel', e => this.wheel(e), { passive: false });
    this.el.addEventListener('dragover', e => e.preventDefault());
    this.el.addEventListener('drop', e => {
      e.preventDefault();
      const [x, y] = this.at(e), note = e.dataTransfer?.getData('application/x-inkmap'), part = e.dataTransfer?.getData('application/x-inkmap-part');
      if (part) { const c = this.partOf(part); if (c) this.putPart(c, x, y); return; }
      if (note) this.add({ id: uid(), t: 'note', x, y, w: 240, h: 170, note });
      else void this.addFiles([...(e.dataTransfer?.files ?? [])], x, y);
    });
    this.drawBar();
  }

  // ---- content -------------------------------------------------------------
  load(key: string, board: Board, md: string) {
    this.commitEdit?.(); this.action?.cancel(); this.action = null;
    this.stopShow(); this.fade = undefined; this.laser = [];
    this.endCut?.(); this.key = key; this.md = md; this.parts = partsOf(md); this.shown.clear(); this.sel.clear(); this.undos = []; this.redos = []; this.layer = '';
    for (const n of this.nodes.values()) n.el.remove();
    this.nodes.clear();
    this.board = board;
    this.addDoc();
    this.sync();
    const saved = this.memory.getItem('inkmap.view:' + key);
    this.fitted = false;
    if (saved) try { this.view = JSON.parse(saved); } catch { this.fit(true); } else this.fit(true);
    this.drawBar(); this.redraw();
  }
  setDoc(md: string) {
    if (md === this.md) return;
    this.endCut?.(); this.md = md; this.parts = partsOf(md);
    this.addDoc(); this.sync(); this.redraw();
  }
  /** The typed page sits on the canvas as an item, so ink can go on top of it. */
  private addDoc(force = false) {
    const live = new Set(this.parts.map(p => p.id)), off = new Set(force ? [] : this.board.partsOff ?? []);
    // A part that is gone from the page leaves the canvas too.
    let items = this.items.filter(i => i.t !== 'doc' || !i.part || live.has(i.part)), hidden = this.board.docHidden;
    const docOf = (id?: string) => items.find((i): i is Doc => i.t === 'doc' && i.part === id);
    if (this.parts[0].text.trim() && !docOf() && (!hidden || force)) {
      const box = contentBox(items);
      items = [{ id: uid(), t: 'doc', x: box ? box.x - 700 : 0, y: box?.y ?? 0, w: 640, h: 100 }, ...items]; hidden = false;
    }
    this.parts.forEach((p, n) => {
      if (!p.id || docOf(p.id) || off.has(p.id)) return;
      // Under the part before it, as in the page.
      let prev: Doc | undefined; for (let k = n - 1; k >= 0 && !prev; k--) prev = docOf(this.parts[k].id);
      const box = prev ?? contentBox(items), at = prev ? items.indexOf(prev) + 1 : 0;
      const doc: Doc = { id: uid(), t: 'doc', part: p.id, x: prev ? prev.x : box ? box.x - 700 : 0, y: box ? box.y + (prev ? box.h + 24 : 0) : 0, w: prev?.w ?? 640, h: 100 };
      items = [...items.slice(0, at), doc, ...items.slice(at)];
    });
    if (items.length !== this.items.length || hidden !== this.board.docHidden) this.board = { ...this.board, docHidden: hidden, items };
  }
  private textOf(i: Doc) { return this.parts.find(p => p.id === i.part)?.text ?? ''; }
  renamed(key: string) { this.key = key; }
  private get items() { return this.board.items; }
  private set items(v: Item[]) { this.board = { ...this.board, items: v }; }
  private emit() {
    const on = new Set(this.items.flatMap(i => (i.t === 'doc' ? [i.part] : []))), off = this.parts.flatMap(p => (p.id && !on.has(p.id) ? [p.id] : []));
    this.board = { ...this.board, docHidden: !!this.parts[0].text.trim() && !on.has(undefined), partsOff: off.length ? off : undefined };
    this.hooks.changed(this.board);
  }
  private commit(next: Item[], before = this.items) {
    const ids = new Set(next.map(i => i.id));
    next = next.filter(i => i.t !== 'edge' || (ids.has(i.from) && ids.has(i.to)));
    this.undos.push(before); if (this.undos.length > 200) this.undos.shift();
    this.redos = [];
    // New things remember their moment, and the recording that was playing.
    const old = new Set(before.map(i => i.id)), rec = this.hooks.playing(), at = Date.now();
    if (this.items !== next) next = next.map(i => (old.has(i.id) || i.t === 'edge' || i.t === 'doc' ? i : { ...i, at: i.at ?? at, ...(rec && !i.rec && { rec }) }));
    // New things go into the layer that is worked in, and layers lie on each other in their order.
    const layers = this.board.layers ?? [];
    if (layers.length) {
      const inLayer = layers.find(l => l.id === this.layer);
      if (inLayer) next = next.map(i => (old.has(i.id) || i.layer || i.t === 'edge' || i.t === 'doc' ? i : { ...i, layer: inLayer.id }));
      const rank = new Map(layers.map((l, k) => [l.id, k + 1])), of = (i: Item) => (i.t === 'edge' ? Infinity : rank.get(i.layer ?? '') ?? 0);
      if (next.some((i, k) => k > 0 && of(next[k - 1]) > of(i))) next = next.map((i, k) => ({ i, k })).sort((a, b) => of(a.i) - of(b.i) || a.k - b.k).map(x => x.i);
    }
    this.items = next;
    for (const id of this.sel) if (!ids.has(id)) this.sel.delete(id);
    this.sync(); this.emit(); this.drawBar(); this.redraw();
  }
  private add(...items: Item[]) { this.commit([...this.items, ...items]); }
  // ---- the menu of the right mouse button --------------------------------------------------------
  /** A point on the screen that menus open at: the place of the last right click. */
  private ctxAt = h('i', { cls: 'ctx-at' });
  private pasteAt(text: string, x: number, y: number) {
    if (text.startsWith(CLIP)) { try { const items: Item[] = JSON.parse(text.slice(CLIP.length)), b = contentBox(items); if (b) { this.setTool('select'); this.insert(this.clone(items, x - b.x - b.w / 2, y - b.y - b.h / 2)); } } catch { /* not ours after all */ } }
    else if (text.trim()) this.insert([{ id: uid(), t: 'card', x: x - 130, y: y - 40, w: 260, h: 60, text: text.slice(0, 20000), c: 'ink' }]);
  }
  /** What can be done where the right button was pressed: with what is chosen there, or with the empty canvas. */
  private context(e: MouseEvent) {
    if (this.prefs.tool !== 'select' && this.prefs.tool !== 'shape' && this.prefs.tool !== 'card' && this.prefs.tool !== 'connect') this.setTool('select');
    const [x, y] = this.at(e), r = 10 / this.view.z, at = this.ctxAt;
    at.style.cssText = `position:fixed;left:${e.clientX}px;top:${e.clientY}px;width:1px;height:1px;pointer-events:none`; if (!at.isConnected) document.body.append(at);
    const under = this.thing(x, y), line = under ? undefined : edgesOf(this.items).find(c => nearCurve(c.pts, x, y, r));
    // The right button takes hold of what it is pressed on, unless that is part of what is chosen already.
    if (under && !under.fixed && !this.sel.has(under.id)) { this.sel = new Set([under.id]); this.whole(); } else if (line && !this.sel.has(line.e.id)) this.sel = new Set([line.e.id]); else if (!under && !line) this.sel.clear();
    this.drawBar(); this.redraw();
    const s = this.selected(), one = s.length === 1 ? s[0] : undefined, edges = s.length > 0 && s.every(i => i.t === 'edge'), shapes = s.length > 0 && s.every(i => i.t === 'shape' && !i.frame), closed = shapes && s.every(i => i.t === 'shape' && isClosed(i.kind));
    const copy = () => { void navigator.clipboard.writeText(CLIP + JSON.stringify(this.withEdges())).then(() => {}, () => toast('The clipboard is not available here. Ctrl+C copies as well.')); };
    const paste = { label: 'Paste here', icon: 'clip', run: () => { void navigator.clipboard.readText().then(t => { if (t) this.pasteAt(t, x, y); else toast('There is nothing to paste.'); }, () => toast('The clipboard cannot be read here. Ctrl+V pastes as well.')); } };
    if (!s.length) {
      const kind = this.prefs.shape.kind;
      menu(at, [{ label: 'Text card here', icon: 'card', run: () => this.addCard(x, y) },
        { label: `${SHAPE_NAMES[isClosed(kind) ? kind : 'round']} here`, icon: 'shape', run: () => { const k = isClosed(kind) ? kind : 'round', made: Shape = { id: uid(), t: 'shape', kind: k, x: x - 70, y: y - 35, w: 140, h: 70, c: this.prefs.shape.c, sw: this.prefs.shape.w }; this.add(made); this.setTool('select'); this.sel = new Set([made.id]); this.redraw(); this.editShape(made.id); } },
        { label: 'Components…', icon: 'catalog', run: () => this.setLib({ open: true }) }, paste,
        { label: 'Choose everything', run: () => { this.setTool('select'); this.sel = new Set(this.items.filter(i => i.t !== 'edge' && !i.fixed).map(i => i.id)); this.drawBar(); this.redraw(); } },
        { label: 'Fit everything', icon: 'fit', run: () => this.fit() }, { label: 'Layers…', icon: 'copy', run: () => this.layersMenu(at) }, { label: 'A new page of the canvas', icon: 'doc', run: () => this.addPage() }]);
      return;
    }
    if (edges) {
      const now = (s[0] as Edge);
      menu(at, [{ label: 'Write on the arrow', icon: 'label', run: () => void this.captionSel() }, { label: 'Line: curved, straight, right angles, dashed…', run: () => this.edgeMenus(at, 'line', now, p => this.patchEdge(p)) }, { label: 'Ends and heads…', run: () => this.edgeMenus(at, 'ends', now, p => this.patchEdge(p)) },
        { label: 'Turn round', run: () => this.commit(this.items.map(i => (this.sel.has(i.id) && i.t === 'edge' ? { ...i, from: i.to, to: i.from, sa: i.sb, sb: i.sa, via: i.via ? [...i.via].reverse() : undefined } : i))) },
        ...(s.some(i => i.t === 'edge' && i.via) ? [{ label: 'Straighten', run: () => this.commit(this.items.map(i => (this.sel.has(i.id) && i.t === 'edge' ? { ...i, via: undefined } : i))) }] : []),
        { label: 'Delete', icon: 'trash', run: () => this.remove() }]);
      return;
    }
    menu(at, [...(one?.t === 'shape' && isClosed(one.kind) && !one.frame ? [{ label: 'Write in it', icon: 'text', run: () => this.editShape(one.id) }] : []), ...(one?.t === 'card' || one?.t === 'doc' ? [{ label: 'Edit the text', icon: 'text', run: () => this.edit(one.id) }] : []),
      ...(one?.t === 'note' ? [{ label: `Open ${one.note.split('/').pop()}`, icon: 'open', run: () => this.hooks.open(one.note) }] : []),
      { label: 'Copy', icon: 'copy', run: copy }, { label: 'Cut', run: () => { copy(); this.remove(); } }, { label: 'Duplicate', run: () => this.duplicate() }, paste,
      ...(closed ? [{ label: 'Shape…', run: () => this.shapeMenus(at, 'shape') }, { label: 'Fill…', run: () => this.shapeMenus(at, 'fill') }] : []), ...(shapes ? [{ label: 'Line…', run: () => this.shapeMenus(at, 'line') }] : []),
      ...(s.filter(i => i.t !== 'edge').length > 1 && new Set(s.map(i => i.grp ?? i.id)).size > 1 ? [{ label: 'Group (Ctrl+G)', run: () => { const g = uid(), ids = new Set(s.filter(i => i.t !== 'edge').map(i => i.id)); this.commit(this.items.map(i => (ids.has(i.id) ? { ...i, grp: g } : i))); } }] : []),
      ...(s.some(i => i.grp) ? [{ label: 'Ungroup (Ctrl+Shift+G)', run: () => { const gs = new Set(s.map(i => i.grp).filter(Boolean)); this.commit(this.items.map(i => (i.grp && gs.has(i.grp) ? { ...i, grp: undefined } : i))); } }] : []),
      { label: 'Arrange: order, align, group, lay out…', run: () => this.arrangeMenu(at) }, ...(this.board.layers?.length ? [{ label: 'Layers…', icon: 'copy', run: () => this.layersMenu(at) }] : []),
      { label: s.some(i => i.link) ? 'Remove the link to a note' : 'Link to a note…', icon: 'links', run: () => (s.some(i => i.link) ? this.patch({ link: undefined, lg: undefined }) : void this.linkSel()) },
      { label: 'Keep as a component…', icon: 'catalog', run: () => void this.keepPart() }, { label: 'Delete', icon: 'trash', run: () => this.remove() }]);
  }
  // ---- pages ----------------------------------------------------------------------------------
  private pageBar = h('nav', { cls: 'pagebar', 'aria-label': 'Pages of the canvas', hidden: true });
  /** The id of the page that is shown; '' while the canvas is one page. */
  private curPage(): string { const p = this.board?.pages; return p?.length ? (p.some(x => x.id === this.board.cur) ? this.board.cur! : p[0].id) : ''; }
  /** Show another page: what lies on this one is put away with it, and the other's things are taken out. */
  private goPage(id: string) {
    const pages = this.board.pages ?? [], cur = this.curPage(), target = pages.find(p => p.id === id);
    if (!target || id === cur) return;
    this.commitEdit?.(); this.endCut?.(); this.action?.cancel(); this.action = null; this.overlay = null;
    this.board = { ...this.board, items: target.items ?? [], layers: target.layers, cur: id,
      pages: pages.map(p => (p.id === cur ? { id: p.id, name: p.name, items: this.items, ...(this.board.layers && { layers: this.board.layers }) } : p.id === id ? { id: p.id, name: p.name, items: [] } : p)) };
    // Undo belongs to a page: on another one it would take back what cannot be seen.
    this.sel.clear(); this.undos = []; this.redos = []; this.layer = '';
    this.sync(); this.emit(); this.drawBar(); this.fit();
  }
  private setPages(pages: Sheet[]) { this.board = { ...this.board, pages }; this.emit(); this.drawBar(); }
  private addPage(items: Item[] = [], name?: string) {
    this.commitEdit?.();
    const had = this.board.pages ?? [], first: Sheet = { id: uid(), name: 'Page 1', items: [] }, pages = had.length ? had : [first], made: Sheet = { id: uid(), name: (name ?? `Page ${pages.length + 1}`).slice(0, 40), items };
    const at = pages.findIndex(p => p.id === (had.length ? this.curPage() : first.id));
    this.board = { ...this.board, cur: had.length ? this.curPage() : first.id, pages: [...pages.slice(0, at + 1), made, ...pages.slice(at + 1)] };
    this.goPage(made.id);
  }
  private removePage(id: string) {
    const before = this.board, pages = before.pages ?? [], at = pages.findIndex(p => p.id === id); if (at < 0 || pages.length < 2) return;
    if (id === this.curPage()) this.goPage(pages[at === 0 ? 1 : at - 1].id);
    const rest = (this.board.pages ?? []).filter(p => p.id !== id), gone = id === before.cur || (!before.cur && at === 0) ? before.items.length : pages[at].items.length;
    // With one page left the canvas is a plain canvas again.
    this.board = rest.length > 1 ? { ...this.board, pages: rest } : { ...this.board, pages: undefined, cur: undefined };
    this.emit(); this.drawBar();
    toast(`“${pages[at].name}” is removed${gone ? `, with the ${gone} ${gone === 1 ? 'thing' : 'things'} on it` : ''}.`, { label: 'Put it back', run: () => { this.commitEdit?.(); this.board = { ...before, docHidden: this.board.docHidden, partsOff: this.board.partsOff }; this.sel.clear(); this.undos = []; this.redos = []; this.sync(); this.emit(); this.drawBar(); this.redraw(); } });
  }
  private pageMenu2(at: HTMLElement, p: Sheet) {
    const pages = this.board.pages ?? [], k = pages.findIndex(x => x.id === p.id), swap = (j: number) => { const n = [...pages]; [n[k], n[j]] = [n[j], n[k]]; this.setPages(n); };
    menu(at, [{ label: 'Rename…', run: async () => { const key = this.key, n = (await ask({ title: 'Name of the page', value: p.name, ok: 'Rename' }))?.trim(); if (n && key === this.key) this.setPages((this.board.pages ?? []).map(x => (x.id === p.id ? { ...x, name: n.slice(0, 40) } : x))); } },
      ...(k > 0 ? [{ label: 'Move to the left', run: () => swap(k - 1) }] : []), ...(k < pages.length - 1 ? [{ label: 'Move to the right', run: () => swap(k + 1) }] : []),
      { label: 'Make a copy of it', icon: 'copy', run: () => this.addPage(this.clone(this.items, 0, 0), `${p.name} copy`) },
      { label: 'Remove the page', icon: 'trash', run: () => this.removePage(p.id) }]);
  }
  private drawPages() {
    const pages = this.board?.pages ?? [], cur = this.curPage();
    this.pageBar.hidden = pages.length < 2; if (pages.length < 2) return;
    this.pageBar.replaceChildren(...pages.map(p => { const b = h('button', { type: 'button', 'aria-current': p.id === cur ? 'page' : undefined, title: p.id === cur ? `${p.name}: click for more` : `Show “${p.name}”`,
      onclick: () => (p.id === cur ? this.pageMenu2(b, p) : this.goPage(p.id)), oncontextmenu: (e: Event) => { e.preventDefault(); if (p.id !== cur) this.goPage(p.id); this.pageMenu2(b, p); } }, p.name); return b; }),
      h('button', { type: 'button', cls: 'add', title: 'A new page', 'aria-label': 'A new page', onclick: () => this.addPage() }, icon('plus')));
  }
  // ---- components ---------------------------------------------------------------------------
  private libEl = h('aside', { cls: 'lib-panel', 'aria-label': 'Components', hidden: true });
  private libFind = '';
  private allLibs(): { lib: Library; own: boolean }[] { return [...this.hooks.libraries().map(lib => ({ lib, own: true })), ...builtIn().map(lib => ({ lib, own: false }))]; }
  /** A component by the name it is dragged under: the id of its library, a line break, and its place in it. */
  private partOf(ref: string): Component | undefined { const [lib, at] = ref.split('\n'); return this.allLibs().find(l => l.lib.id === lib)?.lib.parts[Number(at)]; }
  private putPart(c: Component, x: number, y: number) { this.setTool('select'); this.insert(place(c, x, y, !this.prefs.lib?.loose)); }
  private setLib(p: NonNullable<Prefs['lib']>) { this.prefs.lib = { ...this.prefs.lib, ...p }; localStorage.setItem('inkmap.tools', JSON.stringify(this.prefs)); this.drawLib(); }
  private async saveLibs(next: Library[]) { try { await this.hooks.saveLibraries(next); } catch (e) { toast(`The library could not be saved: ${e instanceof Error ? e.message : String(e)}`); } this.drawLib(); }
  /** Keep what is chosen as a component of the user's own. */
  private async keepPart() {
    const c0 = component('x', this.withEdges()); if (!c0) { toast('Choose shapes, cards or ink to keep as a component. Pictures and pages are not kept.'); return; }
    const name = (await ask({ title: 'Name of the component', placeholder: 'For example: Approval step', ok: 'Next' }))?.trim(); if (!name) return;
    const libs = this.hooks.libraries();
    const into = (await ask({ title: 'Into which library?', value: libs[0]?.name ?? 'My components', placeholder: 'A library of yours, or a new name', ok: 'Keep', choices: q => [...libs.filter(l => l.name.toLowerCase().includes(q.toLowerCase())).map(l => ({ label: l.name, hint: `${l.parts.length} in it`, value: l.name })), ...(q && !libs.some(l => l.name.toLowerCase() === q.toLowerCase()) ? [{ label: `New library “${q}”`, value: q }] : [])] }))?.trim(); if (!into) return;
    const c = { ...c0, name: name.slice(0, 60) }, had = libs.find(l => l.name.toLowerCase() === into.toLowerCase());
    await this.saveLibs(had ? libs.map(l => (l === had ? { ...l, parts: [...l.parts, c] } : l)) : [...libs, { id: uid(), name: into.slice(0, 60), parts: [c] }]);
    this.setLib({ open: true }); toast(`“${c.name}” is in “${had?.name ?? into}”. It is put on any canvas from the list of components.`);
  }
  private drawLib() {
    const p = this.prefs.lib ?? {}; this.libEl.hidden = !p.open; if (!p.open) return;
    const own = this.hooks.libraries(), folded = new Set(p.folded ?? []), ink = getComputedStyle(this.el).getPropertyValue('--text').trim() || '#888';
    const find = h('input', { type: 'search', placeholder: 'Find a component', 'aria-label': 'Find a component', value: this.libFind, oninput: () => { this.libFind = find.value; this.drawLib(); const f = this.libEl.querySelector('input[type=search]') as HTMLInputElement | null; f?.focus(); f?.setSelectionRange(f.value.length, f.value.length); } });
    const sets = this.allLibs().map(({ lib, own: mine }) => {
      const shown = lib.parts.map((c, k) => ({ c, k })).filter(x => matches(x.c, this.libFind)), shut = folded.has(lib.id) && !this.libFind.trim();
      if (this.libFind.trim() && !shown.length) return null;
      const more = mine ? h('button', { type: 'button', cls: 'ib', title: 'Rename, save as a file or remove this library', 'aria-label': `More for ${lib.name}`, onclick: (e: MouseEvent) => menu(e.currentTarget as HTMLElement, [
        { label: 'Rename…', run: async () => { const n = (await ask({ title: 'Name of the library', value: lib.name, ok: 'Rename' }))?.trim(); if (n) void this.saveLibs(own.map(l => (l.id === lib.id ? { ...l, name: n.slice(0, 60) } : l))); } },
        { label: 'Save as a file, also for draw.io', run: () => this.hooks.saveAs(new Blob([toFile(lib, c => inkColor(c, false))], { type: 'application/xml' }), `${lib.name}.xml`) },
        { label: 'Remove the library', icon: 'trash', run: () => void this.saveLibs(own.filter(l => l.id !== lib.id)) }]) }, icon('more')) : null;
      const head = h('div', { cls: 'lib-head' }, h('button', { type: 'button', 'aria-expanded': String(!shut), onclick: () => this.setLib({ folded: shut ? [...folded].filter(x => x !== lib.id) : [...folded, lib.id] }) }, h('span', { cls: `fold${shut ? '' : ' open'}` }, icon('next')), lib.name, h('small', {}, String(lib.parts.length))), more);
      const grid = shut ? null : h('div', { cls: 'lib-grid' }, ...shown.map(({ c, k }) => {
        const img = h('img', { alt: '', draggable: 'false', src: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(thumb(c).replaceAll('currentColor', ink)) });
        const b = h('button', { type: 'button', cls: 'lib-item', title: `${c.name}: click to put it in the middle, or drag it onto the canvas`, draggable: 'true',
          ondragstart: (e: DragEvent) => { e.dataTransfer?.setData('application/x-inkmap-part', `${lib.id}\n${k}`); e.dataTransfer!.effectAllowed = 'copy'; },
          onclick: () => this.putPart(c, this.view.x + this.el.clientWidth / 2 / this.view.z, this.view.y + this.el.clientHeight / 2 / this.view.z),
          oncontextmenu: (e: Event) => { if (!mine) return; e.preventDefault(); menu(b, [
            { label: 'Rename…', run: async () => { const n = (await ask({ title: 'Name of the component', value: c.name, ok: 'Rename' }))?.trim(); if (n) void this.saveLibs(own.map(l => (l.id === lib.id ? { ...l, parts: l.parts.map(x => (x.id === c.id ? { ...x, name: n.slice(0, 60) } : x)) } : l))); } },
            { label: 'Remove from the library', icon: 'trash', run: () => void this.saveLibs(own.map(l => (l.id === lib.id ? { ...l, parts: l.parts.filter(x => x.id !== c.id) } : l))) }]); } }, img, h('span', {}, c.name));
        return b;
      }), mine && !lib.parts.length ? h('p', { cls: 'muted' }, 'Nothing in it yet. Choose something on the canvas, then “Arrange”, “Keep as a component…”.') : null);
      return h('section', {}, head, grid);
    });
    const file = h('input', { type: 'file', accept: '.xml,.drawio,application/xml,text/xml', hidden: true, onchange: async () => {
      const f = file.files?.[0]; if (!f) return;
      try { const got = await fromFile(await f.text(), unpackEntry); if (!got.parts.length) { toast('This library holds nothing InkMap can put on the canvas.'); return; } await this.saveLibs([...this.hooks.libraries(), { id: uid(), name: (got.name === 'Library' ? f.name.replace(/\.[^.]+$/, '') : got.name).slice(0, 60), parts: got.parts.slice(0, 200) }]); toast(`${got.parts.length} components came in.`); }
      catch (e) { toast(e instanceof Error ? e.message : String(e)); }
    } });
    this.libEl.replaceChildren(h('header', {}, h('b', {}, 'Components'), h('button', { type: 'button', cls: 'ib', title: 'Close the list', 'aria-label': 'Close the list of components', onclick: () => { this.setLib({ open: false }); this.drawBar(); } }, icon('close'))), find,
      h('label', { cls: 'lib-opt', title: 'A component of several pieces comes in as one group, which is chosen and moved as a whole. “Arrange”, “Ungroup” takes it apart.' }, h('input', { type: 'checkbox', checked: !p.loose, onchange: (e: Event) => this.setLib({ loose: !(e.target as HTMLInputElement).checked }) }), 'Put in as one group'),
      h('div', { cls: 'lib-sets' }, ...sets.filter((x): x is HTMLElement => !!x)),
      h('footer', {}, h('button', { type: 'button', cls: 'txt', onclick: async () => { const n = (await ask({ title: 'New library', placeholder: 'For example: Our symbols', ok: 'Create' }))?.trim(); if (n) void this.saveLibs([...this.hooks.libraries(), { id: uid(), name: n.slice(0, 60), parts: [] }]); } }, icon('plus'), 'New library…'),
        h('button', { type: 'button', cls: 'txt', title: 'A library file of draw.io or of InkMap', onclick: () => file.click() }, icon('import'), 'Open a file…'), file));
  }
  /** The layer new things go into; '' for the lowest, which has no name. */
  private layer = '';
  private setLayers(layers: Layer[], items = this.items) { this.board = { ...this.board, layers: layers.length ? layers : undefined }; this.commit(items); }
  /** Hide or lock a layer: what lies in it is not drawn, or is drawn and cannot be taken hold of. */
  private layerState(l: Layer, p: { hidden?: boolean; locked?: boolean }) {
    const next: Layer = { id: l.id, name: l.name, ...((p.hidden ?? !!l.hidden) && { hidden: true as const }), ...((p.locked ?? !!l.locked) && { locked: true as const }) };
    this.setLayers((this.board.layers ?? []).map(x => (x.id === l.id ? next : x)), this.items.map(i => (i.layer === l.id ? { ...i, off: next.hidden, fixed: next.hidden || next.locked ? true as const : undefined } : i)));
    for (const i of this.items) if (i.layer === l.id && (next.hidden || next.locked)) this.sel.delete(i.id);
    // Nothing new goes into a layer that cannot be seen or changed.
    if ((next.hidden || next.locked) && this.layer === l.id) this.layer = '';
    this.redraw();
  }
  private layersMenu(at: HTMLElement) {
    const layers = this.board.layers ?? [], count = (id?: string) => this.items.filter(i => i.t !== 'edge' && (i.layer ?? '') === (id ?? '')).length, chosen = this.selected().filter(i => i.t !== 'edge');
    const moveTo = (id: string | undefined) => this.commit(this.items.map(i => (this.sel.has(i.id) && i.t !== 'edge' ? { ...i, layer: id } : i)));
    const one = (l: Layer) => menu(at, [{ label: 'Draw in this layer', on: this.layer === l.id, run: () => { this.layer = l.id; toast(`New things go into “${l.name}”.`); } },
      ...(chosen.length ? [{ label: `Move what is chosen here (${chosen.length})`, run: () => moveTo(l.id) }] : []),
      { label: l.hidden ? 'Show' : 'Hide', run: () => this.layerState(l, { hidden: !l.hidden }) }, { label: l.locked ? 'Unlock' : 'Lock', run: () => this.layerState(l, { locked: !l.locked }) },
      { label: 'Rename…', run: async () => { const key = this.key, n = (await this.hooks.layerName(l.name))?.trim(); if (n && key === this.key) this.setLayers((this.board.layers ?? []).map(x => (x.id === l.id ? { ...x, name: n.slice(0, 40) } : x))); } },
      ...(layers.indexOf(l) < layers.length - 1 ? [{ label: 'Move up', run: () => { const k = layers.indexOf(l), n = [...layers]; [n[k], n[k + 1]] = [n[k + 1], n[k]]; this.setLayers(n); } }] : []),
      ...(layers.indexOf(l) > 0 ? [{ label: 'Move down', run: () => { const k = layers.indexOf(l), n = [...layers]; [n[k], n[k - 1]] = [n[k - 1], n[k]]; this.setLayers(n); } }] : []),
      { label: 'Remove the layer; its things go to the lowest', run: () => { if (this.layer === l.id) this.layer = ''; this.setLayers(layers.filter(x => x.id !== l.id), this.items.map(i => (i.layer === l.id ? { ...i, layer: undefined, off: undefined, fixed: l.hidden || l.locked ? undefined : i.fixed } : i))); } }]);
    menu(at, [...[...layers].reverse().map(l => ({ label: `${l.name} (${count(l.id)})${l.hidden ? ', hidden' : ''}${l.locked ? ', locked' : ''}…`, on: this.layer === l.id, run: () => one(l) })),
      { label: `Lowest layer (${count()})`, on: !layers.some(l => l.id === this.layer), run: () => { this.layer = ''; if (chosen.length) moveTo(undefined); else toast('New things go into the lowest layer.'); } },
      { label: 'New layer…', icon: 'plus', run: async () => { const key = this.key, n = (await this.hooks.layerName(''))?.trim(); if (!n || key !== this.key) return; const l: Layer = { id: uid(), name: n.slice(0, 40) }; this.layer = l.id; this.setLayers([...layers, l]); toast(`New things go into “${l.name}”.`); } }]);
  }
  undo(back = true) {
    const [from, to] = back ? [this.undos, this.redos] : [this.redos, this.undos];
    const s = from.pop();
    if (!s) return;
    to.push(this.items); this.items = s; this.sel.clear();
    this.addDoc();
    this.sync(); this.emit(); this.drawBar(); this.redraw();
  }

  /** Keep the DOM boxes in step with the items. */
  private sync() {
    const seen = new Set<string>();
    let prev: Element | null = null;
    for (const i of this.items) {
      if (!isBox(i)) continue;
      seen.add(i.id);
      let n = this.nodes.get(i.id);
      const fresh = !n || n.item.t !== i.t || (i.t === 'doc' && this.shown.get(i.id) !== this.textOf(i) + '\n' + (i.c ?? '')) || (i.t === 'card' && n.item.t === 'card' && (n.item.text !== i.text || n.item.c !== i.c)) || (i.t === 'note' && n.item.t === 'note' && n.item.note !== i.note);
      if (fresh) { const el = this.build(i); n?.el.replaceWith(el); n = { item: i, el }; }
      n = { item: i, el: n!.el };
      this.nodes.set(i.id, n);
      if (i.t === 'doc') { const at = this.parts.findIndex(p => p.id === i.part); if (this.parts.length > 1 && at >= 0) n.el.dataset.n = String(at + 1); else delete n.el.dataset.n; }
      n.el.style.cssText += `;left:${i.x}px;top:${i.y}px;width:${i.w}px;height:${i.t === 'card' || i.t === 'doc' ? 'auto' : i.h + 'px'}`;
      const want: Element | null = prev ? prev.nextElementSibling : this.world.firstElementChild;
      if (n.el !== want) this.world.insertBefore(n.el, want);
      prev = n.el;
    }
    for (const [id, n] of this.nodes) if (!seen.has(id)) { n.el.remove(); this.nodes.delete(id); this.shown.delete(id); }
    for (const { item, el } of this.nodes.values()) if ((item.t === 'card' || item.t === 'doc') && el.offsetHeight) item.h = el.offsetHeight;
    this.hint.hidden = this.items.length > 0;
  }
  private build(i: BoxItem): HTMLElement {
    if (i.t === 'card') { const el = h('div', { cls: 'card' }, this.hooks.render(i.text)); el.style.setProperty('--tint', `var(--c-${INKS[i.c] ? i.c : 'ink'})`); return el; }
    if (i.t === 'doc') { const text = this.textOf(i), el = h('div', { cls: 'card doc' }, this.hooks.render(text)); this.shown.set(i.id, text + '\n' + (i.c ?? '')); if (i.c && INKS[i.c]) el.style.setProperty('--tint', `var(--c-${i.c})`); return el; }
    if (i.t === 'image') return h('img', { cls: 'pic', src: '/vault/' + i.src, alt: i.label ?? '', draggable: 'false' });
    if (i.t === 'pdf') return h('div', { cls: 'pdf' });
    if (i.t === 'file' && i.pic) return h('div', { cls: 'file mini', title: this.hooks.canEdit(i.name) ? 'Double-click to open it in its editor' : i.name }, h('img', { src: '/vault/' + i.pic, alt: '', draggable: 'false' }), h('span', {}, icon('doc'), i.name));
    if (i.t === 'file') return h('div', { cls: 'file' }, icon('clip'), h('span', {}, i.name, h('small', {}, sizeText(i.size))));
    const pic = h('div', { cls: 'pic-slot' });
    void this.hooks.thumb(i.note).then(c => pic.replaceChildren(c ?? h('span', { cls: 'muted' }, 'Not created yet')));
    return h('div', { cls: 'portal' }, pic, h('div', { cls: 'portal-name' }, icon('note'), h('span', {}, i.note.split('/').pop()!)));
  }
  /** Card heights depend on fonts and images, which can arrive late. */
  remeasure() { if (this.board) { this.sync(); this.redraw(); } }
  retheme() { for (const n of this.nodes.values()) if (n.item.t === 'note') { n.el.remove(); this.nodes.delete(n.item.id); } if (this.board) { this.sync(); this.drawBar(); this.redraw(); } }

  // ---- view ----------------------------------------------------------------
  private at(e: { clientX: number; clientY: number }): [number, number] {
    const r = this.el.getBoundingClientRect();
    return [(e.clientX - r.left) / this.view.z + this.view.x, (e.clientY - r.top) / this.view.z + this.view.y];
  }
  private resize() {
    const dpr = devicePixelRatio || 1, { clientWidth: w, clientHeight: hh } = this.el;
    if (!w || !hh) return;
    for (const c of [this.back, this.front, this.live]) { c.width = w * dpr; c.height = hh * dpr; c.style.width = w + 'px'; c.style.height = hh + 'px'; }
    if (this.board) { this.sync(); if (this.needFit || this.fitted) this.fit(true); this.paint(); }
  }
  /** With `start`, a long document opens on its first page. */
  fit(start = false) {
    const { clientWidth: w, clientHeight: hh } = this.el, page = start && this.items.find(i => i.t === 'pdf'), b = page ? bounds(page) : contentBox(this.items);
    this.needFit = !w; this.fitted = true;
    if (!b || !w) { this.view = { x: -w / 2, y: -hh / 2, z: 1 }; this.redraw(); return; }
    // The tools stand above the drawing in the dense style and below it otherwise; the drawing keeps clear of them.
    const z = Math.max(0.1, Math.min(1.25, (w - 80) / b.w, (hh - 170) / b.h));
    this.view = { z, x: b.x + b.w / 2 - w / 2 / z, y: b.y + b.h / 2 - (hh + (dense() ? 50 : -70)) / 2 / z };
    this.redraw();
  }
  private zoomBy(f: number) { const r = this.el.getBoundingClientRect(); this.zoom(f, r.left + r.width / 2, r.top + r.height / 2); }
  private zoom(f: number, cx: number, cy: number) {
    this.fitted = false;
    const r = this.el.getBoundingClientRect(), px = cx - r.left, py = cy - r.top, v = this.view;
    const z = Math.max(0.08, Math.min(8, v.z * f));
    this.view = { z, x: v.x + px / v.z - px / z, y: v.y + py / v.z - py / z };
    this.redraw();
  }
  private wheel(e: WheelEvent) {
    e.preventDefault(); this.fitted = false;
    const k = e.deltaMode === 1 ? 16 : 1;
    // The wheel zooms, at the place under the pointer. A pinch on a touchpad arrives as Ctrl+wheel and zooms faster.
    // Shift turns the wheel into moving sideways and Alt into moving up and down; a swipe that goes sideways as well,
    // as two fingers on a touchpad make it, moves the canvas too.
    if (e.ctrlKey || e.metaKey) { this.zoom(Math.exp(-e.deltaY * k * 0.0035), e.clientX, e.clientY); return; }
    if (!e.shiftKey && !e.altKey && !e.deltaX) { this.zoom(Math.exp(-e.deltaY * k * 0.0016), e.clientX, e.clientY); return; }
    const [dx, dy] = e.shiftKey && !e.deltaX ? [e.deltaY, 0] : [e.deltaX, e.deltaY];
    this.view = { ...this.view, x: this.view.x + (dx * k) / this.view.z, y: this.view.y + (dy * k) / this.view.z };
    this.redraw();
  }
  redraw() { this.frame ||= requestAnimationFrame(() => { this.frame = 0; this.paint(); }); }
  private paint() {
    if (!this.board || !this.el.clientWidth) return;
    const dpr = devicePixelRatio || 1, { x, y, z } = this.view, w = this.el.clientWidth, hh = this.el.clientHeight;
    this.zoomText.textContent = `${Math.round(z * 100)}%`;
    const prep = (c: HTMLCanvasElement) => { const g = c.getContext('2d')!; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, c.width, c.height); g.setTransform(dpr * z, 0, 0, dpr * z, -x * z * dpr, -y * z * dpr); return g; };
    const b = prep(this.back), view = { x, y, w: w / z, h: hh / z };
    let s = this.board.paper === 'lines' ? 32 : 24;
    while (s * z < 14) s *= 2;
    b.fillStyle = b.strokeStyle = getComputedStyle(this.el).getPropertyValue('--rule');
    const px = 1 / z, x0 = Math.floor(x / s) * s, y0 = Math.floor(y / s) * s;
    if (this.board.paper === 'dots') for (let i = x0; i < x + view.w; i += s) for (let j = y0; j < y + view.h; j += s) b.fillRect(i - px, j - px, 2 * px, 2 * px);
    else if (this.board.paper !== 'plain') {
      for (let j = y0; j < y + view.h; j += s) b.fillRect(x, j, view.w, px);
      if (this.board.paper === 'grid') for (let i = x0; i < x + view.w; i += s) b.fillRect(i, y, px, view.h);
    }
    this.world.style.transform = this.over.style.transform = `translate(${-x * z}px,${-y * z}px) scale(${z})`;
    this.el.style.setProperty('--tint', this.board.tint && INKS[this.board.tint] ? `var(--c-${this.board.tint})` : 'transparent');
    drawInk(prep(this.front), this.items, view, this.items, this.fade);
    for (const n of this.nodes.values()) { n.el.style.display = n.item.off ? 'none' : ''; const o = this.fade?.(n.item) ?? 1; n.el.style.opacity = o === 1 ? '' : String(o); }
    const g = prep(this.live);
    const box = this.selBox();
    if (box) {
      g.strokeStyle = g.fillStyle = inkColor('blue'); g.lineWidth = 1.5 / z;
      g.setLineDash([5 / z, 4 / z]); g.strokeRect(box.x - 6 / z, box.y - 6 / z, box.w + 12 / z, box.h + 12 / z); g.setLineDash([]);
      g.beginPath(); g.arc(box.x + box.w + 6 / z, box.y + box.h + 6 / z, 6 / z, 0, 7); g.fill();
    }
    const dot = (px: number, py: number) => { g.beginPath(); g.arc(px, py, 5 / z, 0, 7); g.fillStyle = getComputedStyle(this.el).getPropertyValue('--paper') || '#fff'; g.fill(); g.strokeStyle = inkColor('blue'); g.lineWidth = 1.5 / z; g.stroke(); };
    // A chosen arrow shows its line and its two ends, which can be dragged to another item.
    const lines = edgesOf(this.items).filter(l => this.sel.has(l.e.id));
    if (lines.length) { g.strokeStyle = inkColor('blue'); g.globalAlpha = 0.3; g.lineWidth = 7 / z; for (const l of lines) g.stroke(new Path2D(l.d)); g.globalAlpha = 1; }
    if (!this.action) {
      if (lines.length === 1 && this.sel.size === 1) { dot(...lines[0].start); dot(...lines[0].end); for (const v of lines[0].e.via ?? []) { g.beginPath(); g.rect(v[0] - 4 / z, v[1] - 4 / z, 8 / z, 8 / z); g.fillStyle = inkColor('blue'); g.fill(); } }
      const turn = this.turnHandle();
      if (turn) { dot(turn.x, turn.y); g.strokeStyle = inkColor('blue'); g.lineWidth = 1.5 / z; g.beginPath(); g.arc(turn.x, turn.y, 9 / z, Math.PI * 0.55, Math.PI * 1.9); g.stroke(); }
      // One chosen item shows a dot on each side: drag from a dot to draw an arrow out of that side.
      for (const [, px, py] of this.ports()?.pts ?? []) dot(px, py);
    }
    this.overlay?.(); this.drawLaser(g, z);
    this.placeSelBar(box ?? (lines.length === 1 ? { x: lines[0].mid[0], y: lines[0].mid[1], w: 0, h: 0 } : null));
    clearTimeout(this.pdfTimer); this.pdfTimer = window.setTimeout(() => void this.paintPdf(), 90);
    if (this.key) try { this.memory.setItem('inkmap.view:' + this.key, JSON.stringify(this.view)); } catch { /* storage is full; drawing goes on */ }
  }
  /** Render the PDF pages in view at the current zoom and drop those far away. */
  private async paintPdf() {
    if (this.pdfBusy) return;
    this.pdfBusy = true;
    try {
      for (let again = true; again;) {
        again = false;
        const { x, y, z } = this.view, w = this.el.clientWidth / z, hh = this.el.clientHeight / z, dpr = devicePixelRatio || 1;
        for (const { item: i, el } of [...this.nodes.values()]) {
          if (i.t !== 'pdf') continue;
          const near = i.x < x + w && i.x + i.w > x && i.y < y + hh * 1.5 && i.y + i.h > y - hh * 0.5;
          if (!near) { if (i.y > y + hh * 4 || i.y + i.h < y - hh * 3) { el.replaceChildren(); el.dataset.px = ''; } continue; }
          // Round up in steps so small zooms do not re-render.
          const px = Math.min(2600, Math.round(300 * 1.5 ** Math.ceil(Math.log(Math.max(1, i.w * z * dpr) / 300) / Math.log(1.5))));
          if (el.dataset.px === String(px)) continue;
          el.dataset.px = String(px);
          try { const c = await this.hooks.pdfPage(i, px); if (el.dataset.px === String(px)) el.replaceChildren(c); }
          catch { el.replaceChildren(h('span', { cls: 'muted' }, 'This page could not be shown')); }
          again = true; break;
        }
      }
    } finally { this.pdfBusy = false; }
  }
  private get g() { return this.live.getContext('2d')!; }

  // ---- input ---------------------------------------------------------------
  private down(e: PointerEvent) {
    e.preventDefault(); this.fitted = false; this.stopShow(); this.commitEdit?.(); this.endCut?.(); this.el.focus({ preventScroll: true });
    if (e.pointerType === 'pen') { this.lastPen = performance.now(); this.touches.clear(); if (this.action) this.action.cancel(); this.action = null; }
    if (e.pointerType === 'touch') {
      // A hand resting on the screen while the pen is in use is not input.
      if (performance.now() - this.lastPen < 600) return;
      this.touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      this.live.setPointerCapture(e.pointerId);
      if (this.touches.size > 1) { this.action?.cancel(); this.action = null; this.redraw(); return; }
    } else if (this.action) return;
    this.live.setPointerCapture(e.pointerId);
    let tool = this.prefs.tool;
    const drawing = tool !== 'select' && tool !== 'card' && tool !== 'connect';
    if (e.button === 1 || this.space || (e.pointerType === 'touch' && drawing && !this.prefs.finger)) tool = 'pan';
    else if (e.pointerType === 'pen' && e.buttons & 32) tool = 'eraser';
    else if (e.button === 2) tool = 'select';
    if (this.held) this.held.used = true;
    const [x, y] = this.at(e);
    this.actionId = e.pointerId;
    this.action = tool === 'pan' ? this.pan(e) : tool === 'eraser' ? this.erase(x, y) : tool === 'shape' ? this.shape(x, y)
      : tool === 'card' ? this.newCard(x, y) : tool === 'connect' ? this.connect(x, y) : tool === 'room' ? this.room(y) : tool === 'laser' ? this.point(x, y) : tool === 'select' ? this.select(e, x, y) : this.draw(e, tool);
  }
  private moved(e: PointerEvent) {
    if (e.pointerType === 'pen') this.lastPen = performance.now();
    const t = this.touches.get(e.pointerId);
    if (t && this.touches.size === 2) {
      const other = [...this.touches].find(([id]) => id !== e.pointerId)![1];
      const d0 = Math.hypot(t.x - other.x, t.y - other.y), d1 = Math.hypot(e.clientX - other.x, e.clientY - other.y);
      this.view.x -= (e.clientX - t.x) / 2 / this.view.z; this.view.y -= (e.clientY - t.y) / 2 / this.view.z;
      if (d0 > 10) this.zoom(d1 / d0, (e.clientX + other.x) / 2, (e.clientY + other.y) / 2);
    }
    if (t) { t.x = e.clientX; t.y = e.clientY; }
    if (this.action && e.pointerId === this.actionId) this.action.move(e, ...this.at(e));
  }
  private upped(e: PointerEvent) {
    this.touches.delete(e.pointerId);
    if (!this.action || e.pointerId !== this.actionId) return;
    const a = this.action; this.action = null; this.overlay = null; a.up(); this.whole(); this.redraw();
  }
  private cancelled(e: PointerEvent) {
    this.touches.delete(e.pointerId);
    if (this.action && e.pointerId === this.actionId) { this.action.cancel(); this.action = null; this.overlay = null; this.redraw(); }
  }
  /** Returns true if the key was used. */
  keydown(e: KeyboardEvent): boolean {
    const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
    if (e.key === ' ') { this.space = true; this.el.classList.add('panning'); return true; }
    if (mod && k === 'z') { this.undo(!e.shiftKey); return true; }
    if (mod && k === 'y') { this.undo(false); return true; }
    if (mod && k === 'g') { const s = this.selected().filter(i => i.t !== 'edge'); if (e.shiftKey) { const gs = new Set(s.map(i => i.grp).filter(Boolean)); if (gs.size) this.commit(this.items.map(i => (i.grp && gs.has(i.grp) ? { ...i, grp: undefined } : i))); } else if (s.length > 1) { const g = uid(), ids = new Set(s.map(i => i.id)); this.commit(this.items.map(i => (ids.has(i.id) ? { ...i, grp: g } : i))); toast('These are one group now. Ctrl+Shift+G takes it apart.'); } return true; }
    if (mod && k === 'a') { this.setTool('select'); this.sel = new Set(this.items.filter(i => i.t !== 'edge' && !i.fixed).map(i => i.id)); this.redraw(); return true; }
    const act = this.hooks.keys.action(e), t = act === 'room' || act === 'laser' ? act : TOOLS.find(t => t[0] === act)?.[0];
    if (act === 'duplicate') { this.duplicate(); return true; }
    if (act === 'fit') { this.fit(); return true; }
    if (t) {
      // Held down, a tool key is only borrowed: letting go returns to the last tool.
      if (!e.repeat) { this.held = { key: k, back: this.prefs.tool, at: performance.now(), used: false }; this.setTool(t); }
      return true;
    }
    if (mod || e.altKey) return false;
    if (e.key === 'Delete' || e.key === 'Backspace') { this.remove(); return true; }
    if (e.key === 'Escape') { this.endCut?.(); this.sel.clear(); this.redraw(); return true; }
    if (e.key === 'Enter' || e.key === 'F2') { const one = this.sel.size === 1 ? this.selected()[0] : undefined; if (one?.t === 'shape' && isClosed(one.kind)) { this.editShape(one.id); return true; } }
    const nudge = ({ arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] } as Record<string, number[]>)[k];
    if (nudge && this.sel.size) { const s = e.shiftKey ? 24 : 2; this.commit(this.items.map(i => (this.sel.has(i.id) ? translate(i, nudge[0] * s, nudge[1] * s) : i))); return true; }
    const slot = this.prefs.saved[Number(k) - 1];
    if (slot) { this.usePreset(slot); return true; }
    return false;
  }
  keyup(e: KeyboardEvent) {
    if (this.held && (e.key.toLowerCase() === this.held.key || e.key === ' ')) { const l = this.held; this.held = null; if (l.used && performance.now() - l.at > 250 && !this.commitEdit) this.setTool(l.back); }
    if (e.key === ' ') { this.space = false; this.el.classList.remove('panning'); } }

  // ---- tools ---------------------------------------------------------------
  private pan(e: PointerEvent): Action {
    let [px, py] = [e.clientX, e.clientY];
    return { move: e => { this.view.x -= (e.clientX - px) / this.view.z; this.view.y -= (e.clientY - py) / this.view.z; px = e.clientX; py = e.clientY; this.redraw(); }, up() {}, cancel() {} };
  }
  private draw(first: PointerEvent, tool: 'pen' | 'marker'): Action {
    const { c, w } = this.prefs[tool], nib = tool === 'pen' ? this.prefs.pen.nib : undefined, rec = this.hooks.playing(), began = Date.now(), p: number[] = [], sim = first.pointerType !== 'pen';
    let snapped: ReturnType<typeof recognize> = null, still = 0, anchor = [first.clientX, first.clientY];
    const push = (e: PointerEvent) => p.push(...this.at(e), sim ? 0.5 : e.pressure || 0.1);
    const hold = () => {
      clearTimeout(still);
      still = window.setTimeout(() => { snapped = recognize(p); if (snapped) this.redraw(); }, 550);
    };
    push(first); hold();
    this.sel.clear();
    const dark = themeAt(this.items, isDark())({ x: p[0], y: p[1], w: 0, h: 0 });
    const mk = (): Shape => ({ id: uid(), t: 'shape', c, sw: tool === 'pen' ? Math.max(1.5, w * 0.6) : w, ...snapped! });
    this.overlay = () => {
      if (snapped) drawInk(this.g, [mk()], undefined, this.items);
      else { this.g.globalAlpha = inkAlpha({ tool, nib }); this.g.fillStyle = inkColor(c, dark); this.g.fill(new Path2D(pathData(outline({ p, w, tool, sim, nib }, false)))); this.g.globalAlpha = 1; }
    };
    this.redraw();
    const stop = () => clearTimeout(still);
    return {
      move: e => {
        if (snapped) return;
        if (e.shiftKey) {
          // Shift gives a straight line, level or upright when close to it.
          let [x, y] = this.at(e); const dx = Math.abs(x - p[0]), dy = Math.abs(y - p[1]);
          if (dy < dx * 0.06) y = p[1]; else if (dx < dy * 0.06) x = p[0];
          p.splice(3, Infinity, x, y, p[2]); clearTimeout(still); this.redraw(); return;
        }
        const all = e.getCoalescedEvents?.() ?? [];
        for (const c of all.length ? all : [e]) push(c);
        if (Math.hypot(e.clientX - anchor[0], e.clientY - anchor[1]) > 4) { anchor = [e.clientX, e.clientY]; hold(); }
        this.redraw();
      },
      up: () => {
        stop();
        const gone = this.prefs.scratch && tool === 'pen' && !snapped ? scratched(p, this.items) : [];
        if (gone.length) { this.commit(this.items.filter(i => !gone.includes(i))); return; }
        this.add(snapped ? mk() : { id: uid(), t: 'stroke', tool, c, w, p: compact(p, 0.6 / this.view.z), at: began, ...(nib && { nib }), ...(rec && { rec }), ...(sim && { sim }) });
      },
      cancel: () => { stop(); this.overlay = null; },
    };
  }
  private erase(x: number, y: number): Action {
    const before = this.items, r = this.prefs.rub / this.view.z;
    let [lx, ly] = [x, y];
    const rub = (x: number, y: number) => {
      this.items = this.items.flatMap<Item>(i => {
        if (i.fixed) return [i];
        if (i.t === 'stroke') return this.prefs.whole ? (hit(i, x, y, r) ? [] : [i]) : eraseStroke(i, x, y, r) ?? [i];
        return i.t === 'shape' && hit(i, x, y, r) ? [] : [i];
      });
    };
    this.overlay = () => { const g = this.g; g.strokeStyle = inkColor('ink'); g.lineWidth = 1 / this.view.z; g.beginPath(); g.arc(lx, ly, r, 0, 7); g.stroke(); };
    rub(x, y); this.redraw();
    return {
      move: (_, x, y) => {
        const n = Math.ceil(Math.hypot(x - lx, y - ly) / r) || 1, [sx, sy] = [lx, ly];
        for (let k = 1; k <= n; k++) rub(sx + ((x - sx) * k) / n, sy + ((y - sy) * k) / n);
        [lx, ly] = [x, y]; this.redraw();
      },
      up: () => { if (this.items.length !== before.length || this.items.some((i, k) => i !== before[k])) this.commit(this.items, before); },
      cancel: () => { this.items = before; this.overlay = null; },
    };
  }
  private shape(x: number, y: number): Action {
    const { c, w: sw, kind, fill } = this.prefs.shape, s: Shape = { id: uid(), t: 'shape', kind, x, y, w: 0, h: 0, c, sw, ...(fill && isClosed(kind) && { fill }) };
    this.overlay = () => drawInk(this.g, [{ ...s }], undefined, this.items);
    return {
      move: (e, px, py) => {
        s.w = px - x; s.h = py - y;
        if (e.shiftKey) {
          if (kind === 'line' || kind === 'arrow') { if (Math.abs(s.w) > Math.abs(s.h)) s.h = 0; else s.w = 0; }
          else { const m = Math.max(Math.abs(s.w), Math.abs(s.h)); s.w = m * (Math.sign(s.w) || 1); s.h = m * (Math.sign(s.h) || 1); }
        }
        this.redraw();
      },
      up: () => {
        if (Math.hypot(s.w, s.h) > 6 / this.view.z) { this.add({ ...s }); return; }
        // A click without dragging puts a shape of the usual size there, ready to be written in.
        if (!isClosed(kind)) return;
        const made = { ...s, x: x - 70, y: y - 35, w: 140, h: kind === 'ellipse' || kind === 'diamond' || kind === 'tri' || kind === 'cyl' ? 90 : 70 };
        this.add(made); this.setTool('select'); this.sel = new Set([made.id]); this.redraw(); this.editShape(made.id);
      }, cancel: () => { this.overlay = null; },
    };
  }
  /** Write in a shape: a field over its middle. Enter ends it, Shift+Enter begins a new line, Escape leaves the text as it was. */
  private editShape(id: string) {
    const i = this.items.find(x => x.id === id);
    if (i?.t !== 'shape' || !isClosed(i.kind)) return;
    this.commitEdit?.();
    const b = textBox(i), { x, y, z } = this.view, key = this.key;
    const ta = h('textarea', { cls: 'shape-edit', 'aria-label': 'Text of the shape', value: i.text ?? '', spellcheck: 'false' });
    ta.style.cssText = `left:${(b.x - x) * z}px;top:${(b.y - y) * z}px;width:${b.w * z}px;height:${Math.max(28, b.h * z)}px;font-size:${14 * z}px;line-height:${18 * z}px`;
    let done = false;
    const end = (keep: boolean) => {
      if (done) return; done = true; this.commitEdit = null; ta.remove();
      const text = ta.value.replace(/\s+$/, '');
      if (keep && key === this.key && text !== (i.text ?? '')) this.commit(this.items.map(n => (n.id === id && n.t === 'shape' ? { ...n, text: text || undefined } : n)));
      this.el.focus({ preventScroll: true }); this.redraw();
    };
    ta.onkeydown = e => { e.stopPropagation(); if (e.key === 'Escape') end(false); else if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); end(true); } };
    ta.onblur = () => end(true); ta.onpointerdown = e => e.stopPropagation();
    this.commitEdit = () => end(true);
    this.el.append(ta); ta.focus(); ta.select();
  }
  /** Drag to push everything below a line down, or pull it up. */
  private room(y0: number): Action {
    const before = this.items, low = new Set(before.filter(i => i.t !== 'edge' && bounds(i).y + bounds(i).h / 2 > y0).map(i => i.id));
    let y = y0;
    this.overlay = () => { const g = this.g, v = this.view, w = this.el.clientWidth / v.z; g.strokeStyle = g.fillStyle = inkColor('blue'); g.lineWidth = 1.5 / v.z; g.globalAlpha = 0.1; g.fillRect(v.x, Math.min(y0, y), w, Math.abs(y - y0)); g.globalAlpha = 1; g.beginPath(); g.moveTo(v.x, y); g.lineTo(v.x + w, y); g.stroke(); };
    this.redraw();
    return {
      move: (_, __, py) => { y = py; this.items = before.map(i => (low.has(i.id) ? translate(i, 0, y - y0) : i)); this.sync(); this.redraw(); },
      up: () => { if (this.items !== before) this.commit(this.items, before); }, cancel: () => { this.items = before; this.overlay = null; this.sync(); },
    };
  }
  /** A light trail to point with; nothing is kept. */
  private point(x: number, y: number): Action {
    const put = (x: number, y: number, first = false) => { this.laser.push({ x, y, t: performance.now(), first }); this.redraw(); };
    put(x, y, true);
    return { move: (_, x, y) => put(x, y), up() {}, cancel() {} };
  }
  private drawLaser(g: CanvasRenderingContext2D, z: number) {
    const now = performance.now(), all = (this.laser = this.laser.filter(p => now - p.t < 1100));
    if (!all.length) return;
    g.strokeStyle = '#ff2d3d'; g.lineCap = 'round'; g.shadowColor = '#ff2d3d'; g.shadowBlur = 8;
    all.forEach((p, k) => { const q = p.first ? p : all[k - 1] ?? p; g.globalAlpha = 1 - (now - p.t) / 1100; g.lineWidth = 4.5 / z; g.beginPath(); g.moveTo(q.x, q.y); g.lineTo(p.x + 0.01, p.y); g.stroke(); });
    g.globalAlpha = 1; g.shadowBlur = 0; this.redraw();
  }
  private stopShow() { if (this.showing) { cancelAnimationFrame(this.showing); this.showing = 0; this.fade = undefined; this.overlay = null; this.redraw(); } }
  /** Draw the note again, stroke by stroke, in the order it was written. */
  replay() {
    this.stopShow(); this.sel.clear(); this.fit();
    const all = this.items.filter((i): i is Stroke => i.t === 'stroke'), spans: number[] = [];
    if (!all.length) return;
    if (all.every(s => s.at)) all.sort((a, b) => a.at! - b.at!);
    // About as long as it takes to watch, not to write: longer lines take longer, up to a minute in all.
    let sum = 0; for (const s of all) { sum += 60 + s.p.length * 2.2; spans.push(sum); }
    const speed = Math.max(1, sum / 60_000), nth = new Map(all.map((s, k) => [s.id, k])), began = performance.now();
    const step = () => {
      const t = (performance.now() - began) * speed, at = spans.findIndex(e => e > t);
      if (at < 0) { this.stopShow(); return; }
      const s = all[at], from = at ? spans[at - 1] : 0, n = Math.max(1, Math.ceil(((t - from) / (spans[at] - from)) * (s.p.length / 3)));
      this.fade = i => (i.t !== 'stroke' || nth.get(i.id)! < at ? 1 : 0);
      this.overlay = () => { this.g.globalAlpha = inkAlpha(s); this.g.fillStyle = inkColor(s.c, themeAt(this.items, isDark())(bounds(s))); this.g.fill(new Path2D(pathData(outline({ ...s, p: s.p.slice(0, n * 3) }, false)))); this.g.globalAlpha = 1; };
      this.showing = requestAnimationFrame(step); this.redraw();
    };
    step();
  }
  /** While a recording plays, show what was not written yet only faintly. */
  hearing(r: Recording | null, ms: number) {
    if (this.showing) return;
    if (!r) { if (this.fade) { this.fade = undefined; this.redraw(); } return; }
    this.fade = i => { const m = i.at || i.rec ? momentOf(i, [r]) : null; return m && m.ms > ms ? 0.18 : 1; };
    this.redraw();
  }
  /** Bring an item into view and select it. */
  reveal(id: string) {
    // What is asked for may lie on a page that is not shown.
    if (!this.items.some(i => i.id === id)) { const on = this.board.pages?.find(p => p.items?.some(i => i.id === id)); if (on) this.goPage(on.id); }
    const i = this.items.find(i => i.id === id);
    if (!i) return;
    const b = bounds(i), w = this.el.clientWidth, hh = this.el.clientHeight, z = Math.min(1.2, Math.max(0.5, this.view.z), (w - 80) / b.w || 1);
    this.fitted = this.needFit = false; this.setTool('select'); this.sel = new Set([id]);
    this.view = { z, x: b.x + b.w / 2 - w / 2 / z, y: b.y + b.h / 2 - hh / 2 / z }; this.redraw();
  }
  private newCard(x: number, y: number): Action {
    return { move() {}, cancel() {}, up: () => {
      const on = this.hitItem(x, y);
      if (on?.t === 'card') { this.edit(on.id); return; }
      this.addCard(x, y);
    } };
  }
  private addCard(x: number, y: number, extra: (id: string) => Item[] = () => []) {
    const id = uid(), before = this.items;
    this.items = [...before, { id, t: 'card', x, y, w: 240, h: 48, text: '', c: 'ink' }, ...extra(id)];
    this.sync(); this.setTool('select'); this.edit(id, before);
  }
  /** The dot above the one chosen shape, by which it is turned. */
  private turnHandle(): { item: Shape; x: number; y: number } | null {
    if (this.prefs.tool !== 'select' || this.sel.size !== 1) return null;
    const item = this.selected()[0];
    if (item?.t !== 'shape' || !isClosed(item.kind) || item.fixed || item.frame) return null;
    const b = bounds(item);
    // Below the left corner, where neither the bar above nor the dots of the sides are.
    return { item, x: b.x - 20 / this.view.z, y: b.y + b.h + 20 / this.view.z };
  }
  private turn(item: Shape, x0: number, y0: number): Action {
    const before = this.items, cx = item.x + item.w / 2, cy = item.y + item.h / 2, from = Math.atan2(y0 - cy, x0 - cx), was = item.rot ?? 0;
    return {
      move: (e, px, py) => {
        let a = was + ((Math.atan2(py - cy, px - cx) - from) * 180) / Math.PI;
        // Shift turns in steps of fifteen degrees; near upright or a quarter turn it comes to rest there.
        if (e.shiftKey) a = Math.round(a / 15) * 15; else { const q = Math.round(a / 90) * 90; if (Math.abs(a - q) < 4) a = q; }
        a = ((Math.round(a) + 540) % 360) - 180;
        this.items = before.map(i => (i.id === item.id ? { ...item, rot: a || undefined } : i)); this.redraw();
      },
      up: () => { if (this.items !== before) this.commit(this.items, before); }, cancel: () => { this.items = before; },
    };
  }
  /** Take hold of a point an arrow passes through, or of the line itself to make one there, and move it. */
  private bend(e0: Edge, at: number, fresh: boolean, tap: number[]): Action {
    const before = this.items, via = (e0.via ?? []).map(v => [...v] as [number, number]);
    let moved = false;
    return {
      move: (e, px, py) => {
        moved = true;
        const g = this.prefs.snap !== false && !e.altKey ? 12 : 0, fit = (v: number) => (g ? Math.round(v / g) * g : Math.round(v));
        via[at] = [fit(px), fit(py)];
        this.items = before.map(i => (i.id === e0.id ? { ...e0, via: via.map(v => [...v] as [number, number]) } : i)); this.redraw();
      },
      up: () => {
        if (moved) { this.commit(this.items, before); this.sel = new Set([e0.id]); return; }
        this.items = before;
        // A double click on a point takes it out again.
        if (!fresh && this.doubleTap(tap)) { const rest = (e0.via ?? []).filter((_, k) => k !== at); this.commit(before.map(i => (i.id === e0.id ? { ...e0, via: rest.length ? rest : undefined } : i))); this.sel = new Set([e0.id]); }
      }, cancel: () => { this.items = before; },
    };
  }
  /** The dots around the one chosen item, a little outside the middle of each side. */
  private ports(): { item: Item; pts: [Side, number, number][] } | null {
    if (this.prefs.tool !== 'select' || this.sel.size !== 1) return null;
    const item = this.selected()[0];
    if (!item || item.t === 'edge' || item.fixed) return null;
    const b = bounds(item), o = 18 / this.view.z;
    return { item, pts: SIDES.map(s => { const [px, py] = sidePoint({ x: b.x - o, y: b.y - o, w: b.w + 2 * o, h: b.h + 2 * o }, s); return [s, px, py]; }) };
  }
  /** What an arrow can start from or end at: what lies under the pointer, where a box or an ellipse counts with its inside too. */
  private thing(x: number, y: number): Item | null {
    return this.hitItem(x, y) ?? this.items.findLast(i => i.t === 'shape' && isClosed(i.kind) && !i.fixed && contains(bounds(i), x, y)) ?? null;
  }
  /** What an arrow that is being drawn points at: an item other than `not`, and its side if the pointer is at the middle of one. */
  private aim(x: number, y: number, not: string[]): { target: Item | null; side?: Side } {
    const t = this.thing(x, y), target = t && t.t !== 'edge' && !not.includes(t.id) ? t : null;
    return { target, side: target ? sideNear(bounds(target), x, y, 16 / this.view.z) : undefined };
  }
  /** The arrow as it would be, and a frame around what it points at with the sides it can be fixed to. */
  private preview(l: ReturnType<typeof edgeCurve>, style: EdgeStyle & { c: string }, target: Item | null, side?: Side) {
    const g = this.g, z = this.view.z;
    g.strokeStyle = inkColor(style.c); g.lineWidth = 2; if (style.dash) g.setLineDash([7, 6]);
    g.stroke(new Path2D(l.d)); g.setLineDash([]);
    const heads = edgeHeads(l, style.heads, 11, style.head); if (heads) { const hp = new Path2D(heads); if (style.head) { g.fillStyle = g.strokeStyle; g.fill(hp); } g.stroke(hp); }
    if (!target) return;
    const b = bounds(target);
    g.strokeStyle = g.fillStyle = inkColor('blue'); g.lineWidth = 2 / z; g.strokeRect(b.x - 4 / z, b.y - 4 / z, b.w + 8 / z, b.h + 8 / z);
    for (const s of SIDES) { const [px, py] = sidePoint(b, s); g.beginPath(); g.arc(px, py, (s === side ? 6 : 3.5) / z, 0, 7); g.fill(); }
  }
  /** Draw an arrow out of an item: with the Connect tool, or from one of the dots around a chosen item, which fixes the side. */
  private connect(x: number, y: number, from = this.thing(x, y), sa?: Side): Action {
    if (!from || from.t === 'edge') return { move() {}, up() {}, cancel() {} };
    let to = [x, y];
    const a = bounds(from), c = this.prefs.pen.c, style = this.prefs.edge ?? {};
    this.overlay = () => {
      const { target, side } = this.aim(to[0], to[1], [from.id]);
      if (Math.hypot(to[0] - x, to[1] - y) < 6 / this.view.z) return;
      this.preview(edgeCurve(a, target ? bounds(target) : { x: to[0], y: to[1], w: 0, h: 0 }, { ...style, sa, sb: side }), { ...style, c }, target, side);
    };
    return {
      move: (_, x, y) => { to = [x, y]; this.redraw(); }, cancel: () => { this.overlay = null; },
      up: () => {
        const [tx, ty] = to, { target, side } = this.aim(tx, ty, [from.id]);
        const edge = (id: string): Item => ({ id: uid(), t: 'edge', from: from.id, to: id, c, ...style, ...(sa && { sa }), ...(side && { sb: side }) });
        // Let go on the item itself, or without having moved: no arrow.
        if (this.thing(tx, ty)?.id === from.id || Math.hypot(tx - x, ty - y) < 6 / this.view.z) return;
        if (target) this.add(edge(target.id)); else this.addCard(tx, ty - 24, id => [edge(id)]);
      },
    };
  }
  /** Drag one end of an arrow to another item, or to another side of the same one. */
  private reattach(e: Edge, end: 'from' | 'to', x: number, y: number): Action {
    const before = this.items, other = before.find(i => i.id === (end === 'from' ? e.to : e.from));
    if (!other) return { move() {}, up() {}, cancel() {} };
    let to = [x, y], moved = false;
    const ob = bounds(other), line = (b: Box, side?: Side) => (end === 'to' ? edgeCurve(ob, b, { kind: e.kind, sa: e.sa, sb: side }) : edgeCurve(b, ob, { kind: e.kind, sa: side, sb: e.sb }));
    this.overlay = () => { const { target, side } = this.aim(to[0], to[1], [other.id]); this.preview(line(target ? bounds(target) : { x: to[0], y: to[1], w: 0, h: 0 }, side), e, target, side); };
    return {
      move: (_, px, py) => { to = [px, py]; if (!moved && Math.hypot(px - x, py - y) > 4 / this.view.z) { moved = true; this.items = before.filter(i => i !== e); } this.redraw(); },
      cancel: () => { this.items = before; this.overlay = null; },
      up: () => {
        this.items = before;
        const { target, side } = this.aim(to[0], to[1], [other.id]);
        if (!moved || !target) return;
        const next: Edge = { ...e, [end]: target.id }; if (end === 'to') next.sb = side; else next.sa = side;
        this.commit(before.map(i => (i === e ? next : i)), before); this.sel = new Set([e.id]);
      },
    };
  }

  private hitItem(x: number, y: number): Item | null {
    const r = 6 / this.view.z;
    const ink = this.items.findLast(i => !isBox(i) && !i.fixed && hit(i, x, y, r));
    return ink ?? this.items.findLast(i => isBox(i) && !i.fixed && hit(i, x, y, 0)) ?? null;
  }
  private selected() { return this.items.filter(i => this.sel.has(i.id)); }
  private selBox(): Box | null { return union(this.selected().filter(i => i.t !== 'edge').map(bounds)); }
  private select(e: PointerEvent, x: number, y: number): Action {
    const r = 12 / this.view.z, box = this.selBox(), before = this.items, tapAt = [e.clientX, e.clientY];
    const far = (e: PointerEvent) => Math.hypot(e.clientX - tapAt[0], e.clientY - tapAt[1]) > 4;
    const revert = () => { this.items = before; this.sync(); this.redraw(); };
    const turn = this.turnHandle();
    if (turn && Math.hypot(turn.x - x, turn.y - y) < r) return this.turn(turn.item, x, y);
    const ports = this.ports(), port = ports?.pts.find(([, px, py]) => Math.hypot(px - x, py - y) < r);
    if (ports && port) return this.connect(x, y, ports.item, port[0]);
    const own = this.sel.size === 1 ? edgesOf(this.items).find(l => this.sel.has(l.e.id)) : undefined;
    if (own) {
      for (const end of ['to', 'from'] as const) { const [px, py] = end === 'to' ? own.end : own.start; if (Math.hypot(px - x, py - y) < r) return this.reattach(own.e, end, x, y); }
      const via = own.e.via ?? [], held = via.findIndex(v => Math.hypot(v[0] - x, v[1] - y) < r);
      if (held >= 0) return this.bend(own.e, held, false, tapAt);
      if (nearCurve(own.pts, x, y, r * 0.7)) {
        // A new point goes between the two stops of the line that the pointer is nearest to.
        const stops = [own.start, ...via, own.end]; let best = 0, least = Infinity;
        for (let k = 0; k + 1 < stops.length; k++) { const [ax, ay] = stops[k], [bx, by] = stops[k + 1], l = Math.hypot(bx - ax, by - ay) || 1, t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / (l * l))), d = Math.hypot(ax + (bx - ax) * t - x, ay + (by - ay) * t - y); if (d < least) { least = d; best = k; } }
        return this.bend({ ...own.e, via: [...via.slice(0, best), [x, y], ...via.slice(best)] }, best, true, tapAt);
      }
    }
    if (box && Math.hypot(x - box.x - box.w, y - box.y - box.h) < r * 1.4) {
      const orig = this.selected(), only = orig.length === 1 && (orig[0].t === 'card' || orig[0].t === 'doc') ? orig[0] : null;
      // One shape alone takes any width and height; with Shift it keeps its proportions.
      const free = orig.length === 1 && orig[0].t === 'shape' && isClosed(orig[0].kind) ? orig[0] : null;
      if (free) {
        const x0 = Math.min(free.x, free.x + free.w), y0 = Math.min(free.y, free.y + free.h), ratio = Math.abs(free.h) / Math.max(1, Math.abs(free.w));
        return {
          move: (ev, px, py) => {
            const g = this.prefs.snap !== false && !ev.altKey ? 12 : 0, fit = (v: number) => (g ? Math.round(v / g) * g : v);
            const w = Math.max(16, fit(px - x0 - 6 / this.view.z)), hh = ev.shiftKey ? w * ratio : Math.max(16, fit(py - y0 - 6 / this.view.z));
            this.items = before.map(i => (i.id === free.id ? { ...free, x: x0, y: y0, w, h: hh } : i)); this.sync(); this.redraw();
          },
          up: () => { if (this.items !== before) this.commit(this.items, before); }, cancel: revert,
        };
      }
      return {
        move: (_, px, py) => {
          const s = Math.max(0.1, Math.max((px - box.x) / box.w, only ? 0 : (py - box.y) / box.h));
          const next = new Map(orig.map(i => [i.id, scale(i, s, box.x, box.y)]));
          this.items = before.map(i => next.get(i.id) ?? i); this.sync(); this.redraw();
        },
        up: () => { if (this.items !== before) this.commit(this.items, before); }, cancel: revert,
      };
    }
    // Ctrl or Shift with a click adds a thing to what is chosen, or takes it out again. A link is followed by a double click, or with Ctrl+Alt.
    const link = linkGroups(this.items).find(g => contains(g.box, x, y, r))?.link, more = e.shiftKey || e.ctrlKey || e.metaKey;
    if ((e.ctrlKey || e.metaKey) && e.altKey && link) { return { move() {}, cancel() {}, up: () => this.hooks.open(link) }; }
    const hitAt = this.hitItem(x, y), page = hitAt?.t === 'pdf' && !this.sel.has(hitAt.id) ? hitAt : null;
    // A PDF page is background: dragging on it circles ink, a click picks the page.
    const target = page ? null : hitAt, inside = box && contains(box, x, y, r) && !more;
    if (target || inside) {
      let moved = false, carry: Set<string> | undefined;
      if (target && !this.sel.has(target.id) && !inside) {
        if (!more) this.sel.clear();
        for (const i of this.items) if (i.id === target.id || (target.lg && i.lg === target.lg) || (target.grp && i.grp === target.grp)) this.sel.add(i.id);
      } else if (target && more) { this.sel.delete(target.id); if (target.grp) for (const i of this.items) if (i.grp === target.grp) this.sel.delete(i.id); }
      this.redraw();
      return {
        move: (e, px, py) => {
          if (!moved && !far(e)) return;
          moved = true;
          carry ??= this.carried(before);
          let dx = px - x, dy = py - y;
          // Things that are no ink come to rest in a line with others, or on the grid; Alt lets them rest anywhere.
          const moving = before.filter(i => carry!.has(i.id) && i.t !== 'edge');
          if (this.prefs.snap !== false && !e.altKey && moving.length && !moving.some(i => i.t === 'stroke')) {
            const at = union(moving.map(bounds))!, others = before.filter(i => !carry!.has(i.id) && i.t !== 'edge' && i.t !== 'stroke' && !(i.t === 'shape' && !isClosed(i.kind))).slice(-400).map(bounds);
            const z = this.view.z, sn = snap({ ...at, x: at.x + dx, y: at.y + dy }, others, 6 / z, 12);
            dx += sn.dx; dy += sn.dy;
            this.overlay = sn.guides.length ? () => { const g = this.g; g.strokeStyle = inkColor('red'); g.lineWidth = 1 / z; g.setLineDash([4 / z, 3 / z]); for (const l of sn.guides) { g.beginPath(); if (l.x !== undefined) { g.moveTo(l.x, l.from - 8 / z); g.lineTo(l.x, l.to + 8 / z); } else { g.moveTo(l.from - 8 / z, l.y!); g.lineTo(l.to + 8 / z, l.y!); } g.stroke(); } g.setLineDash([]); } : null;
          }
          // An arrow whose both ends move takes its points along.
          this.items = before.map(i => (carry!.has(i.id) ? translate(i, dx, dy) : i.t === 'edge' && i.via && carry!.has(i.from) && carry!.has(i.to) ? { ...i, via: i.via.map(v => [Math.round((v[0] + dx) * 10) / 10, Math.round((v[1] + dy) * 10) / 10] as [number, number]) } : i)); this.sync(); this.redraw();
        },
        up: () => {
          if (moved) return this.commit(this.items, before);
          if (this.doubleTap(tapAt)) { if (target) this.activate(target, e); return; }
          if (inside && target && !more) { this.sel = new Set(this.items.filter(i => i.id === target.id || (target.lg && i.lg === target.lg)).map(i => i.id)); }
          else if (inside && !target) this.sel.clear();
          this.followIn(e);
        }, cancel: revert,
      };
    }
    const edge = edgesOf(this.items).find(c => nearCurve(c.pts, x, y, r));
    if (edge) { return { move() {}, cancel() {}, up: () => { if (e.shiftKey) this.sel.add(edge.e.id); else this.sel = new Set([edge.e.id]); this.drawBar(); if (this.doubleTap(tapAt)) void this.captionSel(); } }; }
    // With the mouse a frame is drawn, and what it touches is chosen; with Alt, or with a pen or a finger, a free line is drawn around things.
    if (e.pointerType === 'mouse' && !e.altKey) {
      let to = [x, y];
      this.overlay = () => { const g = this.g, z = this.view.z; g.fillStyle = g.strokeStyle = inkColor('blue'); g.globalAlpha = 0.08; g.fillRect(x, y, to[0] - x, to[1] - y); g.globalAlpha = 1; g.lineWidth = 1.5 / z; g.setLineDash([4 / z, 4 / z]); g.strokeRect(x, y, to[0] - x, to[1] - y); g.setLineDash([]); };
      return {
        move: (_, px, py) => { to = [px, py]; this.redraw(); }, cancel: () => { this.overlay = null; },
        up: () => {
          if (!more) this.sel.clear();
          const x0 = Math.min(x, to[0]), y0 = Math.min(y, to[1]), w = Math.abs(to[0] - x), hh = Math.abs(to[1] - y);
          if (w < 5 / this.view.z && hh < 5 / this.view.z) { if (this.doubleTap(tapAt)) { const sh = this.thing(x, y); if (sh?.t === 'shape' && isClosed(sh.kind)) { this.sel = new Set([sh.id]); this.editShape(sh.id); } else this.addCard(x, y); } else if (page) for (const i of this.items) { const b = bounds(i); if (i === page || (i.t !== 'edge' && i.t !== 'pdf' && contains(page, b.x + b.w / 2, b.y + b.h / 2))) this.sel.add(i.id); } this.drawBar(); return; }
          for (const i of this.items) { if (i.fixed || i.t === 'edge' || i.t === 'pdf') continue; const b = bounds(i); if (b.x < x0 + w && b.x + b.w > x0 && b.y < y0 + hh && b.y + b.h > y0) this.sel.add(i.id); }
          this.drawBar();
        },
      };
    }
    const poly = [x, y];
    this.overlay = () => {
      const g = this.g; g.beginPath(); for (let k = 0; k < poly.length; k += 2) g.lineTo(poly[k], poly[k + 1]); g.closePath();
      g.fillStyle = g.strokeStyle = inkColor('blue'); g.globalAlpha = 0.08; g.fill(); g.globalAlpha = 1; g.lineWidth = 1.5 / this.view.z; g.setLineDash([4 / this.view.z, 4 / this.view.z]); g.stroke(); g.setLineDash([]);
    };
    return {
      move: (_, x, y) => { poly.push(x, y); this.redraw(); }, cancel: () => { this.overlay = null; },
      up: () => {
        if (!more) this.sel.clear();
        if (poly.length < 8) { if (this.doubleTap(tapAt)) { const sh = this.thing(x, y); if (sh?.t === 'shape' && isClosed(sh.kind)) { this.sel = new Set([sh.id]); this.editShape(sh.id); } else this.addCard(x, y); } else if (page) for (const i of this.items) { const b = bounds(i); if (i === page || (i.t !== 'edge' && i.t !== 'pdf' && contains(page, b.x + b.w / 2, b.y + b.h / 2))) this.sel.add(i.id); } this.drawBar(); return; }
        for (const i of this.items) if (!i.fixed && lassoed(poly, i)) this.sel.add(i.id);
        this.drawBar();
      },
    };
  }
  private doubleTap([x, y]: number[]) {
    const now = performance.now(), l = this.lastTap, yes = now - l.t < 380 && Math.hypot(x - l.x, y - l.y) < 14;
    this.lastTap = { t: yes ? 0 : now, x, y };
    return yes;
  }
  private activate(i: Item, e: PointerEvent) {
    if (i.t === 'card') this.edit(i.id);
    else if (i.t === 'shape' && isClosed(i.kind) && !i.frame && !i.link) this.editShape(i.id);
    else if (i.t === 'doc') this.edit(i.id);
    else if (i.t === 'note') this.hooks.open(i.note);
    else if (i.t === 'file') { if (this.hooks.canEdit(i.name)) this.hooks.editFile(i); else this.saveFile(i); }
    else if (i.link) this.hooks.open(i.link);
    else this.followIn(e);
  }
  /** Links inside cards sit under the ink layer, so look them up by position. */
  private followIn(e: PointerEvent) {
    const a = document.elementsFromPoint(e.clientX, e.clientY).map(n => n.closest('a')).find(Boolean);
    if (a) { this.sel.clear(); a.click(); }
  }

  async addTable() {
    const key = this.key, text = await this.hooks.table();
    if (!text || key !== this.key) return;
    const cols = text.slice(0, text.indexOf('\n')).split(/(?<!\\)\|/).length - 2, w = Math.max(260, Math.min(760, cols * 140));
    this.setTool('select');
    this.insert([{ id: uid(), t: 'card', x: this.view.x + this.el.clientWidth / 2 / this.view.z - w / 2, y: this.view.y + this.el.clientHeight / 2 / this.view.z - 80, w, h: 160, c: 'ink', text }]);
  }
  private edit(id: string, before = this.items, asText = false) {
    const i = this.items.find(i => i.id === id);
    if (i?.t !== 'card' && i?.t !== 'doc') return;
    this.commitEdit?.(); this.endCut?.();
    const was = i.t === 'card' ? i.text : this.textOf(i);
    const key = this.key, grid = i.t !== 'card' || asText || !i.text ? undefined : this.hooks.table(i.text);
    if (grid) {
      void grid.then(text => {
        if (key !== this.key) return;
        if (text === false) this.edit(id, undefined, true);
        else if (text) this.commit(this.items.map(x => (x.id === id ? { ...x, text } as Item : x)));
      });
      return;
    }
    this.sel.clear();
    const ta = h('textarea', { cls: 'card-edit', 'aria-label': 'Card text', placeholder: 'Markdown and [[links]] work here' });
    ta.value = was;
    ta.style.cssText = `left:${i.x}px;top:${i.y}px;width:${i.w}px`;
    const grow = () => { ta.style.height = '0'; ta.style.height = Math.max(48, ta.scrollHeight) + 'px'; };
    const node = this.nodes.get(id)?.el;
    if (node) node.style.visibility = 'hidden';
    const done = () => {
      if (!this.commitEdit) return;
      this.commitEdit = null;
      const text = ta.value.trim();
      ta.remove();
      if (node) node.style.visibility = '';
      if (text === was && text) return;
      // A part of the page is written into the page; the canvas only shows it.
      if (i.t === 'doc') { if (text !== was) { this.hooks.page(setPart(this.md, i.part, text)); this.emit(); } this.redraw(); return; }
      const next = text ? this.items.map(x => (x.id === id ? { ...i, text } : x)) : this.items.filter(x => x.id !== id);
      if (!text && !before.some(x => x.id === id)) { const ids = new Set(before.map(x => x.id)); this.items = this.items.filter(x => ids.has(x.id)); this.sync(); this.redraw(); return; }
      this.commit(next, before);
    };
    this.commitEdit = done;
    ta.addEventListener('input', e => {
      if ((e as InputEvent).data === '=') { const at = ta.selectionStart, r = answer(ta.value.slice(ta.value.lastIndexOf('\n', at - 1) + 1, at)); if (r) { ta.setRangeText(r, at, at, 'end'); } }
      grow();
    }); ta.addEventListener('blur', done);
    ta.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) { done(); this.el.focus(); } });
    this.over.append(ta); grow();
    ta.focus({ preventScroll: true });
    this.redraw();
  }
  finishEditing() { this.commitEdit?.(); this.endCut?.(); }

  // ---- the page on the canvas ----------------------------------------------
  /** What moves with the selection: a frame takes along what lies inside it. */
  /** What is chosen takes the rest of its group along. */
  private whole() {
    const groups = new Set(this.selected().map(i => i.grp).filter(Boolean));
    if (groups.size) for (const i of this.items) if (i.grp && groups.has(i.grp) && !i.fixed) this.sel.add(i.id);
  }
  /** Move the chosen items, each by its own amount. */
  private shift(by: [number, number][], which: Item[]) { const m = new Map(which.map((i, k) => [i.id, by[k]])); this.commit(this.items.map(i => { const d = m.get(i.id); return d && (d[0] || d[1]) ? translate(i, d[0], d[1]) : i; })); }
  private arrangeMenu(at: HTMLElement) {
    const s = this.selected().filter(i => i.t !== 'edge'), boxes = s.map(bounds), ids = new Set(s.map(i => i.id)), grouped = s.some(i => i.grp);
    const al = (how: Align, label: string) => ({ label, run: () => this.shift(align(boxes, how), s) });
    menu(at, [{ label: 'Bring to the front', run: () => this.commit([...this.items.filter(i => !ids.has(i.id)), ...this.items.filter(i => ids.has(i.id))]) },
      { label: 'Send to the back', run: () => this.commit([...this.items.filter(i => ids.has(i.id)), ...this.items.filter(i => !ids.has(i.id))]) },
      ...(s.length > 1 ? [al('left', 'Align the left edges'), al('centre', 'Align the middles, left to right'), al('right', 'Align the right edges'), al('top', 'Align the upper edges'), al('middle', 'Align the middles, top to bottom'), al('bottom', 'Align the lower edges')] : []),
      ...(s.length > 2 ? [{ label: 'Space evenly, left to right', run: () => this.shift(distribute(boxes, true), s) }, { label: 'Space evenly, top to bottom', run: () => this.shift(distribute(boxes, false), s) }] : []),
      ...(s.length > 1 ? [{ label: 'Group', run: () => { const g = uid(); this.commit(this.items.map(i => (ids.has(i.id) ? { ...i, grp: g } : i))); } }] : []),
      ...(grouped ? [{ label: 'Ungroup', run: () => { const gs = new Set(s.map(i => i.grp)); this.commit(this.items.map(i => (i.grp && gs.has(i.grp) ? { ...i, grp: undefined } : i))); } }] : []),
      ...(s.some(i => i.t === 'shape' && isClosed(i.kind)) ? [{ label: 'Turn a quarter to the right', run: () => this.commit(this.items.map(i => (ids.has(i.id) && i.t === 'shape' && isClosed(i.kind) ? { ...i, rot: ((((i.rot ?? 0) + 90 + 540) % 360) - 180) || undefined } : i))) },
        ...(s.some(i => i.t === 'shape' && i.rot) ? [{ label: 'Stand upright again', run: () => this.commit(this.items.map(i => (ids.has(i.id) && i.t === 'shape' ? { ...i, rot: undefined } : i))) }] : [])] : []),
      { label: s.length > 1 ? 'Lay these out as a flow, downwards' : 'Lay out all that arrows join, downwards', run: () => this.layOut(false) }, { label: s.length > 1 ? 'Lay these out as a flow, to the right' : 'Lay out all that arrows join, to the right', run: () => this.layOut(true) },
      { label: 'Keep as a component…', run: () => void this.keepPart() },
      { label: 'Snap to other things and to the grid while moving', on: this.prefs.snap !== false, run: () => { this.prefs.snap = this.prefs.snap === false; this.savePrefs(); } }]);
  }
  /** Lay a diagram out by itself: what is chosen if that is more than one thing, else everything an arrow joins. */
  private layOut(across: boolean) {
    const edges = this.items.filter((i): i is Edge => i.t === 'edge'), joined = new Set(edges.flatMap(e => [e.from, e.to])), chosen = this.selected().filter(i => i.t !== 'edge' && i.t !== 'stroke');
    const which = (chosen.length > 1 ? chosen : this.items.filter(i => joined.has(i.id))).filter(i => !i.fixed && i.t !== 'edge');
    if (which.length < 2) { toast('There is nothing to lay out: join things with arrows first, or choose several.'); return; }
    const ids = new Set(which.map(i => i.id)), boxes = new Map(which.map(i => [i.id, bounds(i)])), all = union([...boxes.values()])!;
    const at = flow(which.map(i => ({ id: i.id, w: boxes.get(i.id)!.w, h: boxes.get(i.id)!.h })), edges.map(e => [e.from, e.to]), { across, x: all.x, y: all.y });
    this.commit(this.items.map(i => { const to = at.get(i.id), b = boxes.get(i.id); return to && b ? translate(i, to.x - b.x, to.y - b.y) : i.t === 'edge' && i.via && ids.has(i.from) && ids.has(i.to) ? { ...i, via: undefined } : i; }));
    this.sel = new Set(which.map(i => i.id)); this.redraw();
  }
  private shapeMenus(at: HTMLElement, what: 'shape' | 'fill' | 'line') {
    const s = this.selected().filter((i): i is Shape => i.t === 'shape'), one = s[0]; if (!one) return;
    const set = (p: Partial<Shape>) => this.commit(this.items.map(i => (this.sel.has(i.id) && i.t === 'shape' ? { ...i, ...p } : i)));
    menu(at, what === 'shape' ? CLOSED.map(k => ({ label: SHAPE_NAMES[k], on: one.kind === k, run: () => this.commit(this.items.map(i => (this.sel.has(i.id) && i.t === 'shape' && isClosed(i.kind) ? { ...i, kind: k } : i))) }))
      : what === 'fill' ? [{ label: 'No fill', on: !one.fill && !one.fc, run: () => set({ fill: undefined, fc: undefined }) }, { label: 'A tint of its line', on: !!one.fill && !one.fc, run: () => set({ fill: true, fc: undefined }) },
        ...FILLS.map(c => ({ label: c[0].toUpperCase() + c.slice(1), on: one.fc === c, run: () => set({ fc: c, fill: undefined }) }))]
      : [{ label: 'Solid', on: !one.dash, run: () => set({ dash: undefined }) }, { label: 'Dashed', on: !!one.dash, run: () => set({ dash: true }) },
        ...[1.5, 2.5, 4, 6].map(w => ({ label: `Width ${w}`, on: one.sw === w, run: () => set({ sw: w }) }))]);
  }
  private carried(items: Item[]): Set<string> {
    const out = new Set(this.sel), frames = items.filter(i => this.sel.has(i.id) && i.t === 'shape' && i.frame).map(bounds);
    if (frames.length) for (const i of items) { if (i.t === 'edge' || i.fixed) continue; const b = bounds(i); if (frames.some(f => contains(f, b.x + b.w / 2, b.y + b.h / 2))) out.add(i.id); }
    return out;
  }
  private pageMenu(at: HTMLElement, i: Card | Doc) {
    const link = { label: 'Copy a link to it', icon: 'links', run: () => this.copyLink(i.id) };
    if (i.t === 'card') { menu(at, [{ label: 'Show in the page too', icon: 'doc', run: () => this.toPage(i) }, link]); return; }
    const n = this.parts.findIndex(p => p.id === i.part), move = (by: -1 | 1) => () => { this.hooks.page(movePart(this.md, i.part!, by)); this.drawBar(); this.redraw(); };
    menu(at, [{ label: 'Open in the page', icon: 'open', run: () => this.hooks.openPage() }, { label: 'Cut in two…', icon: 'minus', run: () => this.cut(i) },
      ...(i.part && n > 1 ? [{ label: 'Earlier in the page', icon: 'prev', run: move(-1) }] : []), ...(i.part && n < this.parts.length - 1 ? [{ label: 'Later in the page', icon: 'next', run: move(1) }] : []),
      ...(i.part ? [{ label: 'Join with the part before it', icon: 'both', run: () => { this.hooks.page(joinPart(this.md, i.part!)); this.emit(); this.drawBar(); this.redraw(); } }, { label: 'Keep on the canvas only', icon: 'card', run: () => this.offPage(i) }] : []), link]);
  }
  private copyLink(id: string) { void navigator.clipboard.writeText(`[[${baseName(this.key)}#^${id}]]`).then(() => toast('A link to it is in the clipboard. Paste it into any note.'), () => toast('The clipboard is not available here.')); }
  /** A card becomes a part of the page: its text moves into the page, and it stays where it is on the canvas. */
  private toPage(card: Card) {
    const part = uid().slice(0, 8), md = addPart(this.md, part, card.text);
    if (md === this.md) { toast('Write something on the card first.'); return; }
    const { text: _text, c, t: _t, ...rest } = card;
    this.items = this.items.map(x => (x.id === card.id ? { ...rest, t: 'doc', part, ...(c !== 'ink' && { c }) } : x));
    this.undos = []; this.redos = [];
    this.hooks.page(md); this.sync(); this.emit(); this.selBar.dataset.k = ''; this.drawBar(); this.redraw();
    toast('It is at the end of the page now.', { label: 'Open the page', run: () => this.hooks.openPage() });
  }
  /** A part leaves the page and stays as a card. */
  private offPage(doc: Doc) {
    const r = doc.part ? takePart(this.md, doc.part) : null;
    if (!r) return;
    const { part: _part, c, t: _t, ...rest } = doc;
    this.items = this.items.map(x => (x.id === doc.id ? { ...rest, t: 'card', text: r.text, c: c ?? 'ink' } : x));
    this.undos = []; this.redos = [];
    this.hooks.page(r.md); this.sync(); this.emit(); this.selBar.dataset.k = ''; this.drawBar(); this.redraw();
  }
  /** Lines between the blocks of a part; a click on one begins a new part there. */
  private cut(i: Doc) {
    const part = this.parts.find(p => p.id === i.part), text = part?.text ?? '', starts = blockStarts(text, lex), lines = text.split('\n');
    if (!part || starts.length < 2) { toast('It holds one block only, so there is nothing to cut.'); return; }
    const cutAtBlock = (k: number) => {
      this.endCut?.();
      const id = uid().slice(0, 8), md = cutAt(this.md, part.from + starts[k], id);
      if (!md) { toast('It cannot be cut there.'); return; }
      this.hooks.page(md);
      // The new part goes right under what is left of this one.
      const top = this.items.find(x => x.id === i.id), low = this.items.find(x => x.t === 'doc' && x.part === id);
      if (top?.t === 'doc' && low?.t === 'doc') { this.items = this.items.map(x => (x === low ? { ...low, x: top.x, y: top.y + top.h + 16, w: top.w } : x)); this.sync(); }
      this.sel = new Set(low ? [low.id] : []); this.emit(); this.drawBar(); this.redraw();
    };
    const kids = [...(this.nodes.get(i.id)?.el.firstElementChild?.children ?? [])] as HTMLElement[];
    if (kids.length !== starts.length) { menu(this.selBar, starts.slice(1).map((s, k) => ({ label: `Before “${lines[s].replace(/^[#>\-*+\s]+/, '').slice(0, 44)}”`, run: () => cutAtBlock(k + 1) }))); return; }
    this.sel.clear();
    const marks = kids.slice(1).map((kid, k) => {
      const b = h('button', { type: 'button', cls: 'cutline', title: 'Cut here', 'aria-label': `Cut before “${kid.textContent!.trim().slice(0, 40)}”`, onclick: () => cutAtBlock(k + 1) }, icon('minus'));
      b.style.cssText = `left:${i.x}px;top:${i.y + (kids[k].offsetTop + kids[k].offsetHeight + kid.offsetTop) / 2 - 11}px;width:${i.w}px`;
      return b;
    });
    this.over.append(...marks);
    this.endCut = () => { for (const m of marks) m.remove(); this.endCut = null; };
    this.redraw(); toast('Click a line to cut the part there. Escape leaves it whole.');
  }
  /** A frame around the selection, shown in the page where its link stands. */
  private frameSel() {
    const s = this.selected(), box = this.selBox();
    if (!box) return;
    let id = s.length === 1 && s[0].t === 'shape' && s[0].frame ? s[0].id : '';
    if (!id) {
      id = uid();
      const n = this.items.filter(i => i.t === 'shape' && i.frame).length + 1, f: Shape = { id, t: 'shape', kind: 'rect', frame: true, label: `Frame ${n}`, x: box.x - 24, y: box.y - 36, w: box.w + 48, h: box.h + 60, c: 'ink', sw: 1.5 };
      this.commit([f, ...this.items]); this.sel = new Set([id]);
    }
    if (this.md.includes(`#^${id}]]`)) { toast('This frame is in the page already.', { label: 'Open the page', run: () => this.hooks.openPage() }); return; }
    const md = this.md.trimEnd();
    this.hooks.page(`${md}${md ? '\n\n' : ''}![[#^${id}]]\n`); this.selBar.dataset.k = ''; this.redraw();
    toast('The frame is shown at the end of the page. Move its line there to where you want it.', { label: 'Open the page', run: () => this.hooks.openPage() });
  }

  // ---- selection commands --------------------------------------------------
  private remove() { if (this.sel.size) this.commit(this.items.filter(i => !this.sel.has(i.id))); }
  private clone(items: Item[], dx: number, dy: number): Item[] {
    const ids = new Map(items.map(i => [i.id, uid()])), lgs = new Map<string, string>();
    return items.filter(i => i.t !== 'doc').map(i => {
      const n = { ...translate(i, dx, dy), id: ids.get(i.id)! };
      if (n.lg) { if (!lgs.has(n.lg)) lgs.set(n.lg, uid()); n.lg = lgs.get(n.lg); }
      if (n.t === 'edge') { n.from = ids.get(n.from) ?? ''; n.to = ids.get(n.to) ?? ''; }
      return n;
    });
  }
  /** Selected items plus the connectors that run between them. */
  private withEdges() { return this.items.filter(i => this.sel.has(i.id) || (i.t === 'edge' && this.sel.has(i.from) && this.sel.has(i.to))); }
  private insert(items: Item[]) { this.sel = new Set(items.map(i => i.id)); this.add(...items); }
  /** Put copies of items from elsewhere in the middle of the view. */
  place(items: Item[]) {
    const box = union(items.filter(i => i.t !== 'edge' && i.t !== 'doc').map(bounds));
    if (!box) return;
    const w = this.el.clientWidth / 2 / this.view.z, hh = this.el.clientHeight / 2 / this.view.z;
    this.setTool('select'); this.insert(this.clone(items, this.view.x + w - box.x - box.w / 2, this.view.y + hh - box.y - box.h / 2));
  }
  private duplicate() { if (this.sel.size) this.insert(this.clone(this.withEdges(), 24, 24)); }
  /** Change the chosen arrows, and draw the next ones the same way. */
  private patchEdge(p: EdgeStyle) {
    this.prefs.edge = { ...this.prefs.edge, ...p }; localStorage.setItem('inkmap.tools', JSON.stringify(this.prefs));
    this.commit(this.items.map(i => (this.sel.has(i.id) && i.t === 'edge' ? { ...i, ...p } : i)));
  }
  private edgeMenus(at: HTMLElement, what: 'line' | 'ends', now: EdgeStyle, set: (p: EdgeStyle) => void) {
    menu(at, what === 'line' ? [...EDGE_KINDS.map(([k, label]) => ({ label, on: (now.kind ?? 'curve') === k, run: () => set({ kind: k === 'curve' ? undefined : k }) })), { label: 'Dashed', on: !!now.dash, run: () => set({ dash: now.dash ? undefined : true }) }]
      : [...EDGE_HEADS.map(([k, label]) => ({ label, on: (now.heads ?? 'end') === k, run: () => set({ heads: k === 'end' ? undefined : k }) })), ...EDGE_LOOKS.map(([k, label]) => ({ label, on: (now.head ?? 'open') === k, run: () => set({ head: k === 'open' ? undefined : k }) }))]);
  }
  private patch(p: Partial<Item>) { this.commit(this.items.map(i => (this.sel.has(i.id) ? ({ ...i, ...p } as Item) : i))); }
  private async linkSel() {
    const key = this.key, ids = new Set(this.sel), to = await this.hooks.pick('Link this to a note');
    if (to && key === this.key) { this.sel = ids; this.patch({ link: to, lg: uid() }); }
  }
  private async captionSel() {
    const key = this.key, ids = new Set(this.sel), label = await this.hooks.caption(this.selected().find(i => i.label)?.label ?? '');
    if (label !== null && key === this.key) { this.sel = ids; this.patch({ label: label || undefined }); }
  }
  private async extractSel() {
    const key = this.key, items = this.withEdges().filter(i => i.t !== 'doc'), box = union(items.filter(i => i.t !== 'edge').map(bounds));
    if (!box) return;
    const path = await this.hooks.extract(items);
    if (!path || key !== this.key) return;
    const gone = new Set(items.map(i => i.id));
    this.commit([...this.items.filter(i => !gone.has(i.id)), { id: uid(), t: 'note', x: box.x, y: box.y, w: 240, h: 170, note: path }]);
  }
  private async readSel() {
    const key = this.key, items = this.selected(), box = this.selBox(), text = await this.hooks.read(items);
    if (!text || !box || key !== this.key) return;
    this.insert([{ id: uid(), t: 'card', x: box.x, y: box.y + box.h + 24, w: Math.max(240, Math.min(520, box.w)), h: 60, text, c: 'ink' }]);
  }
  private markSel(at: HTMLElement) {
    const now = this.selected()[0]?.mark;
    menu(at, [...this.hooks.marks().map(([m, name]) => ({ label: `${m}  ${name}`, on: now === m, run: () => this.markItems(m) })), ...(now ? [{ label: 'No marker', icon: 'close', run: () => this.markItems('') }] : [])]);
  }
  /** Set or take off the marker of the selection. Returns false if nothing is selected. */
  markItems(mark: string): boolean {
    const s = this.selected().filter(i => i.t !== 'edge');
    if (!s.length) return false;
    // A line of writing is many strokes; only its first carries the marker.
    const lead = s.reduce((a, b) => (bounds(b).x < bounds(a).x ? b : a)), on = mark && !s.some(i => i.mark === mark);
    this.commit(this.items.map(i => (this.sel.has(i.id) && i.t !== 'edge' ? { ...i, mark: on && i === lead ? mark : undefined } : i)));
    return true;
  }
  private saveFile(i: { src: string; name: string }) { h('a', { href: '/vault/' + i.src, download: i.name }).click(); }
  private async cropSel() {
    const key = this.key, i = this.selected()[0];
    if (i?.t !== 'image') return;
    const r = await this.hooks.crop(i.src);
    if (r && key === this.key) this.commit(this.items.map(x => (x.id === i.id ? { ...i, src: r.src, w: Math.round(i.w * r.w), h: Math.round(i.h * r.h) } : x)));
  }
  private sayWhen() { const s = this.selected().find(i => i.at || i.rec), m = s && momentOf(s, this.board.audio); if (m) this.hooks.hear(m.r, Math.max(0, m.ms - 3000)); }
  private placeSelBar(box: Box | null) {
    const show = this.sel.size > 0 && !this.action && !this.commitEdit;
    this.selBar.hidden = !show;
    if (!show) { this.selBar.dataset.k = ''; return; }
    const s = this.selected(), link = s.find(i => i.link)?.link ?? (s.length === 1 && s[0].t === 'note' ? s[0].note : undefined);
    const k = s.map(i => i.id).join() + link;
    if (this.selBar.dataset.k !== k) {
      this.selBar.dataset.k = k;
      const pic = s.length === 1 ? s[0] : undefined, heard = s.some(i => (i.at || i.rec) && momentOf(i, this.board.audio));
      const linked = s.some(i => i.link), edge = s.every(i => i.t === 'edge');
      const shapes = s.length > 0 && s.every(i => i.t === 'shape' && !i.frame), closed = shapes && s.every(i => i.t === 'shape' && isClosed(i.kind));
      this.selBar.replaceChildren(...[
        heard && h('button', { type: 'button', onclick: () => this.sayWhen() }, icon('play'), 'Hear this'),
        pic?.t === 'file' && this.hooks.canEdit(pic.name) && h('button', { type: 'button', title: 'Open this file in its editor, inside InkMap', onclick: () => this.hooks.editFile(pic) }, icon('doc'), 'Edit'),
        pic?.t === 'file' && h('button', { type: 'button', title: pic.pic ? 'Show the file as a plain card again' : 'Show the document small: a picture of its first page that can be sized', onclick: () => void this.miniFile(pic.id, !pic.pic) }, icon('fit'), pic.pic ? 'As a card' : 'As a small page'),
        pic?.t === 'file' && h('button', { type: 'button', onclick: () => this.saveFile(pic) }, icon('keep'), 'Save file'),
        link && h('button', { type: 'button', onclick: () => this.hooks.open(link) }, icon('open'), `Open ${link.split('/').pop()}`),
        !edge && (linked ? h('button', { type: 'button', onclick: () => this.patch({ link: undefined, lg: undefined }) }, 'Unlink') : h('button', { type: 'button', onclick: () => this.linkSel() }, icon('links'), 'Link')),
        pic && (pic.t === 'card' || pic.t === 'doc') && h('button', { type: 'button', title: pic.t === 'card' ? 'This card is on the canvas only' : 'This is a part of the page', onclick: (e: MouseEvent) => this.pageMenu(e.currentTarget as HTMLElement, pic) }, icon('doc'), pic.t === 'card' ? 'Canvas only' : 'In the page'),
        !edge && !(pic && (pic.t === 'card' || pic.t === 'doc')) && iconBtn('doc', 'Show this in the page, as a frame', () => this.frameSel()),
        shapes && closed && s.length === 1 && h('button', { type: 'button', title: 'Write in the shape (Enter, or a double click)', onclick: () => this.editShape(s[0].id) }, icon('text'), 'Text'),
        shapes && closed && h('button', { type: 'button', title: 'Another shape', onclick: (e: MouseEvent) => this.shapeMenus(e.currentTarget as HTMLElement, 'shape') }, 'Shape'),
        shapes && closed && h('button', { type: 'button', title: 'What fills it', onclick: (e: MouseEvent) => this.shapeMenus(e.currentTarget as HTMLElement, 'fill') }, 'Fill'),
        shapes && h('button', { type: 'button', title: 'Solid or dashed, and how wide', onclick: (e: MouseEvent) => this.shapeMenus(e.currentTarget as HTMLElement, 'line') }, 'Line'),
        !edge && h('button', { type: 'button', title: 'Order, alignment, spacing, groups and snapping', onclick: (e: MouseEvent) => this.arrangeMenu(e.currentTarget as HTMLElement) }, 'Arrange'),
        edge && h('button', { type: 'button', title: 'Curved, straight or in right angles; dashed', onclick: (e: MouseEvent) => this.edgeMenus(e.currentTarget as HTMLElement, 'line', this.selected().find(i => i.t === 'edge') ?? {}, p => this.patchEdge(p)) }, 'Line'),
        edge && h('button', { type: 'button', title: 'Where the arrow heads are', onclick: (e: MouseEvent) => this.edgeMenus(e.currentTarget as HTMLElement, 'ends', this.selected().find(i => i.t === 'edge') ?? {}, p => this.patchEdge(p)) }, 'Ends'),
        edge && h('button', { type: 'button', title: 'Let the arrow point the other way', onclick: () => this.commit(this.items.map(i => (this.sel.has(i.id) && i.t === 'edge' ? { ...i, from: i.to, to: i.from, sa: i.sb, sb: i.sa } : i))) }, 'Turn round'),
        edge && h('button', { type: 'button', title: 'Take out the points the arrow passes through', onclick: () => this.commit(this.items.map(i => (this.sel.has(i.id) && i.t === 'edge' && i.via ? { ...i, via: undefined } : i))) }, 'Straighten'),
        edge && iconBtn('label', 'Write on the arrow', () => this.captionSel()),
        !edge && iconBtn('label', pic?.t === 'shape' && pic.frame ? 'Name the frame' : 'Add a caption so search can find it', () => this.captionSel()),
        !edge && iconBtn('star', 'Marker', e => this.markSel(e.currentTarget as HTMLElement)),
        pic?.t === 'image' && iconBtn('crop', 'Crop', () => this.cropSel()),
        s.every(i => i.t === 'image' || i.t === 'pdf' || i.t === 'shape') && iconBtn('pin', 'Fix in place as background', () => { this.patch({ fixed: true }); this.sel.clear(); this.redraw(); }),
        s.some(i => i.t === 'stroke' && i.tool === 'pen') && iconBtn('text', 'Turn handwriting into text', () => this.readSel()),
        !edge && iconBtn('extract', 'Move to its own note', () => this.extractSel()),
        !edge && iconBtn('copy', 'Duplicate', () => this.duplicate()),
        iconBtn('trash', 'Delete', () => this.remove()),
      ].filter((x): x is HTMLButtonElement => !!x));
    }
    const { x, y, z } = this.view, W = this.el.clientWidth, w = this.selBar.offsetWidth;
    const cx = box ? (box.x + box.w / 2 - x) * z : W / 2, top = box ? (box.y - y) * z - 58 : 70, low = box ? (box.y + box.h - y) * z + 18 : 70;
    this.selBar.style.left = `${Math.max(8, Math.min(W - w - 8, cx - w / 2))}px`;
    const [least, most] = dense() ? [64, this.el.clientHeight - 56] : [10, this.el.clientHeight - 150];
    this.selBar.style.top = `${Math.max(least, Math.min(most, top < least ? low : top))}px`;
  }
  copy(e: ClipboardEvent, cut: boolean) {
    if (!this.sel.size) return;
    e.preventDefault(); e.clipboardData?.setData('text/plain', CLIP + JSON.stringify(this.withEdges()));
    if (cut) this.remove();
  }
  paste(e: ClipboardEvent) {
    const files = [...(e.clipboardData?.files ?? [])], text = e.clipboardData?.getData('text/plain') ?? '';
    const { x, y, z } = this.view, cx = x + this.el.clientWidth / 2 / z, cy = y + this.el.clientHeight / 2 / z;
    e.preventDefault();
    if (files.length) { void this.addFiles(files, cx, cy); return; }
    if (text.startsWith(CLIP)) {
      try {
        const items: Item[] = JSON.parse(text.slice(CLIP.length)), b = contentBox(items);
        if (b) { this.setTool('select'); this.insert(this.clone(items, cx - b.x - b.w / 2, cy - b.y - b.h / 2)); }
      } catch { /* not ours after all */ }
    } else if (text.trim()) this.insert([{ id: uid(), t: 'card', x: cx - 130, y: cy - 40, w: 260, h: 60, text, c: 'ink' }]);
  }
  /** Place every page of a PDF in a column, underneath everything else. */
  private async addPdf(f: File, x: number, y: number) {
    const key = this.key, got = await this.hooks.importPdf(f);
    if (!got || key !== this.key) return;
    const old = contentBox(this.items.filter(i => i.t === 'pdf'));
    let top = old ? old.y + old.h + 24 : y;
    const pages: PdfPage[] = got.pages.map((p, k) => { const it: PdfPage = { id: uid(), t: 'pdf', x: old ? old.x : x - p.w / 2, y: top, w: p.w, h: p.h, src: got.src, page: k + 1 }; top += p.h + 24; return it; });
    const n = this.items.filter(i => i.t === 'pdf').length;
    this.commit([...this.items.slice(0, n), ...pages, ...this.items.slice(n)]);
    const b = bounds(pages[0]), w = this.el.clientWidth, z = Math.min(1.5, (w - 60) / b.w);
    this.view = { z, x: b.x + b.w / 2 - w / 2 / z, y: b.y - 80 / z }; this.redraw();
  }
  /** Pictures and PDFs are shown, office files can be printed onto the canvas, and anything else is attached. */
  async addFiles(files: File[], x?: number, y?: number) {
    x ??= this.view.x + this.el.clientWidth / 2 / this.view.z; y ??= this.view.y + this.el.clientHeight / 2 / this.view.z;
    const key = this.key;
    for (const f of files) {
      if (key !== this.key) return;
      if (f.type === 'application/pdf' || /\.pdf$/i.test(f.name)) { await this.addPdf(f, x, y); continue; }
      if (/^image\/(png|jpeg|webp|gif|avif)$/.test(f.type)) continue;
      const src = await this.hooks.attach(f).catch(() => null);
      if (!src || key !== this.key) continue;
      this.setTool('select'); this.insert([{ id: uid(), t: 'file', x: x - 120, y: y - 30, w: 240, h: 60, src, name: f.name, size: f.size }]); y += 72;
      const pdf = await this.hooks.print(f);
      if (pdf && key === this.key) await this.addPdf(pdf, x, y);
    }
    for (const f of files.filter(f => /^image\/(png|jpeg|webp|gif|avif)$/.test(f.type))) {
      const src = await this.hooks.upload(f).catch(() => null);
      if (!src) continue;
      const im = new Image(); im.src = '/vault/' + src; await im.decode().catch(() => {});
      if (key !== this.key) return;
      const w = Math.min(420, im.naturalWidth || 300), hh = w * ((im.naturalHeight || 200) / (im.naturalWidth || 300));
      this.setTool('select');
      this.insert([{ id: uid(), t: 'image', x: x - w / 2, y: y - hh / 2, w, h: Math.round(hh), src }]);
      x += 30; y += 30;
    }
  }

  // ---- toolbar -------------------------------------------------------------
  setTool(t: Tool) { this.commitEdit?.(); this.prefs.tool = t; if (t !== 'select') this.sel.clear(); this.savePrefs(); }
  private savePrefs() { localStorage.setItem('inkmap.tools', JSON.stringify(this.prefs)); this.drawBar(); this.redraw(); }
  private insertMenu(at: HTMLElement) {
    const mid = (): [number, number] => [this.view.x + this.el.clientWidth / 2 / this.view.z, this.view.y + this.el.clientHeight / 2 / this.view.z];
    menu(at, [
      { label: 'Picture, PDF or any file…', icon: 'clip', run: () => { const f = h('input', { type: 'file', multiple: true, onchange: () => void this.addFiles([...(f.files ?? [])], ...mid()) }); f.click(); } },
      { label: 'A component: flowchart, classes, systems, your own…', icon: 'catalog', run: () => this.setLib({ open: true }) },
      { label: 'A new page of the canvas', icon: 'doc', run: () => this.addPage() },
      { label: 'Table…', icon: 'table', run: () => void this.addTable() },
      { label: 'A draw.io diagram…', icon: 'import', run: () => { const f = h('input', { type: 'file', accept: '.drawio,.xml,application/xml,text/xml', onchange: async () => {
        const file = f.files?.[0], key = this.key; if (!file) return;
        try {
          const xml = await unpackDrawio(await file.text()), sheets = fromDrawioPages(xml).filter(s => s.items.some(i => i.t !== 'edge'));
          // A file of several pages brings them in as pages of this canvas.
          if (sheets.length > 1) { if (key !== this.key) return; const last = sheets.at(-1)!; for (const s of sheets.slice(0, -1)) { const had = this.board.pages ?? [], first: Sheet = { id: uid(), name: 'Page 1', items: [] }, pages = had.length ? had : [first]; this.board = { ...this.board, cur: had.length ? this.curPage() : first.id, pages: [...pages, { id: uid(), name: s.name, items: s.items }] }; } this.addPage(last.items, last.name); const made = this.board.pages!; this.setPages([...made.filter(p => p.id !== this.curPage()), made.find(p => p.id === this.curPage())!]); toast(`${sheets.length} pages came in.`); return; }
          const items = fromDrawio(xml), box = union(items.filter(i => i.t !== 'edge').map(bounds));
          if (!box) { toast('No diagram was found in this file. InkMap reads files saved by draw.io (diagrams.net).'); return; }
          if (key !== this.key) return;
          const [x, y] = mid(); this.setTool('select'); this.insert(items.map(i => translate(i, x - box.x - box.w / 2, y - box.y - box.h / 2)));
          toast(`${items.filter(i => i.t !== 'edge').length} shapes and ${items.filter(i => i.t === 'edge').length} arrows came in.`);
        } catch (e) { toast(`This file could not be read: ${e instanceof Error ? e.message : String(e)}`); }
      } }); f.click(); } },
      { label: 'Another note…', icon: 'note', run: async () => { const key = this.key, note = await this.hooks.pick('Place a note on the canvas'); if (note && key === this.key) { const [x, y] = mid(); this.setTool('select'); this.insert([{ id: uid(), t: 'note', x: x - 120, y: y - 85, w: 240, h: 170, note }]); } } },
      { label: 'Laser pointer' + this.hooks.keys.hint('laser'), icon: 'laser', on: this.prefs.tool === 'laser', run: () => this.setTool('laser') },
      { label: 'Make room' + this.hooks.keys.hint('room'), icon: 'room', on: this.prefs.tool === 'room', run: () => this.setTool('room') },
      { label: 'This note’s page', icon: 'doc', run: () => { const b = this.items; this.addDoc(true); if (this.items !== b) this.commit(this.items, b); this.fit(); } },
    ]);
  }
  private usePreset(s: Preset) { this.prefs[s.tool] = { c: s.c, w: s.w, nib: s.nib }; this.setTool(s.tool); }
  private presetMenu(at: HTMLElement, k: number) {
    const p = this.prefs, t = p.tool === 'marker' ? 'marker' : 'pen';
    menu(at, [
      { label: 'Replace with the current pen', icon: t, run: () => { p.saved[k] = { tool: t, ...p[t] }; this.savePrefs(); } },
      { label: 'Remove', icon: 'trash', run: () => { p.saved.splice(k, 1); this.savePrefs(); } },
    ]);
  }
  private placesMenu(at: HTMLElement) {
    const places = this.board.places ?? [], set = (v: Place[]) => { this.board = { ...this.board, places: v }; this.emit(); };
    menu(at, [
      ...places.map(p => ({ label: p.name, icon: 'place', run: () => { const w = this.el.clientWidth, hh = this.el.clientHeight; this.fitted = false; this.view = { z: p.z, x: p.x - w / 2 / p.z, y: p.y - hh / 2 / p.z }; this.redraw(); } })),
      { label: 'Remember this spot…', icon: 'plus', run: async () => {
        const key = this.key, { x, y, z } = this.view, at = { x: x + this.el.clientWidth / 2 / z, y: y + this.el.clientHeight / 2 / z, z }, name = await this.hooks.placeName();
        if (name && key === this.key) set([...(this.board.places ?? []).filter(p => p.name !== name), { name, ...at }]);
      } },
      ...(places.length ? [{ label: 'Forget a spot…', icon: 'trash', run: () => menu(at, places.map(p => ({ label: `Forget “${p.name}”`, run: () => set(places.filter(x => x !== p)) }))) }] : []),
    ]);
  }
  private drawBar() {
    this.drawLib(); this.drawPages();
    const p = this.prefs, t = p.tool, picked = this.selected().filter(i => 'c' in i);
    const style = t === 'pen' || t === 'marker' || t === 'shape' ? p[t] : null;
    const color = style?.c ?? (picked[0] as { c?: string } | undefined)?.c;
    const colors = t === 'marker' ? ['yellow', 'green', 'pink', 'blue', 'orange', 'violet'] : ['ink', 'blue', 'red', 'green', 'orange', 'violet'];
    const sep = () => h('span', { cls: 'sep' });
    const parts: Node[] = TOOLS.map(([id, name]) => iconBtn(id, name + this.hooks.keys.hint(id), () => this.setTool(id), { 'aria-pressed': String(t === id) }));
    parts.push(iconBtn('plus', 'Insert', e => this.insertMenu(e.currentTarget as HTMLElement)));
    // What belongs to the chosen tool stands in a row of its own, so the tools themselves never move.
    const opts: Node[] = [];
    if (t === 'pen' || t === 'marker') {
      opts.push(sep(), ...p.saved.map((s, k) => {
        const b = h('button', { type: 'button', cls: 'preset', title: `Saved ${s.tool} (${k + 1}). Right-click to change it.`, 'aria-label': `Saved ${s.tool} ${k + 1}: ${s.c}, width ${s.w}`, 'aria-pressed': String(s.tool === t && s.c === p[t].c && s.w === p[t].w),
          onclick: () => this.usePreset(s), oncontextmenu: (e: Event) => { e.preventDefault(); this.presetMenu(b, k); } }, h('i'));
        b.style.setProperty('--sw', inkColor(s.c)); b.style.setProperty('--pw', `${Math.max(2, Math.min(12, s.tool === 'marker' ? s.w / 2 : s.w))}px`); b.style.setProperty('--po', s.tool === 'marker' ? '.45' : '1');
        return b;
      }));
      if (p.saved.length < 6 && !p.saved.some(s => s.tool === t && s.c === p[t].c && s.w === p[t].w)) opts.push(iconBtn('keep', 'Save this pen', () => { p.saved.push({ tool: t, ...p[t] }); this.savePrefs(); }));
    }
    if (style || picked.length) {
      opts.push(sep(), ...colors.map(c => { const b = h('button', { type: 'button', cls: 'swatch', title: c, 'aria-label': `Colour: ${c}`, 'aria-pressed': String(c === color), onclick: () => { if (style) { style.c = c; this.savePrefs(); } else this.patch({ c } as Partial<Item>); } }); b.style.setProperty('--sw', inkColor(c)); return b; }));
    }
    if (style || picked.length) {
      const own = color && !INKS[color] ? color : '#0a8f9c', pick = h('input', { type: 'color', cls: 'swatch any', title: 'Any colour', 'aria-label': 'Any colour', onchange: () => { if (style) { style.c = pick.value; this.savePrefs(); } else this.patch({ c: pick.value } as Partial<Item>); } });
      pick.value = own; pick.setAttribute('aria-pressed', String(color === own)); opts.push(pick);
    }
    if (t === 'pen') { const now = NIBS.find(n => n[0] === p.pen.nib)!; opts.push(sep(), h('button', { type: 'button', cls: 'txt', title: 'Kind of pen', onclick: (e: Event) => menu(e.currentTarget as HTMLElement, NIBS.map(([nib, label]) => ({ label, on: nib === p.pen.nib, run: () => { p.pen.nib = nib; this.savePrefs(); } }))) }, now[1])); }
    if (style) opts.push(sep(), ...WIDTHS[t as 'pen'].map((w, k) => { const dot = h('i'); dot.style.cssText = `width:${5 + k * 4}px;height:${5 + k * 4}px`; return h('button', { type: 'button', cls: 'ib width', title: `Width ${w}`, 'aria-label': `Width ${w}`, 'aria-pressed': String(style.w === w), onclick: () => { style.w = w; this.savePrefs(); } }, dot); }));
    if (t === 'shape') opts.push(sep(), ...SHAPES.map(([k, n]) => h('button', { type: 'button', cls: 'ib', title: n, 'aria-label': n, 'aria-pressed': String(p.shape.kind === k), onclick: () => { p.shape.kind = k; this.savePrefs(); } }, shapeIcon(k))));
    if (t === 'shape') opts.push(h('button', { type: 'button', cls: 'txt', title: 'Ready pieces of several shapes, and your own', onclick: () => this.setLib({ open: true }) }, 'More: components…'));
    if (t === 'shape') opts.push(iconBtn('fill', 'Fill', () => { p.shape.fill = !p.shape.fill; this.savePrefs(); }, { 'aria-pressed': String(p.shape.fill) }));
    if (t === 'connect') {
      const now = p.edge ?? {}, set = (e: EdgeStyle) => { p.edge = { ...p.edge, ...e }; this.savePrefs(); };
      opts.push(sep(), ...EDGE_KINDS.map(([k, label]) => h('button', { type: 'button', cls: 'txt', 'aria-pressed': String((now.kind ?? 'curve') === k), onclick: () => set({ kind: k === 'curve' ? undefined : k }) }, label)),
        h('button', { type: 'button', cls: 'txt', 'aria-pressed': String(!!now.dash), onclick: () => set({ dash: now.dash ? undefined : true }) }, 'Dashed'),
        h('button', { type: 'button', cls: 'txt', title: 'Where the arrow heads are', onclick: (e: MouseEvent) => this.edgeMenus(e.currentTarget as HTMLElement, 'ends', p.edge ?? {}, set) }, EDGE_HEADS.find(x => x[0] === (now.heads ?? 'end'))![1]));
    }
    if (t === 'eraser') opts.push(sep(), ...[false, true].map(w => h('button', { type: 'button', cls: 'txt', 'aria-pressed': String(p.whole === w), onclick: () => { p.whole = w; this.savePrefs(); } }, w ? 'Whole strokes' : 'Rub out')),
      ...[5, 9, 20, 44].map((r, k) => { const dot = h('i'); dot.style.cssText = `width:${5 + k * 4}px;height:${5 + k * 4}px`; return h('button', { type: 'button', cls: 'ib width', title: `Eraser size ${k + 1}`, 'aria-label': `Eraser size ${k + 1}`, 'aria-pressed': String(p.rub === r), onclick: () => { p.rub = r; this.savePrefs(); } }, dot); }),
      h('button', { type: 'button', cls: 'txt', title: 'Scribble over something with the pen to delete it', 'aria-pressed': String(p.scratch), onclick: () => { p.scratch = !p.scratch; this.savePrefs(); } }, 'Scratch out'));
    parts.push(sep(),
      iconBtn('undo', 'Undo (Ctrl+Z)', () => this.undo(), { disabled: !this.undos.length }), iconBtn('redo', 'Redo (Ctrl+Shift+Z)', () => this.undo(false), { disabled: !this.redos.length }),
      h('button', { type: 'button', cls: 'txt lib-open', title: 'Ready pieces for diagrams: flowchart, classes, systems, and your own', 'aria-pressed': String(!!this.prefs.lib?.open), onclick: () => this.setLib({ open: !this.prefs.lib?.open }) }, icon('catalog'), 'Components'),
      iconBtn('copy', 'Layers', e => this.layersMenu(e.currentTarget as HTMLElement), { 'aria-pressed': String(!!this.board?.layers?.length) }),
      iconBtn('place', 'Remembered spots', e => this.placesMenu(e.currentTarget as HTMLElement)),
      iconBtn('paper', 'Paper', e => menu(e.currentTarget as HTMLElement, [...PAPERS.map(([k, label]) => ({ label, on: this.board?.paper === k, run: () => { this.board = { ...this.board, paper: k }; localStorage.setItem('inkmap.paper', k); this.emit(); this.redraw(); } })),
        { label: 'Page colour…', icon: 'fill', run: () => menu(this.bar, TINTS.map(([c, label]) => ({ label, on: this.board.tint === c, run: () => { this.board = { ...this.board, tint: c }; this.emit(); this.redraw(); } }))) },
        ...(this.items.some(i => i.fixed) ? [{ label: 'Release fixed backgrounds', icon: 'pin', run: () => this.commit(this.items.map(i => (i.fixed ? { ...i, fixed: undefined } : i))) }] : [])])),
      iconBtn('finger', 'Draw with finger', () => { p.finger = !p.finger; this.savePrefs(); }, { 'aria-pressed': String(p.finger) }));
    if ((opts[0] as HTMLElement | undefined)?.className === 'sep') opts.shift();
    this.zoomBar.replaceChildren(iconBtn('minus', 'Smaller', () => this.zoomBy(1 / 1.25)), this.zoomText, iconBtn('plus', 'Larger', () => this.zoomBy(1.25)), iconBtn('fit', 'Fit everything' + this.hooks.keys.hint('fit'), () => this.fit()));
    this.bar.replaceChildren(h('div', { cls: 'row' }, ...parts), ...(opts.length ? [h('div', { cls: 'row opts' }, ...opts)] : []));
    this.el.dataset.tool = t;
  }
  /** Draw cards again, for example when a plugin that draws their blocks starts. */
  rerender() { this.nodes.forEach(n => n.el.remove()); this.nodes.clear(); this.sync(); this.redraw(); }
  /** Show changed shortcuts in the tooltips. */
  relabel() { this.drawBar(); }
  /** Store recordings without adding an undo step, so undoing ink never drops one. */
  setAudio(audio: Recording[]) { this.board = { ...this.board, audio: audio.length ? audio : undefined }; this.emit(); }
  setWatchers(w: string[]) { this.board = { ...this.board, watchers: w.length ? w : undefined }; this.emit(); }
  /** A file on the canvas was saved anew by its editor: its cards show the new one. Returns whether any did. */
  swapFile(from: string, to: string, name: string, size: number): boolean {
    const mini = this.items.filter(i => i.t === 'file' && i.src === from && i.pic).map(i => i.id);
    if (!this.items.some(i => i.t === 'file' && i.src === from)) return false;
    this.commit(this.items.map(i => (i.t === 'file' && i.src === from ? { ...i, src: to, name, size } : i)));
    // The small pages show the file as it is now.
    const key = this.key; void this.hooks.firstPage(name, to).then(p => { if (p && key === this.key) this.commit(this.items.map(i => (i.t === 'file' && mini.includes(i.id) ? { ...i, pic: p.pic } : i))); }).catch(() => {});
    return true;
  }
  /** Show a file card as the document small, with a picture of its first page, or as the plain card again. */
  async miniFile(id: string, on: boolean) {
    const it = this.items.find(i => i.id === id); if (!it || it.t !== 'file') return;
    if (!on) { this.commit(this.items.map(i => (i.id === id && i.t === 'file' ? { ...i, pic: undefined, w: 240, h: 60 } : i))); return; }
    const key = this.key, p = await this.hooks.firstPage(it.name, it.src);
    if (!p || key !== this.key) return;
    const w = Math.max(it.w, 220);
    this.commit(this.items.map(i => (i.id === id && i.t === 'file' ? { ...i, pic: p.pic, w, h: Math.round(w * p.ratio) + 30 } : i)));
  }
  /** Put a file of the note on the canvas as a small page. */
  async addMini(name: string, src: string, size: number) {
    const key = this.key, p = await this.hooks.firstPage(name, src);
    if (key !== this.key) return;
    const x = this.view.x + this.el.clientWidth / 2 / this.view.z, y = this.view.y + this.el.clientHeight / 2 / this.view.z, w = 240, hh = p ? Math.round(w * p.ratio) + 30 : 60;
    this.setTool('select'); this.insert([{ id: uid(), t: 'file', x: x - w / 2, y: y - hh / 2, w, h: hh, src, name, size, ...(p ? { pic: p.pic } : {}) }]);
  }
  setComments(comments: Board['comments']) { this.board = { ...this.board, comments: comments?.length ? comments : undefined }; this.emit(); }
  /** Store recognised text without adding an undo step. */
  setOcr(ocr: Board['ocr']) { this.board = { ...this.board, ocr }; this.emit(); }
  get idle() { return !this.action; }
  current(): { board: Board; strokes: Stroke[] } { return { board: this.board, strokes: this.items.filter((i): i is Stroke => i.t === 'stroke') }; }
  boxHTML(): Map<string, HTMLElement> { return new Map([...this.nodes].map(([id, n]) => [id, n.el])); }
}

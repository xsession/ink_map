export type Paper = 'dots' | 'grid' | 'lines' | 'plain';

interface Base {
  id: string;
  /** Items with the same value here are one group: they are chosen and moved together. */
  grp?: string;
  /** The layer it lies in, by its id; without one it lies in the lowest. `off` while that layer is hidden. */
  layer?: string; off?: true;
  /** Note this item points to; items sharing `lg` form one ink link. */
  link?: string;
  lg?: string;
  /** Typed caption, so handwriting can be found by search. */
  label?: string;
  /** Marker such as ⭐, shown beside the item and listed under Marked. */
  mark?: string;
  /** Fixed in place as background: the pen and the lasso pass over it. */
  fixed?: true;
  /** Written while a recording was played: its id and the position in milliseconds. */
  rec?: [id: string, ms: number];
  /** When it was made, in milliseconds since 1970. */
  at?: number;
}
/** `p` is flat: x, y, pressure, x, y, pressure... in world units. */
export type Nib = 'ball' | 'brush' | 'pencil';
export interface Stroke extends Base { t: 'stroke'; tool: 'pen' | 'marker'; nib?: Nib; c: string; w: number; p: number[]; sim?: boolean }
export type ShapeKind = 'rect' | 'round' | 'ellipse' | 'diamond' | 'pill' | 'para' | 'hex' | 'tri' | 'cyl' | 'doc' | 'note' | 'cloud' | 'line' | 'arrow';
/** For line and arrow, w/h are the signed vector to the end point. */
export interface Shape extends Base { t: 'shape'; kind: ShapeKind; x: number; y: number; w: number; h: number; c: string; sw: number; fill?: boolean;
  /** A colour of its own for the inside, the text written in its middle, and a dashed outline. */
  fc?: string; text?: string; dash?: true;
  /** How far it is turned about its middle, in degrees clockwise. */
  rot?: number;
  /** A frame: what lies inside it can be shown in the page. Its `label` is its name. */
  frame?: true }
/** Card and doc heights are measured from their content. */
export interface Card extends Base { t: 'card'; x: number; y: number; w: number; h: number; text: string; c: string }
/** A part of the page on the canvas. Without `part` it is the first one; otherwise the part that begins at the mark with this id. */
export interface Doc extends Base { t: 'doc'; x: number; y: number; w: number; h: number; part?: string; c?: string }
export interface Picture extends Base { t: 'image'; x: number; y: number; w: number; h: number; src: string }
export interface Portal extends Base { t: 'note'; x: number; y: number; w: number; h: number; note: string }
/** One page of a PDF kept in assets/. Page numbers start at 1. */
export interface PdfPage extends Base { t: 'pdf'; x: number; y: number; w: number; h: number; src: string; page: number }
/** Any other file, kept in assets/ under a random-looking name; `name` is the original one. */
export interface Attachment extends Base { t: 'file'; x: number; y: number; w: number; h: number; src: string; name: string; size: number; /** A picture of the file's first page, for a card that shows the document small. */ pic?: string }
/** The side of a box an arrow leaves from or arrives at: left, right, top, bottom. */
export type Side = 'l' | 'r' | 't' | 'b';
export type EdgeKind = 'curve' | 'straight' | 'elbow';
/**
 * An arrow from one item to another. Without `kind` it is a curve, without `heads` it has one arrow head at its end.
 * `sa` and `sb` fix the side it leaves from and arrives at; without them the sides follow where the items lie.
 * Its `label` stands at its middle.
 */
export interface Edge extends Base { t: 'edge'; from: string; to: string; c: string; kind?: EdgeKind; heads?: 'both' | 'none'; dash?: true; sa?: Side; sb?: Side;
  /** The look of its heads: an open angle without this, else a filled triangle, a diamond or a dot. */
  head?: 'block' | 'diamond' | 'dot';
  /** Points the line passes through on its way, in order. */
  via?: [number, number][] }

export type BoxItem = Card | Doc | Picture | Portal | PdfPage | Attachment;
export type Item = Stroke | Shape | BoxItem | Edge;
/** A recognised line of handwriting; `k` identifies the strokes it came from. */
export interface InkLine { k: string; text: string; conf: number; x: number; y: number; w: number; h: number }
/** A named spot on the canvas. */
export interface Place { name: string; x: number; y: number; z: number }
/** Sound recorded with a note. `at` is when it began; ink finds its moment through its own time. */
export interface Recording { id: string; src: string; at: number; ms: number; name?: string;
  /** Pauses: how far into the sound, and for how long. */
  gaps?: [ms: number, len: number][];
  /** Lines typed meanwhile: how far into the sound, and their text. */
  typed?: [ms: number, line: string][] }
/** One page of a canvas that has several: its name, and what lies on it while another page is shown. */
export interface Sheet { id: string; name: string; items: Item[]; layers?: Layer[] }
/** A layer of the canvas: what lies in it can be hidden, or kept from being changed. */
export interface Layer { id: string; name: string; hidden?: true; locked?: true }
/** A comment on a note, or on a passage of it: who wrote it and when; `done` once it is settled. */
export interface Remark { id: string; who: string; at: number; text: string; done?: true; /** The passage of the page it is about. */ quote?: string }
export interface Board { version: 1; paper: Paper; items: Item[]; docHidden?: boolean;
  /** Parts of the page that are not shown on the canvas. */
  partsOff?: string[]; ocr?: InkLine[]; places?: Place[]; audio?: Recording[];
  /**
   * The pages of the canvas, in their order, when there is more than one. The page that is shown has its things in
   * `items` and its layers in `layers`, and stands here without them; `cur` is its id.
   */
  pages?: Sheet[]; cur?: string;
  /** The layers of the canvas from the lowest up, above the one that everything without a layer lies in. */
  layers?: Layer[];
  /** What was said about the note, oldest first. */
  comments?: Remark[];
  /** The names of those who watch the note. */
  watchers?: string[];
  /** Ink name that tints the page. */
  tint?: string }
export interface Box { x: number; y: number; w: number; h: number }

export type PropValue = string | number | boolean | null | (string | number | boolean)[];
export type PropKind = 'text' | 'number' | 'checkbox' | 'date' | 'datetime' | 'list';
export interface Rev { md: string; ink: string }
export interface NoteData { path: string; md: string; board: Board; rev: Rev;
  /** It has its own password. The content is empty until it is opened with that. */
  locked?: true }
export interface NoteInfo {
  path: string; mtime: number; tags: string[]; links: string[];
  strokes: number; items: number; sound: number; excerpt: string; done: number; tasks: number;
  /** Names written after an @ in the note or in its comments, in small letters. */
  mentions?: string[];
  /** Who wants to hear of changes, and how many comments are not settled. */
  watchers?: string[]; comments?: number;
  /** For a template: the notebooks whose new notes start from it. */
  uses?: string[];
  locked?: true;
  /** Named values at the top of the page. */
  props?: Record<string, PropValue>;
  /** Other names a link may use. */
  aliases?: string[];
  /** Which of picture, pdf and file it contains. */
  holds?: string[];
  /** Pictures and PDFs whose text has not been read yet. */
  unread?: string[];
}
export interface Index { vault: string; encrypted: boolean; notes: NoteInfo[]; clashes: number }
/** A copy Syncthing set aside because a note changed on two devices. */
export interface Clash { file: string; path: string; kind: 'md' | 'ink'; at: string; exists: boolean }
export type Settle = 'both' | 'take' | 'combine' | 'discard';
export interface Replace { find: string; to: string; kind: 'text' | 'tag'; matchCase?: boolean; word?: boolean }
/** What replacing does to one note; `sample` is the text before, at and after the first match. */
export interface Change { path: string; count: number; sample: [string, string, string] }
/** How the sidebar is arranged. Paths of notes and notebooks. */
export interface Shelf { pins: string[]; order: Record<string, string[]>; colors: Record<string, string>; sort: 'name' | 'new' | 'made'; marks: [icon: string, name: string][];
  /** Saved searches. */
  searches: { name: string; q: string }[];
  /** Kinds chosen for properties. */
  kinds: Record<string, PropKind>;
  /** Projects whose issues are tracked. */
  projects: import('./tracker.ts').Project[];
  /** Time set aside in the planner. */
  plan: import('./planner.ts').Block[];
  /** The user's own libraries of components for diagrams. */
  libraries: import('./library.ts').Library[] }
/** A marked paragraph, card or drawing. `line` is its line on the page, `item` its id on the canvas. */
export interface Marked { path: string; icon: string; text: string; line?: number; item?: string }
/** A recording whose window was closed before it was saved. */
export interface Unfinished { id: string; path: string; at: number; type: string; parts: number }
export interface Task { path: string; n: number; text: string; done: boolean; due?: string;
  /** Time of day it is due, as 14:30. */
  time?: string;
  /** How it comes back, such as `every 2 weeks`. */
  repeat?: string }
export interface Version { at: number }
export interface Trashed { at: number; path: string }
export interface SyncState { url: string; user: string; auto: boolean; last?: number; error?: string; running: boolean }
export interface GitState { root: string; /** Empty while no branch is checked out. */ branch: string }
export interface FolderList { path: string; up: string; git: GitState | null; /** Text files directly in it. */ notes: number; dirs: { name: string; git: boolean }[];
  /** Files directly in it, where they were asked for. */
  files?: { name: string; size: number }[] }
export interface Status { vault: string;
  /** On a paired device: who uses it, and whether it may only read. */
  me?: { person: string; read: boolean };
  /** Names the open folder, so that a page of another one cannot write into it. */
  seat: string;
  folder: { git: GitState | null; recent: string[]; /** Named when InkMap was started, which counts more than the choice in Settings. */ given: boolean };
  state: 'plain' | 'locked' | 'open'; model: boolean; office: boolean; backup: { dir: string; keep: number; last?: string; error?: string }; sync: SyncState | null; recovery: boolean;
  /** Minutes without use before an encrypted vault locks; 0 is never. */
  autoLock: number;
  /** Asked from the computer InkMap runs on. */
  near: boolean;
  /** This is the Android app: the notes are kept on the device itself, and there is no computer behind it. */
  app?: true;
  /** The blog, the book, the catalogs and the disc writer may be used from this window. */
  tools: boolean }
/** Dictation. `able` is false where the recogniser has no build for the system; `local` tells whether the assistant's model runs here. */
export interface SpeechState { able: boolean; ready: boolean; dir: string; size: number; busy: { done: number; of: number } | null; error: string; local?: boolean }
export interface LanState { /** Paired devices may use the blog, the book, the catalogs and the disc writer. */ tools: boolean; on: boolean; running: boolean; forced: boolean; error: string; port: number; hosts: string[]; fingerprint: string; devices: { id: string; name: string; made: number; seen: number; person?: string; read?: boolean }[] }
export interface SyncResult { sent: number; received: number; removed: number; merged: number; conflicts: string[] }
export interface Hit { path: string; snippet: string }
export type MapLayout = Record<string, [number, number]>;

export const emptyBoard = (): Board => ({ version: 1, paper: 'dots', items: [] });
export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-3);

/** What a plugin may do: see notes, or change them. */
export type Permission = 'read' | 'write';
export interface PluginInfo { id: string; name: string; version: string; description: string; permissions: Permission[]; on: boolean; bundled: boolean; error?: string }

export type Provider = 'off' | 'network' | 'llamacpp' | 'ollama' | 'claude';
export interface AiSettings {
  provider: Provider; netUrl: string; netModel: string; ollamaUrl: string; ollamaModel: string; claudeModel: string;
  /** Tokens the model can hold, where its server does not say. */
  context: number; temperature: number; maxSteps: number; instructions: string; mayChange: boolean;
  llamaBinary: string; modelsDir: string; llamaModel: string;
  /** Layers on the graphics card; null leaves it to llama.cpp. */
  gpuLayers: number | null;
}
/** What the page may see: of a key only that there is one. */
export interface AiShown extends AiSettings { netKeySaved: boolean; claudeKeySaved: boolean; claudeModels: string[]; log: string[] }
export interface ModelRow { id: string; loaded?: boolean; context?: number; tools?: boolean }
export interface Skill { name: string; about: string; own: boolean }
/** One line of the conversation as the page shows it. */
export interface Entry { id: number; version: number; kind: 'user' | 'assistant' | 'tool' | 'note' | 'problem'; text: string; thinking?: string; name?: string; args?: string; result?: string; state?: 'running' | 'done' | 'failed' }
export interface Talk { version: number; fresh: boolean; working: boolean; entries: Entry[]; changes: number; undo: boolean; on: boolean }

/** A post of the blog, as its list shows it. `file` is its path inside the folder of the posts. */
export interface BlogPost { file: string; title: string; description: string; /** Day it is published, as 2026-07-26; empty if it has none. */ date: string; category: string; tags: string[]; draft: boolean; featured: boolean; words: number; mtime: number;
  /** Its properties could not be read. */
  bad?: true }
export interface BlogState {
  /** The folder chosen for the blog; empty until one is. */
  dir: string;
  /** Where in it the posts are. */
  at: string; posts: BlogPost[];
  /** Address under which the built site serves pictures; empty where they are kept beside the posts. */
  pictures: string;
  git: { root: string; branch: string; /** Every file with changes that are not committed. */ changed: string[]; /** The posts among them. */ posts: string[]; /** Commits not sent yet. */ ahead: number; remote: boolean; error?: string } | null }

/** A book written in Typst. `main` is the file it begins with; `files` are named from its folder. */
export interface BookState { dir: string; main: string; title: string; files: { path: string; /** It can be opened and written here. */ text: boolean }[]; git: BlogState['git'];
  /** The Typst compiler is there. */
  able: boolean }
export interface BookProblem { file: string; line: number; col: number; message: string; /** False for a warning. */ error: boolean }
export interface BookResult { ok: boolean; pages: number; ms: number; problems: BookProblem[]; /** When the PDF was made; 0 if there is none from this compile. */ made: number }

/** Writing the audio track of a CD that shows QR codes. `done` and `of` count sectors. */
export interface DiscJob { state: 'idle' | 'working' | 'done' | 'failed'; done: number; of: number; wav?: string; cue?: string; /** On a mixed CD: the data track, and the list that cdrdao burns. */ iso?: string; toc?: string; /** On a mixed disc: how many files, and the sector at which the picture begins. */ files?: number; start?: number; /** For the rest of a disc written in part: the sector it would write next. */ rest?: number; codes?: number; places?: number; error?: string }

/** The collection of catalogs of files; see src/katalog.ts. `updated` is when a catalog file was last written. */
export interface KatalogState { dir: string; catalogs: (import('./katalog.ts').CatalogMeta & { updated: number })[]; /** The devices the catalogs lie on. */ storage: import('./katalog.ts').Storage[]; tags: import('./katalog.ts').Tag[]; /** The last searches, the newest first. */ searches: import('./katalog.ts').Criteria[] }

/** A task of the disc writer. `at` and `of` count its steps; `progress` is how far the running step is, from 0 to 1, or null where it does not tell. */
export interface BurnJob { state: 'idle' | 'working' | 'done' | 'failed'; title: string; step: string; at: number; of: number; progress: number | null; log: string[]; error?: string }
export interface BurnState { /** Discs can be written here: on Linux and on Windows. */ able: boolean; os: import('./burnplan.ts').Os; /** The burning programs of Linux, and whether each is installed. */ tools: Record<string, boolean>; drives: import('./burnplan.ts').Drive[]; job: BurnJob }
/** Time tracking through an ActivityWatch on the computer where InkMap runs. */
export interface ActivityState { on: boolean; url: string; reachable: boolean; version: string; error: string }
/** The board with the things of all its pages in one list: for finding text, links and items wherever they lie. */
export const everyPage = (b: Board): Board => (b.pages?.some(p => p.items?.length) ? { ...b, items: [...b.items, ...b.pages.flatMap(p => (Array.isArray(p.items) ? p.items : []))] } : b);
/** The things of the page an item lies on, or of the page that is shown if it is on none. */
export const pageWith = (b: Board, id: string): Item[] => (b.items.some(i => i.id === id) ? b.items : b.pages?.find(p => p.items?.some(i => i.id === id))?.items ?? b.items);
/** The pages of a board in their order, each with its things; a board without pages is one page. */
export const sheets = (b: Board): { id: string; name: string; items: Item[] }[] => (b.pages?.length ? b.pages.map(p => ({ id: p.id, name: p.name, items: p.id === (b.cur ?? b.pages![0].id) ? b.items : p.items ?? [] })) : [{ id: '', name: 'Page 1', items: b.items }]);

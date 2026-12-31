import type { ActivityState, AiShown, Board, Change, Clash, Hit, Index, LanState, MapLayout, Marked, ModelRow, NoteData, PluginInfo, Replace, Rev, Settle, Shelf, Skill, SpeechState, Status, SyncResult, Talk, Task, Trashed, Unfinished, Version, FolderList, BlogState, BookState, BookResult, DiscJob, KatalogState, BurnJob, BurnState } from './types.ts';
import type { Media } from './burnplan.ts';
import type { Criteria, Found, Level, Stats } from './katalog.ts';

export class ApiError extends Error { status: number; constructor(status: number, m: string) { super(m); this.status = status; } }

/** Tells the server when nobody is using InkMap, so such requests do not keep a vault unlocked. */
export const presence = { away: () => false };
/** The notes folder this window shows; see `seat` in types.ts. */
let seat = '';
/** Work that may rightly take minutes: whole vaults, large files, models. All else must answer within a minute. */
const LONG = /^\/api\/(sync|encrypt|decrypt|password|recover|unlock|model|speech|asset|upload|attach|sound|print|office-html|backup|replace|import|restore|revert|empty-trash|folder|ai|assistant|plugin|lan|book|blog\/push|disc|katalog|burn)\b/;
async function call<T>(method: string, url: string, body?: unknown, keepalive = false, signal?: AbortSignal): Promise<T> {
  const raw = body instanceof Blob;
  // Without an end, a request that hangs would hold up everything that waits for it, such as leaving a note.
  signal ??= AbortSignal.timeout(LONG.test(url) ? 15 * 60_000 : 60_000);
  const res = await fetch(url, {
    method, keepalive, signal, headers: { 'x-inkmap': '1', ...(presence.away() && { 'x-inkmap-background': '1' }), ...(seat && { 'x-inkmap-vault': seat }), 'content-type': raw ? body.type : 'application/json' },
    body: body === undefined ? undefined : raw ? body : JSON.stringify(body),
  }).catch(e => { if ((e as Error)?.name === 'AbortError') throw e; throw new ApiError(0, (e as Error)?.name === 'TimeoutError' ? 'InkMap’s server did not answer in time' : 'InkMap’s server is not running'); });
  const data = await res.json().catch(() => ({}));
  // This device was removed in Settings, or never paired.
  if (res.status === 401 && res.headers.get('x-inkmap-pair') && location.pathname === '/') location.assign('/pair.html');
  if (!res.ok) throw new ApiError(res.status, data.error ?? 'Something went wrong');
  return data;
}
const q = encodeURIComponent;
export const api = {
  index: () => call<Index>('GET', '/api/index'),
  read: (path: string) => call<NoteData>('GET', `/api/note?path=${q(path)}`),
  search: (s: string) => call<Hit[]>('GET', `/api/search?q=${q(s)}`),
  create: (path: string, o: { md?: string; board?: Board; unique?: boolean } = {}) => call<NoteData>('POST', '/api/note', { path, ...o }),
  save: (path: string, rev: Rev, md?: string, board?: Board, keepalive = false) => call<{ rev: Rev; conflict?: string }>('PUT', '/api/note', { path, rev, md, board }, keepalive),
  rename: (from: string, to: string) => call<{ path: string; updated: number }>('POST', '/api/rename', { from, to }),
  trash: (path: string) => call('POST', '/api/trash', { path }),
  layout: () => call<MapLayout>('GET', '/api/map'),
  saveLayout: (l: MapLayout) => call('PUT', '/api/map', l),
  pdfText: (src: string, text: string) => call('POST', `/api/pdftext?src=${q(src)}`, new Blob([text], { type: 'text/plain' })),
  tasks: () => call<Task[]>('GET', '/api/tasks'),
  versions: (path: string) => call<Version[]>('GET', `/api/versions?path=${q(path)}`),
  version: (path: string, at: number) => call<{ md: string; board: Board }>('GET', `/api/version?path=${q(path)}&at=${at}`),
  revert: (path: string, at: number) => call<NoteData>('POST', '/api/revert', { path, at }),
  trashed: () => call<Trashed[]>('GET', '/api/trash'),
  restore: (t: Trashed) => call<{ path: string }>('POST', '/api/restore', t),
  emptyTrash: () => call<{ count: number }>('POST', '/api/empty-trash', {}),
  status: async () => { const s = await call<Status>('GET', '/api/status'); seat ||= s.seat; if (seat !== s.seat) throw new ApiError(409, 'InkMap has another notes folder open now. Reload this window.'); return s; },
  burn: () => call<BurnState>('GET', '/api/burn'),
  burnMedia: (dev: string) => call<Media>('GET', `/api/burn/media?dev=${q(dev)}`),
  burnLook: (image: string) => call<{ files: string[]; more: boolean; label: string }>('POST', '/api/burn/look', { image }),
  burnPreview: (r: object) => call<{ title: string; commands: string[]; writes: boolean }>('POST', '/api/burn/preview', r),
  burnStart: (r: object) => call<BurnJob>('POST', '/api/burn/start', r),
  burnStop: () => call<BurnJob>('DELETE', '/api/burn', {}),
  katalog: () => call<KatalogState>('GET', '/api/katalog'),
  katalogDir: (dir: string) => call<KatalogState>('PUT', '/api/katalog', { dir }),
  katalogScan: (o: { name: string; source?: string; includeHidden?: boolean; includeSymblinks?: boolean; fileType?: string; storage?: string; again?: boolean }) => call<KatalogState>('POST', '/api/katalog/scan', o),
  katalogStorage: (d: object) => call<KatalogState>('POST', '/api/katalog/storage', d),
  katalogTag: (folder: string, tag: string, remove = false) => call<KatalogState>('POST', '/api/katalog/tag', { folder, tag, remove }),
  katalogRemove: (name: string) => call<KatalogState>('POST', '/api/katalog/remove', { name }),
  katalogSearch: (criteria: Criteria, catalogs: string[]) => call<{ rows: Found[]; total: number; size: number }>('POST', '/api/katalog/search', { criteria, catalogs }),
  katalogDifferences: (a: string, b: string, by: { name?: boolean; size?: boolean; date?: boolean }) => call<{ rows: Found[]; total: number }>('POST', '/api/katalog/differences', { a, b, by }),
  katalogExplore: (name: string, folder: string) => call<Level & { root: string }>('POST', '/api/katalog/explore', { name, folder }),
  katalogStatistics: (name: string) => call<Stats>('POST', '/api/katalog/statistics', { name }),
  discBegin: (data: Blob, dir: string, name: string, grade: string, kind = 'cd', files: string[] = [], o: { rest?: number; codes?: boolean; ecc?: string } = {}) => call<DiscJob>('POST', `/api/disc/track?dir=${q(dir)}&name=${q(name)}&grade=${q(grade)}&kind=${q(kind)}${files.length ? `&files=${q(JSON.stringify(files))}` : ''}${o.rest !== undefined ? `&rest=${o.rest}` : ''}${o.codes === false ? '&codes=0' : ''}${o.ecc ? `&ecc=${q(o.ecc)}` : ''}`, data),
  /** The folder for disc images and the files of a burn, and how much still fits on its disk. */
  workFolder: () => call<{ work: string; own: boolean; free: number }>('GET', '/api/folders'),
  setWorkFolder: (work: string) => call<{ work: string; own: boolean; free: number }>('POST', '/api/folders', { work }),
  /** What of a folder or repository would go into QR codes. */
  qrRepo: (dir: string, o: { tracked: boolean; history: boolean; skip: string }) => call<{ name: string; git: boolean; files: number; bytes: number; largest: { path: string; size: number }[]; history: boolean }>('POST', '/api/qr/repo', { dir, ...o }),
  /** That folder or repository as one zip file. */
  qrRepoZip: async (dir: string, o: { tracked: boolean; history: boolean; skip: string }, maxMb: number): Promise<Uint8Array<ArrayBuffer>> => {
    const res = await fetch(`/qr-repo.zip?dir=${q(dir)}&o=${q(JSON.stringify(o))}&max=${maxMb}`, { headers: { 'x-inkmap': '1' }, signal: AbortSignal.timeout(15 * 60_000) }).catch(() => { throw new ApiError(0, 'InkMap’s server did not answer in time'); });
    if (!res.ok) throw new ApiError(res.status, (await res.json().catch(() => ({}))).error ?? 'The folder could not be packed');
    return new Uint8Array(await res.arrayBuffer());
  },
  /** How much of a disc some files and folders of the computer take, and from which radius codes may lie. */
  discRoom: (kind: string, items: string[], next?: number) => call<{ files: number; bytes: number; start: number; inner: number; sectors: number }>('POST', '/api/disc/room', { kind, items, next }),
  discJob: () => call<DiscJob>('GET', '/api/disc/track'),
  /** The picture a written track or image will show on the disc, read back from the file: grey values of a square. */
  discLook: async (file: string, kind: string, grade = '', dev = ''): Promise<Uint8Array<ArrayBuffer>> => {
    const res = await fetch(`/disc-look?${dev ? `dev=${q(dev)}` : `file=${q(file)}&kind=${q(kind)}`}&grade=${q(grade)}`, { headers: { 'x-inkmap': '1' }, signal: AbortSignal.timeout(40 * 60_000) }).catch(() => { throw new ApiError(0, 'InkMap’s server did not answer in time'); });
    if (!res.ok) throw new ApiError(res.status, (await res.json().catch(() => ({}))).error ?? 'The file could not be read back');
    return new Uint8Array(await res.arrayBuffer());
  },
  discStop: () => call<DiscJob>('DELETE', '/api/disc/track', {}),
  book: () => call<BookState>('GET', '/api/book'),
  bookChoose: (o: { dir?: string; main?: string }) => call<BookState>('PUT', '/api/book', o),
  bookFile: (path: string) => call<{ text: string; mtime: number }>('GET', `/api/book/file?path=${q(path)}`),
  bookSave: (path: string, text: string, mtime?: number, fresh = false) => call<{ mtime: number }>('PUT', '/api/book/file', { path, text, mtime, fresh }),
  bookCompile: () => call<BookResult>('POST', '/api/book/compile', {}),
  bookKeepPdf: () => call<{ file: string }>('POST', '/api/book/pdf', {}),
  bookCommit: (message: string) => call<BookState>('POST', '/api/book/commit', { message }),
  bookPush: () => call<BookState>('POST', '/api/book/push', {}),
  blog: () => call<BlogState>('GET', '/api/blog'),
  blogDir: (dir: string) => call<BlogState>('PUT', '/api/blog', { dir }),
  blogPost: (file: string) => call<{ md: string; mtime: number }>('GET', `/api/blog/post?file=${q(file)}`),
  blogSave: (file: string, md: string, mtime?: number, fresh = false) => call<{ mtime: number }>('PUT', '/api/blog/post', { file, md, mtime, fresh }),
  blogPicture: (src: string) => call<{ type?: string; data?: string }>('GET', `/api/blog/picture?src=${q(src)}`),
  blogAddPicture: (f: File) => call<{ src: string }>('POST', `/api/blog/picture?name=${q(f.name)}`, f),
  blogCommit: (message: string) => call<BlogState>('POST', '/api/blog/commit', { message }),
  blogPush: () => call<BlogState>('POST', '/api/blog/push', {}),
  folders: (path: string, files = false) => call<FolderList>('GET', `/api/folders?path=${q(path)}${files ? '&files=1' : ''}`),
  openFolder: (path: string, make = false) => call<object>('PUT', '/api/folder', { path, make }),
  unlock: (password: string) => call('POST', '/api/unlock', { password }),
  lock: () => call('POST', '/api/lock', {}),
  encrypt: (password: string) => call('POST', '/api/encrypt', { password }),
  decrypt: (password: string) => call('POST', '/api/decrypt', { password }),
  password: (old: string, password: string) => call('POST', '/api/password', { old, password }),
  recovery: (password: string) => call<{ code: string }>('POST', '/api/recovery', { password }),
  recover: (code: string, password: string) => call('POST', '/api/recover', { code, password }),
  autoLock: (minutes: number) => call('PUT', '/api/autolock', { minutes }),
  ping: () => call('POST', '/api/ping', {}),
  /** Without `paths` this only lists what would change. */
  replace: (o: Replace, paths?: string[]) => call<Change[]>('POST', '/api/replace', { ...o, paths }),
  plugins: () => call<{ dir: string; list: PluginInfo[] }>('GET', '/api/plugins'),
  setPlugin: (id: string, on: boolean) => call('PUT', '/api/plugin', { id, on }),
  pluginCode: (id: string) => call<{ code: string }>('GET', `/api/plugin-code?id=${q(id)}`),
  pluginData: (id: string) => call<{ data: unknown }>('GET', `/api/plugin-data?id=${q(id)}`),
  savePluginData: (id: string, data: unknown) => call('PUT', '/api/plugin-data', { id, data }),
  ai: () => call<AiShown>('GET', '/api/ai'),
  setAi: (o: Record<string, unknown>) => call<AiShown>('PUT', '/api/ai', o),
  proof: (text: string, languages: string[], signal: AbortSignal) => call<{ corrected: string }>('POST', '/api/proof', { text, languages }, false, signal),
  aiModels: () => call<ModelRow[]>('GET', '/api/ai/models'),
  aiNearby: () => call<string[]>('GET', '/api/ai/nearby'),
  aiTest: () => call<{ seconds: number; note: string }>('POST', '/api/ai/test', {}),
  skills: () => call<Skill[]>('GET', '/api/skills'),
  talk: (since: number) => call<Talk>('GET', `/api/assistant?since=${since}`),
  askAssistant: (text: string, note?: string) => call('POST', '/api/assistant/ask', { text, note }),
  assistant: (what: 'stop' | 'clear') => call('POST', `/api/assistant/${what}`, {}),
  undoAssistant: () => call<{ undone: number; kept: string[] }>('POST', '/api/assistant/undo', {}),
  clashes: () => call<Clash[]>('GET', '/api/clashes'),
  clash: (file: string) => call<{ md: string; board: Board }>('GET', `/api/clash?file=${q(file)}`),
  settle: (file: string, how: Settle) => call<{ path: string }>('POST', '/api/settle', { file, how }),
  speech: () => call<SpeechState>('GET', '/api/speech'),
  speechDir: (dir: string) => call('PUT', '/api/speech', { dir }),
  speechLog: (lines: string[]) => call('POST', '/api/speech-log', { lines }),
  speechNoted: () => call<{ text: string }>('GET', '/api/speech-log'),
  fetchSpeech: () => call('POST', '/api/speech-model', {}),
  /** 16-bit sound with 16000 values a second; an empty one gets the model ready. */
  hear: (sound: ArrayBuffer) => call<{ text: string }>('POST', '/api/speech', new Blob([sound], { type: 'application/octet-stream' }), false, AbortSignal.timeout(200_000)),
  cleanUp: (text: string, signal: AbortSignal) => call<{ text: string; changed: boolean }>('POST', '/api/speech-clean', { text }, false, signal),
  fetchModel: () => call('POST', '/api/model', {}),
  setSync: (o: { url: string; user: string; pass: string; auto: boolean }) => call('PUT', '/api/sync', o),
  sync: (confirm = false) => call<SyncResult>('POST', '/api/sync', { confirm }),
  syncOff: () => call('POST', '/api/sync-off', {}),
  lockNote: (path: string, password: string) => call<{ rev: Rev }>('POST', '/api/note-lock', { path, password }),
  openNote: (path: string, password: string) => call<NoteData>('POST', '/api/note-open', { path, password }),
  saveLocked: (path: string, password: string, rev: Rev, md: string, board: Board, keepalive = false) => call<{ rev: Rev; conflict?: string }>('PUT', '/api/note-locked', { path, password, rev, md, board }, keepalive),
  unlockNote: (path: string, password: string) => call<NoteData>('POST', '/api/note-unlock', { path, password }),
  backup: (dir: string, keep: number) => call('PUT', '/api/backup', { dir, keep }),
  lan: () => call<LanState>('GET', '/api/lan'),
  setLan: (on: boolean) => call<LanState>('PUT', '/api/lan', { on }),
  setLanTools: (tools: boolean) => call<LanState>('PUT', '/api/lan', { tools }),
  lanCode: () => call<{ code: string; until: number }>('POST', '/api/lan/code', {}),
  dropDevice: (id: string) => call<LanState>('POST', '/api/lan/remove', { id }),
  /** Which editors of the Craft family are built on the computer where InkMap runs. */
  craft: () => call<Record<string, boolean>>('GET', '/api/craft'),
  github: () => call<{ token: boolean }>('GET', '/api/github'),
  setGithubToken: (token: string) => call<{ token: boolean }>('PUT', '/api/github', { token }),
  githubSync: (key: string) => call<{ made: number; sent: number; pulled: number; pushed: number; conflicts: number; missing: number; errors: string[] }>('POST', '/api/github/sync', { key }),
  activity: () => call<ActivityState>('GET', '/api/activity'),
  setActivity: (o: { on?: boolean; url?: string }) => call<ActivityState>('PUT', '/api/activity', o),
  beat: (b: { path: string; title?: string; issue?: string; project?: string }) => call<{ sent: boolean }>('POST', '/api/activity/beat', b),
  spent: (keys: string[], days = 30) => call<{ on: boolean; own: Record<string, number>; other: Record<string, number> }>('POST', '/api/activity/spent', { keys, days }),
  setDevice: (id: string, o: { person?: string; read?: boolean }) => call<LanState>('POST', '/api/lan/device', { id, ...o }),
  shelf: () => call<Shelf>('GET', '/api/shelf'),
  setShelf: (o: Partial<Shelf>) => call<Shelf>('PUT', '/api/shelf', o),
  marked: () => call<Marked[]>('GET', '/api/marked'),
  attach: async (f: File) => (await call<{ src: string }>('POST', `/api/asset?name=${q(f.name)}`, new Blob([f], { type: f.type || 'application/octet-stream' }))).src,
  print: async (f: File) => (await call<{ src: string }>('POST', `/api/print?name=${q(f.name)}`, new Blob([f], { type: 'application/octet-stream' }))).src,
  /** A file written as another kind of office file by the LibreOffice of the computer where InkMap runs. */
  officeConvert: async (f: Blob, name: string, to: string, as = ''): Promise<Blob> => { const r = await call<{ data: string }>('POST', `/api/office-convert?name=${q(name)}&to=${q(to)}&as=${q(as)}`, new Blob([f], { type: 'application/octet-stream' })); return new Blob([Uint8Array.from(atob(r.data), c => c.charCodeAt(0))]); },
  officeSheets: async (f: File) => (await call<{ sheets: { name: string; csv: string }[] }>('POST', `/api/office-sheets?name=${q(f.name)}`, new Blob([f], { type: 'application/octet-stream' }))).sheets,
  officeHtml: async (f: File) => (await call<{ html: string }>('POST', `/api/office-html?name=${q(f.name)}`, new Blob([f], { type: 'application/octet-stream' }))).html,
  sound: (o: { id: string; n: number; path: string; at: number }, b: Blob) => call('POST', `/api/sound?id=${o.id}&n=${o.n}&at=${o.at}&path=${q(o.path)}`, b),
  sounds: () => call<Unfinished[]>('GET', '/api/sounds'),
  dropSound: (id: string) => call('POST', '/api/drop-sound', { id }),
  upload: async (f: Blob) => (await call<{ src: string }>('POST', '/api/asset', f)).src,
};

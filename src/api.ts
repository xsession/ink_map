import type { Board, Hit, Index, MapLayout, NoteData, Rev, Status, SyncResult, Task, Trashed, Version } from './types.ts';

export class ApiError extends Error { status: number; constructor(status: number, m: string) { super(m); this.status = status; } }

async function call<T>(method: string, url: string, body?: unknown, keepalive = false): Promise<T> {
  const raw = body instanceof Blob;
  const res = await fetch(url, {
    method, keepalive, headers: { 'x-inkmap': '1', 'content-type': raw ? body.type : 'application/json' },
    body: body === undefined ? undefined : raw ? body : JSON.stringify(body),
  }).catch(() => { throw new ApiError(0, 'InkMap’s server is not running'); });
  const data = await res.json().catch(() => ({}));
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
  status: () => call<Status>('GET', '/api/status'),
  unlock: (password: string) => call('POST', '/api/unlock', { password }),
  lock: () => call('POST', '/api/lock', {}),
  encrypt: (password: string) => call('POST', '/api/encrypt', { password }),
  decrypt: (password: string) => call('POST', '/api/decrypt', { password }),
  password: (old: string, password: string) => call('POST', '/api/password', { old, password }),
  fetchModel: () => call('POST', '/api/model', {}),
  setSync: (o: { url: string; user: string; pass: string; auto: boolean }) => call('PUT', '/api/sync', o),
  sync: (confirm = false) => call<SyncResult>('POST', '/api/sync', { confirm }),
  syncOff: () => call('POST', '/api/sync-off', {}),
  upload: async (f: Blob) => (await call<{ src: string }>('POST', '/api/asset', f)).src,
};

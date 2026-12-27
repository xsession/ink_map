import type { Board, Hit, Index, MapLayout, NoteData, Rev } from './types.ts';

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
  upload: async (f: Blob) => (await call<{ src: string }>('POST', '/api/asset', f)).src,
};

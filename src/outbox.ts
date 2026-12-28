import { api, ApiError } from './api.ts';
import { emptyBoard, type Board } from './types.ts';

/** Something written on this device that has not reached InkMap yet. */
export interface Note { id: string; at: number; text: string; items: Board['items']; files: File[] }
/** Kept in step with public/sw.js, which puts shared things into `shared`. */
const DB = 'inkmap-capture', VERSION = 1;
function open(): Promise<IDBDatabase> {
  return new Promise((ok, no) => {
    const r = indexedDB.open(DB, VERSION);
    r.onupgradeneeded = () => { for (const s of ['outbox', 'shared']) r.result.createObjectStore(s, { keyPath: 'id' }); };
    r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
  });
}
async function use<T>(store: 'outbox' | 'shared', mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try { return await new Promise<T>((ok, no) => { const t = db.transaction(store, mode), r = f(t.objectStore(store)); t.oncomplete = () => ok(r.result); t.onerror = t.onabort = () => no(t.error ?? r.error); }); } finally { db.close(); }
}
export const keep = (n: Note) => use('outbox', 'readwrite', s => s.put(n));
export const drop = (id: string) => use('outbox', 'readwrite', s => s.delete(id));
export const waiting = async () => (await use<Note[]>('outbox', 'readonly', s => s.getAll())).sort((a, b) => a.at - b.at);
/** What another app shared with InkMap; read once. */
export async function takeShared(): Promise<{ text: string; files: File[] }[]> { const all = await use<{ id: string; text: string; files: File[] }[]>('shared', 'readonly', s => s.getAll()); await use('shared', 'readwrite', s => s.clear()); return all; }

/** Where a captured note goes: the time and its first words. */
export function pathFor(n: Pick<Note, 'at' | 'text'>): string {
  const d = new Date(n.at), two = (x: number) => String(x).padStart(2, '0');
  const words = (n.text.split('\n').find(l => l.trim()) ?? '').replace(/https?:\/\/(www\.)?/g, '').replace(/[\\/:*?"<>|#^[\]\p{C}]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 40).replace(/[. ]+$/, '');
  return `Inbox/${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}.${two(d.getMinutes())}${words ? ' ' + words : ''}`;
}
async function send(n: Note) {
  const links: string[] = [];
  // The server names files by their content, so sending one twice makes no copy.
  for (const f of n.files) links.push(/^image\/(png|jpeg|webp|gif|avif)$/.test(f.type) ? `![](${await api.upload(f)})` : `[${(f.name || 'File').replace(/[[\]]/g, '')}](${await api.attach(f)})`);
  const md = [n.text.trimEnd(), ...links].filter(Boolean).join('\n\n') + '\n', board = { ...emptyBoard(), items: n.items }, path = pathFor(n);
  try { await api.create(path, { md, board }); }
  catch (e) {
    if (!(e instanceof ApiError) || e.status !== 409) throw e;
    // Either the answer to an earlier try got lost, or it is another note with the same name.
    const there = await api.read(path);
    if (there.md !== md || JSON.stringify(there.board.items) !== JSON.stringify(board.items)) await api.create(path, { md, board, unique: true });
  }
}
/** Send everything that waits. Resolves to how many arrived, and why the rest did not. */
export async function flushOutbox(): Promise<{ sent: number; left: number; why?: ApiError | Error }> {
  const run = async () => {
    let sent = 0, why: Error | undefined;
    for (const n of await waiting()) try { await send(n); await drop(n.id); sent++; } catch (e) { why ??= e as Error; if (e instanceof ApiError && [0, 401, 423].includes(e.status)) break; }
    return { sent, left: (await waiting()).length, why };
  };
  // Two open pages must not send the same note.
  return navigator.locks ? navigator.locks.request('inkmap-outbox', run) : run();
}
/** Offline start and sharing, where the browser allows it: only over a trusted encrypted connection. */
export async function worker(): Promise<'on' | 'untrusted' | 'none'> {
  if (location.protocol !== 'https:' || !('serviceWorker' in navigator)) return 'none';
  try { await navigator.serviceWorker.register('/sw.js'); return 'on'; } catch (e) { console.warn(e); return 'untrusted'; }
}

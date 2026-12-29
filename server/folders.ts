/**
 * The folders InkMap writes large things into, which the user may put on a disk that has the room: disc tracks and
 * images, which have hundreds of megabytes to 25 GB, and the files a burn needs for a while. Without a choice they
 * go into InkMap's own folder, which lies on the system disk.
 */
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { dataDir } from './sync.ts';
import { VaultError } from './vault.ts';

let work = '';
const file = () => path.join(dataDir(), 'folders.json');
/** Where disc images and the files of a burn are written. */
export const workDir = () => work || path.join(dataDir(), 'burn');
export async function loadFolders() { work = await fs.readFile(file(), 'utf8').then(t => { const w = (JSON.parse(t) as { work?: unknown }).work; return typeof w === 'string' && path.isAbsolute(w) ? w : ''; }, () => ''); }
/** Bytes that still fit into the disk a folder lies on; -1 where that cannot be told. For a folder that is not there yet, the nearest one above it is asked. */
export async function free(dir: string): Promise<number> {
  for (let d = dir; ; d = path.dirname(d)) {
    const s = await fs.statfs(d).catch(() => null);
    if (s) return Number(s.bavail) * Number(s.bsize);
    if (path.dirname(d) === d) return -1;
  }
}
const size = (n: number) => (n >= 1e9 ? `${(n / 1e9).toFixed(1)} GB` : `${Math.ceil(n / 1e6)} MB`);
/** Refuse before anything is written when a folder's disk has no room for it: a disk that runs full stops far more than InkMap. */
export async function need(dir: string, bytes: number, what: string) {
  const has = await free(dir);
  // A little is left over, so that the disk is not filled to the last byte.
  if (has >= 0 && has < bytes + 64e6) throw new VaultError(507, `${what} needs ${size(bytes)}, and the disk of ${dir} has ${size(Math.max(0, has))} free. Choose a folder on a disk with more room${dir === workDir() ? ' in Settings, Notes, Folders' : ''}`);
}
export async function foldersState(): Promise<{ work: string; own: boolean; free: number }> { return { work: workDir(), own: !!work, free: await free(workDir()) }; }
/** Set the folder, which is made if it is not there; an empty one goes back to InkMap's own. */
export async function setWork(to: unknown) {
  const p = String(to ?? '').trim();
  if (p && (!path.isAbsolute(p) || p.includes('\0'))) throw new VaultError(400, 'Give the whole path of the folder');
  if (p) { await fs.mkdir(p, { recursive: true }).catch(e => { throw new VaultError(400, `This folder cannot be made: ${(e as Error).message}`); }); await fs.access(p, fs.constants.W_OK).catch(() => { throw new VaultError(403, 'InkMap may not write into this folder'); }); }
  work = p ? path.normalize(p) : '';
  await fs.mkdir(dataDir(), { recursive: true }); await fs.writeFile(file(), JSON.stringify({ work }) + '\n');
  return foldersState();
}

import { readFileSync, constants, promises as fs } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { VaultError, writeAtomic } from './store.ts';
import { dataDir } from './sync.ts';
import type { FolderList, GitState } from '../src/types.ts';

/** Which folder holds the notes, as chosen in Settings. electron/main.js reads the same file. */
const file = () => path.join(dataDir(), 'folder.json');
interface Saved { folder: string; recent: string[] }
function saved(): Saved {
  try { const s = JSON.parse(readFileSync(file(), 'utf8')) as Partial<Saved>; return { folder: typeof s.folder === 'string' && path.isAbsolute(s.folder) ? s.folder : '', recent: Array.isArray(s.recent) ? s.recent.filter(x => typeof x === 'string' && path.isAbsolute(x)) : [] }; }
  catch { return { folder: '', recent: [] }; }
}
/** The folder to open: what the command line or INKMAP_VAULT says, then the choice in Settings, then ~/InkMap. */
export function startFolder(given?: string): { root: string; from: 'given' | 'saved' | 'default' } {
  const told = given || process.env.INKMAP_VAULT, own = saved().folder;
  return told ? { root: path.resolve(told), from: 'given' } : own ? { root: own, from: 'saved' } : { root: path.join(homedir(), 'InkMap'), from: 'default' };
}
export const recentFolders = (now: string) => saved().recent.filter(p => p !== now);
export async function saveFolder(root: string, before: string) {
  await writeAtomic(file(), JSON.stringify({ folder: root, recent: [...new Set([root, before, ...saved().recent])].slice(0, 8) } satisfies Saved, null, 1), 0o600);
}

/** The Git repository a folder is in, read without running Git. */
export async function gitOf(dir: string): Promise<GitState | null> {
  for (let at = path.resolve(dir); ; at = path.dirname(at)) {
    const dot = path.join(at, '.git'), s = await fs.stat(dot).catch(() => null);
    if (s) {
      // In a worktree or submodule .git is a file that names the real place.
      const real = s.isDirectory() ? dot : path.resolve(at, /^gitdir: (.+)$/m.exec(await fs.readFile(dot, 'utf8').catch(() => ''))?.[1].trim() ?? '');
      const head = await fs.readFile(path.join(real, 'HEAD'), 'utf8').catch(() => null);
      if (head !== null) return { root: at, branch: /^ref: refs\/heads\/(.+)$/m.exec(head)?.[1].trim() ?? '' };
    }
    if (at === path.dirname(at)) return null;
  }
}
const whole = (p: unknown): string => {
  const s = String(p ?? '').trim().replace(/^~(?=[/\\]|$)/, homedir());
  if (!s || !path.isAbsolute(s) || s.includes('\0')) throw new VaultError(400, 'Give the whole path of the folder');
  return path.resolve(s);
};
/** What is in a folder, for choosing one. */
export async function listFolder(p: unknown, files = false): Promise<FolderList> {
  const at = whole(p || '~'), all = await fs.readdir(at, { withFileTypes: true }).catch((e: NodeJS.ErrnoException) => { throw new VaultError(e.code === 'ENOENT' ? 404 : 400, e.code === 'ENOENT' ? 'There is no such folder' : 'This folder cannot be read'); });
  const names: string[] = [];
  for (const d of all) if (!d.name.startsWith('.') && (d.isDirectory() || (d.isSymbolicLink() && (await fs.stat(path.join(at, d.name)).catch(() => null))?.isDirectory()))) names.push(d.name);
  names.sort(new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' }).compare);
  const dirs = await Promise.all(names.slice(0, 500).map(async name => ({ name, git: !!(await fs.stat(path.join(at, name, '.git')).catch(() => null)) })));
  const sort = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' }).compare;
  // Files are listed only where one is to be chosen, such as a program.
  const found = files ? await Promise.all(all.filter(d => !d.name.startsWith('.') && !d.isDirectory()).map(d => d.name).sort(sort).slice(0, 500).map(async name => { const s = await fs.stat(path.join(at, name)).catch(() => null); return s?.isFile() ? { name, size: s.size } : null; })) : [];
  return { path: at, up: path.dirname(at) === at ? '' : path.dirname(at), git: await gitOf(at), notes: all.filter(d => d.isFile() && /\.md$/i.test(d.name)).length, dirs, ...(files && { files: found.filter(f => f !== null) }) };
}
/** Check a folder before notes are kept in it. With `make` it is created if it is missing. */
export async function usable(p: unknown, make = false): Promise<string> {
  const at = whole(p);
  if (at === path.dirname(at) || at === path.resolve(homedir())) throw new VaultError(400, 'Choose a folder of its own, not your whole home folder or disk');
  if ((at + path.sep).startsWith(path.resolve(dataDir()) + path.sep)) throw new VaultError(400, 'InkMap keeps its own files there. Choose another folder');
  if (make) await fs.mkdir(at, { recursive: true }).catch(() => { throw new VaultError(400, 'This folder cannot be created'); });
  const s = await fs.stat(at).catch(() => null);
  if (!s) throw new VaultError(404, 'There is no such folder');
  if (!s.isDirectory()) throw new VaultError(400, 'This is a file, not a folder');
  await fs.access(at, constants.R_OK | constants.W_OK).catch(() => { throw new VaultError(403, 'InkMap may not write in this folder'); });
  return at;
}

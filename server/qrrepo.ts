/**
 * A folder or a Git repository as one zip file, to be put into QR codes as Repo2QR does with a repository: the files
 * Git knows (or all files), less what the user leaves out, and where wanted the whole history as a bundle that
 * `git clone` reads. Nothing in the folder is changed.
 */
import { execFile } from 'node:child_process';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { skipped } from '../src/qrset.ts';
import { zipBytes, type ZipEntry } from '../src/zipfile.ts';
import { VaultError } from './vault.ts';

export interface RepoChoice { tracked: boolean; history: boolean; skip: string }
export interface RepoLook { name: string; git: boolean; files: number; bytes: number; largest: { path: string; size: number }[]; history: boolean }
const git = (dir: string, args: string[], ms = 60_000) => new Promise<{ ok: boolean; out: Buffer }>(done => execFile('git', ['-C', dir, ...args], { timeout: ms, maxBuffer: 64 << 20, encoding: 'buffer', windowsHide: true, env: { ...process.env, GIT_TERMINAL_PROMPT: '0', LC_ALL: 'C' } }, (e, out) => done({ ok: !e, out: out as Buffer })));
const MOST = 20_000;

async function folder(dir: unknown): Promise<string> {
  const d = String(dir ?? '');
  if (!path.isAbsolute(d) || d.includes('\0')) throw new VaultError(400, 'Choose the folder or repository first');
  if (!(await fs.stat(d).then(s => s.isDirectory(), () => false))) throw new VaultError(404, 'There is no such folder');
  return d;
}
const choice = (o: unknown): RepoChoice => { const c = (o && typeof o === 'object' ? o : {}) as Record<string, unknown>; return { tracked: c.tracked !== false, history: c.history === true, skip: typeof c.skip === 'string' ? c.skip.slice(0, 8000) : '' }; };
/** The files that go in, as paths inside the folder with `/` between the parts. */
async function list(dir: string, c: RepoChoice): Promise<{ git: boolean; files: { path: string; size: number }[] }> {
  const inside = (await git(dir, ['rev-parse', '--is-inside-work-tree'])).out.toString().trim() === 'true';
  let paths: string[] = [];
  if (inside && c.tracked) paths = (await git(dir, ['ls-files', '-z'])).out.toString('utf8').split('\0').filter(Boolean);
  else {
    const walk = async (rel: string, depth: number) => {
      for (const d of await fs.readdir(path.join(dir, rel), { withFileTypes: true })) {
        const p = rel ? `${rel}/${d.name}` : d.name;
        // The history is never taken file by file: it goes in as a bundle, or not at all.
        if (d.name === '.git' || skipped(p + (d.isDirectory() ? '/x' : ''), c.skip) && d.isDirectory()) continue;
        if (d.isDirectory()) { if (depth < 40) await walk(p, depth + 1); } else if (d.isFile()) paths.push(p);
        if (paths.length > MOST) throw new VaultError(413, `This folder has more than ${MOST.toLocaleString()} files. Leave folders out, or choose a smaller one`);
      }
    };
    await walk('', 0);
  }
  const files: { path: string; size: number }[] = [];
  for (const p of paths) { if (skipped(p, c.skip)) continue; const s = await fs.stat(path.join(dir, p)).catch(() => null); if (s?.isFile()) files.push({ path: p, size: s.size }); if (files.length > MOST) throw new VaultError(413, `These are more than ${MOST.toLocaleString()} files. Leave folders out`); }
  return { git: inside, files: files.sort((a, b) => (a.path < b.path ? -1 : 1)) };
}
/** What would go into the codes: how many files, how large, and the largest of them. */
export async function repoLook(dir: unknown, o: unknown): Promise<RepoLook> {
  const d = await folder(dir), c = choice(o), l = await list(d, c);
  return { name: path.basename(d), git: l.git, files: l.files.length, bytes: l.files.reduce((n, f) => n + f.size, 0), largest: [...l.files].sort((a, b) => b.size - a.size).slice(0, 8), history: c.history && l.git };
}
/** The zip file. `most` is the most bytes the files may have together. */
export async function repoZip(dir: unknown, o: unknown, most: number): Promise<Uint8Array> {
  const d = await folder(dir), c = choice(o), l = await list(d, c), bytes = l.files.reduce((n, f) => n + f.size, 0);
  if (!l.files.length && !(c.history && l.git)) throw new VaultError(400, 'Nothing is left to put into codes: every file is left out');
  if (bytes > most) throw new VaultError(413, `These files have ${(bytes / 1e6).toFixed(1)} MB, more than the largest file set for QR copies`);
  const entries: ZipEntry[] = [];
  for (const f of l.files) { const full = path.join(d, f.path), s = await fs.stat(full); entries.push({ name: f.path, data: new Uint8Array(await fs.readFile(full)), at: s.mtimeMs }); }
  if (c.history && l.git) {
    const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'inkmap-bundle-')), file = path.join(tmp, 'history.bundle');
    try {
      if (!(await git(d, ['bundle', 'create', file, '--all'], 300_000)).ok) throw new VaultError(422, 'Git could not write the history of this repository as a bundle');
      const data = new Uint8Array(await fs.readFile(file));
      if (bytes + data.length > most) throw new VaultError(413, `With its history this has ${((bytes + data.length) / 1e6).toFixed(1)} MB, more than the largest file set for QR copies`);
      entries.push({ name: `${path.basename(d)}.bundle`, data, at: Date.now() });
    } finally { await fs.rm(tmp, { recursive: true, force: true }); }
  }
  return zipBytes(entries);
}

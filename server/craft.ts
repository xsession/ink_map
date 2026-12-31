/**
 * The editors of the Craft family (WordCraft, GridCraft, DeckCraft, PdfCraft; github.com/storytold) as they are
 * served to InkMap's own pages: each is a web build, a folder with an index.html, that runs in a frame and is handed
 * a file by the page around it. A build is looked for in InkMap's data folder first, where a ready one can be put,
 * and then where building the submodule leaves it.
 */
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { dataDir } from './sync.ts';

export const CRAFTS = ['wordcraft', 'gridcraft', 'deckcraft', 'pdfcraft'] as const;
export type Craft = typeof CRAFTS[number];
const roots = (app: Craft) => [path.join(dataDir(), 'craft', app), path.join(import.meta.dirname, '..', 'externals', app, 'dist', 'web')];
const there = (p: string) => fs.stat(p).then(s => s.isFile(), () => false);
/** The folder of an editor's web build, or null if it has not been built or put there. */
export async function craftRoot(app: string): Promise<string | null> {
  if (!(CRAFTS as readonly string[]).includes(app)) return null;
  for (const r of roots(app as Craft)) if (await there(path.join(r, 'index.html'))) return r;
  return null;
}
export async function craftState(): Promise<Record<Craft, boolean>> {
  const out = {} as Record<Craft, boolean>;
  for (const a of CRAFTS) out[a] = !!(await craftRoot(a));
  return out;
}
/** A file of an editor's web build by the path it is asked for under, or null: nothing outside the build is given out. */
export async function craftFile(app: string, rel: string): Promise<{ file: string; ext: string } | null> {
  const root = await craftRoot(app); if (!root) return null;
  let clean: string; try { clean = decodeURIComponent(rel); } catch { return null; }
  if (clean.includes('\0')) return null;
  const file = path.normalize(path.join(root, clean === '' || clean.endsWith('/') ? clean + 'index.html' : clean));
  if (file !== root && !file.startsWith(root + path.sep)) return null;
  return (await there(file)) ? { file, ext: path.extname(file).slice(1).toLowerCase() } : null;
}
/** What a page of an editor may do: run its own program, and nothing from elsewhere; be framed by InkMap only. */
export const CRAFT_CSP = "default-src 'self' data: blob:; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; object-src 'none'; frame-ancestors 'self'; base-uri 'self'";

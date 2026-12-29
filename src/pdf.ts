import type { PDFDocumentProxy } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { api } from './api.ts';

let lib: Promise<typeof import('pdfjs-dist')> | undefined;
export const pdfjs = () => (lib ??= import('pdfjs-dist').then(m => { m.GlobalWorkerOptions.workerSrc = workerUrl; return m; }));
const docs = new Map<string, Promise<PDFDocumentProxy>>();

function open(src: string): Promise<PDFDocumentProxy> {
  let d = docs.get(src);
  if (d) { docs.delete(src); docs.set(src, d); return d; }
  d = pdfjs().then(m => m.getDocument({ url: '/vault/' + src, cMapUrl: '/pdfjs/cmaps/', cMapPacked: true, standardFontDataUrl: '/pdfjs/standard_fonts/', wasmUrl: '/pdfjs/wasm/', iccUrl: '/pdfjs/iccs/' }).promise);
  docs.set(src, d);
  d.catch(() => docs.delete(src));
  // Keep a few documents open; closing the oldest frees its memory.
  if (docs.size > 4) { const [old, p] = docs.entries().next().value!; docs.delete(old); void p.then(x => x.loadingTask.destroy()).catch(() => {}); }
  return d;
}
export function closePdfs() { for (const p of docs.values()) void p.then(x => x.loadingTask.destroy()).catch(() => {}); docs.clear(); }

export interface Imported { src: string; pages: { w: number; h: number }[] }
/** Store the file, measure its pages and save its text for search. */
export async function importPdf(file: Blob, progress: (n: number, of: number) => void, canRead = false): Promise<Imported> {
  const src = await api.upload(new Blob([file], { type: 'application/pdf' })), doc = await open(src), pages: Imported['pages'] = [], text: string[] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const p = await doc.getPage(n), v = p.getViewport({ scale: 1.25 });
    pages.push({ w: Math.round(v.width), h: Math.round(v.height) });
    const t = await p.getTextContent();
    text.push(t.items.map(i => ('str' in i ? i.str + (i.hasEOL ? '\n' : '') : '')).join(''));
    p.cleanup(); progress(n, doc.numPages);
  }
  // Scanned pages are read later, in the background; until then the PDF counts as unread.
  if (!canRead || text.every(t => t.trim().length > 7)) await api.pdfText(src, text.join('\n\n'));
  return { src, pages };
}
/** Text of every page; `read` gets the pages that are only pictures. */
export async function pdfText(src: string, read: (c: HTMLCanvasElement) => Promise<string>): Promise<string> {
  const doc = await open(src), out: string[] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const t = (await (await doc.getPage(n)).getTextContent()).items.map(i => ('str' in i ? i.str + (i.hasEOL ? '\n' : '') : '')).join('');
    out.push(t.trim().length > 7 ? t : await read(await renderPdf(src, n, 1700)));
  }
  return out.join('\n\n');
}
export async function renderPdf(src: string, page: number, width: number): Promise<HTMLCanvasElement> {
  const p = await (await open(src)).getPage(page), base = p.getViewport({ scale: 1 }), viewport = p.getViewport({ scale: width / base.width });
  const c = document.createElement('canvas'); c.width = Math.round(viewport.width); c.height = Math.round(viewport.height);
  await p.render({ canvas: c, viewport }).promise;
  return c;
}
/** Matrix that takes a point on the page as shown (origin top left, `width` wide) to PDF units. */
export async function pageMatrix(src: string, page: number, width: number): Promise<number[]> {
  const p = await (await open(src)).getPage(page), v = p.getViewport({ scale: width / p.getViewport({ scale: 1 }).width }), [a, b, c, d, e, f] = v.transform, k = a * d - b * c;
  return [d / k, -b / k, -c / k, a / k, (c * f - d * e) / k, (b * e - a * f) / k];
}

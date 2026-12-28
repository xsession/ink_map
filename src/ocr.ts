import { groupLines } from './lines.ts';
import type { Answer, Ask } from './ocr.worker.ts';
import type { Board, InkLine, Item, Stroke } from './types.ts';

let worker: Worker | undefined, next = 0;
const waiting = new Map<number, (a: Answer) => void>();
const read = (strokes: Stroke[]) => send({ strokes: strokes.map(s => s.p) });
function send(what: Omit<Ask, 'id'>): Promise<{ text: string; conf: number }> {
  if (!worker) {
    worker = new Worker(new URL('./ocr.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e: MessageEvent<Answer>) => { waiting.get(e.data.id)?.(e.data); waiting.delete(e.data.id); };
    worker.onerror = e => { for (const [id, f] of waiting) f({ id, error: e.message || 'The recogniser stopped' }); waiting.clear(); worker?.terminate(); worker = undefined; };
  }
  const id = ++next, w = worker;
  return new Promise((ok, no) => { waiting.set(id, a => (a.error ? no(new Error(a.error)) : ok({ text: a.text!, conf: a.conf! }))); w.postMessage({ id, ...what } satisfies Ask); });
}

/** Text in a screenshot, scan or rendered page, one line of text per line of print. */
export async function readPicture(pic: CanvasImageSource, w: number, h: number): Promise<string> {
  const z = Math.min(1, 2600 / Math.max(w, h)), c = new OffscreenCanvas(Math.max(1, Math.round(w * z)), Math.max(1, Math.round(h * z))), g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(pic, 0, 0, c.width, c.height);
  return (await send({ picture: { rgba: g.getImageData(0, 0, c.width, c.height).data, w: c.width, h: c.height } })).text;
}

/** Bring a board's recognised text up to date, reading only lines that changed. Null if nothing did. */
export async function recogniseBoard(b: Board): Promise<InkLine[] | null> {
  const old = new Map((b.ocr ?? []).map(l => [l.k, l])), lines = groupLines(b.items), out: InkLine[] = [];
  if (lines.length === old.size && lines.every(l => { const o = old.get(l.k); return o && o.x === Math.round(l.box.x) && o.y === Math.round(l.box.y); })) return null;
  for (const l of lines) {
    const o = old.get(l.k), r = o ?? (await read(l.strokes)), at = { x: Math.round(l.box.x), y: Math.round(l.box.y), w: Math.round(l.box.w), h: Math.round(l.box.h) };
    // Drawings come out as short, unsure text. Remember them as empty so they are not read again.
    out.push({ k: l.k, text: r.conf >= 0.5 ? r.text : '', conf: Math.round(r.conf * 100) / 100, ...at });
  }
  return out;
}
/** Read a selection from top to bottom, one line of text per line of writing. */
export async function readItems(items: Item[]): Promise<string> {
  const out: string[] = [];
  for (const l of groupLines(items)) { const t = (await read(l.strokes)).text; if (t) out.push(t); }
  return out.join('\n');
}

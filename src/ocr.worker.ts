import wasm from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';
import * as ort from 'onnxruntime-web/wasm';

export interface Ask { id: number; strokes: number[][] }
export interface Answer { id: number; text?: string; conf?: number; error?: string }

ort.env.wasm.wasmPaths = { wasm };
ort.env.wasm.numThreads = 1;
const H = 48;
let ready: Promise<{ net: ort.InferenceSession; chars: string[] }> | undefined;

function dictionary(yml: string): string[] {
  const out: string[] = [];
  let inside = false;
  for (const l of yml.split('\n')) {
    if (/^\s*character_dict:/.test(l)) { inside = true; continue; }
    if (!inside) continue;
    const m = /^\s*- ?(.*)$/.exec(l);
    if (!m) { if (l.trim()) break; continue; }
    const v = m[1];
    out.push(/^'.*'$/.test(v) ? v.slice(1, -1).replaceAll("''", "'") : /^".*"$/.test(v) ? JSON.parse(v.replace(/\\x([0-9a-f]{2})/gi, '\\u00$1').replace(/\\U0*([0-9a-f]{5,6})/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))) : v);
  }
  return out;
}
const load = () => (ready ??= (async () => {
  const [model, yml] = await Promise.all([fetch('/models/inference.onnx').then(r => { if (!r.ok) throw new Error('model'); return r.arrayBuffer(); }), fetch('/models/inference.yml').then(r => r.text())]);
  return { net: await ort.InferenceSession.create(model, { executionProviders: ['wasm'] }), chars: dictionary(yml) };
})().catch(e => { ready = undefined; throw e; }));

/** Draw one line of writing dark on white, 48 px high, with an even stroke. */
function draw(strokes: number[][]): ImageData {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of strokes) for (let i = 0; i < p.length; i += 3) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); y0 = Math.min(y0, p[i + 1]); y1 = Math.max(y1, p[i + 1]); }
  const z = Math.min(36 / Math.max(y1 - y0, 6), 3000 / Math.max(1, x1 - x0)), w = Math.max(H, Math.ceil((x1 - x0) * z) + 24);
  const g = new OffscreenCanvas(w, H).getContext('2d', { willReadFrequently: true })!;
  g.fillStyle = '#fff'; g.fillRect(0, 0, w, H);
  g.lineWidth = 2.4; g.lineCap = g.lineJoin = 'round';
  const oy = (H - (y1 - y0) * z) / 2;
  for (const p of strokes) {
    g.beginPath();
    for (let i = 0; i < p.length; i += 3) g.lineTo((p[i] - x0) * z + 12, (p[i + 1] - y0) * z + oy);
    if (p.length === 3) g.lineTo((p[0] - x0) * z + 12.1, (p[1] - y0) * z + oy);
    g.stroke();
  }
  return g.getImageData(0, 0, w, H);
}
async function read(strokes: number[][]): Promise<{ text: string; conf: number }> {
  const { net, chars } = await load(), im = draw(strokes), n = im.width * H, x = new Float32Array(3 * n);
  for (let i = 0; i < n; i++) x[i] = x[i + n] = x[i + 2 * n] = im.data[i * 4] / 127.5 - 1;
  const out = await net.run({ [net.inputNames[0]]: new ort.Tensor('float32', x, [1, 3, H, im.width]) }), t = out[net.outputNames[0]];
  const [, steps, classes] = t.dims, d = t.data as Float32Array;
  // Classes are: blank, the dictionary, space.
  if (classes !== chars.length + 2) throw new Error(`The model and its alphabet do not match (${classes}, ${chars.length})`);
  let text = '', sum = 0, count = 0, prev = 0;
  for (let s = 0; s < steps; s++) {
    let best = 0, top = -Infinity;
    for (let c = 0; c < classes; c++) if (d[s * classes + c] > top) { top = d[s * classes + c]; best = c; }
    if (best && best !== prev) { text += best === classes - 1 ? ' ' : chars[best - 1]; sum += top; count++; }
    prev = best;
  }
  return { text: text.normalize('NFC').trim(), conf: count ? sum / count : 0 };
}
let queue = Promise.resolve();
self.onmessage = (e: MessageEvent<Ask>) => {
  const { id, strokes } = e.data;
  queue = queue.then(async () => {
    try { self.postMessage({ id, ...(await read(strokes)) } satisfies Answer); }
    catch (err) { self.postMessage({ id, error: String((err as Error)?.message ?? err) } satisfies Answer); }
  });
};

/** QR pages for paper: the sheets as a PDF, and reading them back from scans, a PDF or the camera. */
import { encode } from 'uqr';
import wasmUrl from 'zxing-wasm/reader/zxing_reader.wasm?url';
import { h } from './dom.ts';
import { DENSE, LARGE, pack, Pieces, ranges, restored, ZpaqError, type Restored } from './paper.ts';
import { modal } from './settings.ts';

type Bytes = Uint8Array<ArrayBuffer>;
const MM = 72 / 25.4, A4 = [595.28, 841.89] as const;
/** Codes across and down one sheet. The dense sheet is Repo2QR's own. */
const GRID = { dense: [3, 4], large: [2, 3] } as const;
type Size = keyof typeof GRID;
const perSheet = (s: Size) => GRID[s][0] * GRID[s][1];
/** The standard PDF fonts have no ő or ű, and a label needs none. */
const ascii = (s: string) => s.normalize('NFD').replace(/[^\x20-\x7e]/g, '');

/** One black path for a code, in units of one module. */
function codePath(text: string): { d: string; size: number } {
  const q = encode(text, { ecc: 'H', border: 4 }), out: string[] = [];
  q.data.forEach((row, y) => { for (let x = 0; x < row.length; x++) { if (!row[x]) continue; let e = x; while (row[e + 1]) e++; out.push(`M${x} ${y}h${e - x + 1}v1h${x - e - 1}z`); x = e; } });
  return { d: out.join(''), size: q.size };
}
export async function sheets(name: string, codes: string[], size: Size): Promise<Blob> {
  const { PDFDocument, StandardFonts, rgb } = await import('@cantoo/pdf-lib');
  const doc = await PDFDocument.create(), bold = await doc.embedFont(StandardFonts.HelveticaBold), font = await doc.embedFont(StandardFonts.Helvetica);
  const [cols, rows] = GRID[size], [pw, ph] = A4, mx = 12 * MM, my = 14 * MM, head = 14 * MM, foot = 12 * MM;
  const cw = (pw - 2 * mx) / cols, ch = (ph - 2 * my - head - foot) / rows, side = Math.min(cw, ch) * 0.78, total = codes.length, count = Math.ceil(total / (cols * rows)), black = rgb(0, 0, 0);
  const right = (page: ReturnType<typeof doc.addPage>, text: string, y: number) => page.drawText(text, { x: pw - mx - font.widthOfTextAtSize(text, 9), y, size: 9, font });
  doc.setTitle(ascii(name)); doc.setCreator('InkMap');
  let page = doc.addPage([pw, ph]);
  codes.forEach((code, i) => {
    const at = i % (cols * rows);
    if (!at) {
      if (i) page = doc.addPage([pw, ph]);
      page.drawText('Repo2QR archive', { x: mx, y: ph - my - 10, size: 12, font: bold }); right(page, `Page ${i / (cols * rows) + 1}/${count}`, ph - my - 10);
      page.drawText(`File: ${ascii(name).slice(0, 80)}`, { x: mx, y: ph - my - 24, size: 9, font }); right(page, `Slices: ${total}`, ph - my - 24);
      page.drawText('Made with InkMap. Scan the codes in any order with InkMap or Repo2QR; each one holds its number and the total.', { x: mx, y: my - 6, size: 8, font });
    }
    const x = mx + (at % cols) * cw + (cw - side) / 2, top = ph - my - head - Math.floor(at / cols) * ch - ch * 0.1, { d, size: n } = codePath(code), label = `${i + 1}/${total}`;
    page.drawSvgPath(d, { x, y: top, scale: side / n, color: black, borderWidth: 0 });
    page.drawText(label, { x: x + side / 2 - bold.widthOfTextAtSize(label, 12) / 2, y: top - side - 14, size: 12, font: bold });
  });
  return new Blob([await doc.save() as Bytes], { type: 'application/pdf' });
}

/** Choose the size of the codes, then save the sheets. */
export function paperDialog(name: string, data: Bytes, save: (pdf: Blob, name: string) => void, note = ''): Promise<void> {
  return modal('Paper copy as QR codes', close => {
    const status = h('p', { cls: 'muted' }, 'Counting…'), error = h('p', { cls: 'error' }), go = h('button', { type: 'button', cls: 'primary', disabled: true }, 'Save the sheets as PDF');
    let size: Size = 'dense', sets: Record<Size, string[]> | undefined;
    const show = () => { if (!sets) return; const n = sets[size].length, s = Math.ceil(n / perSheet(size)); status.textContent = `${n} ${n === 1 ? 'code' : 'codes'} on ${s} ${s === 1 ? 'sheet' : 'sheets'} of A4, for ${data.length.toLocaleString()} bytes.${s > 20 ? ' That is a lot of paper: ink and pictures take much more room than text.' : ''}`; };
    const pick = (v: Size, label: string, hint: string) => h('label', { cls: 'paper-size' }, h('input', { type: 'radio', name: 'paper-size', checked: v === size, onchange: () => { size = v; show(); } }), h('span', {}, h('b', {}, label), h('small', { cls: 'muted' }, hint)));
    void Promise.all([pack(data, DENSE), pack(data, LARGE)]).then(([dense, large]) => { sets = { dense, large }; go.disabled = false; show(); }, e => { status.textContent = ''; error.textContent = e instanceof Error ? e.message : String(e); });
    go.onclick = async () => {
      go.disabled = true; go.textContent = 'Drawing the codes…';
      try { save(await sheets(name, sets![size], size), `${name.replace(/\.[^.]+$/, '')} QR.pdf`); close(); } catch (e) { error.textContent = e instanceof Error ? e.message : String(e); go.disabled = false; go.textContent = 'Save the sheets as PDF'; }
    };
    return [h('p', {}, h('b', {}, name), ' is packed and printed as QR codes. Scanned again, in any order, the codes give the file back, here with “Restore from QR pages” or with Repo2QR and its Android app.'),
      note && h('p', { cls: 'muted' }, note),
      h('div', { cls: 'paper-sizes' }, pick('dense', 'Dense', '12 codes a sheet, as Repo2QR prints them. Needs a good print and a scanner or a steady camera.'), pick('large', 'Large', '6 codes a sheet. More paper, read more easily by a phone.')),
      status, error, h('div', { cls: 'row' }, h('button', { type: 'button', onclick: close }, 'Cancel'), go)];
  });
}

let reader: Promise<typeof import('zxing-wasm/reader')> | undefined;
/** The reader's program is served by InkMap itself, never fetched from elsewhere. */
const zxing = () => (reader ??= import('zxing-wasm/reader').then(m => { m.prepareZXingModule({ overrides: { locateFile: () => wasmUrl } }); return m; }));
async function codesIn(image: Blob | ImageData): Promise<string[]> {
  const found = await (await zxing()).readBarcodes(image, { formats: ['QRCode'], tryHarder: true, maxNumberOfSymbols: 64 });
  return found.map(f => f.text);
}
/** Every page of a PDF as a picture, sharp enough for dense codes. */
async function* pdfPages(file: Blob): AsyncGenerator<ImageData> {
  const lib = await import('pdfjs-dist'), { default: workerSrc } = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
  lib.GlobalWorkerOptions.workerSrc = workerSrc;
  const task = lib.getDocument({ data: await file.arrayBuffer(), cMapUrl: '/pdfjs/cmaps/', cMapPacked: true, standardFontDataUrl: '/pdfjs/standard_fonts/', wasmUrl: '/pdfjs/wasm/', iccUrl: '/pdfjs/iccs/' }), doc = await task.promise;
  try {
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n), base = page.getViewport({ scale: 1 }), view = page.getViewport({ scale: Math.min(4.5, 4200 / Math.max(base.width, base.height)) });
      const canvas = h('canvas', { width: Math.ceil(view.width), height: Math.ceil(view.height) }), ctx = canvas.getContext('2d', { willReadFrequently: true })!;
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvas, canvasContext: ctx, viewport: view }).promise;
      yield ctx.getImageData(0, 0, canvas.width, canvas.height);
      page.cleanup(); canvas.width = canvas.height = 0;
    }
  } finally { void task.destroy(); }
}

export interface RestoreHooks {
  /** Make a note from what came back, and open it. */
  note(r: Extract<Restored, { kind: 'note' | 'text' }>): Promise<void>;
  save(file: Blob, name: string): void;
}
/** Collect codes from files or the camera until the file is whole, then hand it over. */
export function restoreDialog(k: RestoreHooks): Promise<void> {
  let stop = () => {};
  return modal('Restore from QR pages', close => {
    const pieces = new Pieces(), status = h('p', {}, 'No code read yet.'), error = h('p', { cls: 'error' }), bar = h('progress', { max: 1, value: 0, hidden: true }), video = h('video', { cls: 'paper-video', playsInline: true, muted: true, hidden: true });
    const finish = h('button', { type: 'button', cls: 'primary', disabled: true }, 'Restore');
    let foreign = 0;
    const take = (texts: string[]) => {
      let fresh = 0; for (const t of texts) { const r = pieces.add(t); if (r === 'new') fresh++; else if (r === 'other') foreign++; }
      if (pieces.total) { bar.hidden = false; bar.max = pieces.total; bar.value = pieces.count; }
      status.textContent = !pieces.total ? 'No Repo2QR code found yet.' : pieces.done ? (pieces.total === 1 ? 'The one code is read.' : `All ${pieces.total} codes are read.`) : `${pieces.count} of ${pieces.total} codes read. Still missing: ${ranges(pieces.missing)}.`;
      if (foreign) error.textContent = `${foreign} ${foreign === 1 ? 'code belongs' : 'codes belong'} to another archive and ${foreign === 1 ? 'was' : 'were'} left out.`;
      finish.disabled = !pieces.done; if (pieces.done) stop();
      return fresh;
    };
    const fromFiles = async (files: File[]) => {
      error.textContent = '';
      for (const f of files) {
        status.textContent = `Reading ${f.name}…`;
        try {
          if (/\.pdf$/i.test(f.name) || f.type === 'application/pdf') { let n = 0; for await (const img of pdfPages(f)) { status.textContent = `Reading ${f.name}, page ${++n}…`; take(await codesIn(img)); } }
          else if (/\.txt$/i.test(f.name)) take((await f.text()).split(/\s+/));
          else take(await codesIn(f));
        } catch (e) { error.textContent = `${f.name}: ${e instanceof Error ? e.message : String(e)}`; }
      }
      take([]);
    };
    const camera = async () => {
      error.textContent = '';
      if (!navigator.mediaDevices?.getUserMedia) { error.textContent = 'This window has no access to a camera. Scan or photograph the sheets and choose the pictures instead.'; return; }
      let stream: MediaStream;
      try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } } }); }
      catch (e) { error.textContent = e instanceof DOMException && e.name === 'NotAllowedError' ? 'The camera is not allowed for InkMap. Allow it in the browser or the system settings, or choose pictures of the sheets.' : 'No camera could be opened. Choose scans or pictures of the sheets instead.'; return; }
      let on = true; stop(); stop = () => { on = false; stream.getTracks().forEach(t => t.stop()); video.hidden = true; video.srcObject = null; stop = () => {}; };
      video.srcObject = stream; video.hidden = false; await video.play().catch(() => {});
      const canvas = h('canvas'), ctx = canvas.getContext('2d', { willReadFrequently: true })!;
      while (on) {
        if (video.videoWidth) { canvas.width = video.videoWidth; canvas.height = video.videoHeight; ctx.drawImage(video, 0, 0); try { take(await codesIn(ctx.getImageData(0, 0, canvas.width, canvas.height))); } catch { /* the next frame may do */ } }
        await new Promise(r => setTimeout(r, 180));
      }
    };
    finish.onclick = async () => {
      finish.disabled = true; error.textContent = '';
      try {
        const r = restored(await pieces.file());
        if (r.kind === 'file') k.save(new Blob([r.data]), 'restored.bin'); else await k.note(r);
        close();
      } catch (e) {
        if (e instanceof ZpaqError) { k.save(new Blob([e.packed]), 'restored.zpaq'); error.textContent = `${e.message} The packed file was saved as restored.zpaq; unpack it with zpaq or with Repo2QR.`; }
        else { error.textContent = e instanceof Error ? e.message : String(e); finish.disabled = false; }
      }
    };
    const input = h('input', { type: 'file', multiple: true, accept: 'application/pdf,image/*,.txt', hidden: true, onchange: () => { void fromFiles([...(input.files ?? [])]); input.value = ''; } });
    return [h('p', {}, 'Read sheets made with “Paper copy as QR codes” or with Repo2QR. Add scans, photographs or the PDF, in any order and as many times as needed, or hold the sheets up to the camera.'),
      h('div', { cls: 'row-left' }, h('button', { type: 'button', cls: 'txt', onclick: () => input.click() }, 'Choose scans, pictures or a PDF…'), h('button', { type: 'button', cls: 'txt', onclick: () => void camera() }, 'Use the camera'), input),
      video, bar, status, error, h('div', { cls: 'row' }, h('button', { type: 'button', onclick: close }, 'Cancel'), finish)];
  }).finally(() => stop());
}

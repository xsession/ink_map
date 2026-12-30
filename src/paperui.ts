/** QR pages for paper: the sheets as a PDF, and reading them back from scans, a PDF or the camera. */
import { encode } from 'uqr';
import wasmUrl from 'zxing-wasm/reader/zxing_reader.wasm?url';
import { api } from './api.ts';
import { DISCS, draw, GRADES, plan, planRing, readDisc, room, svg, toRGBA, type DiscKind, type DiscPlan, type Grade, type Picture } from './disc.ts';
import { canWrite } from './burnplan.ts';
import { ECCS, isOwn, readQr, type Ecc } from './qrset.ts';
import { h } from './dom.ts';
import { DENSE, LARGE, pack, Pieces, ranges, restored, ZpaqError, type Restored } from './paper.ts';
import { browse, modal } from './settings.ts';

type Bytes = Uint8Array<ArrayBuffer>;
const MM = 72 / 25.4, A4 = [595.28, 841.89] as const;
/** How a sheet is laid out, and how its codes are made. */
export interface Layout { cols: number; rows: number; ecc: Ecc; quiet: number; labels: boolean }
/** The dense sheet is Repo2QR's own; `own` is what was set under “QR copies”. */
type Size = 'dense' | 'large' | 'own';
const LAYOUT: Record<'dense' | 'large', Layout> = { dense: { cols: 3, rows: 4, ecc: 'H', quiet: 4, labels: true }, large: { cols: 2, rows: 3, ecc: 'H', quiet: 4, labels: true } };
/** The standard PDF fonts have no ő or ű, and a label needs none. */
const ascii = (s: string) => s.normalize('NFD').replace(/[^\x20-\x7e]/g, '');

/** One black path for a code, in units of one module. */
function codePath(text: string, l: Layout): { d: string; size: number } {
  const q = encode(text, { ecc: l.ecc, border: l.quiet }), out: string[] = [];
  q.data.forEach((row, y) => { for (let x = 0; x < row.length; x++) { if (!row[x]) continue; let e = x; while (row[e + 1]) e++; out.push(`M${x} ${y}h${e - x + 1}v1h${x - e - 1}z`); x = e; } });
  return { d: out.join(''), size: q.size };
}
export async function sheets(name: string, codes: string[], l: Layout | 'dense' | 'large'): Promise<Blob> {
  if (typeof l === 'string') l = LAYOUT[l];
  const { PDFDocument, StandardFonts, rgb } = await import('@cantoo/pdf-lib');
  const doc = await PDFDocument.create(), bold = await doc.embedFont(StandardFonts.HelveticaBold), font = await doc.embedFont(StandardFonts.Helvetica);
  const { cols, rows } = l, [pw, ph] = A4, mx = 12 * MM, my = 14 * MM, head = 14 * MM, foot = 12 * MM;
  const cw = (pw - 2 * mx) / cols, ch = (ph - 2 * my - head - foot) / rows, side = Math.min(cw, ch) * 0.78, total = codes.length, count = Math.ceil(total / (cols * rows)), black = rgb(0, 0, 0);
  const right = (page: ReturnType<typeof doc.addPage>, text: string, y: number) => page.drawText(text, { x: pw - mx - font.widthOfTextAtSize(text, 9), y, size: 9, font });
  doc.setTitle(ascii(name)); doc.setCreator('InkMap');
  let page = doc.addPage([pw, ph]);
  codes.forEach((code, i) => {
    const at = i % (cols * rows);
    if (!at) {
      if (i) page = doc.addPage([pw, ph]);
      if (l.labels) { page.drawText('Repo2QR archive', { x: mx, y: ph - my - 10, size: 12, font: bold }); right(page, `Page ${i / (cols * rows) + 1}/${count}`, ph - my - 10);
      page.drawText(`File: ${ascii(name).slice(0, 80)}`, { x: mx, y: ph - my - 24, size: 9, font }); right(page, `Slices: ${total}`, ph - my - 24); }
      if (l.labels) page.drawText('Made with InkMap. Scan the codes in any order with InkMap or Repo2QR; each one holds its number and the total.', { x: mx, y: my - 6, size: 8, font });
    }
    const x = mx + (at % cols) * cw + (cw - side) / 2, top = ph - my - head - Math.floor(at / cols) * ch - ch * 0.1, { d, size: n } = codePath(code, l), label = `${i + 1}/${total}`;
    page.drawSvgPath(d, { x, y: top, scale: side / n, color: black, borderWidth: 0 });
    if (l.labels) page.drawText(label, { x: x + side / 2 - bold.widthOfTextAtSize(label, 12) / 2, y: top - side - 14, size: 12, font: bold });
  });
  return new Blob([await doc.save() as Bytes], { type: 'application/pdf' });
}

/** Choose the size of the codes, then save the sheets. */
export function paperDialog(name: string, data: Bytes, save: (pdf: Blob, name: string) => void, note = ''): Promise<void> {
  return modal('Paper copy as QR codes', close => {
    const status = h('p', { cls: 'muted' }, 'Counting…'), error = h('p', { cls: 'error' }), go = h('button', { type: 'button', cls: 'primary', disabled: true }, 'Save the sheets as PDF');
    const set = readQr(), mine: Layout = { cols: set.cols, rows: set.rows, ecc: set.ecc, quiet: set.quiet, labels: set.labels }, layout = (s: Size) => (s === 'own' ? mine : LAYOUT[s]), perSheet = (s: Size) => layout(s).cols * layout(s).rows;
    let size: Size = isOwn(set) ? 'own' : 'dense', sets: Record<Size, string[]> | undefined;
    if (data.length > set.maxMb * 1e6) return [h('p', { cls: 'error' }, `${name} has ${(data.length / 1e6).toFixed(1)} MB, more than the ${set.maxMb} MB set as the largest file for QR copies (Settings, QR copies).`), h('div', { cls: 'row' }, h('button', { type: 'button', onclick: close }, 'Close'))];
    const show = () => { if (!sets) return; const n = sets[size].length, s = Math.ceil(n / perSheet(size)); status.textContent = `${n} ${n === 1 ? 'code' : 'codes'} on ${s} ${s === 1 ? 'sheet' : 'sheets'} of A4, for ${data.length.toLocaleString()} bytes.${s > 20 ? ' That is a lot of paper: ink and pictures take much more room than text.' : ''}`; };
    const pick = (v: Size, label: string, hint: string) => h('label', { cls: 'paper-size' }, h('input', { type: 'radio', name: 'paper-size', checked: v === size, onchange: () => { size = v; show(); } }), h('span', {}, h('b', {}, label), h('small', { cls: 'muted' }, hint)));
    void Promise.all([pack(data, DENSE), pack(data, LARGE), pack(data, set.chunk, set.compress)]).then(([dense, large, own]) => { sets = { dense, large, own }; go.disabled = false; show(); }, e => { status.textContent = ''; error.textContent = e instanceof Error ? e.message : String(e); });
    go.onclick = async () => {
      go.disabled = true; go.textContent = 'Drawing the codes…';
      try { save(await sheets(name, sets![size], layout(size)), `${name.replace(/\.[^.]+$/, '')} QR.pdf`); close(); } catch (e) { error.textContent = e instanceof Error ? e.message : String(e); go.disabled = false; go.textContent = 'Save the sheets as PDF'; }
    };
    return [h('p', {}, h('b', {}, name), ' is packed and printed as QR codes. Scanned again, in any order, the codes give the file back, here with “Restore from QR pages” or with Repo2QR and its Android app.'),
      note && h('p', { cls: 'muted' }, note),
      h('div', { cls: 'paper-sizes' }, pick('dense', 'Dense', '12 codes a sheet, as Repo2QR prints them. Needs a good print and a scanner or a steady camera.'), pick('large', 'Large', '6 codes a sheet. More paper, read more easily by a phone.'), pick('own', 'As set', `${set.cols * set.rows} codes a sheet, ${set.chunk} letters a code, ${ECCS.find(e => e[0] === set.ecc)![1].toLowerCase()} error correction${set.compress ? '' : ', not packed'}. Change it in Settings, QR copies.`)),
      status, error, h('div', { cls: 'row' }, h('button', { type: 'button', onclick: close }, 'Cancel'), go)];
  });
}

let reader: Promise<typeof import('zxing-wasm/reader')> | undefined;
/** The reader's program is served by InkMap itself, never fetched from elsewhere. */
const zxing = () => (reader ??= import('zxing-wasm/reader').then(m => { m.prepareZXingModule({ overrides: { locateFile: () => wasmUrl } }); return m; }));
async function codesIn(image: Blob | ImageData): Promise<string[]> {
  // A picture burnt into a disc may show its codes light on dark.
  const found = await (await zxing()).readBarcodes(image, { formats: ['QRCode'], tryHarder: true, tryInvert: true, maxNumberOfSymbols: 96 });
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
/** A written disc to read the codes from: the disc in a drive, or the .iso or .wav file of one. */
export interface DiscSource { dev?: string; file?: string }
export function restoreDialog(k: RestoreHooks, disc?: DiscSource): Promise<void> {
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
          else {
            take(await codesIn(f));
            // A photograph of a disc is faint under its shine: look again with the codes made plain.
            if (!pieces.done) { status.textContent = `Looking closer at ${f.name}…`; const p = await pictureOf(f); if (p) await readDisc(p, q => codesIn(new ImageData(q.data as Uint8ClampedArray<ArrayBuffer>, q.width, q.height)), found => { take([...found]); return pieces.done; }); }
          }
        } catch (e) { error.textContent = `${f.name}: ${e instanceof Error ? e.message : String(e)}`; }
      }
      take([]);
    };
    // The bytes of a disc say where the laser left it dark, so the picture is drawn from them and the codes are read in it.
    const fromDisc = async (d: DiscSource) => {
      error.textContent = '';
      for (const grade of ['', 'veryfine']) {
        status.textContent = grade ? `${status.textContent} Reading once more, twice as closely…` : d.dev ? 'Reading the disc in the drive. A whole disc takes several minutes…' : 'Reading the file. A whole disc takes a minute or more…';
        try {
          const grey = await api.discLook(d.file ?? '', '', grade, d.dev ?? ''), px = Math.round(Math.sqrt(grey.length));
          status.textContent = 'Looking for the codes in what was read…';
          await readDisc({ data: toRGBA(grey), width: px, height: px }, q => codesIn(new ImageData(q.data as Uint8ClampedArray<ArrayBuffer>, q.width, q.height)), found => { take([...found]); return pieces.done; });
        } catch (e) { error.textContent = e instanceof Error ? e.message : String(e); take([]); return; }
        take([]); if (pieces.done) return;
      }
    };
    if (disc) void fromDisc(disc);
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
    return [h('p', {}, 'Read sheets made with “Paper copy as QR codes” or with Repo2QR, or a disc made with “Disc copy as QR codes”. Add scans, photographs or the PDF, in any order and as many times as needed, or hold them up to the camera. Photograph a disc from straight above, in even light, and add more photographs taken in other light if codes are missing.'),
      h('div', { cls: 'row-left' }, h('button', { type: 'button', cls: 'txt', onclick: () => input.click() }, 'Choose scans, pictures or a PDF…'), h('button', { type: 'button', cls: 'txt', onclick: () => void camera() }, 'Use the camera'), input),
      video, bar, status, error, h('div', { cls: 'row' }, h('button', { type: 'button', onclick: close }, 'Cancel'), finish)];
  }).finally(() => stop());
}

/** A photograph as its points, made smaller if it is very large. */
async function pictureOf(f: Blob): Promise<Picture | null> {
  try {
    const im = await createImageBitmap(f), k = Math.min(1, 3200 / Math.max(im.width, im.height)), w = Math.round(im.width * k), hh = Math.round(im.height * k);
    const c = h('canvas', { width: w, height: hh }), ctx = c.getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(im, 0, 0, w, hh); im.close();
    return ctx.getImageData(0, 0, w, hh);
  } catch { return null; }
}
const kB = (n: number) => (n < 1000 ? `${n} bytes` : `${(n / 1000).toFixed(1)} kB`);
/**
 * QR codes for the data side of a disc: choose the disc and the size of the codes, see them on the disc, then save
 * the picture, or for a CD have InkMap write the audio track that shows it. `near` tells whether InkMap runs here.
 */
export function discDialog(name: string, data: Bytes, save: (file: Blob, name: string) => void, near: boolean, note = '', burn?: (cue: string) => void): Promise<void> {
  let watch = 0;
  return modal('Disc copy as QR codes', close => {
    let kind: DiscKind = 'cd', grade: Grade = 'medium', now: DiscPlan | null = null, run = 0;
    const ecc = readQr().discEcc;
    const view = h('canvas', { cls: 'disc-view', width: 520, height: 520, role: 'img', 'aria-label': 'The codes on the disc' }), status = h('p', { cls: 'muted' }), error = h('p', { cls: 'error' }), progress = h('progress', { max: 1, value: 0, hidden: true });
    const savePic = h('button', { type: 'button', disabled: true }, 'Save the picture'), make = h('button', { type: 'button', cls: 'primary', disabled: true }, 'Write the CD track…'), stop = h('button', { type: 'button', hidden: true, onclick: () => void api.discStop() }, 'Stop');
    const stem = name.replace(/\.[^.]+$/, '');
    // Before a disc is used up: the written file is read back the way the disc will hold it, and its codes are counted.
    let written = '', wanted = 0;
    const check = h('button', { type: 'button', hidden: true, title: 'Reads the written file back the way the disc will hold it, and counts the codes in it' }, 'Check what was written');
    check.onclick = async () => {
      check.disabled = true; error.textContent = ''; const said = status.textContent; status.textContent = 'Reading the file back. A whole disc takes a minute or more…';
      try {
        const grey = await api.discLook(written, kind, grade), px = Math.round(Math.sqrt(grey.length)), pic = { data: toRGBA(grey), width: px, height: px };
        const tmp = h('canvas', { width: px, height: px }); tmp.getContext('2d')!.putImageData(new ImageData(pic.data, px, px), 0, 0);
        const g = view.getContext('2d')!; g.clearRect(0, 0, 520, 520); g.imageSmoothingQuality = 'high'; g.drawImage(tmp, 0, 0, 520, 520);
        status.textContent = 'Looking for the codes in what was read back…';
        const found = await readDisc(pic, p => codesIn(new ImageData(p.data as Uint8ClampedArray<ArrayBuffer>, p.width, p.height)), f => f.size >= wanted && wanted > 0);
        const mine = now ? found.filter(t => now!.codes.includes(t)).length : found.length;
        status.textContent = wanted && mine >= wanted ? `Read back from the file: all ${wanted} ${wanted === 1 ? 'code is' : 'codes are'} there. The picture above is what was read.` : `Read back from the file: ${mine} of ${wanted || '?'} codes were found. The picture above is what was read.`;
        if (wanted && mine < wanted) error.textContent = 'Not every code was found in the file. Write it again before burning it.';
      } catch (e) { status.textContent = said; error.textContent = (e as Error).message; }
      check.disabled = false;
    };
    // Files that go on the disc too: they take its inner part, and the codes the rest.
    const items: string[] = [], chosen = h('div', { cls: 'disc-files' });
    let space: { files: number; bytes: number; inner: number } | null = null;
    const size = (n: number) => (n < 1e6 ? kB(n) : n < 1e9 ? `${(n / 1e6).toFixed(n < 1e7 ? 1 : 0)} MB` : `${(n / 1e9).toFixed(2)} GB`);
    const add = (file: boolean) => h('button', { type: 'button', onclick: async () => {
      const p = await browse({ title: file ? 'A file for the disc' : 'A folder for the disc', start: items.at(-1) ?? localStorage.getItem('inkmap.burn.dir') ?? '', file, about: 'It is put on the disc as a file any computer reads. The codes take the rest of the disc.' });
      if (p === null || items.includes(p)) return;
      items.push(p); onto = null; list(); void show();
    } }, file ? 'Add a file…' : 'Add a folder…');
    // The codes can be left away, for a disc of the files only.
    let codes = true;
    const withCodes = h('input', { type: 'checkbox', checked: true, onchange: () => { codes = withCodes.checked; if (!codes) onto = null; void show(); } });
    // A disc that is written in part and not closed: the codes go on its free rest.
    let onto: { dev: string; next: number; name: string } | null = null;
    const useRest = h('button', { type: 'button', title: 'For a disc that is written in part and was not closed: the codes are laid on the part that is still free' }, 'Use the rest of the disc in the drive'), restNote = h('span', { cls: 'muted' });
    useRest.onclick = async () => {
      if (onto) { onto = null; void show(); return; }
      useRest.disabled = true; error.textContent = ''; restNote.textContent = 'Asking the drive…';
      try {
        const st = await api.burn(), writers = st.drives.filter(canWrite); let seen = '';
        if (!writers.length) throw new Error(st.able ? 'This computer has no drive that writes discs.' : 'Discs can be written on Linux and on Windows.');
        for (const d of writers) {
          const m = await api.burnMedia(d.dev);
          if (m.status === 'appendable' && m.next !== undefined && m.family) { onto = { dev: d.dev, next: m.next, name: m.kind }; kind = m.family; items.length = 0; list(); codes = withCodes.checked = true; document.querySelectorAll<HTMLInputElement>('input[name="disc-kind"]').forEach((r, n) => { r.checked = (Object.keys(DISCS) as DiscKind[])[n] === kind; }); break; }
          seen ||= !m.kind ? `No disc is in ${d.dev}.` : m.status === 'blank' ? `The ${m.kind} in ${d.dev} is empty: it needs nothing special, write it as usual.` : m.status === 'appendable' ? `The ${m.kind} in ${d.dev} is open, but the drive does not say where it goes on${st.os === 'windows' ? '; on Windows InkMap cannot find that out' : ''}.` : `The ${m.kind} in ${d.dev} is closed or full: a drive cannot write on it any more. For such a disc there is “For an engraver or printer…”.`;
        }
        if (!onto) throw new Error(seen);
      } catch (e) { error.textContent = (e as Error).message; }
      useRest.disabled = false; restNote.textContent = ''; void show();
    };
    // For a disc no drive can write on: the codes as a drawing for a laser engraver, a cutter or a printer.
    const engrave = h('button', { type: 'button', title: 'The codes as an SVG drawing with true sizes, for a laser engraver, a cutter or a printer' }, 'For an engraver or printer…');
    engrave.onclick = () => void modal('Codes for an engraver or printer', shut => {
      const from = h('input', { type: 'number', min: 8, max: 58, step: 0.5, value: String(DISCS[kind].inner), 'aria-label': 'From, in millimetres from the middle' }), to = h('input', { type: 'number', min: 12, max: 60, step: 0.5, value: String(DISCS[kind].outer), 'aria-label': 'To, in millimetres from the middle' });
      const mirror = h('input', { type: 'checkbox' }), outline = h('input', { type: 'checkbox', checked: true }), says = h('p', { cls: 'muted' }), go = h('button', { type: 'button', cls: 'primary', disabled: true }, 'Save the drawing as SVG');
      let p: DiscPlan | null = null, turn = 0;
      const lay = async () => { const id = ++turn, q = await planRing(data, kind, grade, Number(from.value) || 0, Number(to.value) || 0, ecc); if (id !== turn) return; p = q?.fits ? q : null; go.disabled = !p; says.textContent = !q ? 'Codes of this size have no room on this ring.' : q.fits ? `${q.codes.length} ${q.codes.length === 1 ? 'code' : 'codes'} of ${q.size.toFixed(1)} mm in ${q.slots.length} places, with squares of ${GRADES[grade].dot} mm.` : `This needs ${q.codes.length} codes and the ring has ${q.slots.length} places. Widen the ring, or choose smaller codes.`; };
      from.oninput = to.oninput = () => void lay(); void lay();
      go.onclick = () => { if (!p) return; save(new Blob([svg(p, { mirror: mirror.checked, outline: outline.checked })], { type: 'image/svg+xml' }), `${stem} disc.svg`); shut(); };
      return [h('p', {}, 'A disc that is full, closed or pressed cannot be written by a drive any more. Its sides can still be engraved or printed: this gives the codes as a drawing of 120 mm with true sizes, in the size chosen in the dialog behind.'),
        h('div', { cls: 'disc-ring' }, h('label', {}, 'From ', from, ' mm'), h('label', {}, 'to ', to, ' mm from the middle')),
        h('label', { cls: 'check' }, mirror, ' Mirrored, for a side that is looked at from behind'), h('label', { cls: 'check' }, outline, ' With the edge and the hole of the disc as red hair lines'),
        says, h('div', { cls: 'row' }, h('button', { type: 'button', onclick: shut }, 'Cancel'), go)];
    });
    const list = () => chosen.replaceChildren(...items.map((p, n) => h('span', { cls: 'chip', title: p }, p.replace(/^.*[\\/]/, ''), h('button', { type: 'button', cls: 'txt', 'aria-label': `Take ${p} off the disc`, onclick: () => { items.splice(n, 1); list(); void show(); } }, '×'))));
    const show = async () => {
      const id = ++run; error.textContent = ''; savePic.disabled = make.disabled = true; check.hidden = true;
      space = null;
      useRest.textContent = onto ? 'Do not use the rest of a disc' : 'Use the rest of the disc in the drive'; engrave.disabled = false;
      if (items.length || onto) try { space = await api.discRoom(kind, items, onto?.next); } catch (e) { if (id !== run) return; view.getContext('2d')!.clearRect(0, 0, 520, 520); now = null; status.textContent = ''; error.textContent = (e as Error).message; return; }
      if (id !== run) return;
      const p = await plan(data, kind, grade, space?.inner, ecc); if (id !== run) return;
      now = p?.fits ? p : null;
      const g = view.getContext('2d')!, c = 260, mm = 520 / 124;
      g.clearRect(0, 0, 520, 520);
      if (p && codes) { const pic = new ImageData(toRGBA(draw(p, 496)), 496, 496), tmp = h('canvas', { width: 496, height: 496 }); tmp.getContext('2d')!.putImageData(pic, 0, 0); g.save(); g.beginPath(); g.arc(c, c, 60 * mm, 0, 7); g.clip(); g.fillStyle = '#d9dde3'; g.fillRect(0, 0, 520, 520); g.globalCompositeOperation = 'multiply'; g.drawImage(tmp, c - 60 * mm, c - 60 * mm, 120 * mm, 120 * mm); g.restore(); }
      // The part the files take: a plain ring from the inside.
      if (space) { g.save(); g.beginPath(); g.arc(c, c, Math.min(space.inner, DISCS[kind].outer) * mm, 0, 7); g.arc(c, c, DISCS[kind].inner * mm, 0, 7, true); g.fillStyle = 'rgba(31, 86, 216, .28)'; g.fill('evenodd'); g.restore(); }
      // The hub and the edges of the ring that can be burnt.
      g.strokeStyle = '#8a8f98'; g.lineWidth = 1; for (const r of [60, DISCS[kind].outer, DISCS[kind].inner]) { g.beginPath(); g.arc(c, c, r * mm, 0, 7); g.stroke(); }
      g.save(); g.globalCompositeOperation = 'destination-out'; g.beginPath(); g.arc(c, c, 7.5 * mm, 0, 7); g.fill(); g.restore();
      const taken = onto && space ? ` The ${onto.name} in ${onto.dev} is written out to ${space.inner.toFixed(1)} mm from the middle (the blue ring); the codes go on the rest.` : space ? ` The files (${space.files.toLocaleString()}, ${size(space.bytes)}) take the blue ring, out to ${space.inner.toFixed(1)} mm from the middle.` : '';
      if (!codes) { now = null; g.save(); g.beginPath(); g.arc(c, c, 60 * mm, 0, 7); g.arc(c, c, 7.5 * mm, 0, 7, true); g.fillStyle = '#d9dde3'; g.fill('evenodd'); g.restore(); if (space && space.inner < DISCS[kind].outer) { g.save(); g.beginPath(); g.arc(c, c, space.inner * mm, 0, 7); g.arc(c, c, DISCS[kind].inner * mm, 0, 7, true); g.fillStyle = 'rgba(31, 86, 216, .28)'; g.fill('evenodd'); g.restore(); }
        const fits = items.length > 0 && !!space && space.inner < DISCS[kind].outer; status.textContent = !items.length ? 'Without the codes there is nothing to write yet: add files.' : fits ? `Only the files (${space!.files.toLocaleString()}, ${size(space!.bytes)}) are written, as a disc any computer reads. No codes are drawn.` : `These files do not fit on a ${DISCS[kind].name}.`;
        savePic.disabled = true; make.disabled = !fits || !near; make.textContent = 'Write the image of the files…'; return; }
      status.textContent = !p ? (space ? `Beside the files (${size(space.bytes)}) these codes have no room on the ${DISCS[kind].name}. Take fewer files, or smaller codes.` : 'These codes are too large for the disc.') : p.fits ? `${p.codes.length} ${p.codes.length === 1 ? 'code' : 'codes'} of ${p.size.toFixed(1)} mm, repeated over ${p.slots.length} places along the spiral, so each is there ${Math.floor(p.slots.length / p.codes.length)} times or more.${taken}`
        : `This needs ${p.codes.length} codes and the ${DISCS[kind].name} has ${p.slots.length} places at this size (about ${kB(room(kind, grade, space?.inner, ecc))} after packing). Choose smaller codes, or store less.${taken}`;
      savePic.disabled = !now; make.disabled = !now || !near; make.textContent = kind === 'dvd' ? 'Write the DVD image…' : kind === 'bd' ? 'Write the Blu-ray image…' : 'Write the CD track…';
      make.title = !near ? 'It is written on the computer where InkMap runs.' : '';
    };
    const pick = <T extends string>(group: string, all: [T, string, string][], get: () => T, set: (v: T) => void) => h('div', { cls: 'paper-sizes' }, ...all.map(([v, label, hint]) => h('label', { cls: 'paper-size' }, h('input', { type: 'radio', name: group, checked: v === get(), onchange: () => { set(v); void show(); } }), h('span', {}, h('b', {}, label), h('small', { cls: 'muted' }, hint)))));
    savePic.onclick = () => {
      if (!now) return;
      const px = 4000, c = h('canvas', { width: px, height: px }); c.getContext('2d')!.putImageData(new ImageData(toRGBA(draw(now, px)), px, px), 0, 0);
      c.toBlob(b => { if (b) save(b, `${stem} disc ${DISCS[kind].name}.png`); }, 'image/png');
    };
    const follow = () => { watch = window.setInterval(async () => {
      const j = await api.discJob().catch(() => null); if (!j) return;
      progress.hidden = false; progress.max = j.of || 1; progress.value = j.done;
      if (j.state === 'working') { status.textContent = `Writing: ${Math.round(100 * j.done / (j.of || 1))} %`; return; }
      clearInterval(watch); stop.hidden = true; make.disabled = savePic.disabled = false;
      check.hidden = j.state !== 'done' || !j.wav || !j.codes; written = j.wav ?? ''; wanted = j.codes ?? 0;
      if (j.state === 'done' && !j.codes) { status.textContent = `Written: ${j.wav} with the ${j.files} files. Burn it as an image in the disc writer under “Burn an image”. No codes are on it.`; return; }
      if (j.state === 'done' && j.rest !== undefined) { status.textContent = j.toc ? `Written: ${j.wav} and its .toc list, for the rest of this very disc. Burn the .toc in the disc writer under “Audio CD”, at a low speed. InkMap first looks whether the disc still goes on at the same place.` : `Written: ${j.wav}, for the rest of this very disc. Burn it in the disc writer under “Burn an image”: InkMap writes it after what the disc holds, and first looks whether the disc still goes on at the same place.`; if (j.toc && burn) { const toc = j.toc; status.append(' ', h('button', { type: 'button', cls: 'txt', onclick: () => { close(); burn(toc); } }, 'Open it in the disc writer')); } return; }
      if (j.state === 'done' && j.toc) { status.textContent = `Written: ${j.iso} with the ${j.files} files, ${j.wav} with the picture, and the lists .toc and .cue that put them on one CD. Burn the .toc in the disc writer under “Audio CD”, at a low speed, on a CD-R: a computer reads the files, and the codes show on the rest of the data side.`; if (burn) { const toc = j.toc; status.append(' ', h('button', { type: 'button', cls: 'txt', onclick: () => { close(); burn(toc); } }, 'Open it in the disc writer')); } }
      else if (j.state === 'done' && !j.cue && j.files) status.textContent = `Written: ${j.wav}. Burn it as an image onto an empty ${kind === 'bd' ? 'BD-R' : 'DVD-R or DVD+R'}, in the disc writer under “Burn an image”. A computer reads its ${j.files} files, and the codes show on the rest of the data side.`;
      else if (j.state === 'done' && !j.cue) status.textContent = `Written: ${j.wav}. Burn it as an image onto an empty ${kind === 'bd' ? 'BD-R' : 'DVD-R or DVD+R'}, in the disc writer under “Burn an image”; the codes show on the data side. It holds no files: a computer will show the disc as unreadable, which is as it should be.`;
      else if (j.state === 'done') { status.textContent = `Written: ${j.wav} and its .cue file. Burn the .cue as an audio CD, at a low speed, on a CD-R; the codes show on the data side.`; if (j.cue && burn) { const cue = j.cue; status.append(' ', h('button', { type: 'button', cls: 'txt', onclick: () => { close(); burn(cue); } }, 'Open it in the disc writer')); } }
      else { progress.hidden = true; error.textContent = j.error ?? 'The track could not be written.'; }
    }, 700); };
    make.onclick = async () => {
      // Without a folder used before, the one set for disc images in Settings is offered.
      const dir = await browse({ title: kind === 'dvd' ? 'Folder for the DVD image' : kind === 'bd' ? 'Folder for the Blu-ray image' : 'Folder for the CD track', start: localStorage.getItem('inkmap.disc.dir') ?? (await api.workFolder().then(w => w.work, () => '')), about: kind === 'dvd' ? 'The image of a whole DVD is a file of 4.7 GB and takes some minutes to write.' : kind === 'bd' ? 'The image of a whole Blu-ray disc is a file of 25 GB and takes about twenty minutes to write. Make sure the folder has that much room.' : 'The track of a whole CD is a WAV file of 846 MB, with a small .cue file beside it.' });
      if (dir === null) return;
      localStorage.setItem('inkmap.disc.dir', dir); error.textContent = '';
      try { await api.discBegin(new Blob([data]), dir, stem, grade, kind, items, { rest: onto?.next, codes, ecc }); make.disabled = savePic.disabled = true; stop.hidden = false; follow(); } catch (e) { error.textContent = (e as Error).message; }
    };
    void show();
    void api.discJob().then(j => { if (j.state === 'working') { make.disabled = true; stop.hidden = false; follow(); } }, () => {});
    return [h('p', {}, h('b', {}, name), ' is packed into QR codes that lie along a spiral on the data side of a disc. Burnt as a picture, they can be photographed and read back with “Restore from QR pages”.'), note && h('p', { cls: 'muted' }, note),
      h('div', { cls: 'disc-pick' }, view, h('div', {},
        pick<DiscKind>('disc-kind', (Object.keys(DISCS) as DiscKind[]).map(k => [k, DISCS[k].name, `${DISCS[k].inner}–${DISCS[k].outer} mm from the middle`]), () => kind, v => { kind = v; }),
        pick<Grade>('disc-grade', (Object.keys(GRADES) as Grade[]).map(k => [k, GRADES[k].name, `Squares of ${GRADES[k].dot} mm; holds about ${kB(room(kind, k, 0, ecc))} after packing${GRADES[k].close ? '. Too small for a photograph by hand: read it from the disc in a drive, or from a scan' : ''}`]), () => grade, v => { grade = v; }))),
      near && h('div', { cls: 'disc-with' }, h('span', { cls: 'muted' }, 'Files on the disc too:'), chosen, add(true), add(false), h('label', { cls: 'check', title: 'Without the tick only the files are written, as a plain disc of files' }, withCodes, ' Draw the codes')),
      h('div', { cls: 'disc-with' }, near && useRest, near && restNote, engrave),
      status, progress, error, h('div', { cls: 'row' }, h('button', { type: 'button', onclick: close }, 'Close'), stop, check, savePic, make)];
  }, true).finally(() => clearInterval(watch));
}

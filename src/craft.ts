/**
 * Office files and PDFs edited inside InkMap, in the editors of the Craft family (github.com/storytold): WordCraft
 * for texts, GridCraft for tables, DeckCraft for slides, PdfCraft for PDFs. Each runs in a frame of its own. InkMap
 * hands it the file when it says it is ready, and stores what it saves: the messages are those of `craft-web-host`.
 */
import { ask, h, icon, toast } from './dom.ts';

export type Craft = 'wordcraft' | 'gridcraft' | 'deckcraft' | 'pdfcraft';
export const CRAFT: Record<Craft, { name: string; what: string; exts: string[]; fresh: string }> = {
  wordcraft: { name: 'WordCraft', what: 'text document', exts: ['docx', 'doc', 'dotx', 'odt', 'rtf'], fresh: 'Document.docx' },
  gridcraft: { name: 'GridCraft', what: 'spreadsheet', exts: ['xlsx', 'xlsm', 'xltx'], fresh: 'Workbook.xlsx' },
  deckcraft: { name: 'DeckCraft', what: 'presentation', exts: ['pptx', 'ppsx', 'potx', 'deckcraft'], fresh: 'Presentation.pptx' },
  pdfcraft: { name: 'PdfCraft', what: 'PDF', exts: ['pdf'], fresh: '' },
};
const ext = (name: string) => /\.([a-z0-9]+)$/i.exec(name)?.[1].toLowerCase() ?? '';
/** The editor that opens a file, by the ending of its name, or null if none does. */
export const craftFor = (name: string): Craft | null => (Object.keys(CRAFT) as Craft[]).find(a => CRAFT[a].exts.includes(ext(name))) ?? null;
/** The name of a file as it is kept: the part after the last slash, without signs a file name cannot hold. */
export const fileName = (name: unknown, fallback: string) => (typeof name === 'string' ? name.split(/[\\/]/).pop()!.replace(/[\x00-\x1f<>:"|?*]+/g, ' ').trim().slice(0, 120) : '') || fallback;

/** The name typed for a Save As: a file name, with the ending of the file it was saved from unless it has one of its own. */
export const saveAsName = (typed: string | null, from: string): string => {
  const n = fileName(typed ?? '', '');
  return !n ? '' : ext(n) ? n : ext(from) ? `${n}.${ext(from)}` : n;
};

export interface CraftJob {
  app: Craft;
  /** The file to open, with its name; without bytes the editor starts with an empty one. */
  name: string; bytes: ArrayBuffer | null;
  /** Who writes: comments and tracked changes are signed with it. */
  author: string;
  /**
   * Store what the editor saved. `own` is true when this is the file that was opened, or the one a Save As made the
   * document's file; false for a copy such as a PDF export. Rejects if it could not be stored.
   */
  save(name: string, bytes: ArrayBuffer, own: boolean): Promise<void>;
  /** Ask whether to close with changes that are not saved. */
  leave(): Promise<boolean>;
}
/** Open an editor over the whole window. Resolves when it is closed. */
export function openCraft(job: CraftJob): Promise<void> {
  const app = job.app, about = CRAFT[app];
  return new Promise(done => {
    let dirty = false, sent = false, name = job.name;
    const frame = h('iframe', { cls: 'craft-frame', title: `${about.name}: ${job.name}`, src: `/craft/${app}/index.html?host=parent${job.author ? `&author=${encodeURIComponent(job.author)}` : ''}`, allow: 'clipboard-read; clipboard-write; fullscreen' });
    const state = h('span', { cls: 'muted', role: 'status' }, 'Starting the editor…'), title = h('b', {}, job.name || about.fresh);
    const close = async () => { if (dirty && !(await job.leave())) return; removeEventListener('message', on); box.close(); box.remove(); done(); };
    const box = h('dialog', { cls: 'craft', 'aria-label': `${about.name}` , oncancel: (e: Event) => { e.preventDefault(); void close(); } },
      h('header', {}, icon('doc'), title, h('span', { cls: 'craft-app' }, about.name), state, h('span', { cls: 'grow' }), h('button', { type: 'button', cls: 'txt', onclick: () => void close() }, 'Close')), frame);
    const say = (m: Record<string, unknown>, transfer: Transferable[] = []) => frame.contentWindow?.postMessage(m, location.origin, transfer);
    const on = (e: MessageEvent) => {
      // Only this frame, on this very address, is listened to.
      if (e.origin !== location.origin || e.source !== frame.contentWindow || !e.data || typeof e.data.type !== 'string' || !e.data.type.startsWith(app + ':')) return;
      const d = e.data as { type: string; name?: unknown; bytes?: unknown; saveAs?: unknown; export?: unknown; dirty?: unknown; error?: unknown; id?: unknown }, what = d.type.slice(app.length + 1);
      if (what === 'ready') {
        state.textContent = '';
        if (!sent && job.bytes) { sent = true; const copy = job.bytes.slice(0); say({ type: `${app}:open`, name: job.name, bytes: copy }, [copy]); }
      } else if (what === 'dirty') { dirty = d.dirty === true; state.textContent = dirty ? 'Not saved yet' : ''; }
      else if (what === 'failed') { state.textContent = `The editor reports: ${String(d.error ?? 'it could not start').slice(0, 200)}`; state.className = 'error'; }
      else if (what === 'save') {
        const raw = d.bytes, bytes = raw instanceof ArrayBuffer ? raw : ArrayBuffer.isView(raw) ? (raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) as ArrayBuffer) : null;
        if (!bytes) return;
        const given = fileName(d.name, name || about.fresh), copyOnly = d.export === true || (d.saveAs !== true && given !== name);
        void (async () => {
          // Save As leaves the name to whoever keeps the files, so it is asked for here.
          const saved = d.saveAs === true && d.export !== true ? saveAsName(await ask({ title: 'Save as', value: given, placeholder: 'File name', ok: 'Save' }), given) : given;
          if (!saved) { state.textContent = dirty ? 'Not saved yet' : ''; state.className = 'muted'; return; }
          state.textContent = 'Saving…';
          await job.save(saved, bytes, !copyOnly);
          return saved;
        })().then(saved => {
          if (!saved) return;
          if (!copyOnly) { name = saved; title.textContent = saved; }
          // Some saves wait to hear that the file was stored.
          if (d.id !== undefined) say({ type: `${app}:saved`, id: d.id });
          state.textContent = copyOnly ? `“${saved}” is kept beside it` : 'Saved'; state.className = 'muted';
        }, err => { state.textContent = `It could not be saved: ${err instanceof Error ? err.message : String(err)}`; state.className = 'error'; toast(state.textContent); });
      }
    };
    addEventListener('message', on);
    document.body.append(box); box.showModal();
  });
}

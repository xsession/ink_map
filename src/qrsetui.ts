// The sections of the Settings groups "QR copies" and "Visual editor".
import { encode } from 'uqr';
import { api } from './api.ts';
import { h } from './dom.ts';
import { ECCS, MOST, QR_DEFAULT, readQr, writeQr, type Ecc, type QrSet } from './qrset.ts';
import { browse } from './settings.ts';
import { readVisual, VISUAL_DEFAULT, writeVisual, type VisualSet } from './visualset.ts';

type Bytes = Uint8Array<ArrayBuffer>;
export interface QrHooks {
  /** Whether a note is open. */
  note(): boolean;
  /** Make the paper or the disc copy of the open note. */
  copyNote(as: 'paper' | 'disc'): void;
  /** Make the paper or the disc copy of a file. */
  copyFile(name: string, data: Bytes, as: 'paper' | 'disc'): void;
}
const check = (on: boolean, set: (v: boolean) => void, name: string, about = '') => h('label', { cls: 'check' }, h('input', { type: 'checkbox', checked: on, onchange: (e: Event) => set((e.target as HTMLInputElement).checked) }), h('span', {}, name, about && h('small', { cls: 'muted' }, ' ' + about)));
const field = (name: string, control: HTMLElement) => h('label', { cls: 'field' }, h('span', {}, name), control);
const number = (v: number, least: number, most: number, set: (v: number) => void) => h('input', { type: 'number', min: least, max: most, value: String(v), onchange: (e: Event) => set(Number((e.target as HTMLInputElement).value)) });
const size = (n: number) => (n < 1000 ? `${n} bytes` : n < 1e6 ? `${(n / 1000).toFixed(1)} kB` : `${(n / 1e6).toFixed(1)} MB`);
/** The side of a code on a sheet of A4 in millimetres, as the sheets are laid out (see `sheets` in paperui.ts). */
const sideMm = (cols: number, rows: number) => Math.min((210 - 24) / cols, (297 - 28 - 14 - 12) / rows) * 0.78;

/** Three sections: how the codes are made, what of a note goes in, and a folder or repository as Repo2QR takes it. */
export function qrSections(k: QrHooks, near: boolean): HTMLElement[] {
  let set = readQr();
  const codes = h('section', { cls: 'qr-set' }), note = h('section', { cls: 'qr-note-set' }), repo = h('section', { cls: 'qr-repo-set' });
  const put = (change: Partial<QrSet>) => { set = { ...set, ...change }; writeQr(set); set = readQr(); drawCodes(); };
  function drawCodes() {
    // How fine the squares of a code come out on paper, from the largest code these settings give.
    const squares = encode(`R2QR|999|999|${'a'.repeat(set.chunk)}`, { ecc: set.ecc, border: set.quiet }).size, side = sideMm(set.cols, set.rows), dot = side / squares;
    const how = dot >= 0.5 ? 'A phone reads that from a good print.' : dot >= 0.33 ? 'That needs a good print and a scanner or a steady camera.' : 'That is very fine: only a sharp laser print and a scanner at 600 dpi read it.';
    codes.replaceChildren(h('h3', {}, 'The codes'),
      h('p', { cls: 'muted' }, 'These are the properties Repo2QR has too, so its sheets and InkMap’s stay readable by both. They are used when “As set” is chosen for a paper copy.'),
      field('Letters in a code', number(set.chunk, 100, MOST[set.ecc], v => put({ chunk: v }))),
      field('Error correction', h('select', { onchange: (e: Event) => put({ ecc: (e.target as HTMLSelectElement).value as Ecc }) }, ...ECCS.map(([v, name, about]) => h('option', { value: v, selected: v === set.ecc }, `${name}: ${about}`)))),
      field('Codes across a sheet', number(set.cols, 1, 6, v => put({ cols: v }))), field('Codes down a sheet', number(set.rows, 1, 8, v => put({ rows: v }))),
      field('White edge, in squares', number(set.quiet, 2, 10, v => put({ quiet: v }))),
      check(set.compress, v => put({ compress: v }), 'Pack the file before it is cut into codes', 'Fewer codes for text; pictures and zip files gain nothing.'),
      check(set.labels, v => put({ labels: v }), 'Print the number under every code, and the name of the file on every sheet'),
      field('Largest file, in MB', number(set.maxMb, 1, 10000, v => put({ maxMb: v }))),
      h('p', { cls: 'muted', role: 'status' }, `A code then has up to ${squares} squares a side and is ${side.toFixed(0)} mm wide on the sheet, so one square is ${dot.toFixed(2)} mm. ${how} With this error correction a code holds at most ${MOST[set.ecc].toLocaleString()} letters.`),
      h('h4', {}, 'On a disc'),
      field('Error correction', h('select', { onchange: (e: Event) => put({ discEcc: (e.target as HTMLSelectElement).value as Ecc }) }, ...ECCS.map(([v, name, about]) => h('option', { value: v, selected: v === set.discEcc }, `${name}: ${about}`)))),
      h('p', { cls: 'muted' }, 'The codes on a disc are repeated around it, so medium is enough for most. More correction makes each code larger, and fewer fit. The size of the squares is chosen in the disc copy itself.'),
      h('div', { cls: 'row' }, h('button', { type: 'button', onclick: () => { put({ ...QR_DEFAULT, note: set.note, repo: set.repo }); } }, 'Back to Repo2QR’s own')));
  }
  const putNote = (c: Partial<QrSet['note']>) => { set = { ...set, note: { ...set.note, ...c } }; writeQr(set); };
  note.append(h('h3', {}, 'From a note'), h('p', { cls: 'muted' }, 'What of a note goes into its paper or disc copy. The text of the page always does. Pictures, PDFs, attached files and sound never do: they are far too large for codes.'),
    check(set.note.props, v => putNote({ props: v }), 'The properties at the top of the page'), check(set.note.ink, v => putNote({ ink: v }), 'What was drawn by hand on the canvas', 'Ink takes far more codes than text.'), check(set.note.things, v => putNote({ things: v }), 'Cards, shapes, frames and where the parts of the page lie'),
    h('div', { cls: 'row' }, h('button', { type: 'button', disabled: !k.note(), onclick: () => k.copyNote('paper') }, 'Paper copy of the open note…'), h('button', { type: 'button', disabled: !k.note(), onclick: () => k.copyNote('disc') }, 'Disc copy of the open note…')));

  const putRepo = (c: Partial<QrSet['repo']>) => { set = { ...set, repo: { ...set.repo, ...c } }; writeQr(set); says.textContent = ''; };
  const dir = h('input', { type: 'text', spellcheck: 'false', autocomplete: 'off', placeholder: 'Folder or repository', 'aria-label': 'Folder or repository', value: localStorage.getItem('inkmap.qr.dir') ?? '', onchange: () => { localStorage.setItem('inkmap.qr.dir', dir.value.trim()); says.textContent = ''; } });
  const says = h('p', { cls: 'muted', role: 'status' }), error = h('p', { cls: 'error', role: 'alert' });
  const skip = h('textarea', { rows: 4, spellcheck: 'false', 'aria-label': 'Left out, one a line', onchange: () => putRepo({ skip: skip.value }) }, set.repo.skip);
  const busy = async (b: HTMLButtonElement, work: () => Promise<void>) => { b.disabled = true; error.textContent = ''; try { await work(); } catch (e) { error.textContent = (e as Error).message; } b.disabled = false; };
  const count = h('button', { type: 'button', onclick: () => void busy(count, async () => {
    says.textContent = 'Counting…';
    const r = await api.qrRepo(dir.value.trim(), set.repo);
    says.textContent = `${r.files.toLocaleString()} files, ${size(r.bytes)}${r.history ? ', and the whole history as a bundle' : ''}. ${r.git ? '' : 'This folder is not a Git repository, so all its files are taken. '}${r.largest.length ? `The largest: ${r.largest.slice(0, 3).map(f => `${f.path} (${size(f.size)})`).join(', ')}.` : ''} As a rule of thumb a sheet of paper holds 7 kB of packed files.`;
  }) }, 'Count the files');
  const make = (as: 'paper' | 'disc', label: string) => { const b = h('button', { type: 'button', onclick: () => void busy(b, async () => { const d = dir.value.trim(), data = await api.qrRepoZip(d, set.repo, set.maxMb); k.copyFile(`${d.replace(/[\\/]+$/, '').split(/[\\/]/).pop() || 'folder'}.zip`, data, as); }) }, label); return b; };
  repo.append(h('h3', {}, 'From a folder or repository'), ...(near ? [
    h('p', { cls: 'muted' }, 'A folder as Repo2QR takes a repository: its files go into one zip file, and that into codes. Scanned back, the zip file is saved again. Nothing in the folder is changed.'),
    h('div', { cls: 'with-browse' }, dir, h('button', { type: 'button', onclick: async () => { const p = await browse({ title: 'Folder or repository for QR codes', start: dir.value.trim() }); if (p !== null) { dir.value = p; localStorage.setItem('inkmap.qr.dir', p); says.textContent = ''; } } }, 'Browse…')),
    check(set.repo.tracked, v => putRepo({ tracked: v }), 'Only the files Git knows', 'Leaves out what .gitignore names. Without Git all files are taken.'),
    check(set.repo.history, v => putRepo({ history: v }), 'With the whole history', 'As one bundle file, from which “git clone” makes the repository again. It can be large.'),
    field('Left out, one a line', skip), h('p', { cls: 'muted' }, '“name/” is a folder anywhere, “*.log” an ending, anything else a name or a path from the top.'),
    says, error, h('div', { cls: 'row' }, count, make('paper', 'Paper copy…'), make('disc', 'Disc copy…')),
  ] : [h('p', { cls: 'muted' }, 'Folders are packed on the computer where InkMap runs.')]));
  drawCodes();
  return [codes, note, repo];
}

/** How the visual editor behaves and writes. `changed` starts the editor anew so that it takes the settings. */
export function visualSection(changed: () => void): HTMLElement {
  let set = readVisual();
  const el = h('section', { cls: 'visual-write-set' });
  const put = (c: Partial<VisualSet>) => { set = { ...set, ...c }; writeVisual(set); set = readVisual(); changed(); draw(); };
  const pick = <T extends string>(now: T, all: [T, string][], to: (v: T) => void) => h('select', { onchange: (e: Event) => to((e.target as HTMLSelectElement).value as T) }, ...all.map(([v, name]) => h('option', { value: v, selected: v === now }, name)));
  function draw() {
    el.replaceChildren(h('h3', {}, 'Writing in the visual editor'),
      check(set.autoformat, v => put({ autoformat: v }), 'Turn Markdown signs into what they mean while I type', '“# ” becomes a heading, “- ” a list, “**bold**” bold.'),
      check(set.office, v => put({ office: v }), 'Tidy what is pasted from Word and other office programs'),
      check(set.marks, v => put({ marks: v }), 'Colour links, tags, highlights and callouts while I write'),
      field('New tables have', h('span', { cls: 'pair' }, number(set.rows, 1, 20, v => put({ rows: v })), ' rows and ', number(set.cols, 1, 12, v => put({ cols: v })), ' columns')),
      h('h4', {}, 'How the Markdown is written'),
      field('Italics', pick(set.em, [['*', '*like this*'], ['_', '_like this_']], v => put({ em: v }))),
      field('Points of a list', pick(set.bullet, [['', 'As the editor writes them'], ['-', '- with a dash'], ['*', '* with a star'], ['+', '+ with a plus']], v => put({ bullet: v }))),
      h('p', { cls: 'muted' }, 'Only what you change in a page is written anew, so these signs come into old pages bit by bit, never all at once.'),
      h('div', { cls: 'row' }, h('button', { type: 'button', onclick: () => put(VISUAL_DEFAULT) }, 'Back to the usual')));
  }
  draw();
  return el;
}

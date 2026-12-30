/** The disc writer: the drive and the disc in it, the tasks, and the task that is running with what it prints. */
import { api } from './api.ts';
import { canWrite, type Drive, type Media } from './burnplan.ts';
import { h, icon, toast } from './dom.ts';
import { sizeText } from './katalog.ts';
import { browse, modal } from './settings.ts';
import type { BurnJob, BurnState } from './types.ts';

type What = 'image' | 'files' | 'audio' | 'codes' | 'back' | 'read' | 'make' | 'look' | 'blank';
/** What the disc writer asks of the rest of InkMap: the dialog of codes for a disc, and the one that reads them back. */
export interface BurnHooks { note(): boolean; codes(file?: File): void; back(from: { dev?: string; file?: string }): void }
type Family = 'cd' | 'dvd' | 'bd';
const WHATS: [What, string, string][] = [['image', 'Burn an image', 'Write an .iso file to a disc'], ['files', 'Burn files', 'Put files and folders on a disc'], ['audio', 'Audio CD', 'From .wav files or a .cue sheet'], ['codes', 'QR codes on a disc', 'A file or a note as a picture of codes'], ['back', 'Read codes back', 'From the disc in the drive, or its image'],
  ['read', 'Disc to image', 'Copy a disc into an .iso file'],
  ['make', 'Make an image', 'An .iso file from files and folders'], ['look', 'Look into an image', 'List what an .iso file holds'], ['blank', 'Erase', 'Empty a rewritable disc']];
const field = (label: string, input: HTMLElement) => h('label', { cls: 'field' }, h('span', {}, label), input);
const base = (p: string) => p.split(/[\\/]/).filter(Boolean).pop() ?? p;

export class BurnView {
  el = h('section', { cls: 'burn', 'aria-label': 'Disc writer' });
  private fail: (e: unknown) => void;
  private state: BurnState | null = null;
  private dev = ''; private media: Media | null = null; private mediaNote = '';
  private what: What = 'image';
  private v = { image: '', out: '', label: '', speed: 0, simulate: false, open: false, verify: true, eject: true, whole: false, family: 'dvd' as Family, items: [] as { path: string; as: string }[], sounds: [] as string[], lookAt: '', back: '' };
  private found: { files: string[]; more: boolean; label: string } | null = null;
  private timer = 0;
  private panel = h('div', { cls: 'burn-job' }); private form = h('div', { cls: 'burn-form' });
  private hooks: BurnHooks;
  constructor(fail: (e: unknown) => void, hooks: BurnHooks) { this.fail = fail; this.hooks = hooks; }
  /** A sound file or a cue sheet to begin with, such as the track of a disc with QR codes. */
  offer(file: string) { this.what = 'audio'; this.v.sounds = [file]; }
  async load() {
    try { this.state = await api.burn(); } catch (e) { this.state = null; this.el.replaceChildren(h('div', { cls: 'blog-empty' }, h('h1', {}, 'Disc writer'), h('p', {}, (e as Error).message))); return; }
    const d = this.state.drives; if (!d.some(x => x.dev === this.dev)) this.dev = (d.find(canWrite) ?? d[0])?.dev ?? '';
    this.draw(); if (this.state.job.state === 'working') this.follow(); else if (this.dev) void this.look();
  }
  leave() { clearInterval(this.timer); }
  private get drive(): Drive | undefined { return this.state?.drives.find(d => d.dev === this.dev); }
  private get busy() { return this.state?.job.state === 'working'; }

  private draw() {
    const s = this.state; if (!s) return;
    const missing = Object.entries(s.tools).filter(([, ok]) => !ok).map(([n]) => n);
    const drives = h('select', { 'aria-label': 'Drive', disabled: this.busy, onchange: () => { this.dev = drives.value; this.media = null; this.draw(); void this.look(); } }, ...s.drives.map(d => h('option', { value: d.dev, selected: d.dev === this.dev }, `${d.dev}${d.name ? ` ${d.name}` : ''} · ${canWrite(d) ? `writes ${[d.cdR && 'CD', d.dvdR && 'DVD and Blu-ray'].filter(Boolean).join(', ')}` : 'reads only'}`)));
    const m = this.media, disc = !this.dev ? 'No drive was found on this computer.' : this.mediaNote || (!m ? 'Looking at the disc…' : !m.kind ? 'No disc in the drive, or it cannot be read.' : `${m.kind}, ${m.status || 'state unknown'}${m.used > 0 ? `, ${sizeText(m.used)} on it` : ''}${m.free > 0 ? `, ${sizeText(m.free)} free` : ''}.`);
    const bar = h('header', { cls: 'blog-bar' }, h('h1', {}, 'Disc writer'), s.drives.length ? drives : null, h('span', { cls: 'muted burn-disc', role: 'status' }, disc), h('span', { cls: 'grow' }),
      h('button', { type: 'button', cls: 'txt', disabled: !this.dev || this.busy, onclick: () => void this.look() }, icon('sync'), 'Look again'), h('button', { type: 'button', cls: 'txt', disabled: !this.dev || this.busy, onclick: () => void this.begin({ do: 'eject', dev: this.dev }, false) }, 'Eject'));
    const tabs = h('nav', { cls: 'burn-tabs', 'aria-label': 'Tasks' }, ...WHATS.map(([w, name, hint]) => h('button', { type: 'button', 'aria-current': this.what === w ? 'true' : undefined, onclick: () => { this.what = w; this.draw(); } }, h('b', {}, name), h('small', {}, hint))));
    const notes = [!s.able && 'Discs are written on Linux and on Windows. On this system InkMap makes images, reads discs into images and looks into them.',
      s.os === 'linux' && missing.length > 0 && `Not installed: ${missing.join(', ')}. Burning needs them; on Debian and Ubuntu they come with the packages wodim, growisofs, dvd+rw-tools and cdrdao. Images are made and read without them.`,
      s.os === 'windows' && 'On Windows the burner that is part of Windows does the writing. It shows no progress while it writes and cannot try a burn without writing; choose a speed in the drive’s own settings.',
      this.drive && !canWrite(this.drive) && 'This drive reads discs but does not write them. Images can still be made, read and looked into.'].filter(Boolean) as string[];
    this.drawForm(); this.drawJob();
    this.el.replaceChildren(bar, h('div', { cls: 'burn-body' }, tabs, h('div', { cls: 'burn-main' }, ...notes.map(n => h('p', { cls: 'burn-note' }, icon('warn'), n)), this.form, this.panel)));
  }
  private async look() {
    if (!this.dev || this.busy) return;
    this.media = null; this.mediaNote = '';
    try { this.media = await api.burnMedia(this.dev); if (this.media.family) this.v.family = this.media.family; } catch (e) { this.mediaNote = (e as Error).message; }
    if (!this.busy) this.draw();
  }

  // ---- what to do ----------------------------------------------------------------------------
  private path(label: string, key: 'image' | 'out' | 'lookAt' | 'back', o: { title: string; file: boolean; fresh?: string }) {
    const i = h('input', { type: 'text', spellcheck: 'false', autocomplete: 'off', value: this.v[key], oninput: () => { this.v[key] = i.value.trim(); } });
    return h('div', { cls: 'with-browse' }, field(label, i), h('button', { type: 'button', cls: 'txt browse', onclick: async () => {
      const p = await browse({ title: o.title, start: this.v[key] || localStorage.getItem('inkmap.burn.dir') || '', file: o.file }); if (p === null) return;
      // For a new file a folder is chosen, and the name is added to it.
      this.v[key] = o.fresh ? `${p.replace(/[\\/]$/, '')}/${o.fresh}` : p; localStorage.setItem('inkmap.burn.dir', o.fresh ? p : p.replace(/[\\/][^\\/]*$/, '')); this.draw();
    } }, icon('folder'), 'Browse…'));
  }
  private list(key: 'items' | 'sounds', empty: string, sound: boolean): HTMLElement {
    const rows = key === 'items' ? this.v.items.map(x => x.path) : this.v.sounds, drop = (n: number) => { if (key === 'items') this.v.items.splice(n, 1); else this.v.sounds.splice(n, 1); this.draw(); };
    const add = async (file: boolean) => {
      const p = await browse({ title: file ? (sound ? 'A .wav file or a .cue sheet' : 'A file for the disc') : 'A folder for the disc', start: rows.at(-1) ?? localStorage.getItem('inkmap.burn.dir') ?? '', file }); if (p === null) return;
      if (key === 'items') { if (!this.v.items.some(x => x.path === p)) this.v.items.push({ path: p, as: base(p) }); } else if (/\.(cue|toc)$/i.test(p)) this.v.sounds = [p]; else if (!this.v.sounds.includes(p)) this.v.sounds.push(p);
      localStorage.setItem('inkmap.burn.dir', p.replace(/[\\/][^\\/]*$/, '')); this.draw();
    };
    return h('div', { cls: 'burn-list' }, rows.length ? h('ul', {}, ...rows.map((p, n) => h('li', {}, icon(sound ? 'speak' : 'doc'), h('span', { title: p }, sound && rows.length > 1 ? `${n + 1}. ${base(p)}` : base(p)), h('small', { cls: 'muted' }, p.replace(/[\\/][^\\/]*$/, '')), h('button', { type: 'button', cls: 'txt', 'aria-label': `Take ${base(p)} off the list`, onclick: () => drop(n) }, icon('close'))))) : h('p', { cls: 'muted' }, empty),
      h('div', { cls: 'row-left' }, h('button', { type: 'button', cls: 'txt browse', onclick: () => void add(true) }, icon('plus'), sound ? 'Add a sound file…' : 'Add a file…'), !sound && h('button', { type: 'button', cls: 'txt browse', onclick: () => void add(false) }, icon('folder'), 'Add a folder…')));
  }
  private check(key: 'simulate' | 'open' | 'verify' | 'eject' | 'whole', label: string, hint: string) { const i = h('input', { type: 'checkbox', checked: this.v[key], onchange: () => { this.v[key] = i.checked; } }); return h('label', { cls: 'check', title: hint }, i, label); }
  private speed() { const s = h('select', { onchange: () => { this.v.speed = Number(s.value); } }, ...[0, 2, 4, 8, 16, 24, 48].map(n => h('option', { value: String(n), selected: n === this.v.speed }, n ? `${n}×` : 'As the drive chooses'))); return field('Speed', s); }
  private family(all: Family[]) { if (!all.includes(this.v.family)) this.v.family = all[0]; const s = h('select', { onchange: () => { this.v.family = s.value as Family; } }, ...all.map(f => h('option', { value: f, selected: f === this.v.family }, { cd: 'CD', dvd: 'DVD', bd: 'Blu-ray' }[f]))); return field('Kind of disc', s); }
  private drawForm() {
    const v = this.v, w = this.what, go = (label: string, task: () => object, o: { writes: boolean; opts?: boolean } = { writes: true }) => h('div', { cls: 'row' }, h('button', { type: 'button', cls: 'primary', disabled: this.busy, onclick: () => void this.begin(task(), o.writes) }, label));
    const label = () => { const i = h('input', { type: 'text', maxLength: 32, value: v.label, placeholder: 'For example: Photos 2024', oninput: () => { v.label = i.value; } }); return field('Name of the disc', i); };
    const opts = (...more: (HTMLElement | false)[]) => h('div', { cls: 'burn-opts' }, ...more.filter((x): x is HTMLElement => !!x));
    const sim = this.check('simulate', 'Only try it, write nothing', 'The drive goes through the motions with the laser off, to see whether it would work'), eject = this.check('eject', 'Open the tray when done', '');
    const open = this.check('open', 'Leave the disc open', 'The disc is not closed, so more can be written onto its free part later. Some players read only closed discs');
    const kids: (HTMLElement | false)[] =
      w === 'image' ? [h('p', { cls: 'muted' }, 'Writes a disc image, such as an .iso file, to an empty disc. The disc then holds exactly what the image holds.'), this.path('Image file', 'image', { title: 'The image to write', file: true }), opts(this.family(['cd', 'dvd', 'bd']), this.speed()), opts(sim, open, this.check('verify', 'Check the disc afterwards', 'Reads the disc back and compares it with the image'), eject),
        go('Burn the image…', () => ({ do: 'image', dev: this.dev, image: v.image, family: v.family, speed: v.speed, simulate: v.simulate, open: v.open }))]
      : w === 'files' ? [h('p', { cls: 'muted' }, 'Puts files and folders on an empty disc, readable on any computer.'), this.list('items', 'Nothing chosen yet.', false), opts(label(), this.family(['cd', 'dvd', 'bd']), this.speed()), opts(sim, open, eject),
        go('Burn the files…', () => ({ do: 'files', dev: this.dev, family: v.family, items: v.items, label: v.label, speed: v.speed, simulate: v.simulate, open: v.open }))]
      : w === 'audio' ? [h('p', { cls: 'muted' }, 'An audio CD for any player, from .wav files with CD sound (44.1 kHz, 16 bit, stereo) in the order of the tracks, or from one .cue sheet. The track that “Disc copy as QR codes” writes is burnt here, from its .cue file.'), this.list('sounds', 'No sound files yet.', true), opts(this.speed()), opts(sim, open, eject),
        go('Burn the audio CD…', () => ({ do: 'audio', dev: this.dev, files: v.sounds, speed: v.speed, simulate: v.simulate, open: v.open }))]
      : w === 'codes' ? [h('p', { cls: 'muted' }, 'Turns a file, or the note that is open, into QR codes and lays them out on the data side of a disc, where they can be seen by eye. A window opens to choose the kind of disc, the size of the codes and what else goes on the disc. It then writes the track or image, which is burnt here under “Audio CD” or “Burn an image”.'),
        h('p', { cls: 'muted' }, 'A disc holds little this way: from about a thousand bytes with large codes to some tens of thousands with the finest. Files that are to be kept whole can be put on the same disc beside the picture.'),
        (() => { const f = h('input', { type: 'file', hidden: true, onchange: () => { const file = f.files?.[0]; f.value = ''; if (file) this.hooks.codes(file); } });
          return h('div', { cls: 'row' }, h('button', { type: 'button', cls: 'primary', onclick: () => f.click() }, 'Choose a file…'), h('button', { type: 'button', cls: 'txt browse', disabled: !this.hooks.note(), title: this.hooks.note() ? '' : 'No note is open', onclick: () => this.hooks.codes() }, 'Use the open note'), f); })()]
      : w === 'back' ? [h('p', { cls: 'muted' }, 'Reads a disc with a picture of codes through the drive and gives back the file or the note the codes hold. The drive reads the bytes of the disc; from them InkMap draws what the disc shows and reads the codes in it. No photograph is needed.'),
        h('div', { cls: 'row' }, h('button', { type: 'button', cls: 'primary', disabled: this.busy || !this.dev || !this.media || (this.media.family !== 'dvd' && this.media.family !== 'bd') || this.media.status === 'blank', onclick: () => this.hooks.back({ dev: this.dev }) }, 'Read the disc in the drive')),
        h('p', { cls: 'muted' }, this.media?.family === 'cd' ? 'A CD is in the drive. Its codes are in its sound: copy the track into a .wav file with a program that reads audio CDs, such as cdparanoia, and choose that file below.' : 'From the drive a DVD or a Blu-ray is read. For a CD, or for a disc that was copied into an image before, choose the .wav or .iso file:'),
        this.path('Track or image file (.wav, .iso)', 'back', { title: 'The .wav or .iso file of a disc', file: true }), h('div', { cls: 'row' }, h('button', { type: 'button', cls: 'txt browse', onclick: () => this.hooks.back({ file: v.back }) }, 'Read this file'))]
      : w === 'read' ? [h('p', { cls: 'muted' }, 'Copies a data disc into an .iso file, which can be kept, looked into and burnt again. Audio CDs and copy-protected films cannot be copied this way.'), this.path('Image file to write', 'out', { title: 'Folder for the image', file: false, fresh: 'disc.iso' }), go('Read the disc', () => ({ do: 'read', dev: this.dev, out: v.out }), { writes: false })]
      : w === 'make' ? [h('p', { cls: 'muted' }, 'Makes an .iso file from files and folders, without a disc. It can be burnt later, or kept as it is.'), this.list('items', 'Nothing chosen yet.', false), opts(label()), this.path('Image file to write', 'out', { title: 'Folder for the image', file: false, fresh: 'files.iso' }), go('Make the image', () => ({ do: 'make', out: v.out, items: v.items, label: v.label }), { writes: false })]
      : w === 'look' ? [h('p', { cls: 'muted' }, 'Lists the files in an image without writing or mounting anything.'), this.path('Image file', 'lookAt', { title: 'The image to look into', file: true }),
        h('div', { cls: 'row' }, h('button', { type: 'button', cls: 'primary', onclick: async () => { try { this.found = await api.burnLook(v.lookAt); this.draw(); } catch (e) { this.fail(e); } } }, 'List its files')),
        !!this.found && h('div', { cls: 'burn-found' }, h('p', { cls: 'muted' }, `${this.found.label ? `“${this.found.label}”: ` : ''}${this.found.files.length.toLocaleString()} files and folders${this.found.more ? ', and more that are not shown' : ''}.`), h('pre', {}, this.found.files.join('\n')))]
      : [h('p', { cls: 'muted' }, 'Empties a rewritable disc: CD-RW, DVD-RW, DVD+RW, DVD-RAM or BD-RE. Everything on it is lost.'), h('p', {}, this.media?.kind ? `In the drive: ${this.media.kind}${this.media.rewritable ? '' : ', which can be written once only and cannot be erased'}.` : 'Put the disc in and choose “Look again”.'),
        opts(this.check('whole', 'Erase all of it, not only its list of contents', 'Takes much longer; the quick way is enough to write the disc anew')), go('Erase the disc…', () => ({ do: 'blank', dev: this.dev, kind: this.media?.kind ?? '', whole: v.whole }))];
    this.form.replaceChildren(h('h2', {}, WHATS.find(x => x[0] === w)![1]), ...kids.filter((k): k is HTMLElement => !!k));
  }

  // ---- doing it --------------------------------------------------------------------------------
  /** Show what will be run, ask where it cannot be taken back, then begin. */
  private async begin(task: object, mayWrite: boolean) {
    if (this.busy) return;
    const request = { task, verify: this.v.verify, eject: this.v.eject };
    let plan: { title: string; commands: string[]; writes: boolean };
    try { plan = await api.burnPreview(request); } catch (e) { this.fail(e); return; }
    if (plan.writes || (mayWrite && plan.commands.length > 0 && (task as { do: string }).do !== 'eject')) {
      let yes = false;
      await modal(plan.writes ? 'Write to the disc?' : 'Try it without writing?', close => [
        h('p', {}, plan.writes ? ((task as { do: string }).do === 'blank' ? 'Everything on the disc is erased. This cannot be taken back.' : 'The disc in the drive is written. This cannot be taken back, and a disc that can be written once is used up, also if the writing fails.') : 'The drive goes through the motions with the laser off. Nothing is written.'),
        h('p', { cls: 'muted' }, `${this.dev}${this.media?.kind ? `, with a ${this.media.kind} that is ${this.media.status || 'in an unknown state'}` : ''}. InkMap will run:`), h('pre', { cls: 'burn-cmd' }, plan.commands.join('\n')),
        h('div', { cls: 'row' }, h('button', { type: 'button', onclick: close }, 'Cancel'), h('button', { type: 'button', cls: plan.writes ? 'danger' : 'primary', onclick: () => { yes = true; close(); } }, plan.writes ? ((task as { do: string }).do === 'blank' ? 'Erase' : 'Write') : 'Try it'))]);
      if (!yes) return;
    }
    try { this.state = { ...this.state!, job: await api.burnStart({ ...request, confirm: plan.writes }) }; this.draw(); this.follow(); } catch (e) { this.fail(e); }
  }
  private follow() {
    clearInterval(this.timer);
    this.timer = window.setInterval(async () => {
      const s = await api.burn().catch(() => null); if (!s) return;
      const was = this.state?.job.state; this.state = s; this.drawJob();
      if (s.job.state !== 'working') { clearInterval(this.timer); if (was === 'working') { toast(s.job.state === 'done' ? `${s.job.title}: done.` : `${s.job.title}: it did not work.`); this.draw(); void this.look(); } }
    }, 800);
  }
  private drawJob() {
    const j: BurnJob | undefined = this.state?.job;
    if (!j || j.state === 'idle') { this.panel.replaceChildren(); return; }
    const bar = h('progress', { max: 1 }); if (j.progress !== null && j.state === 'working') bar.value = j.progress; else if (j.state !== 'working') bar.value = j.state === 'done' ? 1 : 0;
    const log = h('pre', { cls: 'burn-log', tabindex: '0', 'aria-label': 'What the programs print' }, j.log.join('\n'));
    const stop = j.state === 'working' ? [h('div', { cls: 'row-left' }, h('button', { type: 'button', cls: 'txt browse', onclick: () => void api.burnStop() }, 'Stop'))] : [];
    this.panel.replaceChildren(h('h2', {}, j.title), h('p', { cls: j.state === 'failed' ? 'error' : 'muted', role: 'status' }, j.state === 'working' ? `${j.of > 1 ? `Step ${j.at} of ${j.of}: ` : ''}${j.step}${j.progress !== null ? `, ${Math.round(j.progress * 100)} %` : '…'}` : j.state === 'done' ? 'Done.' : j.error ?? 'It did not work.'),
      bar, ...stop, h('details', { open: j.state === 'failed' }, h('summary', {}, 'What the programs print'), log));
    log.scrollTop = log.scrollHeight;
  }
}

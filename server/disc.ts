/**
 * Makes the audio track that shows QR codes on the data side of a CD, or the image that shows them on a DVD or Blu-ray. The picture is drawn here from the file that
 * is to be stored, so that nothing as large as the picture has to be sent, and the track is written to a folder the
 * user chose. A whole CD is 846 MB and takes about a minute, so the work is done in steps between which InkMap answers.
 */
import { createWriteStream, promises as fs } from 'node:fs';
import path from 'node:path';
import { once } from 'node:events';
import { fork } from 'node:child_process';
import { CD, cueSheet, PLAIN, SECTOR, track, waveHeader, type CdParams } from '../src/cdimage.ts';
import { CD_GAP, DISCS, draw, GRADES, mixed, plan, rest, TRACKS, type DiscPlan, type Ecc, type Grade } from '../src/disc.ts';
import { BD, bdImage } from '../src/bdimage/index.ts';
import { dvdImage } from '../src/dvdimage/index.ts';
import { imageSize, writeImage, type Source } from '../src/iso.ts';
import type { Graft } from '../src/burnplan.ts';
import type { DiscJob } from '../src/types.ts';
import { gather } from './burn.ts';
import { need } from './folders.ts';
import { VaultError } from './vault.ts';

/** The files of a mixed disc: they are filled up to `data` sectors, and the picture begins at sector `start`. */
interface Mix { sources: Source[]; data: number; start: number; label: string }
/** A count of sectors that came from outside: a whole number inside the disc. */
const whole = (v: unknown, most: number) => { const n = Number(v); if (!Number.isInteger(n) || n < 0 || n >= most) throw new VaultError(400, 'The place on the disc is not a sector of it'); return n; };
const sized = (sources: Source[]) => { try { return imageSize(sources); } catch (e) { throw new VaultError(400, (e as Error).message); } };
/** An image of files, filled up with empty sectors to a length. */
async function* filled(pieces: AsyncIterable<Uint8Array>, sectors: number): AsyncGenerator<Uint8Array> {
  let n = 0;
  for await (const piece of pieces) { n += piece.length / 2048; yield piece; }
  for (const blank = new Uint8Array(256 * 2048); n < sectors; n += 256) yield n + 256 <= sectors ? blank : blank.subarray(0, (sectors - n) * 2048);
}

/** Points across the picture of the disc: 50 for a millimetre, so that the smallest square of a code is ten wide. */
const PX = 6000;
export class DiscWriter {
  private job: DiscJob = { state: 'idle', done: 0, of: 0 };
  private stop = false;
  private looking = false;
  get state(): DiscJob { return this.job; }
  cancel() { if (this.job.state === 'working') this.stop = true; return this.job; }
  /** The files and folders named for a mixed disc, each checked to be there. */
  private async sources(items: unknown): Promise<Source[] | null> {
    if (items === undefined || items === null || (Array.isArray(items) && !items.length)) return null;
    if (!Array.isArray(items) || items.length > 2000) throw new VaultError(400, 'The files for the disc are not a list');
    const list: Graft[] = [];
    for (const i of items) {
      const p = String(typeof i === 'string' ? i : (i as { path?: unknown })?.path ?? '');
      if (!path.isAbsolute(p) || p.includes('\0')) throw new VaultError(400, 'Every file for the disc needs its whole path');
      list.push({ path: p, as: path.basename(p) });
    }
    return gather(list);
  }
  /** How much of a disc some files take, and from which radius codes may lie: for showing it before anything is written. */
  async room(kind: unknown, items: unknown, next?: unknown): Promise<{ files: number; bytes: number; start: number; inner: number; sectors: number }> {
    if (kind !== 'cd' && kind !== 'dvd' && kind !== 'bd') throw new VaultError(400, 'The disc has to be a CD, a DVD or a Blu-ray');
    if (next !== undefined && next !== null) { const r = rest(kind, whole(next, TRACKS[kind].sectors)); return { files: 0, bytes: 0, start: r.start, inner: r.inner, sectors: TRACKS[kind].sectors }; }
    const sources = await this.sources(items);
    if (!sources) return { files: 0, bytes: 0, start: 0, inner: 0, sectors: TRACKS[kind].sectors };
    const bytes = sized(sources), m = mixed(kind, bytes / 2048);
    return { files: sources.length, bytes, start: m.start, inner: m.inner, sectors: TRACKS[kind].sectors };
  }
  /**
   * Begin writing what shows a file as QR codes on a disc, into `dir`: for a CD `<name>.wav` and `<name>.cue`, for a
   * DVD or Blu-ray `<name>.iso`. With `items`, files and folders of this computer, the disc is a mixed one: the files
   * lie at its beginning as a disc any computer reads, and the codes on the rest. A mixed CD is `<name>.iso` for its
   * data track, `<name>.wav` for the track of the picture, and `<name>.cue` and `<name>.toc` that put them together.
   * `sectors` is only for trying it out on a short track.
   *
   * With `o.rest`, the sector a disc written in part would write next, only the picture for the rest of that disc is
   * made: for a CD `<name>.wav` and a `<name>.toc` with that one track, for a DVD or Blu-ray `<name>.iso` with the
   * sectors from there on. A small `<name>.disc.json` beside it says for which place it was made. With `o.codes`
   * false no picture is made at all: `<name>.iso` is then the disc of the files and nothing more.
   */
  async begin(data: Buffer, dir: unknown, name: unknown, grade: unknown, sectors?: number, kind: unknown = 'cd', items?: unknown, o: { rest?: unknown; codes?: boolean; ecc?: unknown } = {}): Promise<DiscJob> {
    if (this.job.state === 'working') throw new VaultError(409, 'A disc track is being written already');
    const folder = String(dir ?? ''), stem = String(name ?? '').replace(/[\\/:*?"<>|\x00-\x1f]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/[. ]+$/, '').slice(0, 80) || 'disc';
    if (!path.isAbsolute(folder) || folder.includes('\0')) throw new VaultError(400, 'Choose the folder for the track first');
    if (!(await fs.stat(folder).then(s => s.isDirectory(), () => false))) throw new VaultError(404, 'There is no such folder');
    if (typeof grade !== 'string' || !Object.hasOwn(GRADES, grade)) throw new VaultError(400, 'Unknown size of the codes');
    const g = grade as Grade, ecc: Ecc = o.ecc === 'L' || o.ecc === 'Q' || o.ecc === 'H' ? o.ecc : 'M';
    if (!data.length) throw new VaultError(400, 'There is nothing to store');
    if (kind !== 'cd' && kind !== 'dvd' && kind !== 'bd') throw new VaultError(400, 'The disc has to be a CD, a DVD or a Blu-ray');
    const sources = await this.sources(items), all = sectors ?? TRACKS[kind].sectors, m = sources ? mixed(kind, sized(sources) / 2048, all) : null;
    const at = (ext: string) => path.join(folder, stem + ext), free = async (made: string[]) => { for (const e of made) if (await fs.stat(at(e)).then(() => true, () => false)) throw new VaultError(409, `${stem + e} is there already. Choose another name or folder`); };
    // A disk that runs full while gigabytes are written stops far more than InkMap, so the room is looked at first.
    const room = (bytes: number) => need(folder, bytes, kind === 'cd' ? 'The track' : 'The image');
    if (o.codes === false) {
      // Only the files: a plain disc of files, as the disc writer makes it too.
      if (!sources || !m) throw new VaultError(400, 'Add files, or leave the codes on');
      if (o.rest !== undefined && o.rest !== null) throw new VaultError(400, 'Onto the rest of a disc InkMap writes the codes only');
      if (m.start >= all) throw new VaultError(413, `These files do not fit on a ${DISCS[kind].name}`);
      await free(['.iso']);
      const total = sized(sources) / 2048;
      await room(total * 2048);
      this.job = { state: 'working', done: 0, of: total, wav: at('.iso'), files: sources.length, codes: 0, places: 0 }; this.stop = false;
      void this.pour(at('.iso'), writeImage(sources, stem), 2048, 0).then(() => { this.job = { ...this.job, state: 'done', done: total }; }, async e => { await fs.rm(at('.iso'), { force: true }).catch(() => {}); this.job = { ...this.job, state: 'failed', error: this.stop ? 'Stopped.' : (e as Error).message }; });
      return this.job;
    }
    if (o.rest !== undefined && o.rest !== null) {
      if (sources) throw new VaultError(400, 'Onto the rest of a disc InkMap writes the codes only. Take the files away');
      const next = whole(o.rest, all), r = rest(kind, next, all);
      if (r.start >= all) throw new VaultError(413, 'This disc has no room left');
      const p = await plan(new Uint8Array(data), kind, g, r.inner, ecc);
      if (!p?.fits) throw new VaultError(413, 'On the rest of this disc there is no room for the codes at this size. Take smaller codes');
      const made = kind === 'cd' ? ['.wav', '.toc', '.disc.json'] : ['.iso', '.disc.json'];
      await free(made); await room((all - next) * (kind === 'cd' ? SECTOR : 2048));
      this.job = { state: 'working', done: next, of: all, wav: at(kind === 'cd' ? '.wav' : '.iso'), ...(kind === 'cd' && { toc: at('.toc') }), start: r.start, rest: next, codes: p.codes.length, places: p.slots.length }; this.stop = false;
      void (async () => {
        if (kind === 'cd') {
          await this.pour(at('.wav'), track({ data: draw(p, PX), size: PX }, { ...CD, imageOuter: 60, ...(sectors && { sectors }) }, true, true, PLAIN, r.start), SECTOR, r.start, waveHeader((all - r.start) * SECTOR));
          await fs.writeFile(at('.toc'), `CD_DA\n\nTRACK AUDIO\nAUDIOFILE "${path.basename(at('.wav'))}" 0\n`, { flag: 'wx' });
        } else await this.writeImage(kind, p, at('.iso'), sectors, null, { from: next, start: r.start });
        await fs.writeFile(at('.disc.json'), JSON.stringify({ kind, from: next, start: r.start, sectors: all }) + '\n', { flag: 'wx' });
      })().then(() => { this.job = { ...this.job, state: 'done', done: all }; }, async e => { for (const ext of made) await fs.rm(at(ext), { force: true }).catch(() => {}); this.job = { ...this.job, state: 'failed', error: this.stop ? 'Stopped.' : (e as Error).message }; });
      return this.job;
    }
    if (m && m.start >= all) throw new VaultError(413, `These files do not fit on a ${DISCS[kind].name}`);
    const p = await plan(new Uint8Array(data), kind, g, m?.inner, ecc);
    if (!p?.fits) throw new VaultError(413, m ? 'Beside these files there is no room for the codes at this size. Take fewer files, or smaller codes' : 'This does not fit on the disc at this size of the codes');
    const made = kind === 'cd' ? (m ? ['.iso', '.wav', '.cue', '.toc'] : ['.wav', '.cue']) : ['.iso'];
    await free(made); await room(kind === 'cd' ? (all - (m?.start ?? 0)) * SECTOR + (m?.data ?? 0) * 2048 : all * 2048);
    const mix = m && sources ? { sources, data: m.data, start: m.start, label: stem } : null;
    this.job = { state: 'working', done: 0, of: all, wav: at(kind === 'cd' ? '.wav' : '.iso'), ...(kind === 'cd' && { cue: at('.cue') }), ...(mix && { files: mix.sources.length, start: mix.start }), ...(mix && kind === 'cd' && { iso: at('.iso'), toc: at('.toc') }), codes: p.codes.length, places: p.slots.length };
    this.stop = false;
    void (kind === 'cd' ? this.writeCd(p, at, all, sectors, mix) : this.writeImage(kind, p, at('.iso'), sectors, mix)).then(() => { this.job = { ...this.job, state: 'done', done: all }; }, async e => {
      for (const ext of made) await fs.rm(at(ext), { force: true }).catch(() => {});
      this.job = { ...this.job, state: 'failed', error: this.stop ? 'Stopped.' : (e as Error).message };
    });
    return this.job;
  }
  /** Write pieces into a new file. `from` is how many sectors of the disc lie before it, for the progress. */
  private async pour(file: string, pieces: Iterable<Uint8Array> | AsyncIterable<Uint8Array>, per: number, from: number, head?: Uint8Array): Promise<number> {
    const out = createWriteStream(file, { flags: 'wx', highWaterMark: 4 << 20 }), fail = new Promise<never>((_, no) => out.once('error', no));
    fail.catch(() => {});
    try {
      if (head) out.write(head);
      let bytes = 0, batch: Uint8Array[] = [], held = 0;
      const send = async () => { if (!out.write(Buffer.concat(batch))) await Promise.race([once(out, 'drain'), fail]); batch = []; held = 0; this.job = { ...this.job, done: from + Math.floor(bytes / per) }; await new Promise(r => setImmediate(r)); if (this.stop) throw new Error('Stopped.'); };
      for await (const piece of pieces) { batch.push(piece); bytes += piece.length; held += piece.length; if (held >= 1 << 20) await send(); }
      if (batch.length) await send();
      await Promise.race([new Promise<void>((ok, no) => out.end((e?: Error | null) => (e ? no(e) : ok()))), fail]);
      return bytes;
    } catch (e) { out.destroy(); throw e; }
  }
  /** A CD: the sound that is the picture, and before it, on a mixed disc, the data track with the files. */
  private async writeCd(p: DiscPlan, at: (ext: string) => string, all: number, sectors: number | undefined, mix: Mix | null) {
    // The picture is 120 mm across, so its edge stands for a radius of 60 mm.
    const params: CdParams = { ...CD, imageOuter: 60, ...(sectors && { sectors }) }, from = mix?.start ?? 0, base = (ext: string) => path.basename(at(ext));
    if (mix) await this.pour(at('.iso'), filled(writeImage(mix.sources, mix.label), mix.data), 2048, 0);
    await this.pour(at('.wav'), track({ data: draw(p, PX), size: PX }, params, true, true, PLAIN, from), SECTOR, from, waveHeader((all - from) * SECTOR));
    if (!mix) { await fs.writeFile(at('.cue'), cueSheet(base('.wav')), { flag: 'wx' }); return; }
    await fs.writeFile(at('.cue'), `\ufeffFILE "${base('.iso')}" BINARY\r\n  TRACK 01 MODE1/2048\r\n    INDEX 01 00:00:00\r\nFILE "${base('.wav')}" WAVE\r\n  TRACK 02 AUDIO\r\n    PREGAP 00:02:00\r\n    INDEX 01 00:00:00\r\n`, { flag: 'wx' });
    await fs.writeFile(at('.toc'), `CD_ROM\n\nTRACK MODE1\nDATAFILE "${base('.iso')}"\n\nTRACK AUDIO\nPREGAP 00:02:00\nAUDIOFILE "${base('.wav')}" 0\n`, { flag: 'wx' });
  }
  /** The plain data of a whole DVD (4.7 GB) or Blu-ray disc (25 GB): on a mixed disc the files first, then the picture. It takes minutes. */
  private async writeImage(kind: 'dvd' | 'bd', p: DiscPlan, iso: string, sectors: number | undefined, mix: Mix | null, rest?: { from: number; start: number }) {
    // The picture is 120 mm across. 4096 points are enough for squares of 0.2 mm and keep the work to minutes; squares of 0.1 mm need twice as many.
    const px = GRADES[p.grade].close ? 8192 : 4096, grey = draw(p, px), start = rest?.start ?? mix?.start ?? 0;
    let chunks: Iterable<Uint8Array>;
    if (kind === 'dvd') chunks = dvdImage({ data: grey, size: px }, { sourceImageOuterRadiusMm: 60, ...(sectors && { totalSectors: sectors }), startSector: start });
    else {
      // The Blu-ray path takes the edge of the picture for the outer radius of the disc, so the picture is cut to that.
      const disc = { ...BD, ...(sectors && { totalSectors: sectors }) }, side = Math.round(px * disc.outer / 60) & ~1, from = (px - side) >> 1, cut = new Uint8Array(side * side);
      for (let y = 0; y < side; y++) cut.set(grey.subarray((y + from) * px + from, (y + from) * px + from + side), y * side);
      chunks = bdImage({ data: cut, size: side }, { disc, startSector: start });
    }
    // For the rest of a disc the file begins at the sector the drive writes next; up to where the picture may begin it is empty.
    await this.pour(iso, mix ? (async function* () { yield* filled(writeImage(mix.sources, mix.label), mix.data); yield* chunks; })() : rest && rest.start > rest.from ? (function* () { yield new Uint8Array((rest.start - rest.from) * 2048); yield* chunks; })() : chunks, 2048, rest?.from ?? 0);
  }
  /**
   * The picture a finished track (.wav) or image (.iso) will show on the disc, read back from the file: grey values of
   * a square, 2400 points across, or 4800 where the codes are of a size that needs it. An image of up to 5 GB is taken for a DVD and a larger one for a Blu-ray, unless `kind` says which.
   */
  async look(file: unknown, kind?: unknown, grade?: unknown, drive?: { bytes: number }): Promise<Buffer> {
    const f = String(file ?? ''), ext = drive ? '.iso' : path.extname(f).toLowerCase();
    if (!drive && (!path.isAbsolute(f) || f.includes('\0') || (ext !== '.wav' && ext !== '.iso'))) throw new VaultError(400, 'Choose the .wav or .iso file that was written for the disc');
    const s = drive ? { size: drive.bytes } : await fs.stat(f).then(x => (x.isFile() ? x : null), () => null);
    if (!s) throw new VaultError(404, 'There is no such file');
    if (this.job.state === 'working') throw new VaultError(409, 'Wait until the track is written');
    if (this.looking) throw new VaultError(409, 'A track is being read back already');
    const k = ext === '.wav' ? 'cd' : kind === 'dvd' || kind === 'bd' ? kind : s.size > 5e9 ? 'bd' : 'dvd';
    // The sound of a mixed CD begins after its data track, which lies beside it, and two seconds of nothing.
    const beside = f.slice(0, -4), data = k === 'cd' && (await fs.stat(beside + '.toc').then(() => true, () => false)) ? await fs.stat(beside + '.iso').catch(() => null) : null;
    // A picture for the rest of a disc says beside itself for which place it was made.
    const made = drive ? null : await fs.readFile(f.slice(0, -4) + '.disc.json', 'utf8').then(t => JSON.parse(t) as { from?: unknown; start?: unknown }, () => null);
    const from = made && Number.isInteger(made.from) ? Number(made.from) : data ? Math.ceil(data.size / 2048) + CD_GAP : 0, begin = made && Number.isInteger(made.start) ? Number(made.start) : from;
    this.looking = true;
    try {
      return await new Promise<Buffer>((ok, no) => {
        const c = fork(path.join(import.meta.dirname, 'disc-look.ts'), [f, k, String(k === 'cd' ? begin : from), typeof grade === 'string' && Object.hasOwn(GRADES, grade) && GRADES[grade as Grade].close ? '4800' : '2400', drive ? String(drive.bytes) : ''], { serialization: 'advanced', stdio: ['ignore', 'ignore', 'ignore', 'ipc'] });
        let got = false;
        c.on('message', (m: { data?: Uint8Array; error?: string }) => { got = true; if (m.data) ok(Buffer.from(m.data.buffer, m.data.byteOffset, m.data.byteLength)); else no(new VaultError(422, m.error ?? 'The file could not be read back')); });
        c.on('error', e => no(new VaultError(500, e.message)));
        c.on('exit', () => { if (!got) no(new VaultError(500, 'Reading the file back stopped before it was done')); });
      });
    } finally { this.looking = false; }
  }
}

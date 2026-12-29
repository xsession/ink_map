/**
 * Makes the audio track that shows QR codes on the data side of a CD, or the image that shows them on a DVD or Blu-ray. The picture is drawn here from the file that
 * is to be stored, so that nothing as large as the picture has to be sent, and the track is written to a folder the
 * user chose. A whole CD is 846 MB and takes about a minute, so the work is done in steps between which InkMap answers.
 */
import { createWriteStream, promises as fs } from 'node:fs';
import path from 'node:path';
import { once } from 'node:events';
import { fork } from 'node:child_process';
import { CD, cueSheet, SECTOR, track, waveHeader, type CdParams } from '../src/cdimage.ts';
import { draw, plan, type Grade } from '../src/disc.ts';
import { BD, bdImage, bdImageSectors } from '../src/bdimage/index.ts';
import { dvdImage, dvdImageSectors } from '../src/dvdimage/index.ts';
import type { DiscJob } from '../src/types.ts';
import { VaultError } from './vault.ts';

/** Points across the picture of the disc: 50 for a millimetre, so that the smallest square of a code is ten wide. */
const PX = 6000;
export class DiscWriter {
  private job: DiscJob = { state: 'idle', done: 0, of: 0 };
  private stop = false;
  private looking = false;
  get state(): DiscJob { return this.job; }
  cancel() { if (this.job.state === 'working') this.stop = true; return this.job; }
  /** Begin writing `<name>.wav` and `<name>.cue` into `dir`. `sectors` is only for trying it out on a short track. */
  async begin(data: Buffer, dir: unknown, name: unknown, grade: unknown, sectors?: number, kind: unknown = 'cd'): Promise<DiscJob> {
    if (this.job.state === 'working') throw new VaultError(409, 'A disc track is being written already');
    const folder = String(dir ?? ''), stem = String(name ?? '').replace(/[\\/:*?"<>|\x00-\x1f]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/[. ]+$/, '').slice(0, 80) || 'disc';
    if (!path.isAbsolute(folder) || folder.includes('\0')) throw new VaultError(400, 'Choose the folder for the track first');
    if (!(await fs.stat(folder).then(s => s.isDirectory(), () => false))) throw new VaultError(404, 'There is no such folder');
    if (grade !== 'coarse' && grade !== 'medium' && grade !== 'fine') throw new VaultError(400, 'Unknown size of the codes');
    if (!data.length) throw new VaultError(400, 'There is nothing to store');
    if (kind !== 'cd' && kind !== 'dvd' && kind !== 'bd') throw new VaultError(400, 'The disc has to be a CD, a DVD or a Blu-ray');
    if (kind !== 'cd') return this.beginImage(kind, data, folder, stem, grade as Grade, sectors);
    const p = await plan(new Uint8Array(data), 'cd', grade as Grade);
    if (!p?.fits) throw new VaultError(413, 'This does not fit on the disc at this size of the codes');
    const wav = path.join(folder, stem + '.wav'), cue = path.join(folder, stem + '.cue');
    for (const f of [wav, cue]) if (await fs.stat(f).then(() => true, () => false)) throw new VaultError(409, `${path.basename(f)} is there already. Choose another name or folder`);
    // The picture is 120 mm across, so its edge stands for a radius of 60 mm.
    const params: CdParams = { ...CD, imageOuter: 60, ...(sectors && { sectors }) }, total = params.sectors;
    this.job = { state: 'working', done: 0, of: total, wav, cue, codes: p.codes.length, places: p.slots.length }; this.stop = false;
    void this.write(draw(p, PX), params, wav, cue).catch(async e => {
      await fs.rm(wav, { force: true }).catch(() => {}); await fs.rm(cue, { force: true }).catch(() => {});
      this.job = { ...this.job, state: 'failed', error: this.stop ? 'Stopped.' : (e as Error).message };
    });
    return this.job;
  }
  /** Begin writing `<name>.iso`, the plain data of a whole DVD (4.7 GB) or Blu-ray disc (25 GB). It takes minutes. */
  private async beginImage(kind: 'dvd' | 'bd', data: Buffer, folder: string, stem: string, grade: Grade, sectors?: number): Promise<DiscJob> {
    const p = await plan(new Uint8Array(data), kind, grade);
    if (!p?.fits) throw new VaultError(413, 'This does not fit on the disc at this size of the codes');
    const iso = path.join(folder, stem + '.iso');
    if (await fs.stat(iso).then(() => true, () => false)) throw new VaultError(409, `${path.basename(iso)} is there already. Choose another name or folder`);
    // The picture is 120 mm across. 4096 points are enough for squares of 0.2 mm and keep the work to minutes.
    const px = 4096, grey = draw(p, px);
    let chunks: Iterable<Uint8Array>, total: number, step: number;
    if (kind === 'dvd') { const options = { sourceImageOuterRadiusMm: 60, ...(sectors && { totalSectors: sectors }) }; chunks = dvdImage({ data: grey, size: px }, options); total = dvdImageSectors(options); step = 16; }
    else {
      // The Blu-ray path takes the edge of the picture for the outer radius of the disc, so the picture is cut to that.
      const disc = { ...BD, ...(sectors && { totalSectors: sectors }) }, side = Math.round(px * disc.outer / 60) & ~1, from = (px - side) >> 1, cut = new Uint8Array(side * side);
      for (let y = 0; y < side; y++) cut.set(grey.subarray((y + from) * px + from, (y + from) * px + from + side), y * side);
      chunks = bdImage({ data: cut, size: side }, { disc }); total = bdImageSectors({ disc }); step = 32;
    }
    this.job = { state: 'working', done: 0, of: total, wav: iso, codes: p.codes.length, places: p.slots.length }; this.stop = false;
    void (async () => {
      const out = createWriteStream(iso, { flags: 'wx', highWaterMark: 4 << 20 }), fail = new Promise<never>((_, no) => out.once('error', no));
      try {
        let n = 0, batch: Uint8Array[] = [];
        const send = async () => { if (!out.write(Buffer.concat(batch))) await Promise.race([once(out, 'drain'), fail]); batch = []; this.job = { ...this.job, done: n }; await new Promise(r => setImmediate(r)); };
        for (const chunk of chunks) { batch.push(chunk); n += step; if (batch.length === 32) { await send(); if (this.stop) throw new Error('Stopped.'); } }
        if (batch.length) await send();
        await Promise.race([new Promise<void>((ok, no) => out.end((e?: Error | null) => (e ? no(e) : ok()))), fail]);
        this.job = { ...this.job, state: 'done', done: n };
      } catch (e) { out.destroy(); throw e; }
    })().catch(async e => { await fs.rm(iso, { force: true }).catch(() => {}); this.job = { ...this.job, state: 'failed', error: this.stop ? 'Stopped.' : (e as Error).message }; });
    return this.job;
  }
  /**
   * The picture a finished track (.wav) or image (.iso) will show on the disc, read back from the file: grey values of
   * a square. An image of up to 5 GB is taken for a DVD and a larger one for a Blu-ray, unless `kind` says which.
   */
  async look(file: unknown, kind?: unknown): Promise<Buffer> {
    const f = String(file ?? ''), ext = path.extname(f).toLowerCase();
    if (!path.isAbsolute(f) || f.includes('\0') || (ext !== '.wav' && ext !== '.iso')) throw new VaultError(400, 'Choose the .wav or .iso file that was written for the disc');
    const s = await fs.stat(f).catch(() => null);
    if (!s?.isFile()) throw new VaultError(404, 'There is no such file');
    if (this.job.state === 'working') throw new VaultError(409, 'Wait until the track is written');
    if (this.looking) throw new VaultError(409, 'A track is being read back already');
    const k = ext === '.wav' ? 'cd' : kind === 'dvd' || kind === 'bd' ? kind : s.size > 5e9 ? 'bd' : 'dvd';
    this.looking = true;
    try {
      return await new Promise<Buffer>((ok, no) => {
        const c = fork(path.join(import.meta.dirname, 'disc-look.ts'), [f, k], { serialization: 'advanced', stdio: ['ignore', 'ignore', 'ignore', 'ipc'] });
        let got = false;
        c.on('message', (m: { data?: Uint8Array; error?: string }) => { got = true; if (m.data) ok(Buffer.from(m.data.buffer, m.data.byteOffset, m.data.byteLength)); else no(new VaultError(422, m.error ?? 'The file could not be read back')); });
        c.on('error', e => no(new VaultError(500, e.message)));
        c.on('exit', () => { if (!got) no(new VaultError(500, 'Reading the file back stopped before it was done')); });
      });
    } finally { this.looking = false; }
  }
  private async write(grey: Uint8Array, params: CdParams, wav: string, cue: string) {
    const out = createWriteStream(wav, { flags: 'wx', highWaterMark: 4 << 20 }), fail = new Promise<never>((_, no) => out.once('error', no));
    try {
      out.write(waveHeader(params.sectors * SECTOR));
      let n = 0, batch: Uint8Array[] = [];
      const send = async () => { if (!out.write(Buffer.concat(batch))) await Promise.race([once(out, 'drain'), fail]); batch = []; this.job = { ...this.job, done: n }; await new Promise(r => setImmediate(r)); };
      for (const sector of track({ data: grey, size: PX }, params)) {
        batch.push(sector); n++;
        if (batch.length === 512) { await send(); if (this.stop) throw new Error('Stopped.'); }
      }
      if (batch.length) await send();
      await Promise.race([new Promise<void>((ok, no) => out.end((e?: Error | null) => (e ? no(e) : ok()))), fail]);
      await fs.writeFile(cue, cueSheet(path.basename(wav)), { flag: 'wx' });
      this.job = { ...this.job, state: 'done', done: n };
    } catch (e) { out.destroy(); throw e; }
  }
}

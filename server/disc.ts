/**
 * Makes the audio track that shows QR codes on the data side of a CD, or the image that shows them on a DVD. The picture is drawn here from the file that
 * is to be stored, so that nothing as large as the picture has to be sent, and the track is written to a folder the
 * user chose. A whole CD is 846 MB and takes about a minute, so the work is done in steps between which InkMap answers.
 */
import { createWriteStream, promises as fs } from 'node:fs';
import path from 'node:path';
import { once } from 'node:events';
import { CD, cueSheet, SECTOR, track, waveHeader, type CdParams } from '../src/cdimage.ts';
import { draw, plan, type Grade } from '../src/disc.ts';
import { dvdImage, dvdImageSectors } from '../src/dvdimage/index.ts';
import type { DiscJob } from '../src/types.ts';
import { VaultError } from './vault.ts';

/** Points across the picture of the disc: 50 for a millimetre, so that the smallest square of a code is ten wide. */
const PX = 6000;
export class DiscWriter {
  private job: DiscJob = { state: 'idle', done: 0, of: 0 };
  private stop = false;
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
    if (kind !== 'cd' && kind !== 'dvd') throw new VaultError(400, 'InkMap writes the data for a CD or a DVD. For a Blu-ray, save the picture and open it in Disc Image Studio');
    if (kind === 'dvd') return this.beginDvd(data, folder, stem, grade as Grade, sectors);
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
  /** Begin writing `<name>.iso`, the plain data of a whole DVD: 4.7 GB, in some minutes. */
  private async beginDvd(data: Buffer, folder: string, stem: string, grade: Grade, sectors?: number): Promise<DiscJob> {
    const p = await plan(new Uint8Array(data), 'dvd', grade);
    if (!p?.fits) throw new VaultError(413, 'This does not fit on the disc at this size of the codes');
    const iso = path.join(folder, stem + '.iso');
    if (await fs.stat(iso).then(() => true, () => false)) throw new VaultError(409, `${path.basename(iso)} is there already. Choose another name or folder`);
    // The picture is 120 mm across. 4096 points are enough for squares of 0.2 mm and keep the work to minutes.
    const px = 4096, options = { sourceImageOuterRadiusMm: 60, ...(sectors && { totalSectors: sectors }) }, total = dvdImageSectors(options);
    this.job = { state: 'working', done: 0, of: total, wav: iso, codes: p.codes.length, places: p.slots.length }; this.stop = false;
    void (async () => {
      const out = createWriteStream(iso, { flags: 'wx', highWaterMark: 4 << 20 }), fail = new Promise<never>((_, no) => out.once('error', no));
      try {
        let n = 0, batch: Uint8Array[] = [];
        const send = async () => { if (!out.write(Buffer.concat(batch))) await Promise.race([once(out, 'drain'), fail]); batch = []; this.job = { ...this.job, done: n }; await new Promise(r => setImmediate(r)); };
        for (const chunk of dvdImage({ data: draw(p, px), size: px }, options)) { batch.push(chunk); n += 16; if (batch.length === 32) { await send(); if (this.stop) throw new Error('Stopped.'); } }
        if (batch.length) await send();
        await Promise.race([new Promise<void>((ok, no) => out.end((e?: Error | null) => (e ? no(e) : ok()))), fail]);
        this.job = { ...this.job, state: 'done', done: n };
      } catch (e) { out.destroy(); throw e; }
    })().catch(async e => { await fs.rm(iso, { force: true }).catch(() => {}); this.job = { ...this.job, state: 'failed', error: this.stop ? 'Stopped.' : (e as Error).message }; });
    return this.job;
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

/**
 * The disc writer: finds the drives, tells what disc is in one, and does the work of a task step by step while it
 * keeps what the steps print and how far they are. Images are made, read and looked into by InkMap itself, the
 * same on every system. Writing to a disc is handed to the burning programs of Linux, or to the burner that is
 * part of Windows. Writing and erasing cannot be taken back, so such a task is only begun when the request says,
 * in so many words, that it was confirmed.
 */
import { spawn, execFile, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream, promises as fs } from 'node:fs';
import { once } from 'node:events';
import path from 'node:path';
import { canWrite, explain, noMedia, parseCdInfo, parseDrives, parseMediaInfo, parseWindowsDrives, parseWindowsMedia, progress, PS_DRIVES, psMedia, shown, steps, writes, type Drive, type Graft, type Media, type Os, type Step, type Task } from '../src/burnplan.ts';
import { imageSize, readImage, writeImage, type Source } from '../src/iso.ts';
import type { BurnJob, BurnState } from '../src/types.ts';
import { need, workDir } from './folders.ts';
import { VaultError } from './vault.ts';

const LINUX = ['wodim', 'growisofs', 'cdrdao', 'dvd+rw-mediainfo', 'dvd+rw-format', 'eject'] as const;
const run = (program: string, args: string[], ms = 30_000): Promise<{ ok: boolean; out: string }> => new Promise(done => execFile(program, args, { timeout: ms, maxBuffer: 8 << 20, windowsHide: true, env: { ...process.env, LC_ALL: 'C' } }, (e, out, err) => done({ ok: !e, out: `${out}\n${err}` })));
const powershell = (script: string, ms = 40_000) => run('powershell', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script], ms);
async function onPath(program: string): Promise<boolean> {
  for (const dir of (process.env.PATH ?? '').split(path.delimiter)) if (dir && await fs.access(path.join(dir, program), fs.constants.X_OK).then(() => true, () => false)) return true;
  return false;
}
const whole = (p: unknown, what: string): string => { const s = String(p ?? ''); if (!path.isAbsolute(s) || s.includes('\0')) throw new VaultError(400, `Give the whole path of ${what}`); return path.resolve(s); };
/** The drive as a file that can be read: the device on Linux, the raw volume on Windows. */
const deviceFile = (dev: string, os: Os) => (os === 'windows' ? `\\\\.\\${dev}` : dev);

/** Every file under the things chosen for a disc, with the path it gets there and a way to read it. */
export async function gather(items: Graft[]): Promise<Source[]> {
  const out: Source[] = [];
  const file = (full: string, as: string, size: number, time: number): Source => ({ path: as, size, time, read: async (at, length) => { const h = await fs.open(full, 'r'); try { const b = Buffer.alloc(length), { bytesRead } = await h.read(b, 0, length, at); return b.subarray(0, bytesRead); } finally { await h.close(); } } });
  const walk = async (full: string, as: string, depth: number) => {
    const s = await fs.stat(full).catch(() => null);
    if (!s) throw new VaultError(404, `${full} is not there`);
    if (s.isFile()) { out.push(file(full, as, s.size, Math.floor(s.mtimeMs / 1000))); return; }
    if (!s.isDirectory() || depth > 40) return;
    for (const d of await fs.readdir(full, { withFileTypes: true })) { if (out.length > 200_000) throw new VaultError(413, 'These are more than 200,000 files. Put them on several discs'); if (d.isFile() || d.isDirectory()) await walk(path.join(full, d.name), `${as}/${d.name}`, depth + 1); }
  };
  for (const g of items) await walk(g.path, g.as.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '') || path.basename(g.path), 0);
  return out;
}

/** A task as it arrives: nothing in it is taken on trust. */
interface Loose { do?: unknown; dev?: unknown; image?: unknown; family?: unknown; speed?: unknown; simulate?: unknown; open?: unknown; files?: unknown; items?: unknown; label?: unknown; out?: unknown; kind?: unknown; whole?: unknown }
export interface BurnRequest { task?: Loose; confirm?: boolean; verify?: boolean; eject?: boolean }
interface Checked { plan: Step[]; title: string; temp: string[]; image?: string; dev?: string; size?: number; sources?: Source[]; label?: string; sounds?: string[] }

export class Burner {
  private job: BurnJob = { state: 'idle', title: '', step: '', at: 0, of: 0, progress: null, log: [] };
  private child: ChildProcess | null = null; private stopped = false;
  private info: string; readonly os: Os;
  /** `info` is where Linux lists its drives; another file can stand in for it when this is tried out. */
  constructor(info = '/proc/sys/dev/cdrom/info', os: Os = process.platform === 'linux' ? 'linux' : process.platform === 'win32' ? 'windows' : 'other') { this.info = info; this.os = os; }
  async drives(): Promise<Drive[]> {
    if (this.os === 'linux') return parseDrives(await fs.readFile(this.info, 'utf8').catch(() => ''));
    if (this.os === 'windows') return parseWindowsDrives((await powershell(PS_DRIVES)).out.split('\n').find(l => l.trim().startsWith('[') || l.trim().startsWith('{')) ?? '');
    return [];
  }
  async state(): Promise<BurnState> {
    const tools: Record<string, boolean> = {};
    if (this.os === 'linux') await Promise.all(LINUX.map(async p => { tools[p] = await onPath(p); }));
    return { able: this.os !== 'other', os: this.os, tools, drives: await this.drives(), job: this.job };
  }
  private async drive(dev: unknown): Promise<Drive> {
    const d = (await this.drives()).find(x => x.dev === dev);
    if (!d) throw new VaultError(400, 'Choose one of the drives of this computer');
    return d;
  }
  /** What disc is in a drive. Asking does not change the disc. */
  async media(dev: unknown): Promise<Media> {
    const d = await this.drive(dev);
    if (this.job.state === 'working') throw new VaultError(409, 'The drive is busy with a task');
    if (this.os === 'windows') return parseWindowsMedia((await powershell(psMedia(d.dev))).out.split('\n').find(l => l.trim().startsWith('{')) ?? '');
    const a = await run('dvd+rw-mediainfo', [d.dev]), dvd = parseMediaInfo(a.out);
    if (dvd) return dvd;
    return parseCdInfo((await run('cdrdao', ['disk-info', '--device', d.dev])).out) ?? noMedia();
  }
  /** The written disc in a drive as a file to read from, with its kind and the bytes that are on it. */
  async written(dev: unknown): Promise<{ file: string; kind: 'dvd' | 'bd'; bytes: number }> {
    const m = await this.media(dev);
    if (!m.kind) throw new VaultError(409, 'There is no disc in the drive, or it cannot be read');
    if (m.family === 'cd') throw new VaultError(422, 'The codes of a CD are in its sound. Copy the track into a .wav file with a program that reads audio CDs, such as cdparanoia, and choose that file');
    if (m.family !== 'dvd' && m.family !== 'bd') throw new VaultError(422, 'This kind of disc holds no picture of codes');
    if (m.status === 'blank' || m.used < 2048 * 32) throw new VaultError(409, 'The disc in the drive is empty');
    return { file: deviceFile(String(dev), this.os), kind: m.family, bytes: Math.floor(m.used / 2048) * 2048 };
  }
  /** The files in an image, without writing or mounting anything. */
  async look(image: unknown): Promise<{ files: string[]; more: boolean; label: string }> {
    const file = whole(image, 'the image'), h = await fs.open(file, 'r').catch(() => null);
    if (!h || !(await h.stat()).isFile()) { await h?.close(); throw new VaultError(404, 'There is no such image file'); }
    try {
      const r = await readImage(async (at, length) => { const b = Buffer.alloc(length), { bytesRead } = await h.read(b, 0, length, at); return b.subarray(0, bytesRead); }, 3000).catch(e => { throw new VaultError(400, (e as Error).message); });
      return { files: r.files.map(f => f.path), more: r.more, label: r.label };
    } finally { await h.close(); }
  }
  private async items(list: unknown): Promise<Graft[]> {
    if (!Array.isArray(list) || !list.length) throw new VaultError(400, 'Add files or folders first');
    const out: Graft[] = [];
    for (const g of list.slice(0, 2000)) {
      const p = whole((g as { path?: unknown })?.path, 'every file'), s = await fs.stat(p).catch(() => null);
      if (!s) throw new VaultError(404, `${p} is not there`);
      out.push({ path: p, as: String((g as { as?: unknown })?.as || path.basename(p)) });
    }
    return out;
  }
  private async temp(name: string): Promise<string> { const dir = workDir(); await fs.mkdir(dir, { recursive: true }); return path.join(dir, name); }
  /** Check a task and make it safe: every path whole, the drive one of this computer's, nothing overwritten. */
  private async checked(t: Loose | undefined): Promise<Checked> {
    if (!t || typeof t !== 'object') throw new VaultError(400, 'No task was given');
    const fresh = async (p: unknown) => { const f = whole(p, 'the file to write'); if (await fs.stat(f).then(() => true, () => false)) throw new VaultError(409, `${path.basename(f)} is there already. Choose another name`); if (!(await fs.stat(path.dirname(f)).then(s => s.isDirectory(), () => false))) throw new VaultError(404, 'The folder for the file is not there'); return f; };
    const speed = Number(t.speed) > 0 && Number(t.speed) <= 72 ? Number(t.speed) : undefined, simulate = t.simulate === true, open = t.open === true, name = String(t.label ?? ''), plan = (task: Task) => { try { return steps(task, this.os); } catch (e) { throw new VaultError(400, (e as Error).message); } };
    const sized = (sources: Source[]) => { try { return imageSize(sources); } catch (e) { throw new VaultError(400, (e as Error).message); } };
    if (t.do === 'make') { const out = await fresh(t.out), items = await this.items(t.items), sources = await gather(items); return { plan: plan({ do: 'make', out, items, label: name }), title: `Making ${path.basename(out)}`, temp: [], sources, label: name, size: sized(sources) }; }
    const d = await this.drive(t.dev);
    if (t.do === 'eject') return { plan: plan({ do: 'eject', dev: d.dev }), title: 'Opening the tray', temp: [] };
    if (t.do === 'read') { const out = await fresh(t.out), m = await this.media(d.dev).catch(() => noMedia()); return { plan: plan({ do: 'read', dev: d.dev, out }), title: `Reading the disc into ${path.basename(out)}`, temp: [], size: m.used > 0 ? m.used : undefined }; }
    if (!canWrite(d)) throw new VaultError(400, 'This drive can read discs but not write them');
    if (t.do === 'blank') return { plan: plan({ do: 'blank', dev: d.dev, kind: String(t.kind ?? ''), whole: t.whole === true }), title: 'Erasing the disc', temp: [] };
    if (t.do === 'audio') {
      const files: string[] = []; for (const f of Array.isArray(t.files) ? t.files.slice(0, 99) : []) { const p = whole(f, 'every sound file'); if (!(await fs.stat(p).then(s => s.isFile(), () => false))) throw new VaultError(404, `${p} is not there`); files.push(p); }
      const toc = files.length === 1 && /\.toc$/i.test(files[0]);
      if (toc) for (const m of (await fs.readFile(files[0], 'utf8')).matchAll(/^\s*(?:DATAFILE|AUDIOFILE|FILE)\s+"([^"]+)"/gim)) { const f = path.resolve(path.dirname(files[0]), m[1]); if (!(await fs.stat(f).then(x => x.isFile(), () => false))) throw new VaultError(404, `${f}, which the list names, is not there`); }
      if (toc) await this.placed(files[0], d.dev);
      if (this.os !== 'windows' || toc) return { plan: plan({ do: 'audio', dev: d.dev, files, speed, simulate, open }), title: toc ? 'Writing a CD with files and sound' : 'Writing an audio CD', temp: [], dev: d.dev };
      // The burner of Windows takes plain CD sound, one file for each track, which is made from the WAV files first.
      const sounds = await this.sounds(files), raw: string[] = []; for (let i = 0; i < sounds.length; i++) raw.push(await this.temp(`track-${Date.now()}-${i + 1}.raw`));
      return { plan: [{ name: 'Getting the sound ready', program: 'inkmap', args: ['sound', ...sounds], reads: 'none' }, ...plan({ do: 'audio', dev: d.dev, files: raw, speed, simulate, open })], title: 'Writing an audio CD', temp: raw, dev: d.dev, sounds };
    }
    const family = t.family === 'cd' || t.family === 'dvd' || t.family === 'bd' ? t.family : null;
    if (!family) throw new VaultError(400, 'Say whether the disc is a CD, a DVD or a Blu-ray');
    if (t.do === 'image') {
      const image = whole(t.image, 'the image'), s = await fs.stat(image).catch(() => null);
      if (!s?.isFile()) throw new VaultError(404, 'There is no such image file');
      // A picture made for the rest of a disc is written after what that disc holds, and fits no other place.
      if (await this.placed(image, d.dev)) return { plan: plan({ do: 'image', dev: d.dev, image, family, speed, simulate, open, append: true }), title: `Writing ${path.basename(image)} onto the rest of the disc`, temp: [], dev: d.dev };
      return { plan: plan({ do: 'image', dev: d.dev, image, family, speed, simulate, open }), title: `Writing ${path.basename(image)}`, temp: [], image, dev: d.dev, size: s.size };
    }
    if (t.do === 'files') {
      // Files go on a disc by way of an image, which is made first and taken away afterwards.
      const items = await this.items(t.items), sources = await gather(items), image = await this.temp(`files-${Date.now()}.iso`), size = sized(sources);
      await need(path.dirname(image), size, 'The image of these files');
      return { plan: [...plan({ do: 'make', out: image, items, label: name }), ...plan({ do: 'image', dev: d.dev, image, family, speed, simulate, open })], title: 'Writing files to the disc', temp: [image], image, dev: d.dev, sources, label: name, size };
    }
    throw new VaultError(400, 'Unknown task');
  }
  /**
   * Whether a file was made for the rest of a disc that is written in part, which the small `.disc.json` beside it
   * says. If so, the disc in the drive has to go on at exactly that sector: at any other place the picture would
   * come out twisted, so nothing is written then.
   */
  private async placed(file: string, dev: string): Promise<boolean> {
    const made = await fs.readFile(file.replace(/\.[^.\\/]+$/, '') + '.disc.json', 'utf8').then(t => JSON.parse(t) as { from?: unknown }, () => null);
    if (!made || !Number.isInteger(made.from)) return false;
    const m = await this.media(dev).catch(() => noMedia());
    if (m.status !== 'appendable' || m.next === undefined) throw new VaultError(409, m.status === 'blank' ? 'This was made for the rest of a disc that is written in part, and the disc in the drive is empty' : 'This was made for the rest of a disc that is written in part. The disc in the drive is closed, or no such disc is in');
    if (m.next !== made.from) throw new VaultError(409, `This was made for a disc that goes on at sector ${Number(made.from).toLocaleString()}, and the disc in the drive goes on at ${m.next.toLocaleString()}. Make it anew for this disc`);
    return true;
  }
  /** The WAV files of an audio CD in the order of its tracks; a CUE sheet is read for the files it names. */
  private async sounds(files: string[]): Promise<string[]> {
    if (files.length === 1 && /\.cue$/i.test(files[0])) {
      const text = await fs.readFile(files[0], 'utf8'), named = [...text.matchAll(/^\s*FILE\s+"([^"]+)"\s+WAVE/gim)].map(m => path.resolve(path.dirname(files[0]), m[1]));
      if (!named.length) throw new VaultError(400, 'This CUE sheet names no WAVE file');
      for (const f of named) if (!(await fs.stat(f).then(s => s.isFile(), () => false))) throw new VaultError(404, `${f}, which the CUE sheet names, is not there`);
      return named;
    }
    if (!files.length || !files.every(f => /\.wav$/i.test(f))) throw new VaultError(400, 'An audio CD is made from one .cue file, or from .wav files with CD sound');
    return files;
  }
  /** What a task would do, without doing it: for showing before the user agrees. */
  async preview(r: BurnRequest): Promise<{ title: string; commands: string[]; writes: boolean }> { const c = await this.checked(r.task); return { title: c.title, commands: c.plan.map(shown), writes: !!r.task && writes(r.task as unknown as Task) }; }
  async start(r: BurnRequest): Promise<BurnJob> {
    if (this.job.state === 'working') throw new VaultError(409, 'A task is running already');
    const c = await this.checked(r.task), t = r.task as unknown as Task;
    if (writes(t) && r.confirm !== true) throw new VaultError(400, 'Writing to a disc or erasing one has to be confirmed');
    const plan = [...c.plan, ...(r.eject && c.dev && !('simulate' in t && t.simulate) ? steps({ do: 'eject', dev: c.dev }, this.os) : [])];
    this.job = { state: 'working', title: c.title, step: plan[0].name, at: 1, of: plan.length, progress: null, log: [] }; this.stopped = false;
    void this.work(plan, c, r.verify === true && t.do === 'image' && !t.simulate).finally(async () => { for (const f of c.temp) await fs.rm(f, { force: true }).catch(() => {}); });
    return this.job;
  }
  cancel(): BurnJob { if (this.job.state === 'working') { this.stopped = true; this.child?.kill('SIGINT'); setTimeout(() => this.child?.kill('SIGTERM'), 8000).unref(); } return this.job; }
  private say(line: string) { this.job = { ...this.job, log: [...this.job.log, line].slice(-400) }; }
  private async work(plan: Step[], c: Checked, verify: boolean) {
    let made = '';
    try {
      for (let n = 0; n < plan.length; n++) {
        const s = plan[n];
        this.job = { ...this.job, step: s.name, at: n + 1, progress: null }; this.say(s.program === 'inkmap' ? shown(s) : `$ ${shown(s)}`);
        if (s.program === 'inkmap') { if (s.args[0] === 'make' || s.args[0] === 'read') made = s.args.at(-1)!; await this.own(s, c); }
        else {
          const code = await this.one(s);
          // A tray that does not open is no reason to call the burn failed.
          if (code !== 0 && !this.stopped && !/tray/i.test(s.name)) throw new Error(explain(this.job.log.join('\n')) || `${s.program} ended with a mistake (code ${code}). Its last lines are in the log.`);
        }
        if (this.stopped) throw new Error(/Writing|Erasing|Formatting/.test(s.name) ? 'Stopped. A disc that was being written is most likely spoilt.' : 'Stopped.');
      }
      if (verify && c.image && c.dev) { this.job = { ...this.job, step: 'Checking the disc against the image', progress: null }; await this.verify(c.image, deviceFile(c.dev, this.os), c.size ?? 0); }
      this.job = { ...this.job, state: 'done', progress: 1 };
    } catch (e) {
      // A file that was only half written is taken away, so that it is not mistaken for a whole one.
      if (made && !c.temp.includes(made) && this.job.step !== 'Checking the disc against the image' && plan.at(-1)?.args.at(-1) === made) await fs.rm(made, { force: true }).catch(() => {});
      this.job = { ...this.job, state: 'failed', error: explain((e as Error).message) || (e as Error).message };
    } finally { this.child = null; }
  }
  /** The steps InkMap does itself: an image from files, a disc into an image, WAV files into plain sound. */
  private async own(s: Step, c: Checked) {
    const pipe = async (out: ReturnType<typeof createWriteStream>, chunks: AsyncIterable<Uint8Array>, of: number) => {
      const fail = new Promise<never>((_, no) => out.once('error', no)); let done = 0;
      try {
        for await (const chunk of chunks) { if (this.stopped) throw new Error('Stopped.'); if (!out.write(chunk)) await Promise.race([once(out, 'drain'), fail]); done += chunk.length; if (of > 0) this.job = { ...this.job, progress: Math.min(1, done / of) }; }
        await Promise.race([new Promise<void>((ok, no) => out.end((e?: Error | null) => (e ? no(e) : ok()))), fail]);
      } catch (e) { out.destroy(); throw e; }
      return done;
    };
    if (s.args[0] === 'make') { const n = await pipe(createWriteStream(s.args[1], { flags: 'wx', highWaterMark: 4 << 20 }), writeImage(c.sources ?? [], c.label ?? ''), c.size ?? 0); this.say(`${(c.sources ?? []).length.toLocaleString()} files, ${n.toLocaleString()} bytes.`); return; }
    if (s.args[0] === 'read') {
      const from = createReadStream(deviceFile(s.args[1], this.os), { highWaterMark: 1 << 20, ...(c.size && { end: c.size - 1 }) });
      const n = await pipe(createWriteStream(s.args[2], { flags: 'wx', highWaterMark: 4 << 20 }), from as AsyncIterable<Uint8Array>, c.size ?? 0);
      if (!n) throw new Error('Nothing could be read from the disc. Is it a data disc, and is it in the drive?');
      this.say(`${n.toLocaleString()} bytes read.`); return;
    }
    // Plain CD sound: the samples of a WAV file without its header, filled up to whole sectors.
    const sounds = c.sounds ?? [];
    for (let i = 0; i < sounds.length; i++) {
      const b = await fs.readFile(sounds[i]), at = b.indexOf('data', 12, 'latin1');
      if (b.subarray(0, 4).toString('latin1') !== 'RIFF' || at < 0 || b.readUInt16LE(22) !== 2 || b.readUInt32LE(24) !== 44100 || b.readUInt16LE(34) !== 16) throw new Error(`${path.basename(sounds[i])} is not CD sound: it has to be a WAV file with 44.1 kHz, 16 bit, stereo.`);
      const pcm = b.subarray(at + 8, at + 8 + b.readUInt32LE(at + 4)), pad = (2352 - (pcm.length % 2352)) % 2352;
      await fs.writeFile(c.temp[i], Buffer.concat([pcm, Buffer.alloc(pad)]), { flag: 'wx' }); this.job = { ...this.job, progress: (i + 1) / sounds.length };
    }
  }
  private one(s: Step): Promise<number> {
    return new Promise(done => {
      const child = spawn(s.program, s.args, { ...(s.cwd && { cwd: s.cwd }), env: { ...process.env, LC_ALL: 'C' }, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true }); this.child = child;
      let rest = '';
      const take = (chunk: Buffer) => {
        // Burning programs redraw one line with carriage returns; each redraw is a line here.
        const parts = (rest + chunk.toString('utf8')).split(/[\r\n]+/); rest = parts.pop() ?? '';
        for (const line of parts) { if (!line.trim()) continue; const p = progress(s.reads, line); if (p !== null) this.job = { ...this.job, progress: p }; else this.say(line.slice(0, 300)); }
      };
      child.stdout.on('data', take); child.stderr.on('data', take);
      child.on('error', e => { this.say(`${s.program}: ${e.message}`); done(127); });
      child.on('close', code => { if (rest.trim()) this.say(rest.slice(0, 300)); done(code ?? 1); });
    });
  }
  /** Read the disc back and compare it with the image, by a sum over both. */
  private async verify(image: string, device: string, size: number) {
    const sum = (file: string) => new Promise<string>((ok, no) => { const h = createHash('sha256'); let got = 0; createReadStream(file, { start: 0, end: size - 1, highWaterMark: 1 << 20 }).on('data', b => { h.update(b); got += b.length; if (file === device) this.job = { ...this.job, progress: got / size }; }).on('error', no).on('end', () => ok(h.digest('hex'))); });
    if (!size) return;
    const want = await sum(image);
    let got: string; try { got = await sum(device); } catch (e) { throw new Error(`The disc was written, but it could not be read back to check it: ${(e as Error).message}`); }
    if (got !== want) throw new Error('The disc was written, but what is on it differs from the image. Do not rely on this disc.');
    this.say('The disc is the same as the image.');
  }
}

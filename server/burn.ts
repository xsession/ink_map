/**
 * The disc writer: finds the drives, tells what disc is in one, and runs the burning programs of the system for
 * a task, one after the other, while it keeps what they print and how far they are. Writing to a disc and erasing
 * one cannot be taken back, so such a task is only begun when the request says, in so many words, that it was confirmed.
 */
import { spawn, execFile, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, promises as fs } from 'node:fs';
import path from 'node:path';
import { canWrite, explain, noMedia, parseCdInfo, parseDrives, parseMediaInfo, progress, shown, steps, writes, type Drive, type Graft, type Media, type Step, type Task } from '../src/burnplan.ts';
import type { BurnJob, BurnState } from '../src/types.ts';
import { dataDir } from './sync.ts';
import { VaultError } from './vault.ts';

const PROGRAMS = ['wodim', 'growisofs', 'genisoimage', 'cdrdao', 'dvd+rw-mediainfo', 'dvd+rw-format', 'isoinfo', 'dd', 'eject'] as const;
const run = (program: string, args: string[], ms = 30_000): Promise<{ ok: boolean; out: string }> => new Promise(done => execFile(program, args, { timeout: ms, maxBuffer: 8 << 20, env: { ...process.env, LC_ALL: 'C' } }, (e, out, err) => done({ ok: !e, out: `${out}\n${err}` })));
async function onPath(program: string): Promise<boolean> {
  for (const dir of (process.env.PATH ?? '').split(path.delimiter)) if (dir && await fs.access(path.join(dir, program), fs.constants.X_OK).then(() => true, () => false)) return true;
  return false;
}
const whole = (p: unknown, what: string): string => { const s = String(p ?? ''); if (!path.isAbsolute(s) || s.includes('\0')) throw new VaultError(400, `Give the whole path of ${what}`); return path.resolve(s); };

/** A task as it arrives: nothing in it is taken on trust. */
interface Loose { do?: unknown; dev?: unknown; image?: unknown; family?: unknown; speed?: unknown; simulate?: unknown; files?: unknown; items?: unknown; label?: unknown; out?: unknown; kind?: unknown; whole?: unknown }
export interface BurnRequest { task?: Loose; confirm?: boolean; verify?: boolean; eject?: boolean }
export class Burner {
  private job: BurnJob = { state: 'idle', title: '', step: '', at: 0, of: 0, progress: null, log: [] };
  private child: ChildProcess | null = null; private stopped = false;
  private info: string;
  /** `info` is where the system lists its drives; another file can stand in for it when this is tried out. */
  constructor(info = '/proc/sys/dev/cdrom/info') { this.info = info; }
  async drives(): Promise<Drive[]> { return parseDrives(await fs.readFile(this.info, 'utf8').catch(() => '')); }
  async state(): Promise<BurnState> {
    const tools: Record<string, boolean> = {};
    await Promise.all(PROGRAMS.map(async p => { tools[p] = await onPath(p); }));
    return { able: process.platform === 'linux', tools, drives: await this.drives(), job: this.job };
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
    const a = await run('dvd+rw-mediainfo', [d.dev]), dvd = parseMediaInfo(a.out);
    if (dvd) return dvd;
    const b = await run('cdrdao', ['disk-info', '--device', d.dev]);
    return parseCdInfo(b.out) ?? noMedia();
  }
  /** The files in an image, without writing or mounting anything. */
  async look(image: unknown): Promise<{ files: string[]; more: boolean; label: string }> {
    const file = whole(image, 'the image');
    if (!(await fs.stat(file).then(s => s.isFile(), () => false))) throw new VaultError(404, 'There is no such image file');
    const head = await run('isoinfo', ['-d', '-i', file]);
    if (!head.ok) throw new VaultError(400, 'This file is not a disc image that can be read, or isoinfo is not installed');
    // Long names are in the Joliet or the Rock Ridge part, whichever the image has.
    const how = /Joliet with UCS level/.test(head.out) ? '-J' : /Rock Ridge signatures.*found/.test(head.out) ? '-R' : '', list = await run('isoinfo', ['-f', ...(how ? [how] : []), '-i', file], 60_000);
    const files = list.out.split('\n').map(l => l.trim()).filter(l => l.startsWith('/'));
    return { files: files.slice(0, 3000), more: files.length > 3000, label: /^Volume id:\s*(.*)$/m.exec(head.out)?.[1].trim() ?? '' };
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
  /** Check a task and make it safe: every path whole, the drive one of this computer's, nothing overwritten. */
  private async checked(t: BurnRequest['task']): Promise<{ plan: Step[]; title: string; temp?: string; image?: string; dev?: string; size?: number }> {
    if (!t || typeof t !== 'object') throw new VaultError(400, 'No task was given');
    const fresh = async (p: unknown) => { const f = whole(p, 'the file to write'); if (await fs.stat(f).then(() => true, () => false)) throw new VaultError(409, `${path.basename(f)} is there already. Choose another name`); if (!(await fs.stat(path.dirname(f)).then(s => s.isDirectory(), () => false))) throw new VaultError(404, 'The folder for the file is not there'); return f; };
    const speed = Number(t.speed) > 0 && Number(t.speed) <= 72 ? Number(t.speed) : undefined, simulate = t.simulate === true;
    if (t.do === 'make') { const out = await fresh(t.out); return { plan: steps({ do: 'make', out, items: await this.items(t.items), label: String(t.label ?? '') }), title: `Making ${path.basename(out)}` }; }
    const d = await this.drive(t.dev);
    if (t.do === 'eject') return { plan: steps({ do: 'eject', dev: d.dev }), title: 'Opening the tray' };
    if (t.do === 'read') { const out = await fresh(t.out), m = await this.media(d.dev).catch(() => noMedia()); return { plan: steps({ do: 'read', dev: d.dev, out }), title: `Reading the disc into ${path.basename(out)}`, size: m.used > 0 ? m.used : undefined }; }
    if (!canWrite(d)) throw new VaultError(400, 'This drive can read discs but not write them');
    if (t.do === 'blank') return { plan: steps({ do: 'blank', dev: d.dev, kind: String(t.kind ?? ''), whole: t.whole === true }), title: 'Erasing the disc' };
    if (t.do === 'audio') {
      const files = []; for (const f of Array.isArray(t.files) ? t.files.slice(0, 99) : []) { const p = whole(f, 'every sound file'); if (!(await fs.stat(p).then(s => s.isFile(), () => false))) throw new VaultError(404, `${p} is not there`); files.push(p); }
      return { plan: steps({ do: 'audio', dev: d.dev, files, speed, simulate }), title: 'Writing an audio CD', dev: d.dev };
    }
    const family = t.family === 'cd' || t.family === 'dvd' || t.family === 'bd' ? t.family : null;
    if (!family) throw new VaultError(400, 'Say whether the disc is a CD, a DVD or a Blu-ray');
    if (t.do === 'image') {
      const image = whole(t.image, 'the image'), s = await fs.stat(image).catch(() => null);
      if (!s?.isFile()) throw new VaultError(404, 'There is no such image file');
      return { plan: steps({ do: 'image', dev: d.dev, image, family, speed, simulate }), title: `Writing ${path.basename(image)}`, image, dev: d.dev, size: s.size };
    }
    if (t.do === 'files') {
      const items = await this.items(t.items), name = String(t.label ?? '');
      if (family !== 'cd') return { plan: steps({ do: 'files', dev: d.dev, family, items, label: name, speed, simulate }), title: 'Writing files to the disc', dev: d.dev };
      // A CD is written from an image, which is made first and taken away afterwards.
      const dir = path.join(dataDir(), 'burn'); await fs.mkdir(dir, { recursive: true });
      const temp = path.join(dir, `files-${Date.now()}.iso`);
      return { plan: [...steps({ do: 'make', out: temp, items, label: name }), ...steps({ do: 'image', dev: d.dev, image: temp, family: 'cd', speed, simulate })], title: 'Writing files to the CD', temp, dev: d.dev };
    }
    throw new VaultError(400, 'Unknown task');
  }
  /** What a task would run, without running it: for showing before the user agrees. */
  async preview(r: BurnRequest): Promise<{ title: string; commands: string[]; writes: boolean }> { const c = await this.checked(r.task); return { title: c.title, commands: c.plan.map(shown), writes: !!r.task && writes(r.task as unknown as Task) }; }
  async start(r: BurnRequest): Promise<BurnJob> {
    if (this.job.state === 'working') throw new VaultError(409, 'A task is running already');
    const c = await this.checked(r.task), t = r.task as unknown as Task;
    if (writes(t) && r.confirm !== true) throw new VaultError(400, 'Writing to a disc or erasing one has to be confirmed');
    const plan = [...c.plan, ...(r.eject && c.dev && !('simulate' in t && t.simulate) ? steps({ do: 'eject', dev: c.dev }) : [])];
    this.job = { state: 'working', title: c.title, step: plan[0].name, at: 1, of: plan.length, progress: null, log: [] }; this.stopped = false;
    void this.work(plan, c, r.verify === true && t.do === 'image' && !t.simulate).finally(async () => { if (c.temp) await fs.rm(c.temp, { force: true }).catch(() => {}); });
    return this.job;
  }
  cancel(): BurnJob { if (this.job.state === 'working') { this.stopped = true; this.child?.kill('SIGINT'); setTimeout(() => this.child?.kill('SIGTERM'), 8000).unref(); } return this.job; }
  private say(line: string) { const log = [...this.job.log, line].slice(-400); this.job = { ...this.job, log }; }
  private async work(plan: Step[], c: { image?: string; dev?: string; size?: number }, verify: boolean) {
    try {
      for (let n = 0; n < plan.length; n++) {
        const s = plan[n];
        this.job = { ...this.job, step: s.name, at: n + 1, progress: null }; this.say(`$ ${shown(s)}`);
        const code = await this.one(s, c.size ?? 0);
        if (this.stopped) throw new Error('Stopped. A disc that was being written is most likely spoilt.');
        // An open tray that does not open is no reason to call the burn failed.
        if (code !== 0 && s.program !== 'eject') throw new Error(explain(this.job.log.join('\n')) || `${s.program} ended with a mistake (code ${code}). Its last lines are in the log.`);
      }
      if (verify && c.image && c.dev) { this.job = { ...this.job, step: 'Checking the disc against the image', progress: null }; await this.verify(c.image, c.dev, c.size ?? 0); }
      this.job = { ...this.job, state: 'done', progress: 1 };
    } catch (e) { this.job = { ...this.job, state: 'failed', error: (e as Error).message }; } finally { this.child = null; }
  }
  private one(s: Step, of: number): Promise<number> {
    return new Promise(done => {
      const child = spawn(s.program, s.args, { env: { ...process.env, LC_ALL: 'C' }, stdio: ['ignore', 'pipe', 'pipe'] }); this.child = child;
      let rest = '';
      const take = (chunk: Buffer) => {
        // Burning programs redraw one line with carriage returns; each redraw is a line here.
        const parts = (rest + chunk.toString('utf8')).split(/[\r\n]+/); rest = parts.pop() ?? '';
        for (const line of parts) { if (!line.trim()) continue; const p = progress(s.reads, line, of); if (p !== null) this.job = { ...this.job, progress: p }; else this.say(line.slice(0, 300)); }
      };
      child.stdout.on('data', take); child.stderr.on('data', take);
      child.on('error', e => { this.say(`${s.program}: ${e.message}`); done(127); });
      child.on('close', code => { if (rest.trim()) this.say(rest.slice(0, 300)); done(code ?? 1); });
    });
  }
  /** Read the disc back and compare it with the image, by a sum over both. */
  private async verify(image: string, dev: string, size: number) {
    const sum = (file: string) => new Promise<string>((ok, no) => { const h = createHash('sha256'); let got = 0; createReadStream(file, { start: 0, end: size - 1, highWaterMark: 1 << 20 }).on('data', b => { h.update(b); got += b.length; if (file === dev) this.job = { ...this.job, progress: got / size }; }).on('error', no).on('end', () => ok(h.digest('hex'))); });
    if (!size) return;
    const want = await sum(image);
    let got: string; try { got = await sum(dev); } catch (e) { throw new Error(`The disc was written, but it could not be read back to check it: ${(e as Error).message}`); }
    if (got !== want) throw new Error('The disc was written, but what is on it differs from the image. Do not rely on this disc.');
    this.say('The disc is the same as the image.');
  }
}

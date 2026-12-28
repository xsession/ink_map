import { api, ApiError } from './api.ts';
import { ask, h, iconBtn, menu, toast } from './dom.ts';
import { uid, type Board, type Item, type Recording } from './types.ts';

/** Where in the sound something was written, or null if it was not written then. */
export function moment(at: number, r: Recording): number | null {
  let t = at - r.at;
  for (const [ms, len] of r.gaps ?? []) { if (t <= ms) break; t = Math.max(ms, t - len); }
  return t >= 0 && t <= r.ms + 1500 ? Math.min(t, r.ms) : null;
}
export function momentOf(i: Item, all: Recording[] = []): { r: Recording; ms: number } | null {
  if (i.rec) { const r = all.find(r => r.id === i.rec![0]); return r ? { r, ms: i.rec[1] } : null; }
  const at = i.at;
  if (at) for (const r of all) { const ms = moment(at, r); if (ms !== null) return { r, ms }; }
  return null;
}
export const clock = (ms: number) => { const s = Math.max(0, Math.round(ms / 1000)), m = Math.floor(s / 60); return `${m >= 60 ? `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}` : m}:${String(s % 60).padStart(2, '0')}`; };

/** Browsers record without a length or an index for jumping; copy the sound into a complete file. */
async function complete(blob: Blob): Promise<{ blob: Blob; ms: number }> {
  const { ALL_FORMATS, BlobSource, BufferTarget, Conversion, Input, Mp4OutputFormat, OggOutputFormat, Output, WebMOutputFormat } = await import('mediabunny');
  const input = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS }), type = blob.type.split(';')[0];
  const output = new Output({ format: type === 'audio/mp4' ? new Mp4OutputFormat() : type === 'audio/ogg' ? new OggOutputFormat() : new WebMOutputFormat(), target: new BufferTarget() });
  const ms = Math.round((await input.computeDuration()) * 1000);
  await (await Conversion.init({ input, output, showWarnings: false })).execute();
  return { blob: new Blob([output.target.buffer!], { type }), ms };
}

interface Opts {
  path(): string;
  board(): Board | null;
  /** Change the recordings of a note, which need not be the open one. */
  keep(path: string, change: (all: Recording[]) => Recording[]): Promise<void>;
  /** The position moved; null when the player closes. */
  tick(r: Recording | null, ms: number): void;
  changed(): void;
  fail(e: unknown): void;
}
const TYPES = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4'];
interface Live { rec: MediaRecorder; id: string; path: string; at: number; gaps: [number, number][]; paused: number; typed: [number, string][]; line: number; chunks: Blob[]; n: number; sending: Promise<unknown>; lost: boolean }

/** Records beside writing, and plays it back in step with the ink. */
export class Sound {
  el = h('div', { cls: 'player', hidden: true, role: 'group', 'aria-label': 'Recording' });
  pill = h('div', { cls: 'rec-pill', hidden: true });
  private live: Live | null = null;
  private audio = new Audio();
  private now: Recording | null = null;
  private timer = 0;
  private frame = 0;
  private o: Opts;
  constructor(o: Opts) {
    this.o = o;
    this.audio.onended = this.audio.onpause = this.audio.onplay = () => this.draw();
    this.audio.onseeked = () => this.tell();
    addEventListener('beforeunload', e => { if (this.live) e.preventDefault(); });
  }
  get recording() { return !!this.live; }
  get playing(): [string, number] | null { return this.now ? [this.now.id, Math.round(this.audio.currentTime * 1000)] : null; }
  get open() { return this.now; }

  // ---- recording -------------------------------------------------------------
  private elapsed(l: Live) { return Date.now() - l.at - l.gaps.reduce((n, g) => n + g[1], 0) - (l.paused ? Date.now() - l.paused : 0); }
  async start() {
    if (this.live || !this.o.path()) return;
    if (!navigator.mediaDevices || typeof MediaRecorder === 'undefined') { toast('Browsers allow the microphone only on the computer where InkMap runs. You can record there and write here.'); return; }
    this.close();
    let stream: MediaStream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
    catch (e) { toast((e as Error).name === 'NotFoundError' ? 'No microphone was found.' : 'InkMap may not use the microphone. Allow it in the browser’s address bar.'); return; }
    const mimeType = TYPES.find(t => MediaRecorder.isTypeSupported(t)), rec = new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 32000 });
    const l: Live = { rec, id: uid(), path: this.o.path(), at: Date.now(), gaps: [], paused: 0, typed: [], line: -1, chunks: [], n: 0, sending: Promise.resolve(), lost: false };
    rec.onstart = () => { l.at = Date.now(); };
    rec.ondataavailable = e => {
      if (!e.data.size) return;
      l.chunks.push(e.data); const n = l.n++;
      l.sending = l.sending.then(() => api.sound({ id: l.id, n, path: l.path, at: l.at }, new Blob([e.data], { type: mimeType }))).catch(() => { if (!l.lost) toast('The recording goes on, but it cannot be backed up right now.'); l.lost = true; });
    };
    // The microphone can be unplugged or its permission taken back.
    stream.getAudioTracks()[0].onended = () => { if (this.live === l) void this.stop(); };
    this.live = l; rec.start(5000);
    this.timer = window.setInterval(() => this.drawPill(), 500); this.drawPill(); this.o.changed();
  }
  pause() {
    const l = this.live;
    if (!l) return;
    if (l.paused) { const len = Date.now() - l.paused; l.rec.resume(); l.paused = 0; l.gaps.push([this.elapsed(l) - len, len]); }
    else { l.rec.pause(); l.paused = Date.now(); }
    this.drawPill();
  }
  async stop(): Promise<void> {
    const l = this.live;
    if (!l) return;
    if (l.paused) this.pause();
    this.live = null; clearInterval(this.timer); this.pill.hidden = true;
    if (l.rec.state !== 'inactive') { const ended = new Promise(r => { l.rec.onstop = r; }); l.rec.stop(); await ended; }
    l.rec.stream.getTracks().forEach(t => t.stop());
    await l.sending;
    try { await this.finish(l, new Blob(l.chunks, { type: l.rec.mimeType })); toast('Recording saved.'); }
    catch (e) { console.error(e); this.o.fail(e instanceof ApiError ? e : new ApiError(0, 'The recording could not be finished. InkMap will offer it again at the next start.')); }
    this.o.changed();
  }
  private async finish(l: Pick<Live, 'id' | 'path' | 'at' | 'gaps' | 'typed'>, raw: Blob) {
    const { blob, ms } = await complete(raw), src = await api.upload(blob);
    await this.o.keep(l.path, all => [...all.filter(r => r.id !== l.id), { id: l.id, src, at: l.at, ms, ...(l.gaps.length && { gaps: l.gaps }), ...(l.typed.length && { typed: l.typed }) }]);
    await api.dropSound(l.id);
  }
  /** Offer recordings that were cut off by a crash or a closed window. */
  async rescue() {
    for (const u of await api.sounds()) toast(`A recording from ${new Date(u.at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })} was not finished.`, { label: 'Save it', run: () => void (async () => {
      const raw = await (await fetch('/sound/' + u.id)).blob();
      await this.finish({ id: u.id, path: u.path, at: u.at, gaps: [], typed: [] }, new Blob([raw], { type: u.type.split(';')[0] })); toast('Recording saved.'); this.o.changed();
    })().catch(this.o.fail) });
  }
  /** Remember when a line was typed. Editing one line keeps its first moment. */
  typed(line: number, text: string, path: string) {
    const l = this.live;
    if (!l || l.path !== path || !text.trim()) return;
    if (l.line === line && l.typed.length) l.typed.at(-1)![1] = text; else l.typed.push([Math.round(this.elapsed(l)), text]);
    l.line = line;
  }
  renamed(from: string, to: string) { if (this.live && (this.live.path === from || this.live.path.startsWith(from + '/'))) this.live.path = to + this.live.path.slice(from.length); }
  private drawPill() {
    const l = this.live;
    if (!l) return;
    this.pill.hidden = false; this.pill.classList.toggle('paused', !!l.paused);
    if (!this.pill.childElementCount) this.pill.append(h('i'), h('span', { cls: 'time' }), iconBtn('pause', 'Pause or go on', () => this.pause()), iconBtn('stop', 'Stop recording', () => void this.stop()));
    this.pill.querySelector('.time')!.textContent = clock(this.elapsed(l));
  }

  // ---- playing ---------------------------------------------------------------
  async play(r: Recording, ms = 0) {
    if (this.now?.id !== r.id) {
      this.now = r;
      const res = await fetch('/vault/' + r.src);
      if (!res.ok) { this.now = null; toast('The sound file is missing.'); return; }
      if (this.audio.src) URL.revokeObjectURL(this.audio.src);
      this.audio.src = URL.createObjectURL(await res.blob());
      await new Promise(ok => { this.audio.onloadedmetadata = this.audio.onerror = ok; });
    }
    this.audio.currentTime = ms / 1000;
    await this.audio.play().catch(() => {}); this.draw();
  }
  seek(ms: number) { if (this.now) this.audio.currentTime = Math.max(0, Math.min(this.now.ms, ms)) / 1000; }
  toggle() { if (this.now) { if (this.audio.paused) void this.audio.play().catch(() => {}); else this.audio.pause(); } }
  close() {
    if (!this.now) return;
    this.audio.pause(); URL.revokeObjectURL(this.audio.src); this.audio.removeAttribute('src'); this.now = null; cancelAnimationFrame(this.frame); this.el.hidden = true; this.el.replaceChildren(); this.o.tick(null, 0);
  }
  private tell() { if (this.now) { this.show(); this.o.tick(this.now, this.audio.currentTime * 1000); } }
  private show() {
    const s = this.el.querySelector('input'), t = this.el.querySelector('.time'), ms = this.audio.currentTime * 1000;
    if (s && document.activeElement !== s) s.value = String(ms); if (t && this.now) t.textContent = `${clock(ms)} / ${clock(this.now.ms)}`;
  }
  private draw() {
    const r = this.now;
    if (!r) return;
    this.el.hidden = false;
    const speed = h('button', { type: 'button', cls: 'txt', title: 'Speed', onclick: () => { const all = [1, 1.25, 1.5, 2, 0.75]; this.audio.playbackRate = all[(all.indexOf(this.audio.playbackRate) + 1) % all.length]; this.draw(); } }, `${this.audio.playbackRate}×`);
    this.el.replaceChildren(iconBtn(this.audio.paused ? 'play' : 'pause', 'Play or pause', () => this.toggle()), iconBtn('back10', 'Back 10 seconds', () => this.seek(this.audio.currentTime * 1000 - 10_000)), iconBtn('on10', 'On 10 seconds', () => this.seek(this.audio.currentTime * 1000 + 10_000)),
      h('input', { type: 'range', min: '0', max: String(r.ms), step: '100', 'aria-label': 'Position', oninput: (e: Event) => this.seek(Number((e.target as HTMLInputElement).value)) }), h('span', { cls: 'time' }), speed,
      iconBtn('more', 'Recording', e => this.more(e.currentTarget as HTMLElement, r)), iconBtn('close', 'Close', () => this.close()));
    this.show(); cancelAnimationFrame(this.frame);
    const step = () => { if (this.audio.paused) { this.tell(); return; } this.tell(); this.frame = requestAnimationFrame(step); };
    step();
  }
  private more(at: HTMLElement, r: Recording) {
    const path = this.o.path(), act = (f: () => Promise<void>) => () => void f().catch(this.o.fail);
    menu(at, [
      { label: 'Rename…', icon: 'label', run: act(async () => { const name = await ask({ title: 'Name of the recording', value: r.name ?? '' }); if (name !== null) await this.o.keep(path, all => all.map(x => (x.id === r.id ? { ...x, name: name || undefined } : x))); }) },
      { label: 'Save as a file', icon: 'keep', run: () => { h('a', { href: '/vault/' + r.src, download: `${r.name || new Date(r.at).toISOString().slice(0, 16).replace(':', '-')}.${r.src.split('.').pop() === 'weba' ? 'webm' : r.src.split('.').pop()}` }).click(); } },
      { label: 'Remove from this note', icon: 'trash', run: act(async () => {
        this.close(); await this.o.keep(path, all => all.filter(x => x.id !== r.id));
        toast('Recording removed.', { label: 'Put back', run: act(() => this.o.keep(path, all => [...all, r])) });
      }) },
    ]);
  }
  /** Start, stop or choose a recording. */
  choose(at: HTMLElement) {
    const all = this.o.board()?.audio ?? [];
    if (this.live) { void this.stop(); return; }
    if (!all.length) { void this.start(); return; }
    menu(at, [{ label: 'New recording', icon: 'mic', run: () => void this.start() }, ...all.map(r => ({ label: `${r.name || new Date(r.at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}  ${clock(r.ms)}`, icon: 'play', on: this.now?.id === r.id, run: () => void this.play(r).catch(this.o.fail) }))]);
  }
}

import { api, ApiError } from './api.ts';
import { h, iconBtn, toast } from './dom.ts';
import { Cutter, pcm16, plain, RATE, resample } from './spoken.ts';

const TAP = 350, LONGEST = 10 * 60_000;
export type Put = (text: string) => boolean;
interface Opts {
  /** Where the text will go, decided when speaking begins. Null if there is no place for it. */
  place(): { put: Put; /** Not to be shown to a language model. */ secret: boolean } | null;
  ready(): Promise<boolean>;
  setup(): void;
  clean(): boolean;
}
interface Live { place: { put: Put; secret: boolean }; at: number; held: boolean; keys: string[]; cut: Cutter; texts: string[]; last: Promise<void>; /** The model is loaded. */ warm: boolean; stop(): void; over: boolean; error?: unknown }

/** Hold a key, speak, and the text appears at the cursor. A short press keeps listening until the next one. */
export class Dictate {
  el = h('div', { cls: 'rec-pill dictate', hidden: true, role: 'status' });
  private live: Live | null = null;
  private starting = false;
  private released = false;
  private dropped = false;
  private timer = 0;
  private bar = h('i'); private words = h('span', { cls: 'said' });
  private done = iconBtn('stop', 'Finish', () => void this.finish()); private quit = iconBtn('close', 'Discard (Escape)', () => this.cancel());
  private o: Opts;
  constructor(o: Opts) {
    this.o = o; this.el.append(this.bar, this.words, this.done, this.quit);
    // The cursor must stay where it is.
    this.el.addEventListener('pointerdown', e => e.preventDefault()); this.el.addEventListener('mousedown', e => e.preventDefault());
  }
  get on() { return !!this.live || this.starting; }
  /** The key went down. `e` is missing when a menu started it. */
  async press(e?: KeyboardEvent) {
    if (this.live) { void this.finish(); return; }
    if (this.starting) return;
    this.starting = true; this.released = !e; this.dropped = false;
    try {
      const place = this.o.place();
      if (!place) { toast('Open a note or a text field first; the words go where the cursor is.'); return; }
      this.wait('Starting the microphone…');
      if (!await this.o.ready()) { this.hide(); toast('Dictation needs a speech model on the computer InkMap runs on.', { label: 'Set up', run: () => this.o.setup() }); return; }
      const at = performance.now(), cut = new Cutter(), l: Live = { place, at, held: true, keys: e ? [e.key.toLowerCase(), 'alt', 'control', 'meta', 'shift'] : [], cut, texts: [], last: Promise.resolve(), warm: false, stop: () => {}, over: false };
      // Loading the model takes a few seconds, which pass while the first sentence is spoken.
      l.last = api.hear(new ArrayBuffer(0)).then(() => { l.warm = true; }, x => { l.error = x; });
      l.stop = await listen(x => { const piece = cut.add(x); if (piece) this.send(l, piece); }, () => { if (this.live === l) void this.finish(); });
      if (this.dropped) { l.over = true; l.stop(); this.hide(); return; }
      this.live = l; this.show();
      this.timer = window.setInterval(() => this.draw(), 80);
      // The key was already let go while the microphone started.
      if (this.released) l.held = false;
    } catch (x) {
      this.hide();
      const name = (x as Error).name;
      toast(name === 'NotFoundError' ? 'No microphone was found.' : name === 'NotAllowedError' ? 'InkMap may not use the microphone. Allow it in the browser’s address bar.' : !navigator.mediaDevices ? 'Browsers allow the microphone only on the computer where InkMap runs, or over an encrypted connection.' : 'The microphone could not be started.');
    } finally { this.starting = false; }
  }
  /** A key went up. */
  release(e?: KeyboardEvent) {
    if (this.starting) { this.released = true; return; }
    const l = this.live;
    if (!l?.held || (e && !l.keys.includes(e.key.toLowerCase()))) return;
    if (performance.now() - l.at < TAP) { l.held = false; this.draw(); } else void this.finish();
  }
  cancel() { const l = this.live; if (!l) { this.dropped = this.starting; return; } l.over = true; l.stop(); this.hide(); toast('Dictation discarded.'); }
  private send(l: Live, piece: Float32Array) {
    // A little silence around it keeps the recogniser from losing the first and last sound.
    const x = new Float32Array(piece.length + RATE * .4); x.set(piece, RATE * .2);
    const sound = pcm16(x);
    l.last = l.last.then(async () => { if (l.over || l.error) return; const t = (await api.hear(sound)).text; if (t) l.texts.push(t); }).catch(x => { l.error ??= x; });
  }
  private async finish() {
    const l = this.live;
    if (!l) return;
    this.live = null; l.stop(); clearInterval(this.timer);
    const end = l.cut.end(); if (end) this.send(l, end);
    const say = () => { if (!this.on) this.wait(l.warm ? 'Writing it down…' : 'Loading the speech model. The first time takes longer; your words are kept…'); };
    say(); const watch = setInterval(say, 200); await l.last; clearInterval(watch);
    let text = plain(l.texts.join(' '));
    if (text.trim() && !l.error && this.o.clean() && !l.place.secret && text.split(/\s+/).length > 3) {
      if (!this.on) this.wait('Cleaning up…');
      try { text = (await api.cleanUp(text, AbortSignal.timeout(30_000))).text; } catch (e) { toast(`Written as spoken: ${e instanceof ApiError ? e.message.replace(/\.$/, '') : 'cleaning up took too long'}.`); }
    }
    if (!this.on) this.hide();
    if (l.error) toast(l.error instanceof ApiError ? `${l.error.message.replace(/\.$/, '')}.${text.trim() ? ' Only the beginning was written down.' : ''}` : 'The speech could not be recognised.');
    if (!text.trim() && !text.includes('\n')) { if (!l.error) toast('Nothing was heard.'); return; }
    if (!l.place.put(text)) toast('The place for the text is gone.', { label: 'Copy the text', run: () => void navigator.clipboard.writeText(text) });
  }
  private wait(what: string) { this.el.hidden = false; this.el.classList.add('wait'); this.done.hidden = this.quit.hidden = true; this.words.textContent = what; }
  private show() { this.el.hidden = false; this.el.classList.remove('wait'); this.done.hidden = this.quit.hidden = false; this.draw(); }
  private hide() { clearInterval(this.timer); this.live = null; this.el.hidden = true; }
  private draw() {
    const l = this.live;
    if (!l) return;
    this.bar.style.setProperty('--level', String(Math.min(1, l.cut.level * 9).toFixed(2)));
    const said = l.texts.join(' ');
    this.words.textContent = said ? '…' + said.slice(-60) : l.held ? 'Speak, then let go' : 'Speak, then press again';
    if (performance.now() - l.at > LONGEST) void this.finish();
  }
}

/** Starts the microphone. Returns what stops it. */
async function listen(heard: (x: Float32Array) => void, lost: () => void): Promise<() => void> {
  // The desktop window lets only its main page use the microphone, so a note beside asks through it.
  const w = window.parent as Window & typeof globalThis;
  const stream = await w.navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: false, noiseSuppression: true, autoGainControl: true } });
  let ctx: AudioContext | undefined;
  const stop = () => { stream.getTracks().forEach(t => t.stop()); void ctx?.close().catch(() => {}); };
  try {
    ctx = new w.AudioContext({ sampleRate: RATE });
    let from: MediaStreamAudioSourceNode;
    // Some browsers do not change the rate of a microphone themselves.
    try { from = ctx.createMediaStreamSource(stream); } catch { void ctx.close(); ctx = new w.AudioContext(); from = ctx.createMediaStreamSource(stream); }
    await ctx.audioWorklet.addModule('/ear.js');
    const ear = new w.AudioWorkletNode(ctx, 'ear', { numberOfOutputs: 0 }), rate = ctx.sampleRate;
    ear.port.onmessage = e => heard(resample(e.data, rate));
    from.connect(ear); stream.getAudioTracks()[0].onended = lost; await ctx.resume();
    return stop;
  } catch (e) { stop(); throw e; }
}

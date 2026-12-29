import { api, ApiError } from './api.ts';
import { h, iconBtn, toast } from './dom.ts';
import { Cutter, louder, pcm16, plain, RATE, resample } from './spoken.ts';

const TAP = 500, LONGEST = 10 * 60_000;
export type Put = (text: string) => boolean;
interface Opts {
  /** Where the text will go, decided when speaking begins. Null if there is no place for it. */
  place(): { put: Put; /** Not to be shown to a language model. */ secret: boolean } | null;
  ready(): Promise<boolean>;
  setup(): void;
  clean(): boolean;
}
interface Live { place: { put: Put; secret: boolean }; at: number; held: boolean; keys: string[]; cut: Cutter; texts: string[]; last: Promise<void>; /** The model is loaded. */ warm: boolean; stop(): void; over: boolean; error?: unknown; /** The loudest moment, and how many values came. */ top: number; n: number }

/** Hold a key, speak, and the text appears at the cursor. A short press keeps listening until the next one. */
export class Dictate {
  el = h('div', { cls: 'rec-pill dictate', hidden: true, role: 'status' });
  private live: Live | null = null;
  private starting = false;
  private released = false;
  private dropped = false;
  /** A dictation that is being written down. */
  private ending: Live | null = null;
  private timer = 0;
  private bar = h('i'); private words = h('span', { cls: 'said' });
  private done = iconBtn('stop', 'Finish', () => void this.finish()); private quit = iconBtn('close', 'Discard (Escape)', () => this.cancel());
  private o: Opts;
  /** What this try did, step by step, for the log on the server. See Speech.note. */
  private trail: string[] = []; private t0 = 0;
  private say(what: string) { if (!this.trail.length) this.t0 = performance.now(); this.trail.push(`${String(Math.round(performance.now() - this.t0)).padStart(6)} ms  ${what}`); }
  private told(what: string) { this.say(what); const lines = this.trail; this.trail = []; void api.speechLog(lines).catch(() => {}); }
  /** For things outside a try, such as a key that came close. */
  remark(what: string) { void api.speechLog([what]).catch(() => {}); }
  constructor(o: Opts) {
    this.o = o;
    // Whoever dictates will do so again: have the model loaded by then. It takes seconds, from a slow disk more.
    if (localStorage.getItem('inkmap.dictate.used') === '1' && window.parent === window) setTimeout(() => { void api.hear(new ArrayBuffer(0)).catch(() => {}); }, 4000); this.el.append(this.bar, this.words, this.done, this.quit);
    // The cursor must stay where it is.
    this.el.addEventListener('pointerdown', e => e.preventDefault()); this.el.addEventListener('mousedown', e => e.preventDefault());
  }
  get on() { return !!this.live || this.starting; }
  /** Whether Escape has something to end. */
  get busy() { return this.on || !!this.ending; }
  /** The key went down. `e` is missing when a menu started it. */
  async press(e?: KeyboardEvent) {
    if (this.live) { void this.finish(); return; }
    if (this.starting || this.ending) return;
    this.trail = []; this.say(e ? `key down: ${e.key} (${e.code})` : 'started from a button or menu');
    this.starting = true; this.released = !e; this.dropped = false;
    try {
      const place = this.o.place();
      if (!place) { const f = document.activeElement; this.told(`no place for the text; focus is on <${f?.tagName.toLowerCase()} class="${f?.className}">`); toast('Open a note or a text field first; the words go where the cursor is.'); return; }
      this.wait('Starting the microphone…');
      if (!await this.o.ready()) { this.told('the server says there is no speech model'); this.hide(); toast('Dictation needs a speech model on the computer InkMap runs on.', { label: 'Set up', run: () => this.o.setup() }); return; }
      const at = performance.now(), cut = new Cutter(), l: Live = { place, at, held: true, keys: e ? [e.key.toLowerCase(), 'alt', 'control', 'meta', 'shift'] : [], cut, texts: [], last: Promise.resolve(), warm: false, stop: () => {}, over: false, top: 0, n: 0 };
      // Loading the model takes a few seconds, which pass while the first sentence is spoken.
      l.last = api.hear(new ArrayBuffer(0)).then(() => { l.warm = true; this.say('the model is loaded'); }, x => { l.error = x; this.say(`the model did not load: ${(x as Error)?.message}`); });
      l.stop = await listen(x => { l.n += x.length; const piece = cut.add(x); if (cut.level > l.top) l.top = cut.level; if (piece) this.send(l, piece); }, () => { this.say('the microphone ended by itself'); if (this.live === l) void this.finish(); }, w => this.say(w));
      if (this.dropped) { l.over = true; l.stop(); this.hide(); this.told('discarded while starting'); return; }
      this.live = l; this.show();
      this.timer = window.setInterval(() => this.draw(), 80);
      // The key was already let go while the microphone started.
      if (this.released) { l.held = false; this.say('the key was let go while starting: listening until the next press'); }
    } catch (x) { this.hide(); this.told(`failed to start: ${(x as Error)?.name}: ${(x as Error)?.message}`); toast(micError(x), { label: 'Microphone…', run: () => this.o.setup() });
    } finally { this.starting = false; }
  }
  /** A key went up. */
  release(e?: KeyboardEvent) {
    if (this.starting) { this.released = true; return; }
    const l = this.live;
    if (!l?.held || (e && !l.keys.includes(e.key.toLowerCase()))) return;
    const ms = Math.round(performance.now() - l.at); this.say(`${e ? `key up: ${e.key}` : 'the window lost the keyboard'} after ${ms} ms of listening: ${ms < TAP ? 'short, so it goes on listening' : 'writing down'}`);
    if (ms < TAP) { l.held = false; this.draw(); } else void this.finish();
  }
  cancel() { const l = this.live ?? this.ending; if (!l) { this.dropped = this.starting; return; } this.ending = null; l.over = true; l.stop(); this.hide(); this.told('discarded'); toast('Dictation discarded.'); }
  private send(l: Live, piece: Float32Array) {
    const sound = padded(piece);
    this.say(`a piece of ${(piece.length / RATE).toFixed(1)} s goes to the model`);
    l.last = l.last.then(async () => { if (l.over || l.error) return; const at = performance.now(), t = (await api.hear(sound)).text; this.say(`the model answered in ${Math.round(performance.now() - at)} ms with ${t.length} letters`); if (t) l.texts.push(t); }).catch(x => { l.error ??= x; this.say(`the model failed: ${(x as Error)?.message}`); });
  }
  private async finish() {
    const l = this.live;
    if (!l) return;
    this.live = null; this.ending = l; clearInterval(this.timer); this.wait('Writing it down…');
    // People let go with the last sound still in the air.
    await new Promise(r => setTimeout(r, 300)); l.stop();
    const end = l.cut.end(); this.say(`stopped listening: ${(l.n / RATE).toFixed(1)} s of sound, loudest ${l.top.toFixed(4)}, ${l.cut.alive ? 'not silent' : 'all silent'}; the rest ${end ? 'has speech' : 'has no speech'}`); if (end) this.send(l, end);
    const say = () => { if (this.ending === l) this.wait(l.warm ? 'Writing it down…' : 'Loading the speech model. The first time takes longer; your words are kept…'); };
    say(); const watch = setInterval(say, 200); await l.last; clearInterval(watch);
    let text = plain(l.texts.join(' '));
    if (text.trim() && !l.error && this.o.clean() && !l.place.secret && text.split(/\s+/).length > 3) {
      if (this.ending === l) this.wait('Cleaning up…');
      try { text = (await api.cleanUp(text, AbortSignal.timeout(30_000))).text; } catch (e) { toast(`Written as spoken: ${e instanceof ApiError ? e.message.replace(/\.$/, '') : 'cleaning up took too long'}.`); }
    }
    if (l.over) return;
    this.ending = null; if (!this.on) this.hide();
    const put = text.trim() || text.includes('\n') ? l.place.put(text) : null;
    this.told(`done: ${text.length} letters${l.error ? ', with an error' : ''}; ${put === null ? 'nothing to write' : put ? 'written into the note' : 'the place for the text was gone'}`);
    if (l.error) toast(l.error instanceof ApiError ? `${l.error.message.replace(/\.$/, '')}.${text.trim() ? ' Only the beginning was written down.' : ''}` : 'The speech could not be recognised.');
    if (!text.trim() && !text.includes('\n')) { if (!l.error) toast(performance.now() - l.at < 1500 ? 'That was too short. Hold the key while you speak, or press it briefly and press it again when you are done.' : l.cut.alive ? 'No words were heard. Speak closer to the microphone, or choose another one.' : 'No sound came from the microphone. It may be muted or the wrong one.', performance.now() - l.at < 1500 ? undefined : { label: 'Microphone…', run: () => this.o.setup() }); return; }
    localStorage.setItem('inkmap.dictate.used', '1');
    if (!put) toast('The place for the text is gone.', { label: 'Copy the text', run: () => void navigator.clipboard.writeText(text) });
  }
  private wait(what: string) { this.el.hidden = false; this.el.classList.add('wait'); this.done.hidden = true; this.quit.hidden = !this.ending; this.words.textContent = what; }
  private show() { this.el.hidden = false; this.el.classList.remove('wait'); this.done.hidden = this.quit.hidden = false; this.draw(); }
  private hide() { clearInterval(this.timer); this.live = null; this.el.hidden = true; }
  private draw() {
    const l = this.live;
    if (!l) return;
    this.bar.style.setProperty('--level', l.cut.meter.toFixed(2));
    const said = l.texts.join(' ');
    this.words.textContent = said ? '…' + said.slice(-60) : !l.cut.alive && performance.now() - l.at > 2500 ? 'No sound comes from the microphone' : l.held ? 'Speak, then let go' : 'Speak, then press again';
    if (performance.now() - l.at > LONGEST) void this.finish();
  }
}

const MIC = 'inkmap.mic';
/** The microphone chosen in Settings; empty for the one of the system. */
export const micOf = () => localStorage.getItem(MIC) ?? '';
export const setMic = (id: string) => { if (id) localStorage.setItem(MIC, id); else localStorage.removeItem(MIC); };
/** The microphones of this computer. Their names are only told once the microphone was allowed. */
export async function mics(): Promise<{ id: string; name: string }[]> {
  const w = window.parent as Window & typeof globalThis;
  return (await w.navigator.mediaDevices?.enumerateDevices().catch(() => []) ?? []).filter(d => d.kind === 'audioinput' && d.deviceId !== 'default' && d.deviceId !== 'communications').map((d, i) => ({ id: d.deviceId, name: d.label || `Microphone ${i + 1}` }));
}
/** Why the microphone did not start, in words for a person. */
export function micError(x: unknown): string {
  const name = (x as Error)?.name;
  return name === 'NotFoundError' ? 'No microphone was found.' : name === 'NotAllowedError' ? 'InkMap may not use the microphone. Allow it in the browser’s address bar.' : name === 'NotReadableError' ? 'The microphone is in use by another program, or the system does not hand it out.'
    : !navigator.mediaDevices ? 'Browsers allow the microphone only on the computer where InkMap runs, or over an encrypted connection.' : 'The microphone could not be started.';
}
/** Listens for some seconds and tells what was understood, for trying out a microphone. */
export async function tryMic(ms: number, level: (meter: number, alive: boolean) => void): Promise<{ text: string; alive: boolean }> {
  const cut = new Cutter(), pieces: Float32Array[] = [], warm = api.hear(new ArrayBuffer(0));
  warm.catch(() => {});
  const stop = await listen(x => { const p = cut.add(x); if (p) pieces.push(p); level(cut.meter, cut.alive); }, () => {});
  await new Promise(r => setTimeout(r, ms)); stop();
  const end = cut.end(); if (end) pieces.push(end);
  await warm;
  const texts: string[] = [];
  for (const p of pieces) { const t = (await api.hear(padded(p))).text; if (t) texts.push(t); }
  return { text: plain(texts.join(' ')), alive: cut.alive };
}
/** A piece as the model wants it: loud enough, with a little silence around it so that the first and last sound are not lost. */
function padded(piece: Float32Array): ArrayBuffer { const x = new Float32Array(piece.length + RATE * .4); x.set(louder(piece), RATE * .2); return pcm16(x); }

/** Starts the microphone. Returns what stops it. */
async function listen(heard: (x: Float32Array) => void, lost: () => void, say: (what: string) => void = () => {}): Promise<() => void> {
  // The desktop window lets only its main page use the microphone, so a note beside asks through it.
  const w = window.parent as Window & typeof globalThis, want = { channelCount: 1, echoCancellation: false, noiseSuppression: true, autoGainControl: true }, id = micOf();
  if (!w.navigator.mediaDevices) throw new Error('no microphone here');
  // A chosen microphone may be unplugged; then the one of the system is used.
  const stream = await (id ? w.navigator.mediaDevices.getUserMedia({ audio: { ...want, deviceId: { exact: id } } }).catch(e => { if ((e as Error).name !== 'OverconstrainedError' && (e as Error).name !== 'NotFoundError') throw e; return null; }) : null) ?? await w.navigator.mediaDevices.getUserMedia({ audio: want });
  { const t = stream.getAudioTracks()[0], g = t?.getSettings?.() ?? {}; say(`microphone "${t?.label}"${id ? ' (chosen)' : ''} muted=${t?.muted} state=${t?.readyState} rate=${g.sampleRate} agc=${g.autoGainControl} ns=${g.noiseSuppression}`); }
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
    from.connect(ear); stream.getAudioTracks()[0].onended = lost; await ctx.resume(); say(`sound runs: ${ctx.state}, ${rate} Hz`);
    return stop;
  } catch (e) { stop(); throw e; }
}

/* What dictation does with sound and text, apart from the browser. */
export const RATE = 16000;
const FRAME = RATE * .03, MIN = 6 * RATE, MOST = 20 * RATE, PAUSE = 15;

/** Cuts speech at pauses, so that it can be recognised while the speaker goes on. Loudness is judged against the
    background, never against a fixed value: a microphone may be set very quiet. */
export class Cutter {
  level = 0;
  /** How loud the last moment was between background and the loudest so far, from 0 to 1. */
  meter = 0;
  /** Whether anything at all came from the microphone. */
  alive = false;
  private all: Float32Array[] = [];
  private n = 0;
  private loud: number[] = [];
  private rest = new Float32Array(0);
  /** The loudness of the last two minutes, for telling speech from background. */
  private past: number[] = [];
  private floor = 0; private peak = 0; private due = 0;
  /** Takes sound and gives back a piece whenever one is complete. */
  add(sound: Float32Array): Float32Array | null {
    const x = new Float32Array(this.rest.length + sound.length); x.set(this.rest); x.set(sound, this.rest.length);
    let i = 0;
    for (; i + FRAME <= x.length; i += FRAME) {
      const f = x.slice(i, i + FRAME); let s = 0; for (const v of f) s += v * v;
      this.level = Math.sqrt(s / FRAME); this.all.push(f); this.loud.push(this.level); this.n += FRAME;
      this.past.push(this.level); if (this.past.length > 4000) this.past.shift();
      if (this.level > 1e-6) this.alive = true;
      if (--this.due <= 0) { this.measure(); this.due = 8; }
      this.meter = Math.max(0, Math.min(1, (this.level - this.floor * 1.5) / Math.max(1e-6, this.peak - this.floor * 1.5)));
    }
    this.rest = x.slice(i);
    if (this.n < MIN) return null;
    const quiet = this.quiet(), tail = this.loud.slice(-PAUSE);
    if (tail.length === PAUSE && tail.every(v => v < quiet)) return this.take(this.all.length - (PAUSE >> 1));
    if (this.n < MOST) return null;
    // Nobody paused: cut at the quietest moment of the last five seconds.
    const from = this.loud.length - Math.round(5 * RATE / FRAME); let at = from;
    for (let k = from; k < this.loud.length; k++) if (this.loud[k] < this.loud[at]) at = k;
    return this.take(at);
  }
  /** What is left at the end. */
  end(): Float32Array | null { this.measure(); return this.take(this.all.length); }
  /** The background is what the quietest tenth of the time sounds like; loud is what the loudest twentieth does. */
  private measure() { const s = [...this.past].sort((a, b) => a - b); this.floor = s[Math.floor(s.length * .1)] ?? 0; this.peak = s[Math.floor(s.length * .95)] ?? 0; }
  /** Below this, nobody is speaking. Never more than half of the loudest, so that steady sound is no pause. */
  private quiet() { return Math.min(Math.max(this.peak * .12, this.floor * 1.6), this.peak * .5); }
  private take(k: number): Float32Array | null {
    // A fifth of a second above the background; less than that is a click, not a word.
    const speech = Math.max(this.floor * 3, 2e-4), heard = this.loud.slice(0, k).filter(v => v > .006 || v > speech).length > 5, out = new Float32Array(k * FRAME);
    this.all.slice(0, k).forEach((f, i) => out.set(f, i * FRAME));
    this.all = this.all.slice(k); this.loud = this.loud.slice(k); this.n = this.all.length * FRAME;
    return heard ? out : null;
  }
}
/** Quiet sound made as loud as speech should be, at most a hundred times louder. Loud sound is left alone. */
export function louder(x: Float32Array): Float32Array {
  let top = 0; for (const v of x) { const a = Math.abs(v); if (a > top) top = a; }
  const gain = Math.min(100, .5 / (top || 1));
  return gain > 1.5 ? x.map(v => v * gain) : x;
}
/** Sound with another rate brought to 16000 values a second. */
export function resample(x: Float32Array, rate: number): Float32Array {
  if (rate === RATE) return x;
  const step = rate / RATE, out = new Float32Array(Math.floor(x.length / step));
  for (let i = 0; i < out.length; i++) { const a = Math.floor(i * step), b = Math.max(a + 1, Math.floor((i + 1) * step)); let s = 0; for (let k = a; k < b; k++) s += x[k]; out[i] = s / (b - a); }
  return out;
}
export function pcm16(x: Float32Array): ArrayBuffer {
  const v = new DataView(new ArrayBuffer(x.length * 2)); x.forEach((s, i) => v.setInt16(i * 2, Math.round(Math.max(-1, Math.min(1, s)) * 32767), true)); return v.buffer as ArrayBuffer;
}

const LINE = 'new line|új sor|neue zeile|nouvelle ligne|nueva línea|nuova riga', PARA = 'new paragraph|új bekezdés|neuer absatz|nouveau paragraphe|nuevo párrafo|nuovo paragrafo';
/** Leaves out sounds that are no words and carries out "new line" and "new paragraph" when they stand between pauses. */
export function plain(text: string): string {
  const upper = (s: string) => s.replace(/^(\P{L}*)(\p{Ll})/u, (_, a, b) => a + b.toUpperCase());
  let s = text.replace(/(^|[\s,.])(?:u+h*m+|u+h+|e+r+m+|h+m{2,}|ö{2,}|ő{2,}|ä+h+m*|ö+h+m*)(?=[\s,.?!…]|$)[,.…]*/giu, '$1');
  for (const [words, sign] of [[PARA, '\n\n'], [LINE, '\n']]) s = s.replace(new RegExp(`(^|[.,!?;:…\\n])[ \\t]*(?:${words})(?:[.,!?;:…]+[ \\t]*|$)`, 'giu'), (_, a: string) => (a === ',' ? '' : a) + sign);
  s = s.replace(/[ \t]+/g, ' ').replace(/ ([,.!?])/g, '$1').replace(/ *\n */g, '\n');
  return s.split('\n').map(l => l.trim()).map((l, i) => (i || l !== text.trim() ? upper(l) : l)).join('\n').replace(/^\n+(?=\S)/, m => m);
}
/** Adds the space that belongs between the text before the cursor and what is put there, and after it. */
export function fit(before: string, text: string, after = ''): string {
  return (before && !/[\s([{"“„‚‘«#/-]$/.test(before) && !/^[\s,.!?;:)]/.test(text) ? ' ' : '') + text + (/^[\p{L}\p{N}]/u.test(after) && !/\s$/.test(text) ? ' ' : '');
}

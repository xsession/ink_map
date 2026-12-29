// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2008-2022 arduinocelentano
// Copyright (c) 2026 Disc Image Studio contributors
//
// A picture on the data side of a CD, written as an audio track. This file is a TypeScript port of the CD audio
// path of Disc Image Studio (https://github.com/JiaFeiMiao-K-Cat/DiscImageStudio): CdDiscParameters,
// CdImageSampler, CdToneMapping, CddaInterleaveTable, CddaInterleaver, CdWaveFile and the track preview of
// CdTrackGenerator. Its delay table comes from CDImage (https://github.com/arduinocelentano/cdimage).
// The tones (ToneProfile, ToneDither, the two palettes of CdToneMapping) are ported too. Ported for InkMap in 2026-12;
// what is not here is the uneven track pitch that the original fits to a measured disc, and its colour modes.
//
// How it works: a CD is one long spiral of bytes. Where each byte lies on the disc follows from the radii of the
// disc and its length, so the picture is asked for its grey value at that spot, and a byte that reads as dark or as
// light is written there. A CD player delays every byte of a frame by a different amount before it reaches the
// disc; the interleave undoes that in advance, so that the bytes land where the picture wants them.

/** Bytes of sound in one sector; a CD plays 75 sectors a second. */
export const SECTOR = 2352;
const FRAME = 24, DEPTH = 4, CYCLE = 28 * DEPTH;
/** The byte written for a dark and for a light spot. */
export const DARK = 0x0d, LIGHT = 0xaa;

export interface CdParams {
  /** Where the track begins and ends, in millimetres from the middle. */
  inner: number; outer: number;
  /** Sectors of the whole disc: these decide how tightly the spiral is wound. */
  sectors: number;
  /** Sectors that are written, from the inside; the rest of the disc stays empty. */
  usable?: number;
  /** Millimetres of track read in a second. */
  velocity: number;
  /** Angle at which the track begins, in radians. */
  start: number;
  /** Radius that the edge of the picture stands for. */
  imageOuter: number;
}
/** An 80-minute CD-R as Disc Image Studio assumes it. */
export const CD: CdParams = { inner: 24.5, outer: 56.8, sectors: 359849, velocity: 1200, start: 0, imageOuter: 57.5 };

export function checkParams(p: CdParams) {
  const out = p.usable ?? p.sectors;
  if (!Number.isInteger(p.sectors) || p.sectors <= 0 || !Number.isInteger(out) || out <= 0 || out > p.sectors) throw new RangeError('CD sector count must be positive.');
  if (!(p.inner > 0) || !(p.outer > p.inner) || !Number.isFinite(p.outer)) throw new RangeError('CD outer radius must be greater than its positive inner radius.');
  if (!(p.velocity > 0) || !Number.isFinite(p.velocity)) throw new RangeError('CD linear velocity must be positive.');
  if (!Number.isFinite(p.start)) throw new RangeError('The start angle must be a number.');
  if (!(p.imageOuter > 0) || !Number.isFinite(p.imageOuter)) throw new RangeError('Image outer radius must be positive.');
}
/** Where on the disc a byte of the track lies: millimetres from the middle, and the angle. */
export function polar(p: CdParams, byte: number): [radius: number, angle: number] {
  const range = p.outer * p.outer - p.inner * p.inner, f = Math.min(1, Math.max(0, byte / (p.sectors * SECTOR)));
  const r = Math.sqrt(p.inner * p.inner + f * range);
  return [r, p.start + (2 * p.velocity * (p.sectors / 75) / range) * (r - p.inner)];
}
/** The radius up to which the written part of the track reaches. */
export const writtenOuter = (p: CdParams) => polar(p, (p.usable ?? p.sectors) * SECTOR)[0];

// ---- the delay of the player, and its opposite ---------------------------------
function delays(): number[] {
  const even = [0, 8, 16, 2, 10, 18], odd = [4, 12, 20, 6, 14, 22], out = new Array<number>(FRAME);
  for (let i = 0; i < 12; i++) { const o = (i & 1) !== 0; out[i] = (o ? 1 : 0) - FRAME * (i * DEPTH + (o ? 2 : 3)) + even[i >> 1]; }
  for (let i = 12; i < FRAME; i++) { const o = ((i - 12) & 1) !== 0; out[i] = (o ? 1 : 0) - FRAME * ((i + 4) * DEPTH + (o ? 0 : 1)) + odd[(i - 12) >> 1]; }
  return out;
}
/** A byte at place `i` of the picture's order is written at `i + OFFSET[i % 24]` in the track. */
export const OFFSET: readonly number[] = delays().map((delay, position) => {
  const column = ((delay % FRAME) + FRAME) % FRAME, frameDelay = (column - delay) / FRAME;
  return FRAME * (CYCLE - 1) - FRAME * frameDelay + column - position;
});
/** Puts bytes where the player's delay will bring them to the right spot, and hands out whole sectors. */
export class Interleaver {
  private offsets = new Uint16Array(SECTOR);
  private window = new Uint8Array(SECTOR + CYCLE * FRAME);
  private at = 0;
  /** `little` gives the order of bytes a WAV file has; without it the order is that of a raw track for cdrecord. */
  constructor(little: boolean) { for (let i = 0; i < SECTOR; i++) this.offsets[i] = (i + OFFSET[i % FRAME]) ^ (little ? 1 : 0); }
  /** Take one byte; a full sector is returned when there is one. */
  add(value: number): Uint8Array | null {
    this.window[this.offsets[this.at++]] = value;
    return this.at === SECTOR ? this.emit(SECTOR) : null;
  }
  /** What is left at the end, filled up with silence to a whole sector. */
  flush(): Uint8Array | null { const whole = this.at - (this.at % FRAME); return whole > 0 ? this.emit(whole) : null; }
  private emit(bytes: number): Uint8Array {
    const out = new Uint8Array(SECTOR); out.set(this.window.subarray(0, bytes));
    // What was delayed beyond this sector stays in the window for the next one.
    this.window.copyWithin(0, bytes); this.at -= bytes;
    return out;
  }
}

// ---- tones ---------------------------------------------------------------------------------------
/** How grey values become bytes: with two or four kinds of byte, and with a scattering that makes greys of them. */
export interface Tone { /** 0 for hard edges, up to 1 for the full scattering. */ dither: number; levels: 2 | 4; /** Lighter or darker, from -64 to 64. */ brightness: number; /** Read the picture's values as a screen shows them. */ srgb?: boolean }
/** Hard black and white, as text and codes want it. */
export const PLAIN: Tone = { dither: 0, levels: 2, brightness: 0 };
/** Scattered, as photographs want it. */
export const PHOTO: Tone = { dither: 0.75, levels: 2, brightness: 0 };
/** The bytes that show as steps from dark to light. */
export const PALETTE: Record<2 | 4, readonly number[]> = { 2: [DARK, LIGHT], 4: [DARK, 0x10, 0x63, LIGHT] };
const LINEAR = Array.from({ length: 256 }, (_, g) => { const v = g / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
/** A tone with every value inside what is allowed. */
export const normalTone = (t: Tone): Tone => ({ dither: Math.min(1, Math.max(0, Number.isFinite(t.dither) ? t.dither : 0)), levels: t.levels === 4 ? 4 : 2, brightness: Math.min(64, Math.max(-64, Number.isFinite(t.brightness) ? t.brightness : 0)), srgb: t.srgb === true });
const isPlain = (t: Tone) => t.dither <= 0 && t.levels === 2 && t.brightness === 0 && !t.srgb;
/** A grey value after brightness and the reading of screen values. */
export function adjusted(t: Tone, grey: number): number { const v = Math.min(1, Math.max(0, (t.srgb ? LINEAR[grey] : grey / 255) + t.brightness / 255)); return Math.floor(v * 255 + 0.5); }
/** A number between 0 and 1 that looks random and is always the same for the same place in the track. */
export function phase(index: number): number {
  let v = Math.imul(index >>> 0, 2654435761) >>> 0;
  v ^= v >>> 16; v = Math.imul(v, 0x7feb352d) >>> 0; v ^= v >>> 15; v = Math.imul(v, 0x846ca68b) >>> 0; v ^= v >>> 16;
  return (v >>> 0) / 4294967296;
}
/** The byte for a grey value at a place in the track. */
export function toneByte(grey: number, t: Tone, index: number): number {
  if (isPlain(t)) return grey < 128 ? DARK : LIGHT;
  const palette = PALETTE[t.levels], last = palette.length - 1, position = Math.min(1, Math.max(0, adjusted(t, grey) / 255)) * last, at = Math.floor(position);
  if (at >= last) return palette[last];
  const threshold = 0.5 + (t.dither > 0 ? Math.min(1, t.dither) * (phase(index) - 0.5) : 0);
  return palette[position - at >= threshold ? at + 1 : at];
}

// ---- from a picture to a track -------------------------------------------------------
/** A square picture in grey values, the whole disc across; 0 is black. */
export interface Grey { data: Uint8Array; size: number }
/** The grey value the picture has where a byte of the track lies. Outside the picture it is white. */
export function sample(g: Grey, p: CdParams, byte: number): number {
  const [r, a] = polar(p, byte), c = g.size / 2, pr = c * r / p.imageOuter, x = Math.round(c + pr * Math.cos(a)), y = Math.round(c + pr * Math.sin(a));
  return x < 0 || y < 0 || x >= g.size || y >= g.size ? 255 : g.data[y * g.size + x];
}
/** The 44 bytes that begin a WAV file of CD sound of this length. */
export function waveHeader(audioBytes: number): Uint8Array {
  if (!(audioBytes > 0) || audioBytes > 0xffffffff - 36) throw new RangeError('Audio exceeds the RIFF/WAV size limit.');
  const h = new Uint8Array(44), v = new DataView(h.buffer), text = (at: number, s: string) => { for (let i = 0; i < s.length; i++) h[at + i] = s.charCodeAt(i); };
  text(0, 'RIFF'); v.setUint32(4, audioBytes + 36, true); text(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 2, true);
  v.setUint32(24, 44100, true); v.setUint32(28, 176400, true); v.setUint16(32, 4, true); v.setUint16(34, 16, true); text(36, 'data'); v.setUint32(40, audioBytes, true);
  return h;
}
/** The CUE sheet that tells a burning program to write the WAV file as one audio track. */
export const cueSheet = (waveName: string) => `\ufeffFILE "${waveName}" WAVE\r\n  TRACK 01 AUDIO\r\n    INDEX 01 00:00:00\r\n`;
/**
 * The track for a picture, sector by sector. `little` is the order of bytes of a WAV file. Every sector is a new
 * array of 2352 bytes; there are as many as the parameters say, and their sound is the picture.
 * `from` is for a track that does not begin the disc, such as the sound after a data track: the sector of the disc
 * at which this track begins. The track then has that many sectors fewer.
 */
export function* track(g: Grey, p: CdParams, little = true, interleave = true, tone: Tone = PLAIN, from = 0): Generator<Uint8Array> {
  checkParams(p); tone = normalTone(tone);
  const plainTone = isPlain(tone);
  const total = (p.usable ?? p.sectors) * SECTOR, weave = interleave ? new Interleaver(little) : null;
  // The same sums as in `polar` and `sample`, taken apart so that nothing is worked out twice for 800 million bytes.
  const inner2 = p.inner * p.inner, range = p.outer * p.outer - inner2, turn = 2 * p.velocity * (p.sectors / 75) / range, all = p.sectors * SECTOR, c = g.size / 2, scale = c / p.imageOuter, size = g.size, data = g.data;
  let plain = weave ? null : new Uint8Array(SECTOR);
  if (!Number.isInteger(from) || from < 0 || from * SECTOR >= total) throw new RangeError('The track must begin on the disc.');
  for (let b = from * SECTOR; b < total; b++) {
    const r = Math.sqrt(inner2 + (b / all) * range), a = p.start + turn * (r - p.inner), pr = r * scale, x = Math.round(c + pr * Math.cos(a)), y = Math.round(c + pr * Math.sin(a));
    const grey = x < 0 || y < 0 || x >= size || y >= size ? 255 : data[y * size + x], value = plainTone ? (grey < 128 ? DARK : LIGHT) : toneByte(grey, tone, b);
    if (weave) { const s = weave.add(value); if (s) yield s; }
    else {
      // Without the interleave the bytes go out as they come, each pair turned for a WAV file.
      const at = b % SECTOR; plain![little ? at ^ 1 : at] = value;
      if (at === SECTOR - 1) { yield plain!; plain = new Uint8Array(SECTOR); }
    }
  }
  const rest = weave?.flush(); if (rest) yield rest;
}

// ---- from a track back to a picture --------------------------------------------------
/**
 * What a finished track will look like on the disc: every `step`th byte is looked up where the player's delay puts
 * it, and painted at its spot. `at(i)` gives byte `i` of the sound, or -1 beyond its end. This is the check that the
 * track holds the picture, and it needs no disc. `from` is the sector of the disc at which the sound begins.
 */
export function preview(at: (index: number) => number, audioBytes: number, p: CdParams, size: number, step = 48, little = true, interleaved = true, from = 0): Grey {
  checkParams(p);
  const out = new Uint8Array(size * size).fill(128), c = size / 2, scale = c / p.imageOuter, skip = from * SECTOR, total = Math.min(audioBytes, (p.usable ?? p.sectors) * SECTOR - skip);
  for (let i = 0; i < total; i += step) {
    const v = at((interleaved ? i + OFFSET[i % FRAME] : i) ^ (little ? 1 : 0));
    if (v < 0) continue;
    const [r, a] = polar(p, i + skip), x = Math.round(c + r * scale * Math.cos(a)), y = Math.round(c + r * scale * Math.sin(a));
    if (x >= 0 && y >= 0 && x < size && y < size) out[y * size + x] = v === DARK ? 0 : v === LIGHT ? 255 : v === 0x10 ? 85 : v === 0x63 ? 170 : v;
  }
  return { data: out, size };
}

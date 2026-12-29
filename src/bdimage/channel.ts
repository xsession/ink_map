// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (c) 2026 Disc Image Studio contributors
//
// From the bytes of a cluster to the marks on the disc: 17PP modulation, frame sync, the bits that keep the
// signal balanced, and the whole recording unit with its run-in and run-out (ISO/IEC 30190, 13.15 to 13.18 and
// clause 14). A TypeScript port of Encoding/BluRay17PpEncoder.cs, BluRayRecordingFrameEncoder.cs,
// BluRayGreedyDcControlEncoder.cs and BluRayRecordingUnitEncoder.cs of Disc Image Studio
// (https://github.com/JiaFeiMiao-K-Cat/DiscImageStudio), ported for InkMap in 2026-12.
//
// This is a model for looking at a result, not something to burn: a drive chooses the balancing bits its own way.
// Every modulation bit and every level of the track is one byte, 0 or 1. A modulation ONE turns the level over;
// the distance between two ONEs is the length of a mark or of a space, counted in channel bits (3T, 6T ...).

import { ECC_BYTES, FRAME_ECC_BYTES, encodeEcc } from './ecc.ts';

// ---- 17PP: two data bits become three modulation bits ----------------------------------------
// A code word is kept in one number: the count of data bits, the modulation bits above them, and whether it is
// one of the short words that may only end a frame.
const word = (dataLength: number, channel: number, terminating = false) => dataLength | (channel << 4) | (terminating ? 1 << 20 : 0);
function read(bits: Uint8Array, at: number, count: number): number {
  let value = 0;
  for (let i = 0; i < count; i++) value = (value << 1) | bits[at + i];
  return value;
}
/** The code word for the data bits from `at` on, by the table of Figure 41. `previous` is the last modulation bit. */
function convertNext(bits: Uint8Array, at: number, previous: number): number {
  const left = bits.length - at, first = read(bits, at, 2);
  if (first === 1) return word(2, 0b010);
  if (first === 2) return word(2, 0b001);
  if (first === 3) return word(2, previous === 1 ? 0b000 : 0b101);
  if (left === 2) return word(2, 0b000, true);

  const second = read(bits, at + 2, 2);
  if (second === 1) return word(4, 0b000100);
  if (second === 2) return word(4, 0b010000);
  if (second === 3) return word(4, 0b010100);
  if (left === 4) return word(4, 0b010100, true);

  const third = read(bits, at + 4, 2);
  if (left >= 8 && read(bits, at + 6, 2) === 0) {
    if (third === 0) return word(8, 0b010100100100);
    if (third === 2) return word(8, 0b000100100100);
  }
  return third === 0 ? word(6, 0b010100000) : third === 1 ? word(6, 0b010100100) : third === 2 ? word(6, 0b000100000) : word(6, 0b000100100);
}
/**
 * Modulates an even number of data bits. `terminated` says that the last code word was one of the short ending
 * words, which the next frame sync has to tell the reader.
 */
export function encode17pp(dataBits: Uint8Array, previous = 0): { bits: Uint8Array; terminated: boolean } {
  if (dataBits.length & 1) throw new RangeError('17PP consumes complete pairs of data bits.');
  if (previous !== 0 && previous !== 1) throw new RangeError('The previous modulation bit must be 0 or 1.');
  for (let i = 0; i < dataBits.length; i++) if (dataBits[i] > 1) throw new RangeError('Data bits must be represented as 0 or 1.');
  const bits = new Uint8Array(dataBits.length / 2 * 3);
  let source = 0, output = 0, terminated = false;
  while (source < dataBits.length) {
    let code: number;
    // The substitution of Figure 41 breaks up long rows of the shortest run. The 010 that follows it does not
    // depend on the last bit of the substituted word.
    if (dataBits.length - source >= 8 && read(dataBits, source, 6) === 0b110111) {
      const next = convertNext(dataBits, source + 6, 1), nextLength = (next & 15) / 2 * 3;
      code = (((next >> 4) & 0xfff) >> (nextLength - 3)) === 0b010 ? word(6, 0b001000000) : convertNext(dataBits, source, previous);
    } else code = convertNext(dataBits, source, previous);
    const dataLength = code & 15, channel = (code >> 4) & 0xfff;
    for (let bit = dataLength / 2 * 3 - 1; bit >= 0; bit--) bits[output++] = (channel >> bit) & 1;
    previous = bits[output - 1];
    source += dataLength;
    terminated = (code >> 20) === 1;
  }
  return { bits, terminated };
}
/** From modulation bits to the level of the track: a ONE turns the level over. */
export function channelLevels(modulation: Uint8Array, initial = 0): Uint8Array {
  if (initial !== 0 && initial !== 1) throw new RangeError('The initial level must be 0 or 1.');
  const out = new Uint8Array(modulation.length);
  let level = initial;
  for (let i = 0; i < out.length; i++) {
    if (modulation[i] > 1) throw new RangeError('Modulation bits must be represented as 0 or 1.');
    level ^= modulation[i];
    out[i] = level;
  }
  return out;
}

// ---- a recording frame: sync, 155 bytes and 28 balancing bits -----------------------------------
export const DC_BITS = 28, FRAME_DATA_BITS = 1268, FRAME_BITS = 1932;
const SYNC_SEQUENCE = [0, 1, 2, 3, 3, 1, 4, 1, 5, 5, 4, 3, 4, 6, 6, 3, 5, 3, 2, 2, 5, 6, 5, 1, 1, 6, 2, 6, 4, 4, 2];
const SYNC_SIGNATURES = [0b000001, 0b010010, 0b101000, 0b100001, 0b000100, 0b001001, 0b010000];

export interface RecordingFrame { modulation: Uint8Array; levels: Uint8Array; terminated: boolean }
/** The level on which a frame ends. */
export const finalLevel = (frame: RecordingFrame) => frame.levels[frame.levels.length - 1];
/** How far the levels of a frame lean to one side: +1 for every bit at level one, -1 for every bit at zero. */
export function digitalSum(frame: RecordingFrame): number {
  let sum = 0;
  for (let i = 0; i < frame.levels.length; i++) sum += frame.levels[i] === 0 ? -1 : 1;
  return sum;
}
/** The 30 bits that begin frame 0..30 of an address unit. Its first bit says that the frame before ended on a short word. */
export function frameSync(frame: number, terminated = false): Uint8Array {
  if (!Number.isInteger(frame) || frame < 0 || frame > 30) throw new RangeError('A frame index within an address unit is 0..30.');
  const body = 0b001010000000010000000010;
  const value = ((body | (terminated ? 1 << 23 : 0)) << 6) | SYNC_SIGNATURES[SYNC_SEQUENCE[frame]], out = new Uint8Array(30);
  for (let i = 0; i < 30; i++) out[i] = (value >> (29 - i)) & 1;
  return out;
}
/** The data bits of a frame, highest bit first, with one balancing bit after the first 25 and after every further 45. */
export function frameDataBits(eccFrame: Uint8Array, dc: Uint8Array): Uint8Array {
  if (eccFrame.length !== FRAME_ECC_BYTES) throw new RangeError('A recording frame starts with 155 ECC bytes.');
  if (dc.length !== DC_BITS) throw new RangeError('Supply exactly 28 dc-control bits.');
  for (let i = 0; i < DC_BITS; i++) if (dc[i] > 1) throw new RangeError('dc-control bits must be 0 or 1.');
  const out = new Uint8Array(FRAME_DATA_BITS);
  let input = 0, output = 0;
  for (let block = 0; block < DC_BITS; block++) {
    const count = block === 0 ? 25 : 45;
    for (let bit = 0; bit < count; bit++, input++) out[output++] = (eccFrame[input >> 3] >> (7 - input % 8)) & 1;
    out[output++] = dc[block];
  }
  return out;
}
/** One frame of 1932 channel bits with the balancing bits the caller chose. */
export function encodeFrame(eccFrame: Uint8Array, frame: number, dc: Uint8Array, terminated = false, initialLevel = 0): RecordingFrame {
  const sync = frameSync(frame, terminated), encoded = encode17pp(frameDataBits(eccFrame, dc), sync[29]);
  const modulation = new Uint8Array(FRAME_BITS);
  modulation.set(sync); modulation.set(encoded.bits, 30);
  return { modulation, levels: channelLevels(modulation, initialLevel), terminated: encoded.terminated };
}

// ---- choosing the balancing bits ------------------------------------------------------------------
/**
 * How far from balance the track is at the end of the block that follows a balancing bit. After the last bit of a
 * frame the beginning of the next frame is counted in, or the end of the cluster when there is none.
 */
function score(frame: RecordingFrame, control: number, next: Uint8Array | null, nextDc: Uint8Array | null, index: number, initialSum: number): number {
  const endpoint = Math.min((control + 2) * 69, FRAME_BITS);
  let sum = initialSum;
  for (let i = 0; i < endpoint; i++) sum += frame.levels[i] === 0 ? -1 : 1;
  if (control === 27) {
    const following = new Uint8Array(69);
    if (next) {
      const sync = frameSync((index + 1) % 31, frame.terminated), encoded = encode17pp(frameDataBits(next, nextDc ?? new Uint8Array(DC_BITS)), sync[29]);
      following.set(sync); following.set(encoded.bits.subarray(0, 39), 30);
    } else {
      // The last frame is followed by the first sync pattern and the six long runs that end the user data.
      following.set(frameSync(0, frame.terminated));
      for (let i = 31; i < following.length; i += 9) following[i] = 1;
    }
    let level = finalLevel(frame);
    for (let i = 0; i < following.length; i++) { level ^= following[i]; sum += level === 0 ? -1 : 1; }
  }
  return Math.abs(sum);
}
/**
 * Encodes a frame and chooses its 28 balancing bits one after the other: both values of a bit are tried, and the
 * one that leaves the track nearer to balance at the end of the following block stays. Bits not yet decided
 * count as zero. A drive may decide otherwise; this is the diagnostic rule of Disc Image Studio.
 */
export function encodeBalancedFrame(eccFrame: Uint8Array, frame: number, next: Uint8Array | null = null, terminated = false, initialLevel = 0, initialSum = 0): { frame: RecordingFrame; dc: Uint8Array; sum: number } {
  if (next && next.length !== FRAME_ECC_BYTES) throw new RangeError('Next-frame lookahead requires 155 ECC bytes.');
  const dc = new Uint8Array(DC_BITS);
  let selected: RecordingFrame | null = null;
  for (let control = 0; control < DC_BITS; control++) {
    dc[control] = 0;
    const zero = encodeFrame(eccFrame, frame, dc, terminated, initialLevel);
    dc[control] = 1;
    const one = encodeFrame(eccFrame, frame, dc, terminated, initialLevel);
    const chooseOne = score(one, control, next, null, frame, initialSum) < score(zero, control, next, null, frame, initialSum);
    dc[control] = chooseOne ? 1 : 0;
    selected = chooseOne ? one : zero;
  }
  return { frame: selected!, dc, sum: initialSum + digitalSum(selected!) };
}
/**
 * How many of the chosen bits would have left the track nearer to balance if that one bit alone were turned over,
 * now that all bits are known. It shows the limit of deciding bit by bit; zero would not certify a disc.
 */
export function countSuboptimal(eccFrame: Uint8Array, frame: number, dc: Uint8Array, next: Uint8Array | null = null, nextDc: Uint8Array | null = null, terminated = false, initialLevel = 0, initialSum = 0): number {
  if ((next === null) !== (nextDc === null) || (next && nextDc && (next.length !== FRAME_ECC_BYTES || nextDc.length !== DC_BITS)))
    throw new RangeError('Supply the next frame and all its final control bits together.');
  const controls = dc.slice(), actual = encodeFrame(eccFrame, frame, controls, terminated, initialLevel);
  let count = 0;
  for (let control = 0; control < DC_BITS; control++) {
    controls[control] ^= 1;
    const alternate = encodeFrame(eccFrame, frame, controls, terminated, initialLevel);
    controls[control] ^= 1;
    if (score(alternate, control, next, nextDc, frame, initialSum) < score(actual, control, next, nextDc, frame, initialSum)) count++;
  }
  return count;
}

// ---- a whole recording unit -----------------------------------------------------------------------
export const RUN_IN_BITS = 2760, PHYSICAL_CLUSTER_BITS = 496 * FRAME_BITS, RUN_OUT_BITS = 1104;
export const RECORDING_UNIT_BITS = RUN_IN_BITS + PHYSICAL_CLUSTER_BITS + RUN_OUT_BITS, GUARD3_BITS = 540;
const GUARD = Uint8Array.from('01001001010100001000', bit => Number(bit));

export interface RecordingUnit {
  psn: number;
  modulation: Uint8Array; levels: Uint8Array;
  /** The 28 balancing bits of each of the 496 frames. */
  dc: Uint8Array;
  guard3: boolean;
  /** The balance of the track at the end, counted from `initialSum`. */
  sum: number;
  /** See `countSuboptimal`. */
  suboptimal: number;
}
/** What a cluster of user data becomes on the disc, as far as this model goes. See `encodeEccUnit`. */
export function encodeUnit(user: Uint8Array, psn: number, flags?: Uint8Array, control?: Uint8Array, guard3 = true, initialLevel = 0, initialSum = 0): RecordingUnit {
  return encodeEccUnit(encodeEcc(user, psn, flags, control), psn, guard3, initialLevel, initialSum);
}
/**
 * The recording unit of a cluster that has its error correction already: run-in (guard and preamble), 496 frames
 * with balancing bits chosen by `encodeBalancedFrame`, run-out (postamble and guard), and if wanted the third
 * guard that ends a sequence of units.
 */
export function encodeEccUnit(ecc: Uint8Array, psn: number, guard3 = true, initialLevel = 0, initialSum = 0): RecordingUnit {
  if (ecc.length !== ECC_BYTES) throw new RangeError('An ECC cluster contains 496 rows of 155 bytes.');
  if (!Number.isInteger(psn) || psn < 0 || (psn & 31) !== 0 || psn > 0x07ffffe0) throw new RangeError('A cluster PSN must be a multiple of 32 with reserved bits 31..27 clear.');
  if (initialLevel !== 0 && initialLevel !== 1) throw new RangeError('The initial level must be 0 or 1.');
  const modulation = new Uint8Array(RECORDING_UNIT_BITS + (guard3 ? GUARD3_BITS : 0)), levels = new Uint8Array(modulation.length), dc = new Uint8Array(496 * DC_BITS);
  let cursor = 0, level = initialLevel, sum = initialSum;
  const append = (bits: Uint8Array) => {
    for (let i = 0; i < bits.length; i++) { modulation[cursor] = bits[i]; level ^= bits[i]; levels[cursor++] = level; sum += level === 0 ? -1 : 1; }
  };
  const guard = (repeats: number) => { for (let i = 0; i < repeats; i++) append(GUARD); };
  const row = (frame: number) => ecc.subarray(frame * 155, frame * 155 + 155);

  guard(55); // the first guard
  guard(77); // the preamble: first 1540 channel bits
  append(frameSync(6)); // sync pattern FS4
  guard(2);
  append(frameSync(13)); // sync pattern FS6
  guard(1);
  let terminated = false;
  const terminations: boolean[] = [], startingSums: number[] = [];
  for (let frame = 0; frame < 496; frame++) {
    startingSums[frame] = sum; terminations[frame] = terminated;
    const encoded = encodeBalancedFrame(row(frame), frame % 31, frame === 495 ? null : row(frame + 1), terminated, level, sum);
    dc.set(encoded.dc, frame * DC_BITS);
    append(encoded.frame.modulation);
    terminated = encoded.frame.terminated;
  }
  append(frameSync(0, terminated));
  const stop = new Uint8Array(54);
  for (let i = 1; i < stop.length; i += 9) stop[i] = 1;
  append(stop);
  guard(24); // the rest of the postamble
  guard(27); // the second guard
  if (guard3) guard(27);
  if (cursor !== modulation.length) throw new Error('Incorrect recording-unit length.');
  let suboptimal = 0;
  for (let frame = 0; frame < 496; frame++)
    suboptimal += countSuboptimal(row(frame), frame % 31, dc.subarray(frame * DC_BITS, (frame + 1) * DC_BITS), frame === 495 ? null : row(frame + 1),
      frame === 495 ? null : dc.subarray((frame + 1) * DC_BITS, (frame + 2) * DC_BITS), terminations[frame], levels[RUN_IN_BITS + frame * FRAME_BITS - 1], startingSums[frame]);
  return { psn, modulation, levels, dc, guard3, sum, suboptimal };
}

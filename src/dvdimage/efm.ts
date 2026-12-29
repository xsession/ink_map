// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (c) 2026 Disc Image Studio contributors
//
// The EFMPlus modulator of a DVD: bytes in, pits and lands out. This file is a TypeScript port of
// ModulationBoundary.cs, NrziCodewordMetrics.cs, EfmPlusEncoder.cs, EfmPlusWordScorer.cs and EfmPlusPrefixState.cs
// of Disc Image Studio (https://github.com/JiaFeiMiao-K-Cat/DiscImageStudio), ported for InkMap in 2026-12.
//
// How it works: a sync frame is a 32-bit sync code and 91 bytes, each written as a 16-bit word. A one in a word
// means "the track changes between pit and land here" (NRZI). The modulator keeps two candidate streams wherever
// the standard allows a choice of word, and at each choice keeps the one whose running sum of lands minus pits
// (the DSV) is nearer to zero. The picture engine does not need the pits themselves to place its bytes; this is
// here so that what the bytes turn into on the disc can be checked, and so that the state at the end of a block
// is known.

import { mainNext, mainWord, subNext, subWord, syncCode } from './efmtables.ts';

/** Bytes after the sync code of one sync frame. */
export const BYTES_PER_SYNC_FRAME = 91;
/** Channel bits of one sync frame: 32 of sync and 91 words of 16. */
export const BITS_PER_SYNC_FRAME = 1488;

/** What the modulator carries from one sync frame to the next. */
export interface Boundary {
  /** EFMPlus state, 1 to 4. */
  state: number;
  /** Lands minus pits so far. */
  dsv: number;
  /** Whether the track is on a land (true) or in a pit at this point. */
  isLand: boolean;
}
/** Checks the state and gives back a boundary of its own. */
export function boundary(state: number, dsv: number, isLand: boolean): Boundary {
  if (!(state >= 1 && state <= 4)) throw new RangeError('EFMPlus state must be 1..4.');
  return { state, dsv, isLand };
}

// ---- what a 16-bit word does to the track ------------------------------------------------------------------
// For every word and both levels it may begin on: how many of its 16 bits are land, the level it ends on, and
// the zeros at its two ends (the standard allows between 2 and 10 zeros between two ones).
const WORDS = 1 << 16;
const LAND_COUNT = new Uint8Array(WORDS * 2), FINAL_LAND = new Uint8Array(WORDS * 2);
const LEADING = new Uint8Array(WORDS), TRAILING = new Uint8Array(WORDS);
for (let word = 0; word < WORDS; word++) {
  for (let level = 0; level < 2; level++) {
    let isLand = level !== 0, lands = 0;
    for (let bit = 15; bit >= 0; bit--) {
      if ((word >> bit) & 1) isLand = !isLand;
      if (isLand) lands++;
    }
    LAND_COUNT[level * WORDS + word] = lands; FINAL_LAND[level * WORDS + word] = isLand ? 1 : 0;
  }
  let leading = 0; for (let bit = 15; bit >= 0 && ((word >> bit) & 1) === 0; bit--) leading++;
  let trailing = 0; for (let bit = 0; bit < 16 && ((word >> bit) & 1) === 0; bit++) trailing++;
  LEADING[word] = leading; TRAILING[word] = trailing;
}
/** The measures of one word begun on a land or in a pit. */
export interface WordMetric { landCount: number; finalIsLand: boolean; dsvDelta: number; leadingZeros: number; trailingZeros: number }
export function wordMetric(word: number, initialIsLand: boolean): WordMetric {
  const at = (initialIsLand ? WORDS : 0) + word, landCount = LAND_COUNT[at];
  return { landCount, finalIsLand: FINAL_LAND[at] !== 0, dsvDelta: landCount * 2 - 16, leadingZeros: LEADING[word], trailingZeros: TRAILING[word] };
}

/** One for a word that lands on the wrong side of the middle for the wanted number of lands, else zero. */
function binaryError(landCount: number, desired: number): number {
  if (desired < 0 || desired === 8) return 0;
  return desired < 8 ? (landCount < 8 ? 0 : 1) : (landCount > 8 ? 0 : 1);
}

// ---- the encoder: every channel bit ------------------------------------------------------------------------
class BitStream {
  nrz = new Uint8Array(BITS_PER_SYNC_FRAME);
  length = 0; state = 1; dsv = 0; isLand = false; syncPrimary = true;
  initialize(input: Boundary, sync: number, primary: boolean) {
    this.length = 0; this.state = input.state; this.dsv = input.dsv; this.isLand = input.isLand; this.syncPrimary = primary;
    this.appendBits(sync, 32);
    this.state = 1; // Every sync code ends in a one, so the next state is state 1.
  }
  copyFrom(source: BitStream) {
    if (source === this) return;
    this.nrz.set(source.nrz.subarray(0, source.length));
    this.length = source.length; this.state = source.state; this.dsv = source.dsv; this.isLand = source.isLand; this.syncPrimary = source.syncPrimary;
  }
  /** Whether the zeros at the end of the stream and at the start of the word make a run of 2 to 10. */
  canAppend(word: number): boolean {
    let trailing = 0; for (let i = this.length - 1; i >= 0 && this.nrz[i] === 0; i--) trailing++;
    const combined = trailing + LEADING[word];
    return combined >= 2 && combined <= 10;
  }
  append(word: number, nextState: number) {
    if (!this.canAppend(word)) throw new Error('EFMPlus code word would violate the RLL(2,10) boundary.');
    this.appendBits(word, 16); this.state = nextState;
  }
  appendBits(bits: number, count: number) {
    for (let bit = count - 1; bit >= 0; bit--) {
      const transition = (bits >>> bit) & 1;
      this.nrz[this.length++] = transition;
      if (transition) this.isLand = !this.isLand;
      this.dsv += this.isLand ? 1 : -1;
    }
  }
}
const nearer = <T extends { dsv: number }>(a: T, b: T): T => Math.abs(a.dsv) <= Math.abs(b.dsv) ? a : b;

/** Turns transitions into levels, and counts the DSV. `levels` may be left out when only the count is wanted. */
function replayBits(nrz: Uint8Array, input: Boundary, levels: Uint8Array | null): Boundary {
  let level = input.isLand, dsv = input.dsv;
  for (let i = 0; i < nrz.length; i++) {
    if (nrz[i]) level = !level;
    if (levels) levels[i] = level ? 1 : 0;
    dsv += level ? 1 : -1;
  }
  return { state: input.state, dsv, isLand: level };
}

/** Writes sync frames as channel levels: 1 for land, 0 for pit. */
export class EfmPlusEncoder {
  private stream1 = new BitStream();
  private stream2 = new BitStream();
  private alternate = new Uint8Array(BITS_PER_SYNC_FRAME);
  /**
   * One sync frame. `bytes` are its 91 bytes, `syncCategory` is 0 to 7 for SY0 to SY7, and `levels` receives the
   * 1488 channel levels. Gives back where the next frame begins.
   */
  encodeSyncFrame(bytes: Uint8Array, syncCategory: number, input: Boundary, levels: Uint8Array): Boundary {
    if (bytes.length !== BYTES_PER_SYNC_FRAME) throw new RangeError(`A Sync Frame contains ${BYTES_PER_SYNC_FRAME} bytes.`);
    if (levels.length < BITS_PER_SYNC_FRAME) throw new RangeError(`Output needs ${BITS_PER_SYNC_FRAME} level entries.`);
    const s1 = this.stream1, s2 = this.stream2;
    s1.initialize(input, syncCode(input.state, syncCategory, true), true);
    s2.initialize(input, syncCode(input.state, syncCategory, false), false);
    for (const value of bytes) {
      if (value <= 87) {
        // Two words to choose from: both streams go on from the better one, each with one of the words.
        const selected = nearer(s1, s2), state = selected.state;
        s1.copyFrom(selected); s2.copyFrom(selected);
        s1.append(mainWord(value, state), mainNext(value, state));
        s2.append(subWord(value, state), subNext(value, state));
        continue;
      }
      // Above 87 there is a choice only in states 1 and 4, where the word of the other state may be used.
      const first = canBranch(value, s1), second = canBranch(value, s2);
      if (first && second) {
        const selected = nearer(s1, s2);
        s1.copyFrom(selected); s2.copyFrom(selected);
        appendOneAndFour(value, s1, s2);
      } else if (first || second) {
        const eligible = first ? s1 : s2, other = first ? s2 : s1;
        const choose = Math.abs(eligible.dsv) < Math.abs(other.dsv) || (Math.abs(eligible.dsv) === Math.abs(other.dsv) && eligible === s1);
        if (choose) { s1.copyFrom(eligible); s2.copyFrom(eligible); appendOneAndFour(value, s1, s2); }
        else { appendMain(value, s1); appendMain(value, s2); }
      } else { appendMain(value, s1); appendMain(value, s2); }
    }
    const winner = nearer(s1, s2);
    if (winner.dsv > 63 || winner.dsv < -64) {
      // Too far from balance: try the other sync code of the pair in front of the same words.
      const alternatePrimary = !winner.syncPrimary, sync = syncCode(input.state, syncCategory, alternatePrimary);
      this.alternate.set(winner.nrz);
      for (let bit = 31, i = 0; bit >= 0; bit--, i++) this.alternate[i] = (sync >>> bit) & 1;
      const other = replayBits(this.alternate, input, null);
      if (Math.abs(other.dsv) < Math.abs(winner.dsv)) {
        winner.nrz.set(this.alternate); winner.dsv = other.dsv; winner.isLand = other.isLand; winner.syncPrimary = alternatePrimary;
      }
    }
    const output = replayBits(winner.nrz, input, levels);
    return { state: winner.state, dsv: output.dsv, isLand: output.isLand };
  }
}
function canBranch(value: number, stream: { state: number; canAppend(word: number): boolean }): boolean {
  if (stream.state !== 1 && stream.state !== 4) return false;
  return stream.canAppend(mainWord(value, 1)) && stream.canAppend(mainWord(value, 4));
}
function appendOneAndFour(value: number, s1: BitStream, s2: BitStream) {
  const one = mainWord(value, 1), four = mainWord(value, 4);
  if (!s1.canAppend(one) || !s2.canAppend(four)) throw new Error('Invalid State 1/4 EFMPlus branch.');
  s1.append(one, mainNext(value, 1)); s2.append(four, mainNext(value, 4));
}
function appendMain(value: number, stream: BitStream) { stream.append(mainWord(value, stream.state), mainNext(value, stream.state)); }

// ---- the scorer: the same choices, word by word, without the bits --------------------------------------------
/** How far a sync frame is from the wanted land counts, and where the next frame begins. */
export interface WordScore { binaryErrors: number; grayError: number; boundary: Boundary }

class WordStream {
  words = new Uint16Array(BYTES_PER_SYNC_FRAME);
  length = 0; state = 1; dsv = 0; isLand = false; syncPrimary = true; binaryErrors = 0; grayError = 0; trailingZeros = 0;
  initialize(input: Boundary, sync: number, primary: boolean, firstDesired: number, secondDesired: number) {
    this.length = 0; this.state = input.state; this.dsv = input.dsv; this.isLand = input.isLand; this.syncPrimary = primary;
    this.binaryErrors = 0; this.grayError = 0; this.trailingZeros = 0;
    this.appendRaw(sync >>> 16, firstDesired); this.appendRaw(sync & 0xffff, secondDesired);
    this.state = 1;
  }
  copyFrom(source: WordStream) {
    this.words.set(source.words.subarray(0, source.length));
    this.length = source.length; this.state = source.state; this.dsv = source.dsv; this.isLand = source.isLand; this.syncPrimary = source.syncPrimary;
    this.binaryErrors = source.binaryErrors; this.grayError = source.grayError; this.trailingZeros = source.trailingZeros;
  }
  canAppend(word: number): boolean { const combined = this.trailingZeros + LEADING[word]; return combined >= 2 && combined <= 10; }
  append(word: number, nextState: number, desired: number) {
    if (!this.canAppend(word)) throw new Error('EFMPlus code word would violate the RLL(2,10) boundary.');
    this.words[this.length++] = word;
    this.appendRaw(word, desired);
    this.state = nextState;
  }
  private appendRaw(word: number, desired: number) {
    const at = (this.isLand ? WORDS : 0) + word, lands = LAND_COUNT[at];
    this.dsv += lands * 2 - 16; this.isLand = FINAL_LAND[at] !== 0;
    this.trailingZeros = TRAILING[word] === 16 ? this.trailingZeros + 16 : TRAILING[word];
    if (desired >= 0) { this.binaryErrors += binaryError(lands, desired); this.grayError += Math.abs(lands - desired); }
  }
}

/** Follows the encoder's choices by whole words. It gives the same end boundary as the encoder, much faster. */
export class EfmPlusWordScorer {
  private stream1 = new WordStream();
  private stream2 = new WordStream();
  /**
   * One sync frame. `desired` holds, for each of the 91 bytes, the wanted number of land bits (0 to 16) or -1 for
   * "any"; the two further numbers are the same for the halves of the sync code.
   */
  scoreSyncFrame(bytes: Uint8Array, syncCategory: number, input: Boundary, desired: Int8Array, firstSyncDesired = -1, secondSyncDesired = -1): WordScore {
    if (bytes.length !== BYTES_PER_SYNC_FRAME || desired.length !== BYTES_PER_SYNC_FRAME) throw new RangeError('A word-scored Sync Frame needs 91 bytes and 91 gray targets.');
    const s1 = this.stream1, s2 = this.stream2;
    s1.initialize(input, syncCode(input.state, syncCategory, true), true, firstSyncDesired, secondSyncDesired);
    s2.initialize(input, syncCode(input.state, syncCategory, false), false, firstSyncDesired, secondSyncDesired);
    const both = (selected: WordStream) => { if (selected === s1) s2.copyFrom(s1); else s1.copyFrom(s2); };
    const main = (value: number, target: number, s: WordStream) => s.append(mainWord(value, s.state), mainNext(value, s.state), target);
    const oneAndFour = (value: number, target: number) => {
      const one = mainWord(value, 1), four = mainWord(value, 4);
      if (!s1.canAppend(one) || !s2.canAppend(four)) throw new Error('Invalid State 1/4 EFMPlus branch.');
      s1.append(one, mainNext(value, 1), target); s2.append(four, mainNext(value, 4), target);
    };
    for (let i = 0; i < bytes.length; i++) {
      const value = bytes[i], target = desired[i];
      if (value <= 87) {
        const selected = nearer(s1, s2), state = selected.state;
        both(selected);
        s1.append(mainWord(value, state), mainNext(value, state), target);
        s2.append(subWord(value, state), subNext(value, state), target);
        continue;
      }
      const first = canBranch(value, s1), second = canBranch(value, s2);
      if (first && second) { both(nearer(s1, s2)); oneAndFour(value, target); }
      else if (first || second) {
        const eligible = first ? s1 : s2, other = first ? s2 : s1;
        const choose = Math.abs(eligible.dsv) < Math.abs(other.dsv) || (Math.abs(eligible.dsv) === Math.abs(other.dsv) && eligible === s1);
        if (choose) { both(eligible); oneAndFour(value, target); }
        else { main(value, target, s1); main(value, target, s2); }
      } else { main(value, target, s1); main(value, target, s2); }
    }
    const winner = nearer(s1, s2);
    let out: WordScore = { binaryErrors: winner.binaryErrors, grayError: winner.grayError, boundary: { state: winner.state, dsv: winner.dsv, isLand: winner.isLand } };
    if (winner.dsv > 63 || winner.dsv < -64) {
      // The same words behind the other sync code of the pair.
      const sync = syncCode(input.state, syncCategory, !winner.syncPrimary);
      let isLand = input.isLand, dsv = input.dsv, binaryErrors = 0, grayError = 0;
      const apply = (word: number, want: number) => {
        const at = (isLand ? WORDS : 0) + word, lands = LAND_COUNT[at];
        dsv += lands * 2 - 16; isLand = FINAL_LAND[at] !== 0;
        if (want >= 0) { binaryErrors += binaryError(lands, want); grayError += Math.abs(lands - want); }
      };
      apply(sync >>> 16, firstSyncDesired); apply(sync & 0xffff, secondSyncDesired);
      for (let i = 0; i < winner.length; i++) apply(winner.words[i], desired[i]);
      if (Math.abs(dsv) < Math.abs(winner.dsv)) out = { binaryErrors, grayError, boundary: { state: winner.state, dsv, isLand } };
    }
    return out;
  }
}

// ---- the same once more as plain values, for searching from the middle of a frame --------------------------------
/** One candidate stream part-way through a sync frame. It is never changed; every step gives a new one. */
export interface StreamPrefix { state: number; dsv: number; isLand: boolean; binaryErrors: number; grayError: number; trailingZeros: number }

function prefixApply(p: StreamPrefix, word: number): StreamPrefix {
  const m = wordMetric(word, p.isLand);
  return { ...p, dsv: p.dsv + m.dsvDelta, isLand: m.finalIsLand, trailingZeros: m.trailingZeros === 16 ? p.trailingZeros + 16 : m.trailingZeros };
}
/** A stream that has just written its sync code. */
export function prefixInitialize(input: Boundary, sync: number): StreamPrefix {
  let p: StreamPrefix = { state: input.state, dsv: input.dsv, isLand: input.isLand, binaryErrors: 0, grayError: 0, trailingZeros: 0 };
  p = prefixApply(p, sync >>> 16); p = prefixApply(p, sync & 0xffff);
  return { ...p, state: 1 };
}
const prefixCanAppend = (p: StreamPrefix, word: number) => { const combined = p.trailingZeros + LEADING[word]; return combined >= 2 && combined <= 10; };
function prefixAppend(p: StreamPrefix, word: number, nextState: number, desired: number): StreamPrefix {
  if (!prefixCanAppend(p, word)) throw new Error('EFMPlus code word would violate the RLL(2,10) boundary.');
  const lands = wordMetric(word, p.isLand).landCount, next = prefixApply(p, word);
  return { ...next, state: nextState, binaryErrors: p.binaryErrors + binaryError(lands, desired), grayError: p.grayError + (desired < 0 ? 0 : Math.abs(lands - desired)) };
}
/** The pair of candidate streams the modulator keeps. */
export interface PrefixState { stream1: StreamPrefix; stream2: StreamPrefix }
/** Both streams at the start of a sync frame: one behind the primary, one behind the secondary sync code. */
export const prefixState = (input: Boundary, syncCategory: number): PrefixState => ({
  stream1: prefixInitialize(input, syncCode(input.state, syncCategory, true)),
  stream2: prefixInitialize(input, syncCode(input.state, syncCategory, false)),
});
/** The stream the modulator would keep if the frame ended here. */
export const prefixSelected = (s: PrefixState): StreamPrefix => nearer(s.stream1, s.stream2);
/** Both streams after one more byte; `desired` is the wanted land count of its word, or -1. */
export function prefixAdvance(s: PrefixState, value: number, desired: number): PrefixState {
  const { stream1, stream2 } = s;
  const main = (p: StreamPrefix) => prefixAppend(p, mainWord(value, p.state), mainNext(value, p.state), desired);
  const oneAndFour = (p: StreamPrefix): PrefixState => {
    const one = mainWord(value, 1), four = mainWord(value, 4);
    if (!prefixCanAppend(p, one) || !prefixCanAppend(p, four)) throw new Error('Invalid State 1/4 EFMPlus branch.');
    return { stream1: prefixAppend(p, one, mainNext(value, 1), desired), stream2: prefixAppend(p, four, mainNext(value, 4), desired) };
  };
  if (value <= 87) {
    const selected = nearer(stream1, stream2);
    return { stream1: main(selected), stream2: prefixAppend(selected, subWord(value, selected.state), subNext(value, selected.state), desired) };
  }
  const branch = (p: StreamPrefix) => (p.state === 1 || p.state === 4) && prefixCanAppend(p, mainWord(value, 1)) && prefixCanAppend(p, mainWord(value, 4));
  const first = branch(stream1), second = branch(stream2);
  if (first && second) return oneAndFour(nearer(stream1, stream2));
  if (first || second) {
    const eligible = first ? stream1 : stream2, other = first ? stream2 : stream1;
    if (Math.abs(eligible.dsv) < Math.abs(other.dsv) || (Math.abs(eligible.dsv) === Math.abs(other.dsv) && first)) return oneAndFour(eligible);
  }
  return { stream1: main(stream1), stream2: main(stream2) };
}

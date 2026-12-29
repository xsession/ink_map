// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (c) 2026 Disc Image Studio contributors
//
// One sector of a DVD as the drive builds it, and the sums that guard it. This file is a TypeScript port of
// GaloisField256.cs, ReedSolomon.cs, DvdDataFrameBuilder.cs and DvdReplayMedia.cs of Disc Image Studio
// (https://github.com/JiaFeiMiao-K-Cat/DiscImageStudio), ported for InkMap in 2026-12.
//
// How it works: the 2048 bytes a computer sees of a sector are wrapped into a data frame of 2064 bytes: four
// bytes that number the sector, two that guard that number (IED), six reserved, the 2048 bytes, and a four-byte
// checksum (EDC). Then the 2048 bytes are scrambled: XORed with a fixed run of bytes that depends only on the
// sector number. The picture engine turns this round: it knows which scrambled byte it wants on the disc, so it
// writes that byte XOR the same run into the image, and the drive's scrambler brings the wanted byte back.

/** Bytes of a sector as the computer sees it. */
export const PAYLOAD_BYTES = 2048;
/** Bytes of a data frame: header, payload and checksum. */
export const FRAME_BYTES = 2064;
/** A data frame is laid out as 12 rows of 172 bytes. */
export const FRAME_ROWS = 12, DATA_COLUMNS = 172;

/** Which kind of blank the header is written for: they differ in one bit that tells of the reflectivity. */
export type ReplayMedia = 'dvd-r' | 'dvd-rw';

// ---- sums in the field of 256 elements -------------------------------------------------------------------------
const EXP = new Uint8Array(512), LOG = new Uint8Array(256);
{
  let value = 1;
  for (let e = 0; e < 255; e++) { EXP[e] = value; LOG[value] = e; value <<= 1; if (value & 0x100) value ^= 0x11d; }
  for (let e = 255; e < 512; e++) EXP[e] = EXP[e - 255];
}
const multiply = (a: number, b: number) => a === 0 || b === 0 ? 0 : EXP[LOG[a] + LOG[b]];
const alphaPower = (e: number) => EXP[((e % 255) + 255) % 255];

/** The polynomial whose roots are the first `parityBytes` powers of alpha: dividing by it gives the parity. */
function generator(parityBytes: number): Uint8Array {
  let polynomial = new Uint8Array([1]);
  for (let root = 0; root < parityBytes; root++) {
    const next = new Uint8Array(polynomial.length + 1), alpha = alphaPower(root);
    for (let i = 0; i < polynomial.length; i++) { next[i] ^= polynomial[i]; next[i + 1] ^= multiply(polynomial[i], alpha); }
    polynomial = next;
  }
  return polynomial;
}
const PI = generator(10), PO = generator(16), IED = generator(2);

/** The remainder of `data` (times x to the number of parity bytes) divided by the generator, into `parity`. */
function encode(data: Uint8Array, parity: Uint8Array, gen: Uint8Array) {
  if (parity.length !== gen.length - 1) throw new RangeError('Parity and generator sizes do not match.');
  parity.fill(0);
  const last = parity.length - 1;
  for (const value of data) {
    const feedback = value ^ parity[0];
    for (let i = 0; i < last; i++) parity[i] = parity[i + 1] ^ multiply(feedback, gen[i + 1]);
    parity[last] = multiply(feedback, gen[last + 1]);
  }
}
/** The 10 inner parity bytes of a row of 172 bytes. */
export const appendPi = (data: Uint8Array, parity: Uint8Array) => encode(data, parity, PI);
/** The 16 outer parity bytes of a column of 192 bytes. */
export const appendPo = (data: Uint8Array, parity: Uint8Array) => encode(data, parity, PO);
/** The 2 bytes that guard the sector number. */
export const appendIed = (data: Uint8Array, parity: Uint8Array) => encode(data, parity, IED);
/** Whether data followed by its parity divides by the generator without rest: the test of a sound code word. */
export function hasZeroRemainder(codeword: Uint8Array, parityBytes: number): boolean {
  const remainder = new Uint8Array(parityBytes);
  encode(codeword, remainder, parityBytes === 2 ? IED : parityBytes === 10 ? PI : parityBytes === 16 ? PO : generator(parityBytes));
  return remainder.every(v => v === 0);
}

// ---- the scrambler ---------------------------------------------------------------------------------------------
// ECMA-267: sixteen start values of a 15-bit shift register; bits 4 to 7 of the sector number choose one.
const PRESETS = [0x0001, 0x5500, 0x0002, 0x2a00, 0x0004, 0x5400, 0x0008, 0x2800, 0x0010, 0x5000, 0x0020, 0x2001, 0x0040, 0x4002, 0x0080, 0x0005];
const MASKS: readonly Uint8Array[] = PRESETS.map(preset => {
  const mask = new Uint8Array(PAYLOAD_BYTES);
  let scrambler = preset;
  for (let i = 0; i < mask.length; i++) {
    mask[i] = scrambler & 0xff;
    for (let shift = 0; shift < 8; shift++) scrambler = ((scrambler << 1) | (((scrambler >> 14) ^ (scrambler >> 10)) & 1)) & 0x7fff;
  }
  return mask;
});
/** The 2048 bytes a sector's payload is XORed with. Do not write into it. */
export const scramblerMask = (psn: number): Uint8Array => MASKS[(psn >>> 4) & 0xf];
/** Scrambles a payload in place; doing it twice gives the payload back. */
export function transformPayloadScrambling(payload: Uint8Array, psn: number) {
  if (payload.length !== PAYLOAD_BYTES) throw new RangeError(`Payload must contain exactly ${PAYLOAD_BYTES} bytes.`);
  const mask = scramblerMask(psn);
  for (let i = 0; i < PAYLOAD_BYTES; i++) payload[i] ^= mask[i];
}
/** Scrambles the payload inside a whole data frame, in place. */
export function scrambleMainData(frame: Uint8Array, psn: number) {
  if (frame.length !== FRAME_BYTES) throw new RangeError(`Frame must contain exactly ${FRAME_BYTES} bytes.`);
  transformPayloadScrambling(frame.subarray(12, 12 + PAYLOAD_BYTES), psn);
}

// ---- the data frame ----------------------------------------------------------------------------------------------
/** The checksum of a data frame. ECMA-267 16.4: the rest of data(x) times x^32 divided by x^32 + x^31 + x^4 + 1. */
export function computeEdc(data: Uint8Array): number {
  let remainder = 0;
  for (const value of data) {
    for (let bit = 7; bit >= 0; bit--) {
      const feedback = (remainder >>> 31) ^ ((value >> bit) & 1);
      remainder = (remainder << 1) >>> 0;
      if (feedback) remainder = (remainder ^ 0x80000011) >>> 0;
    }
  }
  return remainder;
}
/** Whether the last four bytes of a data frame are the checksum of the rest. */
export function hasValidEdc(frame: Uint8Array): boolean {
  if (frame.length !== FRAME_BYTES) return false;
  const n = frame.length, expected = ((frame[n - 4] << 24) | (frame[n - 3] << 16) | (frame[n - 2] << 8) | frame[n - 1]) >>> 0;
  return expected === computeEdc(frame.subarray(0, n - 4));
}
/** The data frame of one sector, not yet scrambled. `psn` is the physical sector number, 24 bits. */
export function buildDataFrame(payload: Uint8Array, psn: number, media: ReplayMedia = 'dvd-r'): Uint8Array<ArrayBuffer> {
  if (payload.length !== PAYLOAD_BYTES) throw new RangeError(`Payload must contain exactly ${PAYLOAD_BYTES} bytes.`);
  if (!(psn >= 0 && psn <= 0x00ffffff)) throw new RangeError('DVD PSN is a 24-bit value.');
  const frame = new Uint8Array(FRAME_BYTES);
  // Data zone, single layer, ordinary data. ECMA-359 16.1 and ECMA-338 17.1 differ in bit b29, the reflectivity.
  if (media === 'dvd-rw') frame[0] = 0x20; else if (media !== 'dvd-r') throw new RangeError('Unknown medium.');
  frame[1] = (psn >>> 16) & 0xff; frame[2] = (psn >>> 8) & 0xff; frame[3] = psn & 0xff;
  appendIed(frame.subarray(0, 4), frame.subarray(4, 6));
  // Bytes 6 to 11 (RSV on DVD-R, CPR_MAI on DVD-RW) stay zero.
  frame.set(payload, 12);
  const edc = computeEdc(frame.subarray(0, 2060));
  frame[2060] = edc >>> 24; frame[2061] = (edc >>> 16) & 0xff; frame[2062] = (edc >>> 8) & 0xff; frame[2063] = edc & 0xff;
  return frame;
}
/** The data frame of one sector with its payload scrambled, as it goes into the ECC block. */
export function buildScrambledFrame(payload: Uint8Array, psn: number, media: ReplayMedia = 'dvd-r'): Uint8Array<ArrayBuffer> {
  const frame = buildDataFrame(payload, psn, media);
  scrambleMainData(frame, psn);
  return frame;
}

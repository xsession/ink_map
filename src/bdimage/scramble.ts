// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (c) 2026 Disc Image Studio contributors
//
// The scrambler and the error detection code of a Blu-ray data frame (ISO/IEC 30190, 13.2 to 13.4). A TypeScript
// port of Encoding/BluRayScrambler.cs and Encoding/BluRayEdc.cs of Disc Image Studio
// (https://github.com/JiaFeiMiao-K-Cat/DiscImageStudio), ported for InkMap in 2026-12. BluRayEdc.Folding.cs, which
// works out the same sum faster with carry-less multiplication, has no counterpart here.
//
// How it works: a drive does not write the bytes it is given. It adds four bytes of checksum to each sector and
// then turns every byte over with a mask that follows from the address of the cluster. A picture needs chosen
// bytes on the disc, so the image holds those bytes with the mask already applied once: the drive applies it a
// second time and the chosen bytes appear.

/** Bytes of user data in a data frame, and with the four bytes of its checksum. */
export const USER_BYTES = 2048, FRAME_BYTES = 2052;
const SEED_BIT = 0x8000, PERIOD = 0xffff;

/** Eight steps of the shift register; its low byte is the next byte of the mask. */
function advance(state: number): number {
  for (let bit = 0; bit < 8; bit++) {
    const feedback = ((state >> 15) ^ (state >> 14) ^ (state >> 12) ^ (state >> 3)) & 1;
    state = ((state << 1) | feedback) & 0xffff;
  }
  return state;
}
// Byte by byte the register runs through all its 65 535 states in one circle. Every seed is a place on that
// circle, so one table serves all masks; its beginning is repeated at the end for masks that cross the seam.
const CYCLE = (() => {
  const offsets = new Uint16Array(SEED_BIT), bytes = new Uint8Array(PERIOD + FRAME_BYTES - 1);
  let state = 1;
  for (let index = 0; index < PERIOD; index++) {
    if (index !== 0 && state === 1) throw new Error('Unexpected Blu-ray scrambler period.');
    if (state & SEED_BIT) offsets[state & (SEED_BIT - 1)] = index;
    bytes[index] = state & 0xff;
    state = advance(state);
  }
  if (state !== 1) throw new Error('Unexpected Blu-ray scrambler period.');
  bytes.copyWithin(PERIOD, 0, FRAME_BYTES - 1);
  return { offsets, bytes };
})();

/**
 * The 2052 bytes that a drive adds to each data frame of the cluster with this physical sector number. Bits 19 to
 * 5 of the number are the seed, so all 32 sectors of a cluster share one mask. The result is a view: do not write to it.
 */
export function mask(psn: number): Uint8Array {
  const at = CYCLE.offsets[(psn >>> 5) & (SEED_BIT - 1)];
  return CYCLE.bytes.subarray(at, at + FRAME_BYTES);
}
/** Scrambles or unscrambles one data frame, or its beginning, in place: both are the same exclusive or. */
export function transform(data: Uint8Array, psn: number) {
  if (data.length > FRAME_BYTES) throw new RangeError('Transform one data frame at a time.');
  const m = mask(psn);
  for (let i = 0; i < data.length; i++) data[i] ^= m[i];
}

// ---- the checksum of a data frame --------------------------------------------------------
const POLYNOMIAL = 0x80000011;
const TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let value = i << 24;
    for (let bit = 0; bit < 8; bit++) value = (value << 1) ^ (value & 0x80000000 ? POLYNOMIAL : 0);
    table[i] = value >>> 0;
  }
  return table;
})();
/** The remainder of the bytes, highest bit first, divided by the polynomial of the standard; it starts at zero. */
export function edc(data: Uint8Array): number {
  let remainder = 0;
  for (let i = 0; i < data.length; i++) remainder = (remainder << 8) ^ TABLE[(remainder >>> 24) ^ data[i]];
  return remainder >>> 0;
}
/** Writes 2048 bytes of user data and their checksum, highest byte first, as one data frame of 2052 bytes. */
export function writeDataFrame(user: Uint8Array, destination: Uint8Array) {
  if (user.length !== USER_BYTES) throw new RangeError('A BD user-data frame contains exactly 2048 bytes.');
  if (destination.length !== FRAME_BYTES) throw new RangeError('A BD data frame contains exactly 2052 bytes.');
  const sum = edc(user);
  destination.set(user);
  destination[2048] = sum >>> 24; destination[2049] = (sum >>> 16) & 255; destination[2050] = (sum >>> 8) & 255; destination[2051] = sum & 255;
}

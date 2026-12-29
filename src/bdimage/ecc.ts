// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (c) 2026 Disc Image Studio contributors
//
// The error correction of a Blu-ray cluster: Reed-Solomon code words, their interleave, and the addresses woven
// in between (ISO/IEC 30190, 13.2 to 13.14). A TypeScript port of Encoding/BluRayReedSolomon.cs and
// Encoding/BluRayEccEncoder.cs of Disc Image Studio (https://github.com/JiaFeiMiao-K-Cat/DiscImageStudio), ported
// for InkMap in 2026-12. The vector tables of the C# code, and CompleteLdcParity of its colour artwork solver,
// have no counterpart here; the plain sums give the same bytes.
//
// A drive does all of this by itself. It is here because the place of a picture's byte on the disc follows from
// it, and because it lets the tests see what a drive would really write for an image.

import { FRAME_BYTES, USER_BYTES, mask, writeDataFrame } from './scramble.ts';

// ---- Reed-Solomon over GF(256), polynomial 0x11d, roots alpha^0 onward -----------------------
const EXP = (() => {
  const out = new Uint8Array(510);
  let value = 1;
  for (let i = 0; i < 255; i++) { out[i] = value; value <<= 1; if (value & 0x100) value ^= 0x11d; }
  for (let i = 255; i < 510; i++) out[i] = out[i - 255];
  return out;
})();
const LOG = (() => { const out = new Uint8Array(256); for (let i = 0; i < 255; i++) out[EXP[i]] = i; return out; })();
const multiply = (left: number, right: number) => left === 0 || right === 0 ? 0 : EXP[LOG[left] + LOG[right]];
/** The polynomial whose roots are the first `degree` powers of alpha; the highest coefficient comes first. */
export function generator(degree: number): Uint8Array {
  let result = Uint8Array.of(1);
  for (let root = 0; root < degree; root++) {
    const next = new Uint8Array(result.length + 1);
    for (let i = 0; i < result.length; i++) { next[i] ^= result[i]; next[i + 1] ^= multiply(result[i], EXP[root]); }
    result = next;
  }
  return result;
}
const GENERATOR4 = generator(4), GENERATOR32 = generator(32);
/**
 * The parity of a shortened code word: 4 bytes for an address field, 32 for a word of the long distance code or
 * of the burst indicator code. They follow the information on the disc in the order returned.
 */
export function parity(information: Uint8Array, count: 4 | 32): Uint8Array {
  if (count !== 4 && count !== 32) throw new RangeError('BD address and LDC/BIS codes use 4 or 32 parity bytes.');
  if (information.length === 0 || information.length + count > 255) throw new RangeError('The shortened code word must contain 1..255 symbols.');
  const g = count === 4 ? GENERATOR4 : GENERATOR32, work = new Uint8Array(information.length + count);
  work.set(information);
  // Long division by the generator: what is left behind the information is the parity.
  for (let i = 0; i < information.length; i++) {
    const leading = work[i];
    if (leading === 0) continue;
    for (let c = 1; c < g.length; c++) work[i + c] ^= multiply(leading, g[c]);
  }
  return work.subarray(information.length);
}

// ---- a cluster -------------------------------------------------------------------------------------
export const SECTORS = 32, PAYLOAD_BYTES = SECTORS * USER_BYTES;
/** Recording frames of a cluster, the bytes of each, and the bytes of the whole. */
export const FRAMES = 496, FRAME_ECC_BYTES = 155, ECC_BYTES = FRAMES * FRAME_ECC_BYTES;
export const LDC_BYTES = FRAMES * 152, BIS_BYTES = FRAMES * 3, CONTROL_BYTES = SECTORS * 18;

/**
 * Where byte `row` of code word `column` of the long distance code is written among the 496 rows of 152 bytes.
 * Two words share a row turn and turn about, and each row is shifted three places further than the one before.
 */
export function ldcPosition(column: number, row: number): number {
  const frame = row * 2 + column % 2, index = ((column >> 1) + 152 - row * 3 % 152) % 152;
  return frame * 152 + index;
}
function checkPsn(psn: number) {
  if (!Number.isInteger(psn) || psn < 0 || (psn & 31) !== 0 || psn > 0x07ffffe0)
    throw new RangeError('A cluster PSN must be a multiple of 32 with reserved bits 31..27 clear.');
}
/** The 496 rows of 152 bytes of the long distance code, in the order they are recorded. */
export function encodeLdc(user: Uint8Array, psn: number): Uint8Array {
  checkPsn(psn);
  if (user.length !== PAYLOAD_BYTES) throw new RangeError('A BD cluster contains 65536 user-data bytes.');
  // Each sector gets its checksum and is scrambled; all 32 use the same mask.
  const block = new Uint8Array(SECTORS * FRAME_BYTES), m = mask(psn);
  for (let sector = 0; sector < SECTORS; sector++) {
    const frame = block.subarray(sector * FRAME_BYTES, (sector + 1) * FRAME_BYTES);
    writeDataFrame(user.subarray(sector * USER_BYTES, (sector + 1) * USER_BYTES), frame);
    for (let i = 0; i < FRAME_BYTES; i++) frame[i] ^= m[i];
  }
  // The block is cut into 304 columns of 216 bytes; each gets 32 bytes of parity and is spread over the cluster.
  const cluster = new Uint8Array(LDC_BYTES);
  for (let column = 0; column < 304; column++) {
    const data = block.subarray(column * 216, column * 216 + 216), check = parity(data, 32);
    for (let row = 0; row < 216; row++) cluster[ldcPosition(column, row)] = data[row];
    for (let row = 0; row < 32; row++) cluster[ldcPosition(column, 216 + row)] = check[row];
  }
  return cluster;
}
/**
 * The 496 rows of 3 bytes of the burst indicator code: the 16 addresses of the cluster and the user control data.
 * Without `flags` (one byte for each address) and `control` (18 bytes for each sector) these are all zero.
 */
export function encodeBis(psn: number, flags?: Uint8Array, control?: Uint8Array): Uint8Array {
  checkPsn(psn);
  if (flags && flags.length !== 16) throw new RangeError('Supply one flag byte for each of the 16 address units.');
  if (control && control.length !== CONTROL_BYTES) throw new RangeError('Supply 18 control bytes for each of the 32 sectors.');
  // The block is kept column by column, so that every code word lies in one piece.
  const columns = 24, rows = 30, addressRows = 6, access = new Uint8Array(columns * rows), address = new Uint8Array(9);
  for (let unit = 0; unit < 16; unit++) {
    const number = psn + unit * 2;
    address[0] = number >>> 24; address[1] = (number >>> 16) & 255; address[2] = (number >>> 8) & 255; address[3] = number & 255;
    address[4] = flags ? flags[unit] : 0;
    address.set(parity(address.subarray(0, 5), 4), 5);
    for (let x = 0; x < 9; x++) {
      const third = Math.trunc(x / 3), row = 2 * third + (unit >> 3), column = 3 * ((third + 16 - unit) % 8) + (x - third) % 3;
      access[column * rows + row] = address[x];
    }
  }
  if (control) for (let i = 0; i < control.length; i++) access[Math.trunc(i / columns) * rows + addressRows + i % columns] = control[i];

  const cluster = new Uint8Array(BIS_BYTES), word = new Uint8Array(rows + 32);
  for (let column = 0; column < columns; column++) {
    word.set(access.subarray(column * rows, (column + 1) * rows));
    word.set(parity(word.subarray(0, rows), 32), rows);
    for (let row = 0; row < word.length; row++) {
      const unitRow = row >> 1, unit = (unitRow + 8 - Math.trunc(column / 3)) % 8 + 8 * (row % 2), out = (column + unitRow) % 3;
      cluster[(unit * 31 + unitRow) * 3 + out] = word[row];
    }
  }
  return cluster;
}
/**
 * A cluster of user data as 496 rows of 155 bytes: four groups of 38 bytes of the long distance code, with one
 * byte of the burst indicator code after each of the first three. This is what goes on to the 17PP modulation.
 */
export function encodeEcc(user: Uint8Array, psn: number, flags?: Uint8Array, control?: Uint8Array): Uint8Array {
  const ldc = encodeLdc(user, psn), bis = encodeBis(psn, flags, control), ecc = new Uint8Array(ECC_BYTES);
  for (let row = 0; row < FRAMES; row++)
    for (let group = 0; group < 4; group++) {
      ecc.set(ldc.subarray(row * 152 + group * 38, row * 152 + group * 38 + 38), row * 155 + group * 39);
      if (group < 3) ecc[row * 155 + group * 39 + 38] = bis[row * 3 + group];
    }
  return ecc;
}

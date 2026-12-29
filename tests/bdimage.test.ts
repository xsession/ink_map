// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (c) 2026 Disc Image Studio contributors
//
// Tests of the Blu-ray picture path in src/bdimage. Most of them are the checks of Disc Image Studio's own test
// suite (tests/DiscImageStudio.ArchitectureTests: BluRayEncodingTests, BluRayImageMappingTests, BluRayPixelReuseTests,
// BluRayPreviewTests, BluRayModuleTests), carried over for InkMap in 2026-12 with their test vectors. The counts of
// runs in 'a whole cluster gives the counts ...' are those that its docs/BLURAY_BYTE_DENSITY.md reports from the C# program.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  DC_BITS, FRAME_BITS, RUN_IN_BITS, channelLevels, digitalSum, encode17pp, encodeBalancedFrame, encodeEccUnit, encodeFrame, finalLevel,
  frameDataBits, frameSync, type RecordingFrame,
} from '../src/bdimage/channel.ts';
import { ECC_BYTES, encodeBis, encodeEcc, encodeLdc, generator, ldcPosition, parity } from '../src/bdimage/ecc.ts';
import { clusters, iso, summary } from '../src/bdimage/generate.ts';
import { bdImage, bdImageSectors, simulate } from '../src/bdimage/index.ts';
import { CHANNEL_OFFSETS, ImageMapping, PHYSICAL_ORDER, SIX_T, THREE_T, mapLuminances, type Grey } from '../src/bdimage/mapping.ts';
import {
  BD, CLUSTER, LAYER_SECTORS, PRESETS, SECTOR, TrackGeometry, UNIT_BITS, bitDecrement, checkParams, contentLength, ieeeRemainder,
  outputOuterRadius, physicalSector, type BdParams,
} from '../src/bdimage/params.ts';
import { projection, readback } from '../src/bdimage/preview.ts';
import { edc, mask, transform, writeDataFrame } from '../src/bdimage/scramble.ts';

// ---- helpers that share no code with the modules under test ---------------------------------------
const hex = (bytes: Uint8Array) => Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('').toUpperCase();
/** Two rows of bytes are the same. A plain loop: a failed assert.deepEqual on a large array takes minutes to print. */
function sameBytes(actual: Uint8Array, expected: Uint8Array, what = 'bytes') {
  assert.equal(actual.length, expected.length, `${what}: length`);
  for (let i = 0; i < actual.length; i++) if (actual[i] !== expected[i]) assert.fail(`${what}: byte ${i} is ${actual[i]}, not ${expected[i]}`);
}
const bits = (text: string) => Uint8Array.from(text, ch => Number(ch));
/** A small generator of random numbers with a seed, so that every run tests the same bytes. */
function random(seed: number) {
  return () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const randomBytes = (length: number, seed: number) => { const next = random(seed); return Uint8Array.from({ length }, () => Math.floor(next() * 256)); };
/** The checksum by long division, one bit at a time. */
function slowEdc(bytes: Uint8Array): number {
  let result = 0;
  for (const value of bytes)
    for (let bit = 7; bit >= 0; bit--) {
      const feedback = ((result >>> 31) ^ ((value >> bit) & 1)) !== 0;
      result = (result << 1) >>> 0;
      if (feedback) result = (result ^ 0x80000011) >>> 0;
    }
  return result;
}
/** The scrambler as a row of sixteen separate bits, seeded before the first byte is read. */
function slowDescramble(bytes: Uint8Array, psn: number) {
  const seed = 0x8000 | ((psn >>> 5) & 0x7fff), state = Array.from({ length: 16 }, (_, i) => (seed & (1 << i)) !== 0);
  for (let index = 0; index < bytes.length; index++) {
    for (let bit = 0; bit < 8; bit++) if (state[bit]) bytes[index] ^= 1 << bit;
    for (let bit = 0; bit < 8; bit++) {
      const feedback = state[15] !== state[14] !== state[12] !== state[3];
      for (let i = 15; i > 0; i--) state[i] = state[i - 1];
      state[0] = feedback;
    }
  }
}
/** Multiplication in GF(256) by shifting, without tables. */
function slowMultiply(left: number, right: number): number {
  let product = 0, factor = left;
  for (let bit = 0; bit < 8; bit++) {
    if ((right >> bit) & 1) product ^= factor;
    factor <<= 1;
    if (factor & 256) factor ^= 0x11d;
  }
  return product & 255;
}
/** A code word is valid when it is zero at every root of the generator: alpha^0, alpha^1 ... */
function syndromesAreZero(word: Uint8Array, parityCount: number): boolean {
  let root = 1;
  for (let i = 0; i < parityCount; i++) {
    let syndrome = 0;
    for (const coefficient of word) syndrome = slowMultiply(syndrome, root) ^ coefficient;
    if (syndrome !== 0) return false;
    root = slowMultiply(root, 2);
  }
  return true;
}
/** The distances between the ONEs must be 2..8, and the shortest may come at most six times in a row. */
function checkRll(channel: Uint8Array) {
  let last = -1, repeatedMinimum = 0;
  for (let i = 0; i < channel.length; i++) {
    if (channel[i] === 0) continue;
    if (last >= 0) {
      const gap = i - last;
      assert.ok(gap >= 2 && gap <= 8, `17PP run of ${gap}`);
      repeatedMinimum = gap === 2 ? repeatedMinimum + 1 : 0;
      assert.ok(repeatedMinimum <= 6, '17PP prohibits more than six consecutive 2T runs');
    }
    last = i;
  }
}
const checkerboard = (size: number): Grey => { const data = new Uint8Array(size * size); for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) data[y * size + x] = (x + y) & 1 ? 255 : 0; return { data, size }; };
const join = (parts: Iterable<Uint8Array>) => { const all = [...parts], out = new Uint8Array(all.length * CLUSTER); all.forEach((c, i) => out.set(c, i * CLUSTER)); return out; };
/** A short disc: the same ring wound far less tightly, so that a whole image is megabytes and not 25 GB. */
const small = (totalSectors: number): BdParams => ({ ...BD, totalSectors });

// ---- scrambler and checksum ------------------------------------------------------------------------
test('the checksum of a data frame matches the reference values', () => {
  const ramp = Uint8Array.from({ length: 2048 }, (_, i) => i & 255);
  assert.equal(edc(ramp), 0xb0b77f5f);
  assert.equal(edc(new Uint8Array(2048)), 0);
  assert.equal(edc(new Uint8Array(2048).fill(255)), 0x0ac0f2b6);
  const single = new Uint8Array(2048); single[0] = 1;
  assert.equal(edc(single), 0x461f4110);
  for (const length of [0, 7, 8, 63, 64, 127, 128, 129, 143, 144, 191, 192, 193, 2047]) assert.equal(edc(ramp.subarray(1, 1 + length)), slowEdc(ramp.subarray(1, 1 + length)), `length ${length}`);
  const frame = new Uint8Array(2052);
  writeDataFrame(ramp, frame);
  sameBytes(frame.subarray(0, 2048), ramp);
  assert.equal(hex(frame.subarray(2048)), 'B0B77F5F', 'highest byte first');
  assert.equal(slowEdc(frame), 0, 'data with its checksum leaves no remainder');
  assert.throws(() => writeDataFrame(new Uint8Array(2047), frame), RangeError);
});
test('the scrambler gives the reference masks, the same for all sectors of a cluster', () => {
  assert.equal(hex(mask(0x100000).subarray(0, 16)), '00888D0D2DA45E2CDEFC51F9E3FA92F4');
  assert.equal(hex(mask(0x100020).subarray(0, 16)), '0199971776ECE2756304F20A240FB71C');
  for (let offset = 0; offset < 32; offset++) assert.equal(hex(mask(0x100000 + offset).subarray(0, 16)), '00888D0D2DA45E2CDEFC51F9E3FA92F4');
  assert.equal(mask(0x100000).length, 2052);
  // Every one of the 32768 seeds begins as the bit-by-bit register does.
  const expected = new Uint8Array(32);
  for (let seed = 0; seed < 0x8000; seed++) {
    const psn = (0x100000 | (seed << 5) | 31) >>> 0;
    expected.fill(0); slowDescramble(expected, psn);
    sameBytes(mask(psn).subarray(0, 32), expected, `seed ${seed}`);
  }
  // And whole masks, also those that cross the seam of the table.
  const full = new Uint8Array(2052);
  for (let seed = 0; seed < 0x8000; seed += 491) {
    const psn = (0x100000 | (seed << 5)) >>> 0;
    full.fill(0); slowDescramble(full, psn);
    sameBytes(mask(psn), full, `seed ${seed}`);
  }
  const frame = randomBytes(2052, 1), before = frame.slice();
  transform(frame, 0x100020); assert.notDeepEqual(frame, before);
  transform(frame, 0x100020); sameBytes(frame, before, 'twice is no change');
  assert.throws(() => transform(new Uint8Array(2053), 0), RangeError);
});

// ---- Reed-Solomon and the cluster ------------------------------------------------------------------
test('the Reed-Solomon encoders produce code words whose syndromes are zero', () => {
  // The generators have exactly the roots alpha^0 ... alpha^(n-1).
  for (const degree of [4, 32]) {
    const g = generator(degree);
    assert.equal(g.length, degree + 1); assert.equal(g[0], 1);
    assert.ok(syndromesAreZero(g, degree), `generator of degree ${degree}`);
  }
  assert.equal(hex(generator(4)), '010F367840', '(x+1)(x+2)(x+4)(x+8) over GF(256)');
  const next = random(7);
  for (const [information, count] of [[5, 4], [30, 32], [216, 32], [1, 32], [223, 32], [251, 4]] as const)
    for (let round = 0; round < 20; round++) {
      const word = new Uint8Array(information + count);
      for (let i = 0; i < information; i++) word[i] = Math.floor(next() * 256);
      word.set(parity(word.subarray(0, information), count), information);
      assert.ok(syndromesAreZero(word, count), `RS(${information + count},${information})`);
      // One wrong byte anywhere is noticed.
      word[Math.floor(next() * word.length)] ^= 1 + Math.floor(next() * 255);
      assert.ok(!syndromesAreZero(word, count));
    }
  assert.throws(() => parity(new Uint8Array(0), 32), RangeError);
  assert.throws(() => parity(new Uint8Array(224), 32), RangeError);
});
test('encoding a cluster and undoing the interleave returns the data, with valid code words throughout', () => {
  const psn = 0x100040, payload = randomBytes(65536, 9713);
  const controls = Uint8Array.from({ length: 576 }, (_, i) => (i * 19) & 255), flags = Uint8Array.from({ length: 16 }, (_, i) => i << 4);
  const ldc = encodeLdc(payload, psn), bis = encodeBis(psn, flags, controls), ecc = encodeEcc(payload, psn, flags, controls);
  sameBytes(encodeBis(psn, flags), encodeBis(psn, flags, new Uint8Array(576)), 'no control data is zero control data');
  assert.deepEqual([ldc.length, bis.length, ecc.length], [75392, 1488, 76880]);
  assert.equal(ECC_BYTES, 76880);
  sameBytes(ecc, encodeEcc(payload, psn, flags, controls));

  // The long distance code: undo the two interleaves from where the bytes lie on the disc.
  const words = Array.from({ length: 304 }, () => new Uint8Array(248));
  for (let row = 0; row < 496; row++)
    for (let column = 0; column < 152; column++) words[2 * ((column + 3 * (row >> 1)) % 152) + row % 2][row >> 1] = ldc[row * 152 + column];
  for (const word of words) assert.ok(syndromesAreZero(word, 32), 'LDC code word');
  const frames = new Uint8Array(304 * 216);
  words.forEach((word, i) => frames.set(word.subarray(0, 216), i * 216));
  for (let sector = 0; sector < 32; sector++) {
    const frame = frames.subarray(sector * 2052, sector * 2052 + 2052);
    slowDescramble(frame, psn);
    sameBytes(frame.subarray(0, 2048), payload.subarray(sector * 2048, sector * 2048 + 2048), `sector ${sector} comes back`);
    assert.equal(slowEdc(frame), 0, 'with a valid checksum');
  }
  // The position table says the same as this inverse.
  assert.equal(ldcPosition(0, 0), 0); assert.equal(new Set(Array.from({ length: 304 * 248 }, (_, i) => ldcPosition(Math.trunc(i / 248), i % 248))).size, 75392);

  // The burst indicator code: each address stands whole in the first three rows of its unit.
  for (let unit = 0; unit < 16; unit++) {
    const address = bis.subarray(unit * 31 * 3, unit * 31 * 3 + 9);
    assert.equal(new DataView(address.buffer, address.byteOffset).getUint32(0), psn + 2 * unit, 'address unit number');
    assert.equal(address[4], flags[unit]);
    assert.ok(syndromesAreZero(address, 4), 'address code word');
  }
  const bisWords = Array.from({ length: 24 }, () => new Uint8Array(62));
  for (let unit = 0; unit < 16; unit++)
    for (let row = 0; row < 31; row++)
      for (let column = 0; column < 3; column++) bisWords[3 * ((row + 8 - unit % 8) % 8) + (column + 3 - row % 3) % 3][2 * row + (unit >> 3)] = bis[(unit * 31 + row) * 3 + column];
  for (const word of bisWords) assert.ok(syndromesAreZero(word, 32), 'BIS code word');
  const recovered = new Uint8Array(576);
  bisWords.forEach((word, i) => recovered.set(word.subarray(6, 30), i * 24));
  sameBytes(recovered, controls, 'the user control data comes back in order');

  // Four groups of 38 bytes with one BIS byte after each of the first three.
  for (let row = 0; row < 496; row++)
    for (let column = 0; column < 155; column++) {
      const isBis = column === 38 || column === 77 || column === 116, group = Math.trunc(column / 39);
      assert.equal(ecc[row * 155 + column], isBis ? bis[row * 3 + group] : ldc[row * 152 + column - group]);
    }
  assert.throws(() => encodeEcc(new Uint8Array(65535), 0x100000), RangeError);
  assert.throws(() => encodeEcc(new Uint8Array(65536), 0x100001), RangeError);
  assert.throws(() => encodeBis(0x100000, new Uint8Array(15)), RangeError);
  assert.throws(() => encodeBis(0x100000, undefined, new Uint8Array(575)), RangeError);
});

// ---- modulation ------------------------------------------------------------------------------------
test('17PP follows the table of the standard and keeps its run lengths and parity', () => {
  const vectors: [string, string][] = [
    ['00000000', '010100100100'], ['00001000', '000100100100'], ['000000', '010100000'], ['000001', '010100100'],
    ['000010', '000100000'], ['000011', '000100100'], ['0001', '000100'], ['0010', '010000'], ['0011', '010100'],
    ['01', '010'], ['10', '001'], ['11', '101'], ['0000', '010100'], ['00', '000'],
    ['11011101', '001000000010'], ['11011110', '101010101001'], ['01011001', '010010001010'],
  ];
  for (const [data, channel] of vectors) sameBytes(encode17pp(bits(data)).bits, bits(channel), `17PP table ${data}`);
  sameBytes(encode17pp(bits('11'), 1).bits, bits('000'), '11 looks at the modulation bit before it');
  assert.ok(encode17pp(bits('00')).terminated); assert.ok(encode17pp(bits('0000')).terminated); assert.ok(!encode17pp(bits('000000')).terminated);
  // Every input of 2 to 14 bits, after either modulation bit.
  for (let length = 2; length <= 14; length += 2)
    for (let value = 0; value < 1 << length; value++) {
      const data = Uint8Array.from({ length }, (_, i) => (value >> (length - 1 - i)) & 1), ones = data.reduce((a, b) => a + b, 0);
      for (const context of [0, 1]) {
        const channel = encode17pp(data, context).bits;
        assert.equal(channel.length, length / 2 * 3);
        assert.equal(channel.reduce((a, b) => a + b, 0) % 2, ones % 2, '17PP preserves parity');
        checkRll(channel);
      }
    }
  const next = random(3190);
  for (let sample = 0; sample < 64; sample++) checkRll(encode17pp(Uint8Array.from({ length: 1268 }, () => (next() < 0.5 ? 0 : 1))).bits);
  sameBytes(channelLevels(bits('010010001010')), bits('011100001100'), 'the NRZI example of Figure 45');
  assert.throws(() => encode17pp(Uint8Array.of(0)), RangeError);
  assert.throws(() => encode17pp(Uint8Array.of(0, 2)), RangeError);
});
test('a recording frame has its sync, its balancing bits in place and legal runs across frames', () => {
  const ecc = Uint8Array.from({ length: 155 }, (_, i) => i), dc = Uint8Array.from({ length: 28 }, (_, i) => i % 2);
  const data = frameDataBits(ecc, dc);
  assert.equal(data.length, 1268);
  let source = 0, cursor = 0;
  for (let block = 0; block < 28; block++) {
    for (let bit = 0; bit < (block === 0 ? 25 : 45); bit++, source++) assert.equal(data[cursor++], (ecc[source >> 3] >> (7 - source % 8)) & 1);
    assert.equal(data[cursor++], dc[block], 'dc-control insertion');
  }
  const body = '001010000000010000000010';
  sameBytes(frameSync(0), bits(body + '000001'), 'FS0');
  sameBytes(frameSync(30), bits(body + '101000'), 'the last frame of an address unit uses FS2');
  for (let frame = 0; frame < 31; frame++) {
    const regular = frameSync(frame), terminated = frameSync(frame, true);
    assert.ok(regular[0] === 0 && terminated[0] === 1); sameBytes(regular.subarray(1), terminated.subarray(1));
    const result = encodeFrame(ecc, frame, dc, false, 1);
    assert.equal(result.levels.length, 1932); assert.equal(result.modulation.length, 1932);
    sameBytes(result.modulation.subarray(0, 30), regular);
    let previous = 1;
    for (let i = 0; i < 1932; i++) { assert.equal(previous ^ result.levels[i], result.modulation[i]); previous = result.levels[i]; }
    checkRll(result.modulation.subarray(30));
  }
  for (const fill of [0, 255, 0x55, 0xaa]) {
    const row = new Uint8Array(155).fill(fill), controls = new Uint8Array(28).fill(fill & 1);
    let termination = false, last = -1;
    for (let frame = 0; frame < 31; frame++) {
      const result = encodeFrame(row, frame, controls, termination);
      for (let bit = 0; bit < 1932; bit++) {
        if (result.modulation[bit] === 0) continue;
        const position = frame * 1932 + bit;
        if (last >= 0) assert.ok(position - last >= 2 && position - last <= 9, 'runs across sync stay within 2T..9T');
        last = position;
      }
      termination = result.terminated;
    }
  }
  assert.throws(() => frameSync(31), RangeError);
});

/** The state of the track after the run-in, which is the same for every cluster. */
function afterRunIn(): { level: number; sum: number; modulation: Uint8Array } {
  const guard = bits('01001001010100001000'), parts: number[] = [], repeat = (n: number) => { for (let i = 0; i < n; i++) parts.push(...guard); };
  repeat(55); repeat(77); parts.push(...frameSync(6)); repeat(2); parts.push(...frameSync(13)); repeat(1);
  let level = 0, sum = 0;
  for (const bit of parts) { level ^= bit; sum += level === 0 ? -1 : 1; }
  return { level, sum, modulation: Uint8Array.from(parts) };
}
/** The 496 frames of a cluster in which every user byte reads `q` on the disc, and how many runs of each length they hold. */
function runCounts(q: number, psn: number): { counts: number[]; transitions: number; bitCount: number } {
  const m = mask(psn), payload = Uint8Array.from({ length: 65536 }, (_, i) => q ^ m[i % 2048]), ecc = encodeEcc(payload, psn);
  let { level, sum } = afterRunIn(), terminated = false, last = -1, bitCount = 0, transitions = 0;
  const counts = new Array<number>(32).fill(0);
  for (let frame = 0; frame < 496; frame++) {
    const result: RecordingFrame = encodeBalancedFrame(ecc.subarray(frame * 155, frame * 155 + 155), frame % 31, frame === 495 ? null : ecc.subarray((frame + 1) * 155, (frame + 2) * 155), terminated, level, sum).frame;
    for (const bit of result.modulation) {
      if (bit === 1) { transitions++; if (last >= 0) counts[bitCount - last]++; last = bitCount; }
      bitCount++;
    }
    level = finalLevel(result); sum += digitalSum(result); terminated = result.terminated;
  }
  return { counts, transitions, bitCount };
}
test('a whole cluster gives the counts of runs that Disc Image Studio reports for its two bytes', () => {
  // docs/BLURAY_BYTE_DENSITY.md: at PSN 0x100000, AA gives 265,136 runs of 3T and 44 gives 116,575 runs of 6T, and
  // a cluster of zeros has 32.8615 % transitions. These numbers come out of the C# program, and they depend on every
  // step: checksum, scrambler, parity, interleave, addresses, sync, 17PP and the choice of the balancing bits.
  const dark = runCounts(THREE_T, 0x100000), light = runCounts(SIX_T, 0x100000);
  assert.equal(dark.bitCount, 958272);
  assert.equal(dark.counts[3], 265136, 'runs of 3T for AA');
  assert.equal(light.counts[6], 116575, 'runs of 6T for 44');
  for (const result of [dark, light]) assert.ok(result.counts[0] === 0 && result.counts[1] === 0 && result.counts.slice(10).every(c => c === 0), 'only runs of 2T..9T');
  assert.ok(dark.counts[3] > 10 * light.counts[3] && light.counts[6] > 10 * dark.counts[6], 'the two bytes differ where it matters');
  const zero = runCounts(0, 0x100000);
  assert.equal((zero.transitions / zero.bitCount * 100).toFixed(4), '32.8615', 'density of a cluster of zeros');
});
test('a whole recording unit: guards, preamble, 496 balanced frames, postamble', () => {
  const ecc = encodeEcc(randomBytes(65536, 80217), 0x100000), unit = encodeEccUnit(ecc, 0x100000);
  assert.equal(unit.modulation.length, 962676); assert.equal(unit.levels.length, 962676);
  assert.equal(unit.dc.length, 496 * 28); assert.ok(unit.dc.includes(1));
  const guard = bits('01001001010100001000');
  for (let i = 0; i < 1100; i++) assert.equal(unit.modulation[i], guard[i % 20]);
  sameBytes(unit.modulation.subarray(2640, 2670), frameSync(6), 'FS4 in the preamble');
  sameBytes(unit.modulation.subarray(2710, 2740), frameSync(13), 'FS6 in the preamble');
  sameBytes(unit.modulation.subarray(0, RUN_IN_BITS), afterRunIn().modulation);
  assert.equal(unit.levels[RUN_IN_BITS - 1], afterRunIn().level);

  // Play every chosen balancing bit through the plain frame encoder again; this checks the frame borders too.
  let balancedSum = afterRunIn().sum, zeroSum = balancedSum, balancedMax = 0, zeroMax = 0, zeroLevel = unit.levels[2759], previousTermination = false, zeroTermination = false;
  for (let frame = 0; frame < 496; frame++) {
    const start = 2760 + frame * 1932, row = ecc.subarray(frame * 155, frame * 155 + 155);
    const replay = encodeFrame(row, frame % 31, unit.dc.subarray(frame * 28, frame * 28 + 28), previousTermination, unit.levels[start - 1]);
    sameBytes(replay.modulation, unit.modulation.subarray(start, start + 1932), `frame ${frame}`);
    previousTermination = replay.terminated;
    const zero: RecordingFrame = encodeFrame(row, frame % 31, new Uint8Array(DC_BITS), zeroTermination, zeroLevel);
    zeroTermination = zero.terminated; zeroLevel = finalLevel(zero);
    for (let bit = 0; bit < FRAME_BITS; bit++) {
      balancedSum += replay.levels[bit] === 0 ? -1 : 1; zeroSum += zero.levels[bit] === 0 ? -1 : 1;
      if ((bit + 1) % 69 === 0) { balancedMax = Math.max(balancedMax, Math.abs(balancedSum)); zeroMax = Math.max(zeroMax, Math.abs(zeroSum)); }
    }
  }
  assert.ok(balancedMax < 150 && balancedMax < zeroMax, `the chosen bits keep the track balanced (${balancedMax} against ${zeroMax})`);
  const runOut = 2760 + 496 * 1932;
  sameBytes(unit.modulation.subarray(runOut, runOut + 30), frameSync(0, previousTermination));
  for (let i = 0; i < 54; i++) assert.equal(unit.modulation[runOut + 30 + i], i % 9 === 1 ? 1 : 0, 'six runs of 9T');
  for (let i = runOut + 84; i < unit.modulation.length; i++) assert.equal(unit.modulation[i], guard[(i - runOut - 84) % 20]);
  let lastLevel = 0, sum = 0, lastTransition = -1;
  for (let i = 0; i < unit.modulation.length; i++) {
    assert.equal(lastLevel ^ unit.levels[i], unit.modulation[i]);
    lastLevel = unit.levels[i]; sum += lastLevel === 0 ? -1 : 1;
    if (unit.modulation[i] === 1) { if (lastTransition >= 0) assert.ok(i - lastTransition >= 2 && i - lastTransition <= 9); lastTransition = i; }
  }
  assert.equal(sum, unit.sum);
  assert.ok(unit.suboptimal > 0, 'deciding bit by bit is not the best possible, and the unit says so');
  assert.throws(() => encodeEccUnit(new Uint8Array(76879), 0x100000), RangeError);
});

// ---- geometry --------------------------------------------------------------------------------------
test('the track is a clockwise spiral of the right length between the two radii', () => {
  const geometry = new TrackGeometry(BD);
  assert.equal(UNIT_BITS, 962136);
  assert.equal(contentLength(BD), 25_025_314_816);
  assert.equal(physicalSector(BD, 0), 0x100000); assert.equal(physicalSector(BD, BD.totalSectors - 1), 0xca73ff);
  assert.ok(geometry.pitchMicrometers > 0.30 && geometry.pitchMicrometers < 0.34, `pitch ${geometry.pitchMicrometers} µm`);
  assert.ok(Math.abs(geometry.trackLength - 381856 * 962136 * 74.5e-6) < 1e-3);
  assert.deepEqual(geometry.atSector(0), [24, 0]);
  assert.equal(geometry.atSector(BD.totalSectors)[0], 58);
  assert.ok(geometry.atSector(0.1)[1] < 0, 'forward is clockwise when y points up');
  // Equal steps of sectors are equal lengths of track, here checked with a sum that shares nothing with the module.
  const b = geometry.growth, length = (r: number) => (r * Math.sqrt(r * r + b * b) + b * b * Math.asinh(r / b)) / (2 * b);
  for (let i = 0; i <= 100; i++) {
    const [radius, angle] = geometry.atSector(BD.totalSectors * i / 100);
    assert.ok(Math.abs(length(radius) - length(24) - geometry.trackLength * i / 100) < 1e-4, `arc length at ${i} %`);
    assert.ok(Math.abs(angle + (radius - 24) / b) < 1e-6);
  }
  // The ring area divided by the track length is the pitch, to a very good approximation.
  assert.ok(Math.abs(Math.PI * (58 * 58 - 24 * 24) / geometry.trackLength * 1000 - geometry.pitchMicrometers) < 1e-6);
  // A shorter disc winds the same ring less tightly, and a part of a disc ends before the outer radius.
  assert.ok(new TrackGeometry(small(1024)).pitchMicrometers > 3000);
  const half = outputOuterRadius({ ...BD, usableSectors: BD.totalSectors / 2 });
  assert.ok(Math.abs(half - Math.sqrt((24 * 24 + 58 * 58) / 2)) < 1e-3, `half the sectors reach ${half} mm`);
  assert.equal(outputOuterRadius(BD), 58);
  for (const bad of [{ totalSectors: 0 }, { totalSectors: 33 }, { totalSectors: LAYER_SECTORS + 32 }, { usableSectors: 16 }, { usableSectors: LAYER_SECTORS + 32 }, { inner: 0 }, { outer: 20 }, { outer: 61 }, { startAngle: NaN }])
    assert.throws(() => checkParams({ ...BD, ...bad }), RangeError);
  for (const preset of Object.values(PRESETS)) checkParams(preset);
  assert.throws(() => geometry.atSector(-1), RangeError); assert.throws(() => geometry.atSector(BD.totalSectors + 1), RangeError);
  // The two helpers that .NET has and JavaScript lacks.
  assert.equal(ieeeRemainder(3, 2), -1); assert.equal(ieeeRemainder(5, 2), 1); assert.equal(ieeeRemainder(-3, 2), 1); assert.equal(ieeeRemainder(10, 3), 1); assert.equal(ieeeRemainder(11, 3), -1);
  assert.ok(Math.abs(ieeeRemainder(7, 2 * Math.PI) - (7 - 2 * Math.PI)) < 1e-15); assert.ok(Math.abs(ieeeRemainder(-3.5, 2 * Math.PI) - (2 * Math.PI - 3.5)) < 1e-15);
  assert.equal(bitDecrement(1), 1 - 2 ** -53); assert.ok(bitDecrement(12219392) < 12219392 && bitDecrement(12219392) > 12219391.999999);
});

// ---- from a picture to bytes -----------------------------------------------------------------------
test('every user byte lies where the real interleave of a cluster puts it', () => {
  const mapping = new ImageMapping(BD, { data: Uint8Array.of(128), size: 1 });
  const zero = new Uint8Array(65536), baseline = encodeEcc(zero, physicalSector(BD, 0));
  for (const [sector, offset] of [[0, 0], [0, 215], [0, 216], [1, 0], [5, 1379], [16, 2047], [31, 0], [31, 2047]]) {
    const marker = zero.slice(); marker[sector * 2048 + offset] = 0x80;
    const encoded = encodeEcc(marker, physicalSector(BD, 0)), position = mapping.position(sector, offset), index = position.frame * 155 + position.eccColumn;
    assert.equal(encoded[index] ^ baseline[index], 0x80, `byte ${sector}:${offset}`);
    assert.ok(![38, 77, 116].includes(position.eccColumn) && position.frame < 432, 'never an address byte or a parity row');
    // Find the middle bit of that byte through the real assembly of a frame, with its balancing bits.
    const frameMarker = new Uint8Array(155); frameMarker[position.eccColumn] = 0x08;
    const assembled = frameDataBits(frameMarker, new Uint8Array(28)), middle = assembled.indexOf(1);
    assert.equal(assembled.reduce((a, b) => a + b, 0), 1);
    assert.equal(position.channel, 2760 + position.frame * 1932 + 30 + middle * 1.5, 'the middle counts the balancing bits before it');
    assert.equal(CHANNEL_OFFSETS[sector * 2048 + offset], position.channel);
  }
  const first = mapping.position(0, 0), next = mapping.position(32, 0);
  assert.equal(next.channel - first.channel, UNIT_BITS, 'a cluster further is a whole recording unit further');
  assert.ok(first.radius >= 24 && next.radius > first.radius);
  assert.equal(first.psn, 0x100000);
  // No two bytes share a place, so the order along the track is certain.
  for (let i = 1; i < CLUSTER; i++) assert.ok(CHANNEL_OFFSETS[PHYSICAL_ORDER[i]] > CHANNEL_OFFSETS[PHYSICAL_ORDER[i - 1]]);
  assert.throws(() => mapping.position(0, -1), RangeError); assert.throws(() => mapping.position(0, 2048), RangeError); assert.throws(() => mapping.position(LAYER_SECTORS, 0), RangeError);
  assert.throws(() => mapping.fillSector(0, new Uint8Array(1)), RangeError);
  assert.throws(() => new ImageMapping(BD, { data: new Uint8Array(3), size: 2 }), RangeError);
});
test('the picture is sampled the right way up, and below 128 is dark', () => {
  // Left to right, top to bottom: 1 2 / 3 4. On the disc x goes right and y goes up.
  const quarters = new ImageMapping(BD, { data: Uint8Array.of(1, 2, 3, 4), size: 2 });
  assert.deepEqual([quarters.sample(-30, 30), quarters.sample(30, 30), quarters.sample(-30, -30), quarters.sample(30, -30)], [1, 2, 3, 4]);
  assert.equal(quarters.sample(60, 0), 255, 'outside the picture is white');
  assert.ok(Math.abs(quarters.scale - 2 / 116) < 1e-15, 'the edge of the picture is the outer radius');
  for (let luminance = 0; luminance <= 255; luminance++) {
    const normal = Uint8Array.of(luminance), inverted = Uint8Array.of(luminance);
    mapLuminances(normal); mapLuminances(inverted, true);
    assert.equal(normal[0], luminance < 128 ? 0xaa : 0x44); assert.equal(inverted[0], luminance < 128 ? 0x44 : 0xaa);
  }
  // The track of this disc begins at the top (90 degrees): its first byte takes the upper half of the picture.
  const top = { ...BD, startAngle: 90 }, sector = new Uint8Array(2048);
  new ImageMapping(top, { data: Uint8Array.of(0, 0, 255, 255), size: 2 }).fillSector(0, sector); assert.equal(sector[0], THREE_T);
  new ImageMapping(top, { data: Uint8Array.of(255, 255, 0, 0), size: 2 }).fillSector(0, sector); assert.equal(sector[0], SIX_T);
  new ImageMapping(top, { data: Uint8Array.of(255, 255, 0, 0), size: 2 }, true).fillSector(0, sector); assert.equal(sector[0], THREE_T);
});
test('the fast filling of a cluster gives exactly the bytes of the slow one', () => {
  // A chequered picture changes at every pixel, so any sample taken from the wrong pixel shows.
  const middle = Math.trunc(BD.totalSectors / 64) * 32, last = BD.totalSectors - 32, exact = new Uint8Array(CLUSTER), fast = new Uint8Array(CLUSTER);
  const compare = (p: BdParams, g: Grey, first: number, invert: boolean, what: string) => {
    const mapping = new ImageMapping(p, g, invert);
    for (let sector = 0; sector < 32; sector++) mapping.fillSector(first + sector, exact.subarray(sector * SECTOR, (sector + 1) * SECTOR));
    assert.ok(mapping.tryFillCluster(first, fast), `${what}: the fast way applies`);
    sameBytes(fast, exact, what);
    assert.ok(exact.includes(THREE_T) && exact.includes(SIX_T) && exact.every(v => v === THREE_T || v === SIX_T), `${what}: both bytes and no other`);
  };
  for (const size of [513, 1025, 2048])
    for (const [first, angle] of [[0, 0], [middle, 27], [last, 123.4], [middle + 32 * 1001, 271]]) compare({ ...BD, startAngle: angle }, checkerboard(size), first, size === 1025, `${size} px, cluster at sector ${first}`);
  // A measured disc with other radii, and a part of a disc.
  compare(PRESETS['bd-r-ritek-10x'], checkerboard(777), middle, false, 'preset');
  compare({ ...BD, usableSectors: middle }, checkerboard(640), middle - 32, false, 'half a disc');
  // From about 8100 pixels on, groups of 64 bytes are laid along a tangent instead.
  const huge = checkerboard(8192);
  for (const first of [0, middle, last]) compare(BD, huge, first, false, `8192 px, cluster at sector ${first}`);
  // A loosely wound test disc is outside the bounds: there the fast way declines and nothing is written.
  const loose = new ImageMapping(small(1024), checkerboard(64));
  fast.fill(7); assert.equal(loose.tryFillCluster(0, fast), false); assert.ok(fast.every(v => v === 7));
  loose.fillCluster(0, fast); assert.ok(fast.every(v => v === THREE_T || v === SIX_T));
  assert.throws(() => new ImageMapping(BD, checkerboard(64)).tryFillCluster(16, fast), RangeError);
});
test('the bytes of a mixed picture stand on the disc where the picture has them, after scrambling and interleave', () => {
  const g: Grey = { data: Uint8Array.of(0, 128, 127, 255), size: 2 }, start = BD.totalSectors - 32;
  for (const invert of [false, true]) {
    const mapping = new ImageMapping(BD, g, invert), [image] = [...iso(g, BD, { invert, startSector: start, sectorCount: 32 })];
    // What a drive makes of the image: checksum, its scrambler, parity, interleave.
    const ecc = encodeEcc(image, physicalSector(BD, start));
    let threeT = 0, sixT = 0;
    for (let index = 0; index < image.length; index++) {
      const position = mapping.position(start + (index >> 11), index % 2048);
      const dark = mapping.sample(position.radius * Math.cos(position.angle), position.radius * Math.sin(position.angle)) < 128, expected = dark !== invert ? THREE_T : SIX_T;
      assert.equal(ecc[position.frame * 155 + position.eccColumn], expected);
      if (expected === THREE_T) threeT++; else sixT++;
    }
    assert.ok(threeT > 0 && sixT > 0, 'the cluster holds both bytes');
  }
});
test('the image comes in clusters, scrambled for the drive, and a part can be asked for', () => {
  const disc = small(1024), all = [...clusters(disc, (_, cluster) => cluster.fill(0x5a))];
  assert.equal(all.length, 32); assert.ok(all.every(c => c.length === CLUSTER));
  assert.equal(all.length * CLUSTER, contentLength(disc));
  all.forEach((cluster, n) => { const m = mask(physicalSector(disc, n * 32)); for (let i = 0; i < CLUSTER; i += 97) assert.equal(cluster[i] ^ m[i % 2048], 0x5a); });
  assert.notDeepEqual(all[0], all[1], 'each cluster has its own mask');
  const seen: number[] = [];
  assert.equal([...clusters(disc, first => { seen.push(first); }, { startSector: 64, sectorCount: 96 })].length, 3);
  assert.deepEqual(seen, [64, 96, 128]);
  // A part of a picture's image is the same bytes as that part of the whole.
  const g = checkerboard(64), whole = join(iso(g, disc)), part = join(iso(g, disc, { startSector: 320, sectorCount: 64 }));
  assert.equal(whole.length, contentLength(disc));
  sameBytes(part, whole.subarray(320 * SECTOR, 384 * SECTOR));
  assert.equal([...iso(g, { ...disc, usableSectors: 512 })].length, 16, 'usable sectors shorten the image');
  for (const bad of [{ startSector: 16 }, { sectorCount: 0 }, { sectorCount: 48 }, { startSector: 1024 }, { startSector: 992, sectorCount: 64 }])
    assert.throws(() => [...clusters(disc, () => { }, bad)], RangeError);
  assert.match(summary(disc), /full-area drawing, no filesystem: 2097152 bytes, 1024 sectors; .* drawing sectors 0\.\.1023; dark-to-3T/);
});

// ---- looking at the result -------------------------------------------------------------------------
const reader = (image: Uint8Array) => (sector: number) => (sector + 1) * SECTOR <= image.length ? image.subarray(sector * SECTOR, (sector + 1) * SECTOR) : null;
test('the projection shows the picture on the ring, the right way round', () => {
  const g: Grey = { data: new Uint8Array(64 * 64), size: 64 };
  for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) g.data[y * 64 + x] = x < 32 ? 0 : 255;
  const at = (v: { data: Uint8Array; covered: Uint8Array }, x: number, y: number) => v.covered[y * 64 + x] ? v.data[y * 64 + x] : -1;
  const normal = projection(g, BD, 64);
  assert.equal(at(normal, 32, 32), -1, 'the hub is not part of the picture'); assert.equal(at(normal, 0, 0), -1, 'nor is the corner');
  assert.equal(at(normal, 10, 32), 0); assert.equal(at(normal, 53, 32), 255);
  const inverse = projection(g, BD, 64, true);
  sameBytes(inverse.covered, normal.covered);
  for (let i = 0; i < 4096; i++) if (normal.covered[i]) assert.equal(normal.data[i] + inverse.data[i], 255);
  // On a full disc the turns lie so close that the projection is the picture itself, pixel for pixel.
  for (let i = 0; i < 4096; i++) if (normal.covered[i]) assert.equal(normal.data[i], g.data[i]);
  assert.throws(() => projection(g, BD, 63), RangeError); assert.throws(() => projection(g, BD, 8193), RangeError);
});
test('reading an image back recognises the two bytes through the scrambler', () => {
  const disc = small(1024);
  for (const [value, expected] of [[THREE_T, 0], [SIX_T, 255], [0x27, 128]]) {
    const view = readback(reader(join(clusters(disc, (_, cluster) => cluster.fill(value)))), disc, 64);
    let filled = 0;
    for (let i = 0; i < 4096; i++) if (view.covered[i]) { filled++; assert.equal(view.data[i], expected); }
    assert.ok(filled > 1500, `the ring is covered (${filled} pixels)`);
  }
  // The left half dark, as in the test of the original, which asks for 98 % outside a band of 12 pixels round the border.
  const g: Grey = { data: Uint8Array.of(0, 255, 0, 255), size: 2 }, view = readback(reader(join(iso(g, disc))), disc, 64);
  let compared = 0, matching = 0;
  for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
    if (!view.covered[y * 64 + x] || Math.abs(x - 31.5) < 6) continue;
    compared++; if (view.data[y * 64 + x] === (x < 32 ? 0 : 255)) matching++;
  }
  assert.ok(compared > 1000 && matching >= compared * 0.98, `${matching} of ${compared}`);
  // A part of an image: what is missing stays grey, and so does what lies outside the drawing range.
  const partial = readback(reader(join(clusters(disc, (_, cluster) => cluster.fill(THREE_T), { sectorCount: 512 }))), disc, 64);
  assert.ok(partial.data.some((v, i) => partial.covered[i] && v === 0) && partial.data.some((v, i) => partial.covered[i] && v === 128));
  const bounded = readback(reader(join(clusters(disc, (_, cluster) => cluster.fill(THREE_T)))), disc, 64, 512, 768);
  assert.ok(bounded.data.some((v, i) => bounded.covered[i] && v === 0) && bounded.data.some((v, i) => bounded.covered[i] && v === 128));
  assert.throws(() => readback(() => null, disc, 64, 32, 16), RangeError); assert.throws(() => readback(() => null, disc, 1), RangeError);
});
/** A flag on its pole, dark on white: the pole down the left, the flag at its top. It has no symmetry, so a picture that came back mirrored, turned or transposed would not pass. */
function flag(size: number): Grey {
  const data = new Uint8Array(size * size).fill(255);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (x < size * 70 / 256 || (y < size / 2 && x < size * 190 / 256)) data[y * size + x] = 0;
  return { data, size };
}
/**
 * Compares a read-back with the picture it was made from. Returns how many pixels lie on the ring, how many of them
 * show the picture, and how many lie farther than `reachMm` from any change between dark and light; those must
 * all show the picture. `mirrored` counts the pixels that would agree with the picture seen in a mirror.
 */
function compare(view: { data: Uint8Array; size: number; covered: Uint8Array }, g: Grey, reachMm: number) {
  const step = g.size / view.size, reach = Math.ceil(reachMm / (116 / g.size));
  const nearEdge = (x: number, y: number) => {
    const v = g.data[y * g.size + x];
    for (let dy = -reach; dy <= reach; dy++) for (let dx = -reach; dx <= reach; dx++) {
      if (dx * dx + dy * dy > reach * reach) continue;
      const xx = x + dx, yy = y + dy;
      if ((xx < 0 || yy < 0 || xx >= g.size || yy >= g.size ? 255 : g.data[yy * g.size + xx]) !== v) return true;
    }
    return false;
  };
  let covered = 0, same = 0, far = 0, dark = 0, mirrored = 0;
  for (let y = 0; y < view.size; y++) for (let x = 0; x < view.size; x++) {
    const i = y * view.size + x;
    if (!view.covered[i]) continue;
    covered++;
    assert.ok(view.data[i] === 0 || view.data[i] === 255, 'only the two bytes of a picture are found');
    const sx = Math.trunc((x + 0.5) * step), sy = Math.trunc((y + 0.5) * step), source = g.data[sy * g.size + sx];
    if (view.data[i] === source) same++;
    if (view.data[i] === g.data[sy * g.size + g.size - 1 - sx]) mirrored++;
    if (view.data[i] === 0) dark++;
    if (!nearEdge(sx, sy)) { far++; assert.equal(view.data[i], source, `pixel ${x},${y} is far from any edge`); }
  }
  return { covered, same, far, dark, mirrored };
}
// Tolerance of the two tests below. A pixel of the preview shows the nearest user byte of its own cluster. Behind
// the last user byte of a cluster lie the 64 parity frames and the run-out: 124 752 channel bits, 9.3 mm of track
// with no byte of the image, so a pixel there shows what lies up to 9.3 mm back along the track. Add half the
// pitch of the test disc across the track (0.5 mm) and the rounding of a pixel of the picture (0.5 mm): every
// pixel farther than 10.5 mm from any change between dark and light must come back exactly. Of all pixels at
// least 98 % must: about 13 % of the track is such a gap, and only where a gap meets an edge can a pixel differ.
test('a picture with a clear shape goes through generation and read-back and shows the shape again', () => {
  const g = flag(256);
  // 4096 sectors (8.4 MB) wind the ring with a pitch of about 0.95 mm, the width of a pixel of the preview.
  const disc = small(4096), image = join(iso(g, disc)), view = readback(reader(image), disc, 128), wanted = projection(g, disc, 128);
  assert.equal(image.length, contentLength(disc));
  sameBytes(view.covered, wanted.covered);
  const { covered, same, far, dark, mirrored } = compare(view, g, 10.5);
  assert.ok(covered > 9000 && far > 3000, `${covered} pixels on the ring, ${far} of them far from an edge`);
  assert.ok(same >= covered * 0.98, `${same} of ${covered} pixels show the picture`);
  assert.ok(mirrored < covered * 0.7, 'and it is not the picture in a mirror');
  assert.ok(dark > covered * 0.3 && dark < covered * 0.6, 'the flag is there, dark on light');
  // The read-back also agrees with the projection, which never saw the image.
  let agree = 0;
  for (let i = 0; i < 128 * 128; i++) if (view.covered[i] && view.data[i] === wanted.data[i]) agree++;
  assert.ok(agree >= covered * 0.98, `${agree} of ${covered} pixels agree with the projection`);
});
test('on the real 25 GB disc the picture comes back too, from clusters made only where the preview looks', () => {
  // Nobody can hold 25 GB in a test. But the read-back asks for single sectors, and any cluster can be made by
  // itself, so each one is made when it is first asked for: some two thousand of the 381 856, all over the disc.
  // (Pixels that mirror each other lie on the same turn of the track, so they often share a cluster.)
  const g = flag(1024);
  let made = 0, first = -1, cluster: Uint8Array | null = null;
  const view = readback(sector => {
    const wanted = sector - sector % 32;
    if (wanted !== first) { [cluster] = [...iso(g, BD, { startSector: wanted, sectorCount: 32 })]; first = wanted; made++; }
    return cluster!.subarray((sector - wanted) * SECTOR, (sector - wanted + 1) * SECTOR);
  }, BD, 96);
  const { covered, same, far, mirrored } = compare(view, g, 10.5);
  assert.ok(made > 1500, `${made} clusters were made`);
  assert.ok(covered > 5000 && far > 1500, `${covered} pixels on the ring, ${far} of them far from an edge`);
  assert.ok(same >= covered * 0.98, `${same} of ${covered} pixels show the picture`);
  assert.ok(mirrored < covered * 0.7);
});
test('the two entry functions: a picture to chunks, and chunks to what the disc will show', () => {
  const disc = small(1024), g = flag(64);
  assert.equal(bdImageSectors(), LAYER_SECTORS); assert.equal(bdImageSectors({ disc }), 1024);
  const chunks = [...bdImage(g, { disc })];
  assert.equal(chunks.length, 32);
  sameBytes(join(chunks), join(iso(g, disc)));
  const view = simulate(chunks, 64, { disc }), direct = readback(reader(join(chunks)), disc, 64);
  sameBytes(view.data, direct.data); sameBytes(view.covered, direct.covered);
  // With the bytes swapped the image differs, and the simulation still shows the picture as it was drawn.
  const swapped = simulate(bdImage(g, { disc, invert: true }), 64, { disc, invert: true });
  sameBytes(swapped.data, view.data);
  // A part: the chunks begin at the sector asked for, and what was not given stays grey.
  const part = [...bdImage(g, { disc, startSector: 512, sectors: 256 })];
  assert.equal(part.length, 8); sameBytes(part[0], chunks[16]);
  const partial = simulate(part, 64, { disc, startSector: 512 });
  let shown = 0, grey = 0;
  for (let i = 0; i < 4096; i++) if (partial.covered[i]) { if (partial.data[i] === 128) grey++; else { shown++; assert.equal(partial.data[i], view.data[i]); } }
  assert.ok(shown > 300 && grey > 1000, `${shown} pixels shown, ${grey} grey`);
  assert.throws(() => simulate([new Uint8Array(100)], 64, { disc }), RangeError);
});

// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (c) 2026 Disc Image Studio contributors
//
// Tests of the DVD picture engine in src/dvdimage. The first part is a port of the self-tests of Disc Image
// Studio (src/DvdImageSolver/SelfTests.cs, https://github.com/JiaFeiMiao-K-Cat/DiscImageStudio) with their
// expected values, for everything of the engine that was ported; the test names say which self-test each one is.
// The second part is new: checks of the port itself that need no .NET. Ported and written for InkMap in 2026-12.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  BITS_PER_SYNC_FRAME, BLACK_BYTE, buildDataFrame, buildEccBytes, buildRecordingFrames, BYTES_PER_SYNC_FRAME, CHANNEL_BITS_PER_BLOCK, CHANNEL_BITS_PER_SECTOR,
  codewordBlocks, computeEdc, createConstraint, DVD5, dvdImage, dvdImageSectors, dvdOptions, EfmPlusEncoder, EfmPlusWordScorer, encodeEccBlock, hasValidEdc, hasZeroRemainder,
  interleaveRecordingFrames, levelIndex, luminanceOf, mainNext, mainWord, mapImage, NetRandom, patternBlocks, PAYLOAD_BYTES_PER_BLOCK, PAYLOAD_BYTES_PER_SECTOR, PAYLOAD_CHANNEL_CENTERS,
  payloadChannelOffset, payloadRecordingFrameIndex, prefixState, rasterBlocks, RasterImage, renderReadback, replayRecordingFrameBoundary, roundEven, scrambledByte, scrambleMainData,
  scramblerMask, SECTOR_COUNT, simulate, solveDispersion, subWord, syncCode, TrackGeometry, transformPayloadScrambling, UNCONSTRAINED, updateRecordingFrames, WHITE_BYTE,
  type Boundary, type Grey, type MappingOptions, type Raster, type WriteOptions,
} from '../src/dvdimage/index.ts';

const hex = (v: number) => '0x' + (v >>> 0).toString(16).toUpperCase();
const join = (blocks: Iterable<Uint8Array>) => { const all = [...blocks], out = new Uint8Array(all.length * PAYLOAD_BYTES_PER_BLOCK); all.forEach((b, i) => out.set(b, i * PAYLOAD_BYTES_PER_BLOCK)); return out; };
const popcount = (v: number) => { let n = 0; for (; v; v &= v - 1) n++; return n; };
/** Equal bytes; unlike deepEqual it does not try to print megabytes when they differ. */
function same(a: Uint8Array, b: Uint8Array, message: string) {
  assert.equal(a.length, b.length, message);
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) assert.fail(`${message}: byte ${i} is ${a[i]}, not ${b[i]}`);
}
const START: Boundary = { state: 1, dsv: 0, isLand: true };

/** ValidateDataRll of the self-tests: between two transitions of the data of every sync frame lie 2 to 10 zeros. */
function validateDataRll(levels: Uint8Array, initialLand: boolean) {
  let previous = initialLand;
  const nrz = new Uint8Array(BITS_PER_SYNC_FRAME);
  for (let frame = 0; frame < levels.length; frame += BITS_PER_SYNC_FRAME) {
    for (let i = 0; i < nrz.length; i++) { const current = levels[frame + i] !== 0; nrz[i] = current === previous ? 0 : 1; previous = current; }
    let zeroRun = 0;
    for (let i = 32; i < nrz.length; i++) {
      if (nrz[i] === 0) zeroRun++;
      else { if (zeroRun < 2 || zeroRun > 10) assert.fail(`RLL zero run ${zeroRun} at channel offset ${frame + i}`); zeroRun = 0; }
    }
  }
}
/** WriteTestPng of the self-tests: 64 × 64, a checkerboard, or four grey columns with a transparent corner, or a fine dither. */
function testPicture(kind: 'checker' | 'grayscale' | 'dither'): Raster {
  const size = 64, data = new Uint8Array(size * size), alpha = new Uint8Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    data[y * size + x] = kind === 'dither' ? ((x + y) % 2 ? 255 : 0) : kind === 'grayscale' ? (x >> 4) * 85 : ((x >> 3) + (y >> 3)) % 2 === 0 ? 0 : 255;
    alpha[y * size + x] = kind === 'grayscale' && x < 8 && y < 32 ? 0 : 255;
  }
  return { data, width: size, height: size, alpha };
}
const uniform = (size: number, value: number): Raster => ({ data: new Uint8Array(size * size).fill(value), width: size, height: size });

// ---- the self-tests of Disc Image Studio ----------------------------------------------------------------------------
test('selftest TestTables: EFMPlus table entries and the ECMA-267 sync words', () => {
  assert.equal(mainWord(0, 1), 0x2009); assert.equal(mainNext(0, 1), 1);
  assert.equal(mainWord(0, 2), 0x4120); assert.equal(mainWord(255, 4), 0x4212); assert.equal(subWord(0, 1), 0x0480);
  // ECMA-267, 3rd edition, Table 4: SY0..SY7 as [primary 1/2, secondary 1/2, primary 3/4, secondary 3/4].
  const vectors = [
    [0x12440011, 0x12040011, 0x92040011, 0x92440011], [0x04040011, 0x04440011, 0x84440011, 0x84040011], [0x10040011, 0x10440011, 0x90440011, 0x90040011],
    [0x08040011, 0x08440011, 0x82440011, 0x82040011], [0x20040011, 0x20440011, 0x88440011, 0x88040011], [0x22440011, 0x22040011, 0x89040011, 0x81040011],
    [0x24840011, 0x20840011, 0x90840011, 0x80440011], [0x24440011, 0x24040011, 0x88840011, 0x80840011],
  ];
  vectors.forEach((v, category) => {
    for (let state = 1; state <= 4; state++) {
      assert.equal(syncCode(state, category, true), state <= 2 ? v[0] : v[2], `ECMA-267 primary SY${category}, state ${state}`);
      assert.equal(syncCode(state, category, false), state <= 2 ? v[1] : v[3], `ECMA-267 secondary SY${category}, state ${state}`);
    }
  });
});

test('selftest TestSy6Encoding: the encoder writes a standard SY6, and scorer and prefix agree with it', () => {
  const frame = new Uint8Array(BYTES_PER_SYNC_FRAME).fill(0x92), desired = new Int8Array(frame.length).fill(-1), physical = new Uint8Array(BITS_PER_SYNC_FRAME);
  for (let state = 3; state <= 4; state++) {
    let sawSecondary = false;
    for (const isLand of [false, true]) for (const dsv of [-64, 0, 64]) {
      const input: Boundary = { state, dsv, isLand }, output = new EfmPlusEncoder().encodeSyncFrame(frame, 6, input, physical);
      let sync = 0, previous = isLand;
      for (let bit = 0; bit < 32; bit++) { const current = physical[bit] !== 0; sync = ((sync << 1) | (current !== previous ? 1 : 0)) >>> 0; previous = current; }
      assert.ok(sync === 0x90840011 || sync === 0x80440011, `encoded ECMA-267 SY6, state ${state}, DSV ${dsv}, land ${isLand}: ${hex(sync)}`);
      sawSecondary ||= sync === 0x80440011;
      assert.deepEqual(new EfmPlusWordScorer().scoreSyncFrame(frame, 6, input, desired).boundary, output, 'SY6 word scorer boundary');
      // The secondary prefix against the bits of the standard, not against the shared table.
      const secondary = prefixState(input, 6).stream2;
      let expectedDsv = dsv, expectedLand = isLand;
      for (let bit = 31; bit >= 0; bit--) { if ((0x80440011 >>> bit) & 1) expectedLand = !expectedLand; expectedDsv += expectedLand ? 1 : -1; }
      assert.equal(secondary.state, 1, 'secondary SY6 next state'); assert.equal(secondary.dsv, expectedDsv, 'secondary SY6 prefix DSV'); assert.equal(secondary.isLand, expectedLand, 'secondary SY6 prefix level');
    }
    assert.ok(sawSecondary, `encoder selects secondary SY6 in state ${state}`);
  }
});

test('selftest TestDataFrame: sector number, IED, EDC and the scrambler round trip', () => {
  const payload = new Uint8Array(2048), frame = buildDataFrame(payload, 0x030000);
  assert.deepEqual([...frame.subarray(0, 4)], [0x00, 0x03, 0x00, 0x00], 'ID bytes');
  assert.ok(frame.subarray(6, 12).every(v => v === 0), 'DVD-R RSV must be zero');
  assert.ok(hasZeroRemainder(frame.subarray(0, 6), 2), 'IED codeword remainder');
  assert.ok(hasValidEdc(frame), 'EDC');
  const scrambled = new Uint8Array(frame);
  scrambleMainData(scrambled, 0x030000);
  assert.notDeepEqual(scrambled.subarray(12, 2060), frame.subarray(12, 2060), 'scrambler must change zero payload');
  scrambleMainData(scrambled, 0x030000);
  assert.deepEqual(scrambled, frame, 'scrambler XOR round trip');
  const rewritable = buildDataFrame(payload, 0x030000, 'dvd-rw');
  assert.deepEqual([...rewritable.subarray(0, 4)], [0x20, 0x03, 0x00, 0x00], 'DVD-RW ID bytes');
  assert.ok(hasZeroRemainder(rewritable.subarray(0, 6), 2), 'DVD-RW IED codeword remainder');
  assert.ok(hasValidEdc(rewritable), 'DVD-RW EDC');
  assert.notDeepEqual(rewritable.subarray(4, 6), frame.subarray(4, 6), 'sector reflectivity changes IED');
  assert.notDeepEqual(rewritable.subarray(2060), frame.subarray(2060), 'sector reflectivity changes EDC');
});

test('selftest TestEdc: the checksum vectors of ECMA-267 16.4', () => {
  assert.equal(computeEdc(Uint8Array.of(0x01)), 0x80000011, 'EDC x^32 remainder');
  assert.equal(computeEdc(Uint8Array.of(0x80)), 0x80000f0f, 'EDC MSB-first order');
  assert.equal(computeEdc(Uint8Array.of(0x12, 0x34, 0x56, 0x78)), 0xde5e214e, 'EDC multi-byte vector');
  // Plain long division, apart from the shift register of the engine.
  const remainder = (frame: Uint8Array) => {
    let polynomial = 0n; for (const b of frame) polynomial = (polynomial << 8n) | BigInt(b);
    const bits = (v: bigint) => v.toString(2).length;
    while (polynomial !== 0n && bits(polynomial) > 32) polynomial ^= 0x180000011n << BigInt(bits(polynomial) - 33);
    return Number(polynomial);
  };
  [0x02aebaf1, 0xb219c5ae, 0x086e4847].forEach((expected, pattern) => {
    const payload = Uint8Array.from({ length: 2048 }, (_, i) => pattern === 1 ? i & 0xff : pattern === 2 ? 0xff : 0), frame = buildDataFrame(payload, 0x030000);
    assert.equal(new DataView(frame.buffer).getUint32(2060), expected, `EDC complete frame vector ${pattern}`);
    assert.equal(remainder(frame), 0, `EDC full-frame polynomial remainder ${pattern}`);
    assert.ok(hasValidEdc(frame), `EDC valid frame ${pattern}`);
    frame[12] ^= 1;
    assert.ok(!hasValidEdc(frame), `EDC rejects changed payload ${pattern}`);
  });
});

test('selftest TestEcc: every row and column is a sound code word, and updating equals rebuilding', () => {
  const payloads = new Uint8Array(PAYLOAD_BYTES_PER_BLOCK), ecc = buildEccBytes(payloads, 0x030000), rewritableEcc = buildEccBytes(payloads, 0x030000, 'dvd-rw');
  for (let row = 0; row < 208; row++) {
    assert.ok(hasZeroRemainder(ecc.subarray(row * 182, row * 182 + 182), 10), `PI row ${row}`);
    assert.ok(hasZeroRemainder(rewritableEcc.subarray(row * 182, row * 182 + 182), 10), `DVD-RW PI row ${row}`);
  }
  const column = new Uint8Array(208), rewritableColumn = new Uint8Array(208);
  for (let c = 0; c < 172; c++) {
    for (let row = 0; row < 208; row++) { column[row] = ecc[row * 182 + c]; rewritableColumn[row] = rewritableEcc[row * 182 + c]; }
    assert.ok(hasZeroRemainder(column, 16), `PO column ${c}`); assert.ok(hasZeroRemainder(rewritableColumn, 16), `DVD-RW PO column ${c}`);
  }
  const interleaved = interleaveRecordingFrames(ecc);
  assert.equal(interleaved.length, ecc.length, 'recording frame size');
  const updated = new Uint8Array(payloads);
  updated[17] = 0x5a; updated[7 * PAYLOAD_BYTES_PER_SECTOR + 991] = 0xc3; updated[updated.length - 1] = 0x7e;
  assert.deepEqual(updateRecordingFrames(payloads, updated, interleaved, 0x030000), buildRecordingFrames(updated, 0x030000), 'incremental ECC recording frames');
  const rewritableFrames = interleaveRecordingFrames(rewritableEcc);
  for (let sector = 0; sector < SECTOR_COUNT; sector++) assert.equal(rewritableFrames[sector * 13 * 182], 0x20, `DVD-RW sector ${sector} ID after interleave`);
  assert.deepEqual(updateRecordingFrames(payloads, updated, rewritableFrames, 0x030000, 'dvd-rw'), buildRecordingFrames(updated, 0x030000, 'dvd-rw'), 'DVD-RW incremental ECC recording frames');
  const random = new NetRandom(731), randomPayloads = new Uint8Array(PAYLOAD_BYTES_PER_BLOCK);
  random.nextBytes(randomPayloads);
  const randomFrames = buildRecordingFrames(randomPayloads, 0x030000), mutated = new Uint8Array(randomPayloads);
  for (let m = 0; m < 64; m++) { const index = random.nextBelow(mutated.length); mutated[index] ^= random.nextBetween(1, 256); }
  assert.deepEqual(updateRecordingFrames(randomPayloads, mutated, randomFrames, 0x030000), buildRecordingFrames(mutated, 0x030000), 'incremental ECC random mutations');
});

test('selftest TestPhysicalEncoding: a block as channel levels keeps the run-length rule', () => {
  const payloads = new Uint8Array(PAYLOAD_BYTES_PER_BLOCK);
  const first = encodeEccBlock(payloads, 0, 0x30000, START), second = encodeEccBlock(payloads, 0, 0x30000, START, 'dvd-r'), rewritable = encodeEccBlock(payloads, 0, 0x30000, START, 'dvd-rw');
  assert.equal(first.channelLevels.length, CHANNEL_BITS_PER_BLOCK, 'channel bit count');
  assert.equal(first.firstPsn, 0x30000, 'first PSN');
  assert.ok(first.channelLevels.every(v => v === 0 || v === 1), 'channel levels are binary');
  assert.deepEqual(second.channelLevels, first.channelLevels, 'explicit DVD-R uses legacy modulation');
  assert.deepEqual(second.finalBoundary, first.finalBoundary, 'explicit DVD-R uses legacy final boundary');
  assert.notDeepEqual(rewritable.channelLevels, first.channelLevels, 'DVD-RW header changes channel levels');
  assert.deepEqual(replayRecordingFrameBoundary(buildRecordingFrames(payloads, 0x30000), START), first.finalBoundary, 'word replay final boundary');
  validateDataRll(first.channelLevels, START.isLand);
  validateDataRll(rewritable.channelLevels, START.isLand);
});

test('selftest TestDispersionPool: words wanted as pit or land become the black and the white byte', () => {
  assert.equal(BLACK_BYTE, 0xa5, 'dispersion physical black byte polarity');
  assert.equal(WHITE_BYTE, 0x92, 'dispersion physical white byte polarity');
  const firstPsn = 0x30000;
  const mapped = mapImage(uniform(8, 0), 0, { totalSectors: 16, innerRadiusMm: 24, outerRadiusMm: 24.1, channelBitLengthNm: 133.33, startAngleDegrees: 0, clockwise: false, luminanceThreshold: 128, alphaThreshold: 1, sampleEveryChannelBits: 256 });
  const targets = new Int8Array(CHANNEL_BITS_PER_BLOCK).fill(UNCONSTRAINED);
  for (let i = 0; i < PAYLOAD_BYTES_PER_BLOCK; i++) targets.fill(i & 1, payloadChannelOffset(i), payloadChannelOffset(i) + 16);
  const initial = new Uint8Array(PAYLOAD_BYTES_PER_BLOCK);
  new NetRandom(9025).nextBytes(initial);
  const result = solveDispersion(createConstraint(targets, mapped.mapping), initial, 0, firstPsn, START), frames = buildRecordingFrames(result.payloads, firstPsn);
  for (let i = 0; i < PAYLOAD_BYTES_PER_BLOCK; i++) if (frames[payloadRecordingFrameIndex(i)] !== ((i & 1) === 0 ? BLACK_BYTE : WHITE_BYTE)) assert.fail(`dispersion scrambled payload ${i}`);
  assert.deepEqual(result.finalBoundary, encodeEccBlock(result.payloads, 0, firstPsn, START).finalBoundary, 'dispersion exact final boundary');
  assert.equal(result.score, 0, 'dispersion transition class error');
  assert.equal(result.scoreMaximum, PAYLOAD_BYTES_PER_BLOCK, 'dispersion controlled word count');
  assert.equal(result.scoreMetric, 'payload-transition-class-error', 'dispersion score metric');
});

test('selftest TestBinaryDispersion: tones, the fast writer against the exact one, patterns and read-back', () => {
  const inputLevels = [0, 127, 128, 255], expectedBytes = [0xa5, 0xa5, 0x92, 0x92], displayLevels = [0, 255], transitionCounts = [5, 2];
  inputLevels.forEach((level, i) => assert.equal(scrambledByte(level), expectedBytes[i], `DVD grayscale threshold ${level}`));
  displayLevels.forEach((display, level) => {
    const value = expectedBytes[level * 2];
    assert.equal(luminanceOf(value), display, 'DVD nominal readback level');
    for (let state = 1; state <= 4; state++) assert.equal(popcount(mainWord(value, state)), transitionCounts[level], `DVD tone ${hex(value)} has stable transitions in state ${state}`);
  });
  assert.equal(luminanceOf(0), -1, 'unknown DVD byte is not classified');
  assert.equal(luminanceOf(0x66), 0, 'legacy Q66 readback matches observed black appearance');
  assert.equal(luminanceOf(0xb9), 85, 'legacy QB9 readback remains nominal dark gray');

  const source = testPicture('grayscale');
  const mapping: MappingOptions = { totalSectors: 64, innerRadiusMm: 24, outerRadiusMm: 24.1, channelBitLengthNm: 133.33, startAngleDegrees: 17, clockwise: true, luminanceThreshold: 20, alphaThreshold: 128, sampleEveryChannelBits: 256 };
  const fast: WriteOptions = { startLba: 16, fillSectors: 16, psnOffset: 0x30000, randomSeed: 804, zeroInitialPayload: false, mapping };
  const constraint = mapImage(source, fast.startLba, mapping), initial = new Uint8Array(PAYLOAD_BYTES_PER_BLOCK);
  new NetRandom(fast.randomSeed).nextBytes(initial);
  const exact = solveDispersion(constraint, initial, fast.startLba, fast.psnOffset, START);
  assert.deepEqual(join(rasterBlocks(source, fast)), exact.payloads, 'binary streaming matches exact payload');
  const observed = new Set<number>();
  let preserved = 0;
  for (let i = 0; i < PAYLOAD_BYTES_PER_BLOCK; i++) {
    const word = payloadChannelOffset(i) >> 4, target = constraint.channelWordGrayscaleTargets[word], wordTarget = constraint.channelWordTargets[word];
    if (wordTarget !== -1 && wordTarget !== 0 && wordTarget !== 16) assert.fail('dispersion targets leave full/state-control solver targets unchanged');
    if (target < 0) { if (initial[i] !== exact.payloads[i]) assert.fail('transparent payload remains unchanged'); preserved++; continue; }
    const q = exact.payloads[i] ^ scramblerMask(fast.startLba + fast.psnOffset + Math.floor(i / 2048))[i % 2048];
    if (q !== expectedBytes[target * 2]) assert.fail('binary payload reverse scrambling');
    observed.add(q);
  }
  assert.deepEqual([...observed].sort(), [0x92, 0xa5], 'both DVD tones generated from image, and never Q66 or QB9');
  assert.ok(preserved > 0, 'binary image includes unconstrained alpha samples');

  // A pattern given word by word: every word is found again with its tone, and with its count of transitions
  // once the block has gone through parity, sync codes and the modulator.
  const codewordPayload = join(codewordBlocks(at => inputLevels[at.globalCodewordIndex % inputLevels.length], fast));
  const encoded = encodeEccBlock(codewordPayload, fast.startLba, fast.psnOffset, START);
  validateDataRll(encoded.channelLevels, START.isLand);
  for (let i = 0; i < PAYLOAD_BYTES_PER_BLOCK; i++) {
    const channelOffset = payloadChannelOffset(i), expectedIndex = Math.floor((fast.startLba * CHANNEL_BITS_PER_SECTOR + channelOffset) / 16) % inputLevels.length;
    const q = codewordPayload[i] ^ scramblerMask(fast.startLba + fast.psnOffset + Math.floor(i / 2048))[i % 2048];
    if (q !== expectedBytes[expectedIndex]) assert.fail('codeword stream quantizes boundary values');
    let transitions = 0;
    for (let bit = channelOffset; bit < channelOffset + 16; bit++) if (encoded.channelLevels[bit] !== encoded.channelLevels[bit - 1]) transitions++;
    if (transitions !== transitionCounts[expectedIndex >> 1]) assert.fail(`binary ECC/SYNC replay transition count at payload ${i}: ${transitions}`);
  }

  // A plain tone all over: every byte is that tone, and the read-back knows every sample and paints the tone.
  displayLevels.forEach((input, level) => {
    const payload = join(patternBlocks(() => input, { ...fast, startLba: 0 }));
    for (let sector = 0; sector < SECTOR_COUNT; sector++) {
      const scrambled = payload.slice(sector * 2048, (sector + 1) * 2048);
      transformPayloadScrambling(scrambled, 0x30000 + sector);
      assert.ok(scrambled.every(v => v === expectedBytes[level * 2]), 'analytic stream generates the selected DVD tone');
    }
    const readback = renderReadback(() => payload, { totalSectors: 64, startLba: 0, fillSectors: 16, psnOffset: 0x30000, innerRadiusMm: 24, outerRadiusMm: 24.1, channelBitLengthNm: 133.33, clockwise: true, previewSize: 128, samplesPerSector: 64 });
    assert.equal(readback.classifiedSamples, readback.totalSamples, 'ISO readback recognizes every sample of each DVD tone');
    assert.ok(readback.data.some((v, i) => readback.counts[i] > 0 && v === input), 'ISO readback renders each nominal DVD tone');
  });

  const dithered = testPicture('dither');
  assert.deepEqual(join(rasterBlocks(dithered, fast)), solveDispersion(mapImage(dithered, fast.startLba, mapping), initial, fast.startLba, fast.psnOffset, START).payloads,
    'discrete dither exact and streaming paths select identical source pixels');
});

test('selftest TestDiscreteGrayscaleSampling: black-and-white pictures by the nearest pixel, others between pixels', () => {
  const columns = (values: number[], firstAlpha = 255) => new RasterImage({ width: 3, height: 3, data: Uint8Array.from({ length: 9 }, (_, i) => values[i % 3]), alpha: Uint8Array.from({ length: 9 }, (_, i) => i % 3 === 0 ? firstAlpha : 255) });
  const pair = (s: number) => [s & 0xff, s >>> 8];
  const discrete = columns([0, 255, 0]);
  assert.ok(discrete.hasBinaryPalette, 'opaque black/white picture is detected');
  assert.deepEqual(pair(discrete.sampleDisc(-0.6, 0, 1, true)), [0, 255], 'dither black pixel is preserved without interpolation');
  assert.deepEqual(pair(discrete.sampleDisc(-0.4, 0, 1, true)), [255, 255], 'dither white pixel is preserved without interpolation');
  assert.deepEqual(pair(discrete.sampleDisc(-0.4, 0, 1)), [153, 255], 'binary solver retains existing bilinear sampling');
  assert.equal(levelIndex(153), 1, 'continuous gray is thresholded to one of the two production tones');
  const continuous = columns([0, 128, 255]);
  assert.ok(!continuous.hasBinaryPalette, 'continuous grayscale is not mistaken for dither');
  assert.deepEqual(pair(continuous.sampleDisc(-0.4, 0, 1, true)), [77, 255], 'continuous image retains bilinear sampling');
  const transparent = columns([0, 255, 0], 128);
  assert.ok(!transparent.hasBinaryPalette, 'partial alpha disables discrete sampling');
  assert.deepEqual(pair(transparent.sampleDisc(-0.6, 0, 1, true)), [145, 179], 'transparent image retains alpha-weighted bilinear sampling');
});

test('selftest TestImageMapping: the spiral ends at the outer radius, and a black picture asks for pits', () => {
  const spiral = TrackGeometry.create(24.0, 58.0, 12_000_000.0);
  assert.ok(Math.abs(spiral.radiusAtArcLength(0) - 24.0) <= 1e-9, 'spiral start radius');
  assert.ok(Math.abs(spiral.radiusAtArcLength(12_000_000.0) - 58.0) <= 1e-9, 'spiral end radius');
  assert.ok(spiral.trackPitchMm > 0, 'spiral pitch');
  const constraint = mapImage(uniform(16, 0), 0, { totalSectors: 16, innerRadiusMm: 24.0, outerRadiusMm: 24.1, channelBitLengthNm: 133.33, startAngleDegrees: 0, clockwise: false, luminanceThreshold: 128, alphaThreshold: 1 });
  assert.equal(constraint.constrainedBits, CHANNEL_BITS_PER_BLOCK, 'opaque image constraint count');
  assert.equal(constraint.targets[0], 0, 'black maps to pit');
  assert.equal(constraint.targets[CHANNEL_BITS_PER_BLOCK - 1], 0, 'black final target');
});

test('selftest TestCalibrationAndRange, its dispersion part: fast writer, exact solver and read-back agree', () => {
  const picture = testPicture('checker');
  const mapping: MappingOptions = { totalSectors: 64, innerRadiusMm: 24, outerRadiusMm: 24.1, channelBitLengthNm: 133.33, startAngleDegrees: 0, clockwise: false, luminanceThreshold: 128, alphaThreshold: 1, sampleEveryChannelBits: 256 };
  const exact = solveDispersion(mapImage(picture, 0, mapping), new Uint8Array(PAYLOAD_BYTES_PER_BLOCK), 0, 0x30000, START);
  const blocks = rasterBlocks(picture, { startLba: 0, fillSectors: 16, psnOffset: 0x30000, randomSeed: 9, zeroInitialPayload: true, mapping });
  const first = blocks.next(), summary = blocks.next();
  assert.ok(!first.done && summary.done);
  assert.equal(summary.value.completedBlocks, 1, 'fast dispersion block count');
  assert.equal(summary.value.controlledWords, PAYLOAD_BYTES_PER_BLOCK, 'fast dispersion controlled words');
  assert.deepEqual(first.value, exact.payloads, 'fast dispersion matches exact-replay payload bytes');
  const readback = renderReadback(() => first.value, { totalSectors: 64, startLba: 0, fillSectors: 16, psnOffset: 0x30000, innerRadiusMm: 24, outerRadiusMm: 24.1, channelBitLengthNm: 133.33, clockwise: false, previewSize: 256, samplesPerSector: 64 });
  assert.equal(readback.mappingMode, 'payload-scramble-classify-splat', 'ISO readback mapping mode');
  assert.equal(readback.totalSamples, 16 * 64, 'ISO readback sample count');
  assert.equal(readback.classifiedSamples, readback.totalSamples, 'ISO readback classification');
  assert.ok(readback.data.some(v => v < 128), 'ISO readback renders dark code words');
  assert.ok(readback.data.some((v, i) => readback.counts[i] > 0 && v > 200), 'ISO readback renders light code words');
});

// ---- checks of the port itself --------------------------------------------------------------------------------------
test('the random numbers are those of .NET', () => {
  // The first values of `new Random(seed).Next()` in .NET, widely quoted; they were not run here.
  const first = (seed: number) => { const r = new NetRandom(seed); return [r.next(), r.next(), r.next()]; };
  assert.deepEqual(first(1), [534011718, 237820880, 1002897798]);
  assert.equal(first(42)[0], 1434747710); assert.equal(first(0)[0], 1559595546);
  assert.deepEqual(first(-1), first(1), 'a seed counts by its size, as in .NET');
  assert.equal(roundEven(0.5), 0); assert.equal(roundEven(1.5), 2); assert.equal(roundEven(2.5), 2); assert.equal(roundEven(-0.5), 0); assert.equal(roundEven(2.4999), 2); assert.equal(roundEven(2.5001), 3);
});

test('the default disc is a DVD: track pitch 0.74 µm, 4.7 GB, and the layout of a sector on the track', () => {
  const o = dvdOptions(), bit = 133.3e-6, length = o.totalSectors * CHANNEL_BITS_PER_SECTOR * bit;
  assert.deepEqual([o.totalSectors, o.innerRadiusMm, o.outerRadiusMm], [DVD5.totalSectors, 24, 58]);
  assert.equal(dvdImageSectors() * 2048, 4_700_372_992);
  const spiral = TrackGeometry.create(24, 58, length);
  // Nothing in the engine knows the pitch of a DVD: it follows from the radii and the length of the track.
  assert.ok(Math.abs(spiral.trackPitchMm * 1000 - 0.74) < 0.005, `track pitch ${spiral.trackPitchMm * 1000} µm`);
  for (const f of [0, 0.25, 0.5, 0.75, 1]) {
    const exact = spiral.radiusAtArcLength(f * length), [fast, angle] = spiral.atArcLengthFast(f * length);
    assert.ok(Math.abs(exact - fast) < 1e-9, 'one Newton step is as good as five'); assert.ok(Math.abs(spiral.arcLengthAtRadius(exact) - f * length) < 1e-3);
    assert.ok(Math.abs(angle - spiral.angleAtRadius(fast)) < 1e-6);
  }
  // 26 sync frames of 1488 bits a sector; the first byte of the image sits behind the sync code and 12 bytes of header.
  assert.equal(CHANNEL_BITS_PER_SECTOR, 26 * BITS_PER_SYNC_FRAME);
  assert.equal(payloadChannelOffset(0), 32 + 12 * 16); assert.equal(PAYLOAD_CHANNEL_CENTERS[0], 32 + 12 * 16 + 8);
  assert.equal(payloadChannelOffset(2048), CHANNEL_BITS_PER_SECTOR + 32 + 12 * 16, 'the second sector begins one sector of track later');
  assert.equal(new Set(PAYLOAD_CHANNEL_CENTERS).size, PAYLOAD_BYTES_PER_BLOCK, 'every byte has a word of its own');
  for (let i = 1; i < PAYLOAD_BYTES_PER_BLOCK; i++) if (PAYLOAD_CHANNEL_CENTERS[i] <= PAYLOAD_CHANNEL_CENTERS[i - 1]) assert.fail('the bytes of the image lie on the track in their order');
});

test('a spiral of varying pitch: ends, length and inverse agree, as for the measured discs of the presets', () => {
  // The coefficients of one of Disc Image Studio's measured presets (ronever-dvd-r-cmcmag-am3), the strongest of them.
  const inner = 23.9667913, outer = 57.9550043, length = 2_297_888 * CHANNEL_BITS_PER_SECTOR * 133.3e-6, c = [0.0011325572, -0.0024193841, 0.0015954637];
  const spiral = TrackGeometry.create(inner, outer, length, c[0], c[1], c[2]), plain = TrackGeometry.create(inner, outer, length);
  assert.ok(!spiral.isConstantPitch && plain.isConstantPitch);
  assert.equal(spiral.radiusAtArcLength(0), inner); assert.equal(spiral.radiusAtArcLength(length), outer);
  assert.ok(Math.abs(spiral.trackPitchMm / plain.trackPitchMm - 1) < 0.002, 'the pitch is that of a DVD within the size of the coefficients');
  // The length of the curve summed in small steps of radius, apart from the pieces the class keeps.
  let sum = 0, steps = 200_000, previousAngle = 0;
  for (let i = 1; i <= steps; i++) {
    const r0 = inner + (outer - inner) * (i - 1) / steps, r1 = inner + (outer - inner) * i / steps, angle = spiral.angleAtRadius(r1);
    sum += Math.hypot(r1 - r0, (r0 + r1) / 2 * (angle - previousAngle)); previousAngle = angle;
  }
  assert.ok(Math.abs(sum / length - 1) < 1e-8, `summed length ${sum} against ${length}`);
  for (const f of [0.1, 0.37, 0.5, 0.93]) {
    const [radius, angle] = spiral.atArcLengthFast(f * length);
    assert.ok(Math.abs(spiral.arcLengthAtRadius(radius) / (f * length) - 1) < 1e-10); assert.ok(Math.abs(spiral.arcLengthAtAngle(angle) / (f * length) - 1) < 1e-10);
    // Against the even spiral the radius differs, but by little: the coefficients are small.
    const difference = Math.abs(radius - plain.radiusAtArcLengthFast(f * length));
    assert.ok(difference > 1e-6 && difference < 0.05, `radius differs by ${difference} mm`);
  }
  assert.throws(() => TrackGeometry.create(24, 58, length, -2, 0, 0), RangeError, 'a pitch that falls to zero is refused');
  assert.throws(() => TrackGeometry.create(24, 20, length), RangeError); assert.throws(() => TrackGeometry.create(24, 58, 10), RangeError);
});

/** A disc of 120 mm with few sectors: the same ring, wound loosely, so that a whole disc is 8 MB and not 4.7 GB. */
const SMALL = { totalSectors: 4096 };
/** A picture with a shape that cannot be mistaken: left half dark, a light disc in it, a dark bar in the light half. */
function shape(size: number): Grey {
  const data = new Uint8Array(size * size), c = (size - 1) / 2;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = (x - c) / c, v = (y - c) / c;
    let dark = u < 0;
    if (Math.hypot(u + 0.62, v + 0.1) < 0.2) dark = false;
    if (u > 0.5 && u < 0.7 && Math.abs(v) < 0.45) dark = true;
    data[y * size + x] = dark ? 0 : 255;
  }
  return { data, size };
}

test('round trip: a picture, made into sectors and read back, is the picture', () => {
  const source = shape(512), preview = 192;
  const out = simulate(dvdImage(source, SMALL), { ...SMALL, previewSize: preview, samplesPerSector: 256 });
  assert.equal(out.size, preview);
  assert.equal(out.classifiedSamples, out.totalSamples, 'every byte of the image is one of the two tones');
  // Compare each painted pixel of the read-back with the source at the same spot of the disc. Both pictures
  // span the same diameter, so the spot is found by scaling. A pixel of the read-back is 0.6 mm wide and holds
  // the mean of all samples in it, so along an edge of the shape it may fall to either side: those pixels, within
  // one pixel of an edge, are counted apart. Away from the edges there is no reason for a single wrong pixel.
  const c = (preview - 1) / 2, sc = (source.size - 1) / 2, at = (x: number, y: number) => source.data[Math.round(sc + (y - c) / c * sc) * source.size + Math.round(sc + (x - c) / c * sc)];
  let painted = 0, ring = 0, inside = 0, wrongInside = 0, edge = 0, wrongEdge = 0, dark = 0, light = 0;
  for (let y = 0; y < preview; y++) for (let x = 0; x < preview; x++) {
    const r = Math.hypot(x - c, y - c) / c * 58, i = y * preview + x;
    if (r > 24.5 && r < 57.5) { ring++; if (out.counts[i]) painted++; }
    if (!out.counts[i]) { assert.equal(out.data[i], 255, 'where the track does not come the picture stays white'); continue; }
    assert.ok(r > 23.3 && r < 58.7, `a sample at ${r} mm is outside the ring of the track`);
    const want = at(x, y) < 128;
    let nearEdge = false;
    for (let dy = -1; dy <= 1 && !nearEdge; dy++) for (let dx = -1; dx <= 1; dx++) if ((at(x + dx, y + dy) < 128) !== want) { nearEdge = true; break; }
    const got = out.data[i] < 128;
    if (got) dark++; else light++;
    if (nearEdge) { edge++; if (got !== want) wrongEdge++; } else { inside++; if (got !== want) wrongInside++; }
  }
  assert.ok(painted / ring > 0.99, `the track covers the ring: ${painted} of ${ring} pixels`);
  assert.equal(wrongInside, 0, `${wrongInside} of ${inside} pixels away from the edges differ`);
  assert.ok(wrongEdge / edge < 0.5, `${wrongEdge} of ${edge} pixels along the edges differ`);
  assert.ok(dark > 3000 && light > 3000, `both tones are there: ${dark} dark, ${light} light`);
  // The shape itself, at spots well inside its parts (millimetres to pixels: 58 mm is half the picture).
  const spot = (xMm: number, yMm: number) => out.data[Math.round(c + yMm / 58 * c) * preview + Math.round(c + xMm / 58 * c)];
  assert.equal(spot(-40, 20), 0, 'the left half is dark'); assert.equal(spot(40, 30), 255, 'the right half is light');
  assert.equal(spot(-36, -6), 255, 'the light disc in the dark half'); assert.equal(spot(35, 0), 0, 'the dark bar in the light half');
});

test('the picture is on the disc as it is looked at: what the modulator writes there has the wanted texture', () => {
  // One block from the middle of a real DVD. Every byte of the image is found in the channel bits at the place
  // the engine thinks it is, with five transitions where the picture is dark there and two where it is light.
  const source = shape(2048), start = 1_200_000, [block] = dvdImage(source, { startSector: start, sectors: 16 });
  const levels = encodeEccBlock(block, start, 0x30000, START).channelLevels, spiral = TrackGeometry.create(24, 58, DVD5.totalSectors * CHANNEL_BITS_PER_SECTOR * 133.3e-6);
  validateDataRll(levels, true);
  const image = new RasterImage({ data: source.data, width: 2048, height: 2048 });
  let dark = 0, light = 0;
  for (let i = 0; i < PAYLOAD_BYTES_PER_BLOCK; i++) {
    const offset = payloadChannelOffset(i);
    let transitions = 0; for (let bit = offset; bit < offset + 16; bit++) if (levels[bit] !== levels[bit - 1]) transitions++;
    const [radius, angle] = spiral.atArcLengthFast((start * CHANNEL_BITS_PER_SECTOR + offset + 8) * 133.3e-6);
    // A DVD turns clockwise seen from the data side: the angle counts downwards in a picture with y upwards.
    const want = (image.sampleDisc(radius * Math.cos(-angle), radius * Math.sin(-angle), 58, true) & 0xff) < 128;
    if (transitions !== (want ? 5 : 2)) assert.fail(`byte ${i}: ${transitions} transitions where the picture is ${want ? 'dark' : 'light'}`);
    if (want) dark++; else light++;
  }
  assert.ok(dark > 0 && light > 0, `the block crosses an edge of the shape: ${dark} dark, ${light} light`);
});

test('the shortcuts change nothing: sharing a sample between neighbours gives the bytes of the slow way', () => {
  const gradient = (size: number): Grey => ({ size, data: Uint8Array.from({ length: size * size }, (_, i) => ((i % size) + Math.floor(i / size)) * 255 / (2 * size - 2)) });
  const noisy = (size: number): Grey => { const r = new NetRandom(7), data = new Uint8Array(size * size); for (let i = 0; i < data.length; i++) data[i] = r.next() & 1 ? 255 : 0; return { data, size }; };
  // Pictures of 4096 pixels are fine enough for the segments of 32 bytes, those of 512 for runs inside one pixel;
  // the noise has an edge at every pixel, the gradient no two pixels alike.
  const cases: [string, Grey][] = [['shape 4096', shape(4096)], ['noise 4096', noisy(4096)], ['shape 512', shape(512)], ['noise 512', noisy(512)], ['gradient 512', gradient(512)]];
  for (const [name, picture] of cases) for (const start of [0, 1_200_000, DVD5.totalSectors - 32]) {
    const range = { startSector: start, sectors: 32 };
    same(join(dvdImage(picture, range)), join(dvdImage(picture, { ...range, useSampleReuse: false })), `${name} at sector ${start}`);
  }
  // A varying pitch has its own bounds for the same shortcuts.
  const cubic = { totalSectors: 2_297_888, innerRadiusMm: 23.9667913, outerRadiusMm: 57.9550043, pitchLinear: 0.0011325572, pitchQuadratic: -0.0024193841, pitchCubic: 0.0015954637, startSector: 900_000, sectors: 32 };
  for (const [name, picture] of [cases[1], cases[3]]) same(join(dvdImage(picture, cubic)), join(dvdImage(picture, { ...cubic, useSampleReuse: false })), `${name}, varying pitch`);
});

test('a part of the image is the same bytes as in the whole, and the options are checked', () => {
  const source = shape(256), whole = join(dvdImage(source, SMALL));
  assert.equal(whole.length, dvdImageSectors(SMALL) * 2048);
  assert.equal(dvdImageSectors(SMALL), 4096);
  same(join(dvdImage(source, { ...SMALL, startSector: 2000, sectors: 48 })), whole.subarray(2000 * 2048, 2048 * 2048), 'a part against the whole');
  const blocks = dvdImage(source, { ...SMALL, startSector: 4096 - 16 });
  assert.equal((blocks.next().value as Uint8Array).length, PAYLOAD_BYTES_PER_BLOCK); assert.deepEqual(blocks.next(), { done: true, value: { completedBlocks: 1, sectorsWritten: 16, bytesWritten: 32768, controlledWords: 32768 } });
  for (const bad of [{ startSector: 8 }, { sectors: 20 }, { startSector: 4096 }, { totalSectors: 0 }, { innerRadiusMm: 60 }, { channelBitLengthNm: 0 }, { pitchLinear: -3 }, { startAngleDegrees: NaN }])
    assert.throws(() => [...dvdImage(source, { ...SMALL, sectors: 16, ...bad })], RangeError, JSON.stringify(bad));
  assert.throws(() => [...dvdImage({ data: new Uint8Array(10), size: 4 }, SMALL)], RangeError);
  // A picture that stands for a smaller radius than the track reaches leaves the rest of the disc as it was:
  // random bytes that are the same every time, and are no tone.
  const small = { ...SMALL, sourceImageOuterRadiusMm: 40, startSector: 4096 - 16 }, [a] = dvdImage(source, small), [b] = dvdImage(source, small);
  same(a, b, 'the same every time');
  // As in the original, the random block is numbered from the first block that is written, not from sector 0.
  const outside = new NetRandom(1), expected = new Uint8Array(PAYLOAD_BYTES_PER_BLOCK); outside.nextBytes(expected);
  same(a, expected, 'beyond the picture the block is the random block of its number');
});

test('timing: how long a whole DVD takes', { skip: !process.env.DVD_TIMING }, () => {
  const blocks = 128, sectors = blocks * 16;
  for (const [name, picture, reuse] of [['black and white 4096, segments', shape(4096), true], ['black and white 1024, runs', shape(1024), true], ['any picture, every byte on its own', shape(1024), false]] as const) {
    let seconds = 0;
    for (const start of [0, 1_100_000, DVD5.totalSectors - sectors]) {
      const t = performance.now(); let n = 0;
      for (const b of dvdImage(picture, { startSector: start, sectors, useSampleReuse: reuse })) n += b.length;
      seconds += (performance.now() - t) / 1000; assert.equal(n, sectors * 2048);
    }
    console.log(`${name}: ${(3 * sectors * 2048 / 1e6 / seconds).toFixed(1)} MB/s, a whole DVD in ${(seconds / (3 * sectors) * DVD5.totalSectors / 60).toFixed(1)} min`);
  }
});

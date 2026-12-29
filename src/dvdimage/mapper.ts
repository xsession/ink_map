// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (c) 2026 Disc Image Studio contributors
//
// The slow, exact way to one ECC block of a DVD picture, kept as a check on the fast writer. This file is a
// TypeScript port of ImageTargetMapper.cs, of the parts of ImageConstraint.cs that images use, of
// DispersionPoolSolver.cs and of the dispersion branch of SolverEngine.cs (DvdImageSolver/Solver) of Disc Image
// Studio (https://github.com/JiaFeiMiao-K-Cat/DiscImageStudio), ported for InkMap in 2026-12. Not ported: targets
// read from a text file, and the two searching solvers ("full" and "state-control") that the same constraint
// feeds in the original.
//
// How it works: first the picture is laid over the block as targets: for channel bits "land or pit", and for
// every 16-bit word "black or white". Then every byte of the image whose word has a target is set to the byte of
// that tone. Unlike the fast writer this goes through the spiral at full accuracy and afterwards builds the whole
// block with its parity to find the modulator's state behind it. Both ways must give the same bytes.

import { boundary, type Boundary } from './efm.ts';
import { buildRecordingFrames, CHANNEL_BITS_PER_BLOCK, CHANNEL_BITS_PER_SECTOR, PAYLOAD_BYTES_PER_BLOCK, PAYLOAD_BYTES_PER_SECTOR, payloadChannelOffset, replayRecordingFrameBoundary, SECTOR_COUNT } from './ecc.ts';
import { transformPayloadScrambling } from './frame.ts';
import { RasterImage, type Raster } from './raster.ts';
import { BLACK_BYTE, isLegacyBinary, levelIndex, scrambledByteForLevel, useWhite, WHITE_BYTE } from './tone.ts';
import { samplingOuterRadiusMm, spiralOf, trackLengthMm, type MappingOptions } from './writer.ts';

/** The value of a target that asks for nothing. */
export const UNCONSTRAINED = -1;

/** Figures about a mapping, for the record (ImageMappingSummary). */
export interface MappingSummary {
  imageWidth: number; imageHeight: number; totalSectors: number; innerRadiusMm: number; outerRadiusMm: number;
  trackLengthMetres: number; trackPitchMicrometres: number; totalTurns: number;
  blockStartRadiusMm: number; blockEndRadiusMm: number; blockStartTrackTurns: number; blockEndTrackTurns: number;
}
/** What one ECC block should look like (ImageConstraint). */
export interface ImageConstraint {
  /** For every channel bit of the block: 0 pit, 1 land, -1 no wish. */
  targets: Int8Array;
  /** For every 16-bit word: the wanted number of land bits, 0 or 16 for a picture, or -1. */
  channelWordTargets: Int8Array;
  /** For every 16-bit word: 0 black, 1 white, or -1; empty when the constraint was not made from a picture's tones. */
  channelWordGrayscaleTargets: Int8Array;
  constrainedBits: number;
  mapping: MappingSummary | null;
}

/** Word targets from bit targets: the majority of the bits of each word, the bit nearest its middle on a tie. */
function buildChannelWordTargets(channelTargets: Int8Array, binaryTargets: boolean): Int8Array {
  const result = new Int8Array(CHANNEL_BITS_PER_BLOCK / 16).fill(UNCONSTRAINED);
  for (let word = 0; word < result.length; word++) {
    let samples = 0, landSamples = 0, tieBreaker = UNCONSTRAINED, tieBreakerDistance = Infinity;
    for (let bit = 0; bit < 16; bit++) {
      const target = channelTargets[word * 16 + bit];
      if (target < 0) continue;
      samples++; landSamples += target;
      const distance = Math.abs(bit - 8);
      if (distance < tieBreakerDistance) { tieBreaker = target; tieBreakerDistance = distance; }
    }
    if (samples === 0) continue;
    result[word] = binaryTargets ? (landSamples * 2 === samples ? tieBreaker * 16 : landSamples * 2 > samples ? 16 : 0) : Math.floor((landSamples * 16 + (samples >> 1)) / samples);
  }
  return result;
}
/** A constraint from bit targets; the word targets are worked out from them when they are not given (ImageConstraint.Create). */
export function createConstraint(targets: Int8Array, mapping: MappingSummary | null, channelWordTargets?: Int8Array, channelWordGrayscaleTargets?: Int8Array): ImageConstraint {
  if (targets.length !== CHANNEL_BITS_PER_BLOCK) throw new RangeError('Unexpected image target size.');
  const words = channelWordTargets ?? buildChannelWordTargets(targets, mapping !== null), gray = channelWordGrayscaleTargets ?? new Int8Array(0);
  if (words.length !== CHANNEL_BITS_PER_BLOCK / 16) throw new RangeError('Unexpected channel-word target count.');
  if (gray.length !== 0 && (gray.length !== words.length || gray.some(v => v < -1 || v > 1))) throw new RangeError('Grayscale targets must contain one level (-1 or 0..1) per channel word.');
  let constrainedBits = 0; for (const t of targets) if (t !== UNCONSTRAINED) constrainedBits++;
  return { targets, channelWordTargets: words, channelWordGrayscaleTargets: gray, constrainedBits, mapping };
}

/** The targets of the ECC block that begins at sector `initialLba`, from a picture (ImageTargetMapper.Map). */
export function mapImage(picture: Raster | RasterImage, initialLba: number, options: MappingOptions): ImageConstraint {
  const image = picture instanceof RasterImage ? picture : new RasterImage(picture), step = options.sampleEveryChannelBits ?? 1;
  if (options.totalSectors < SECTOR_COUNT || initialLba + SECTOR_COUNT > options.totalSectors) throw new RangeError('The selected 16-sector ECC Block must fit inside the reported total sector count.');
  if (!Number.isFinite(options.channelBitLengthNm) || options.channelBitLengthNm <= 0) throw new RangeError('Channel-bit length must be positive.');
  if (!Number.isFinite(options.startAngleDegrees)) throw new RangeError('Start angle must be finite.');
  if (!(options.alphaThreshold >= 1 && options.alphaThreshold <= 255)) throw new RangeError('Alpha threshold must be between 1 and 255.');
  if (!(step >= 1)) throw new RangeError('Image constraint step must be positive.');
  const bitLengthMm = options.channelBitLengthNm * 1e-6, spiral = spiralOf(options), outer = samplingOuterRadiusMm(options);
  const startAngle = options.startAngleDegrees * Math.PI / 180.0, direction = options.clockwise ? -1.0 : 1.0;
  const firstGlobalBit = initialLba * CHANNEL_BITS_PER_SECTOR;
  const sampleAt = (relativeChannelBit: number, preserveDiscrete = false) => {
    const radius = spiral.radiusAtArcLength((firstGlobalBit + relativeChannelBit) * bitLengthMm), polar = startAngle + direction * spiral.angleAtRadius(radius);
    return image.sampleDisc(radius * Math.cos(polar), radius * Math.sin(polar), outer, preserveDiscrete);
  };
  const targets = new Int8Array(CHANNEL_BITS_PER_BLOCK).fill(UNCONSTRAINED);
  for (let bit = 0; bit < targets.length; bit += step) {
    const sample = sampleAt(bit + 0.5);
    if ((sample >>> 8) >= options.alphaThreshold) targets[bit] = useWhite(sample & 0xff, options.luminanceThreshold, options.tone, firstGlobalBit + bit) ? 1 : 0;
  }
  const wordTargets = new Int8Array(CHANNEL_BITS_PER_BLOCK / 16).fill(UNCONSTRAINED), grayTargets = new Int8Array(wordTargets.length).fill(UNCONSTRAINED);
  const dithered = options.tone !== undefined && !isLegacyBinary(options.tone);
  for (let word = 0; word < wordTargets.length; word++) {
    const centre = word * 16 + 8.0, sample = sampleAt(centre);
    if ((sample >>> 8) < options.alphaThreshold) continue;
    const white = useWhite(sample & 0xff, options.luminanceThreshold, options.tone, firstGlobalBit + word * 16 + 8);
    wordTargets[word] = white ? 16 : 0;
    // The tone of a word is read as the writer reads it: a black-and-white picture by its nearest pixel.
    const graySample = image.hasBinaryPalette ? sampleAt(centre, true) : sample;
    grayTargets[word] = dithered ? (white ? 1 : 0) : levelIndex(graySample & 0xff);
  }
  const length = trackLengthMm(options);
  const blockStartRadius = spiral.radiusAtArcLength(firstGlobalBit * bitLengthMm), blockEndRadius = spiral.radiusAtArcLength((firstGlobalBit + targets.length) * bitLengthMm);
  return createConstraint(targets, {
    imageWidth: image.width, imageHeight: image.height, totalSectors: options.totalSectors, innerRadiusMm: options.innerRadiusMm, outerRadiusMm: options.outerRadiusMm,
    trackLengthMetres: length / 1000.0, trackPitchMicrometres: spiral.trackPitchMm * 1000.0, totalTurns: spiral.totalAngleRadians / (2 * Math.PI),
    blockStartRadiusMm: blockStartRadius, blockEndRadiusMm: blockEndRadius,
    blockStartTrackTurns: spiral.angleAtRadius(blockStartRadius) / (2 * Math.PI), blockEndTrackTurns: spiral.angleAtRadius(blockEndRadius) / (2 * Math.PI),
  }, wordTargets, grayTargets);
}

/** One solved block (the parts of SolverResult the dispersion solver fills). */
export interface DispersionResult {
  /** The 32768 bytes for the image file. */
  payloads: Uint8Array<ArrayBuffer>;
  /** Where the modulator stands behind the block. */
  finalBoundary: Boundary;
  firstPsn: number;
  /** Always 0: every word that has a target gets exactly its tone. */
  score: number;
  /** The number of words that were set. */
  scoreMaximum: number;
  scoreMetric: 'payload-transition-class-error';
}
/**
 * Sets every byte whose word has a target to the byte of its tone, and leaves the rest of `initialPayloads` as it
 * is (DispersionPoolSolver.Solve). `initialLba` plus `psnOffset` must be a multiple of 16.
 */
export function solveDispersion(constraint: ImageConstraint, initialPayloads: Uint8Array, initialLba: number, psnOffset: number, initialBoundary: Boundary): DispersionResult {
  if (initialPayloads.length !== PAYLOAD_BYTES_PER_BLOCK) throw new RangeError(`Initial payload must contain ${PAYLOAD_BYTES_PER_BLOCK} bytes.`);
  const firstPsn = initialLba + psnOffset;
  if ((firstPsn & 0xf) !== 0) throw new RangeError(`The first PSN 0x${firstPsn.toString(16)} is not aligned to a 16-sector ECC Block.`);
  const payloads = new Uint8Array(initialPayloads), words = constraint.channelWordTargets, gray = constraint.channelWordGrayscaleTargets;
  let controlledWords = 0;
  for (let sector = 0; sector < SECTOR_COUNT; sector++) {
    const offset = sector * PAYLOAD_BYTES_PER_SECTOR, sectorPayload = payloads.subarray(offset, offset + PAYLOAD_BYTES_PER_SECTOR);
    // From the bytes of the image file to the scrambled bytes the modulator sees ...
    transformPayloadScrambling(sectorPayload, firstPsn + sector);
    for (let i = 0; i < PAYLOAD_BYTES_PER_SECTOR; i++) {
      const word = payloadChannelOffset(offset + i) >> 4, target = gray.length === 0 ? words[word] : gray[word];
      if (target < 0) continue;
      sectorPayload[i] = gray.length === 0 ? (target < 8 ? BLACK_BYTE : WHITE_BYTE) : scrambledByteForLevel(target);
      controlledWords++;
    }
    // ... and back: scrambling is an XOR, so doing it again undoes it.
    transformPayloadScrambling(sectorPayload, firstPsn + sector);
  }
  const finalBoundary = replayRecordingFrameBoundary(buildRecordingFrames(payloads, firstPsn), boundary(initialBoundary.state, initialBoundary.dsv, initialBoundary.isLand));
  return { payloads, finalBoundary, firstPsn, score: 0, scoreMaximum: controlledWords, scoreMetric: 'payload-transition-class-error' };
}

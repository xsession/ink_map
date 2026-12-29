// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (c) 2026 Disc Image Studio contributors
//
// From a picture to the sectors of a DVD image. This file is a TypeScript port of FastDispersionImageWriter.cs
// (DvdImageSolver/Solver), with the option records of ImageTargetMapper.cs and MultiBlockImageSolver.cs, and of
// DvdStreamingGenerator.cs and DvdDiscPreset.cs (DiscImageStudio.Dvd) of Disc Image Studio
// (https://github.com/JiaFeiMiao-K-Cat/DiscImageStudio), ported for InkMap in 2026-12. Not ported: the "read
// compatibility" modes, the hybrid disc with a folder of files, the calibration patterns, the four-at-once
// (Vector256) sampling and the worker threads; blocks come one after the other from a generator instead.
//
// How it works: an ECC block is 16 sectors, 32768 bytes of the image file. For each of those bytes it is known at
// which channel bit of the track its 16-bit word is written (`payloadChannelOffset`), and from the spiral where
// on the disc that is. The picture is asked for its grey there; dark gives the scrambled byte 0xA5, light 0x92
// (see tone.ts), and what is stored is that byte XOR the sector's scrambler mask, because the drive will scramble
// it once more on writing. Headers, sync codes and parity (about one eighth of the track) are not ours to choose
// and are left to the drive; they show as a fine even grain.

import { CHANNEL_BITS_PER_SECTOR, PAYLOAD_BYTES_PER_BLOCK, PAYLOAD_BYTES_PER_SECTOR, payloadChannelOffset, SECTOR_COUNT } from './ecc.ts';
import { scramblerMask } from './frame.ts';
import { TrackGeometry, validatePitchCoefficients } from './geometry.ts';
import { NetRandom } from './netrandom.ts';
import { RasterImage, type Raster, type Sample } from './raster.ts';
import { adjustedGray, BLACK_BYTE, ditherPhase, isLegacyBinary, scrambledByte, validateTone, WHITE_BYTE, type ToneProfile } from './tone.ts';

/** The sector number the drive gives to sector 0 of the image: the data zone of a DVD begins at 0x30000. */
export const PSN_OFFSET = 0x30000;
/** The length of one channel bit on a single-layer DVD, in nanometres. */
export const CHANNEL_BIT_NM = 133.3;
/** Bytes that are sampled from one evaluated point when the picture is black and white. */
const SEGMENT = 32;

/** For every byte of a block, the channel bit in the middle of its word. */
export const PAYLOAD_CHANNEL_CENTERS: Int32Array = Int32Array.from({ length: PAYLOAD_BYTES_PER_BLOCK }, (_, i) => payloadChannelOffset(i) + 8);

/** How the picture lies on the disc (ImageMappingOptions). */
export interface MappingOptions {
  /** Sectors of the whole disc: with the radii they decide how tightly the spiral is wound. */
  totalSectors: number;
  /** Where the data zone begins and ends, in millimetres from the middle. */
  innerRadiusMm: number;
  outerRadiusMm: number;
  channelBitLengthNm: number;
  /** The angle at which the track begins; 0 points to the right of the picture. */
  startAngleDegrees: number;
  /** Which way the track turns when the data side is looked at; a DVD turns clockwise. */
  clockwise: boolean;
  /** The grey from which on a sample is white. Only used with a tone profile and by the exact mapper; the plain writer divides at 128. */
  luminanceThreshold: number;
  /** The opacity from which on a sample is drawn at all, 1 to 255. */
  alphaThreshold: number;
  /** Every how many channel bits the exact mapper sets a target (mapper.ts); the writer does not use it. */
  sampleEveryChannelBits?: number;
  /** Coefficients of a pitch that varies with the radius; all zero for an even pitch. */
  pitchLinear?: number;
  pitchQuadratic?: number;
  pitchCubic?: number;
  tone?: ToneProfile;
  /** Sectors that can be written, when fewer than `totalSectors`. */
  usableSectors?: number;
  /** The radius the edge of the picture stands for, when not the outer radius. */
  imageOuterRadiusMm?: number;
}
export const outputSectors = (m: MappingOptions) => m.usableSectors ?? m.totalSectors;
export const samplingOuterRadiusMm = (m: MappingOptions) => m.imageOuterRadiusMm ?? m.outerRadiusMm;
/** The length of the whole track in millimetres. */
export const trackLengthMm = (m: { totalSectors: number; channelBitLengthNm: number }) => m.totalSectors * CHANNEL_BITS_PER_SECTOR * (m.channelBitLengthNm * 1e-6);
/** The spiral of a mapping. */
export const spiralOf = (m: MappingOptions) => TrackGeometry.create(m.innerRadiusMm, m.outerRadiusMm, trackLengthMm(m), m.pitchLinear ?? 0, m.pitchQuadratic ?? 0, m.pitchCubic ?? 0);

/** Which part of the disc to write, and with what (the parts of MultiBlockSolveOptions the fast writer uses). */
export interface WriteOptions {
  /** The first sector to write; with `psnOffset` it must be a multiple of 16. */
  startLba: number;
  /** How many sectors to write: a multiple of 16. */
  fillSectors: number;
  psnOffset: number;
  /** Seed of the bytes that stand where the picture is transparent or does not reach. */
  randomSeed: number;
  /** Zeros instead of random bytes in those places. */
  zeroInitialPayload: boolean;
  mapping: MappingOptions;
  /** Whether neighbouring bytes may share one evaluated point where that provably changes nothing. Default true. */
  useSampleReuse?: boolean;
}

/** Where the word of a byte lies: `xMm` to the right and `yMm` downwards from the middle, as in a picture. */
export interface CodewordSample { xMm: number; yMm: number; globalCodewordIndex: number; trackAngleRadians: number }
/** What is drawn: a picture, or a function asked for every byte. */
export type Source =
  | { kind: 'raster'; image: RasterImage }
  /** Grey for a spot in millimetres from the middle, x to the right, y downwards. */
  | { kind: 'gray'; sample: (xMm: number, yMm: number) => number }
  /** Grey for a word of the track. */
  | { kind: 'codeword'; sample: (at: CodewordSample) => number }
  /** The scrambled byte itself for a word of the track, taken as it is. */
  | { kind: 'scrambled'; sample: (at: CodewordSample) => number };

/** What was written. */
export interface WriteSummary { completedBlocks: number; sectorsWritten: number; bytesWritten: number; controlledWords: number }

/** The next smaller double (Math.BitDecrement); only ever asked for a positive finite value here. */
const scratch = new DataView(new ArrayBuffer(8));
function bitDecrement(x: number): number {
  if (!(x > 0) || !Number.isFinite(x)) return x;
  scratch.setFloat64(0, x); scratch.setBigUint64(0, scratch.getBigUint64(0) - 1n);
  return scratch.getFloat64(0);
}

/** Asks the source what belongs at a channel bit of the track. Answers are `scrambled byte | alpha << 8`. */
class PayloadSampler {
  private options: MappingOptions;
  private source: Source;
  private image: RasterImage | null;
  private spiral: TrackGeometry;
  private bitLengthMm: number;
  private startAngle: number;
  private direction: number;
  private outer: number;
  private adjusted: Uint8Array | null = null;
  private ditherAmplitude = 0;
  private reuseGeometry: boolean;
  private positionMargin = 0;
  private tangentMargin = 0;
  private quadraticBound = 0;
  private region = new Float64Array(4);
  /** Set by `sampleWithRegion`: the channel bit up to which its answer holds. */
  reusableUntil = -Infinity;
  /** Whether 32 bytes at a time may be read off one evaluated point: a black-and-white picture that is fine enough. */
  readonly supportsBinarySegments: boolean;
  /** Whether one answer may be kept while the track stays inside one pixel. */
  readonly supportsSampleReuse: boolean;

  constructor(source: Source, options: MappingOptions) {
    this.source = source; this.options = options; this.image = source.kind === 'raster' ? source.image : null;
    if (options.tone && !isLegacyBinary(options.tone)) {
      const tone = options.tone;
      this.adjusted = Uint8Array.from({ length: 256 }, (_, i) => adjustedGray(tone, i));
      this.ditherAmplitude = Math.min(1, tone.ditherStrength) * 255.0;
    }
    this.bitLengthMm = options.channelBitLengthNm * 1e-6;
    this.spiral = spiralOf(options);
    this.startAngle = options.startAngleDegrees * Math.PI / 180.0;
    this.direction = options.clockwise ? -1.0 : 1.0;
    this.outer = samplingOuterRadiusMm(options);
    const bounds = this.spiral.sampleReuseBounds(this.startAngle);
    this.reuseGeometry = bounds !== null;
    if (bounds) {
      this.positionMargin = bounds.positionMargin;
      this.tangentMargin = bounds.tangentError + 4 * bounds.positionMargin / this.spiral.innerRadiusMm + 128 * 2.2204460492503131e-16;
      this.quadraticBound = bounds.accelerationBound / 2;
    }
    this.supportsSampleReuse = this.reuseGeometry && this.image !== null;
    let segments = false;
    if (this.image) {
      // Long runs inside one pixel are kept for coarse pictures; segments are for pictures whose pixels are at
      // most 32 words long, and whose pixels are large against the uncertainty of the position.
      const scale = (Math.min(this.image.width, this.image.height) - 1) / (2.0 * this.outer);
      segments = this.reuseGeometry && this.image.hasBinaryPalette && 16 * this.bitLengthMm * scale >= 1.0 / SEGMENT && this.positionMargin * scale < 0.125;
    }
    this.supportsBinarySegments = segments;
  }

  /** Grey to scrambled byte; with a tone profile the threshold moves from byte to byte. */
  private scrambledFor(luminance: number, toneIndex: number): number {
    if (this.adjusted) {
      const threshold = this.options.luminanceThreshold + this.ditherAmplitude * (ditherPhase(toneIndex) - 0.5);
      return this.adjusted[luminance] >= threshold ? WHITE_BYTE : BLACK_BYTE;
    }
    return scrambledByte(luminance);
  }
  /** A raw sample of the picture to `scrambled byte | alpha << 8`. */
  mapSample(sample: Sample, toneIndex: number): number { return this.scrambledFor(sample & 0xff, toneIndex) | (sample & 0xff00); }

  /** The reference way: every byte from its own point of the spiral. */
  sampleGlobalChannelBit(globalChannelBit: number, toneIndex: number): number {
    const [radius, trackAngle] = this.spiral.atArcLengthFast(globalChannelBit * this.bitLengthMm);
    const polar = this.startAngle + this.direction * trackAngle;
    const xMm = radius * Math.cos(polar), yMm = radius * Math.sin(polar), source = this.source;
    // The picture has y downwards, the geometry upwards: functions get the turned-over y, as the picture does inside sampleDisc.
    if (source.kind === 'raster') return this.mapSample(source.image.sampleDisc(xMm, yMm, this.outer, true), toneIndex);
    if (source.kind === 'gray') return this.scrambledFor(source.sample(xMm, -yMm) & 0xff, toneIndex) | 0xff00;
    const at: CodewordSample = { xMm, yMm: -yMm, globalCodewordIndex: Math.floor(globalChannelBit / 16), trackAngleRadians: trackAngle };
    return source.kind === 'scrambled' ? (source.sample(at) & 0xff) | 0xff00 : scrambledByte(source.sample(at) & 0xff) | 0xff00;
  }

  /**
   * A raw sample at a channel bit, and in `reusableUntil` the channel bit up to which the track provably stays in
   * the same pixel, so that the same answer holds for the bytes until then.
   */
  sampleWithRegion(globalChannelBit: number): Sample {
    const image = this.image!, [radius, trackAngle] = this.spiral.atArcLengthFast(globalChannelBit * this.bitLengthMm);
    const angle = this.startAngle + this.direction * trackAngle, x = radius * Math.cos(angle), y = radius * Math.sin(angle);
    const region = this.region, sample = image.stableRegion(x, y, this.outer, true, region);
    this.reusableUntil = globalChannelBit;
    if (sample < 0) return image.sampleDisc(x, y, this.outer, true);
    const tangentX = -this.direction * y / radius, tangentY = this.direction * x / radius;
    // The speed towards each edge includes how far the track departs from a circle and the rounding of the
    // starting point; the bound on the bending covers the whole arc in between, even where it curves back.
    const travel = Math.min(Math.min(this.safeTravel(x - region[0], -tangentX), this.safeTravel(region[1] - x, tangentX)),
      Math.min(this.safeTravel(y - region[2], -tangentY), this.safeTravel(region[3] - y, tangentY)));
    if (travel > 0 && Number.isFinite(travel)) this.reusableUntil = bitDecrement(globalChannelBit + travel / this.bitLengthMm);
    return sample;
  }
  /** How far along the track it is surely safe to go before an edge `distance` away could be reached. */
  private safeTravel(distance: number, outwardTangent: number): number {
    distance -= this.positionMargin;
    if (distance <= 0) return 0;
    const velocity = outwardTangent + this.tangentMargin;
    // Solves k·s² + v·s < distance in the form that loses no digits for either sign of v.
    const root = Math.sqrt(velocity * velocity + 4 * this.quadraticBound * distance);
    return velocity >= 0 ? 2 * distance / (root + velocity) : (root - velocity) / (2 * this.quadraticBound);
  }

  /**
   * 32 bytes of a black-and-white picture at once: the spiral is evaluated in the middle of their stretch of
   * track, the other spots follow along the tangent, and a spot that comes too near the edge of a pixel for that
   * to be certain is evaluated on its own. `centres` are the channel bits of the bytes within the block.
   */
  sampleBinarySegment(blockFirstBit: number, centres: Int32Array, from: number, out: Int32Array, firstToneIndex: number) {
    const image = this.image!, last = centres[from + SEGMENT - 1], middle = (centres[from] + last) * 0.5;
    const [radius, trackAngle] = this.spiral.atArcLengthFast((blockFirstBit + middle) * this.bitLengthMm);
    const angle = this.startAngle + this.direction * trackAngle, x = radius * Math.cos(angle), y = radius * Math.sin(angle);
    const tx = -this.direction * y / radius, ty = this.direction * x / radius;
    const halfLength = (last - middle) * this.bitLengthMm;
    const margin = this.positionMargin + halfLength * (this.tangentMargin + halfLength * this.quadraticBound);
    for (let i = 0; i < SEGMENT; i++) {
      const offset = (centres[from + i] - middle) * this.bitLengthMm;
      const pixel = image.trySampleBinaryDisc(x + offset * tx, y + offset * ty, this.outer, margin);
      out[i] = pixel >= 0 ? this.mapSample(pixel, firstToneIndex + i) : this.sampleGlobalChannelBit(blockFirstBit + centres[from + i], firstToneIndex + i);
    }
  }
}

/** Throws unless the range and the geometry make sense (FastDispersionImageWriter.Validate). */
export function validateWrite(options: WriteOptions) {
  const m = options.mapping, whole = (v: number) => Number.isInteger(v) && v >= 0;
  if (!whole(options.startLba) || !whole(options.fillSectors) || !whole(options.psnOffset) || !whole(m.totalSectors)) throw new RangeError('Sector numbers must be whole and not negative.');
  if (options.fillSectors < SECTOR_COUNT || options.fillSectors % SECTOR_COUNT !== 0) throw new RangeError('Fast output sector count must be a positive multiple of 16.');
  const out = outputSectors(m), outer = samplingOuterRadiusMm(m);
  if (out === 0 || out > m.totalSectors || !Number.isFinite(outer) || outer <= 0) throw new RangeError('Output capacity and image radius must lie inside the disc geometry.');
  if (options.startLba + options.fillSectors > out) throw new RangeError('Filled range exceeds the disc size.');
  const firstPsn = options.startLba + options.psnOffset;
  if ((firstPsn & 0xf) !== 0) throw new RangeError('The first PSN must be aligned to a 16-sector ECC Block.');
  if (firstPsn + options.fillSectors - 1 > 0x00ffffff) throw new RangeError('The output exceeds the 24-bit PSN range.');
  if (!(m.alphaThreshold >= 1 && m.alphaThreshold <= 255)) throw new RangeError('Alpha threshold must be between 1 and 255.');
  if (m.tone) validateTone(m.tone);
}

/**
 * The blocks of a part of the disc, one array of 32768 bytes for each, in the order of the image file. Every
 * array is new. The generator returns a summary when it is through.
 */
export function* writeBlocks(source: Source, options: WriteOptions): Generator<Uint8Array<ArrayBuffer>, WriteSummary, void> {
  validateWrite(options);
  const sampler = new PayloadSampler(source, options.mapping), totalBlocks = options.fillSectors / SECTOR_COUNT;
  const alphaThreshold = options.mapping.alphaThreshold, centres = PAYLOAD_CHANNEL_CENTERS;
  const reuse = options.useSampleReuse ?? true, useSegments = reuse && sampler.supportsBinarySegments, useReuse = !useSegments && reuse && sampler.supportsSampleReuse;
  const lanes = new Int32Array(SEGMENT);
  let controlledWords = 0;
  for (let blockIndex = 0; blockIndex < totalBlocks; blockIndex++) {
    const lba = options.startLba + blockIndex * SECTOR_COUNT, payloads = new Uint8Array(PAYLOAD_BYTES_PER_BLOCK);
    // Where nothing is drawn the block keeps what it began with: zeros, or random bytes that belong to this
    // block alone. The random bytes are only made once one of them is needed.
    let initial: Uint8Array | null = null;
    const keep = (payloadIndex: number) => {
      if (options.zeroInitialPayload) return;
      if (!initial) { initial = new Uint8Array(PAYLOAD_BYTES_PER_BLOCK); new NetRandom((options.randomSeed + Math.imul(blockIndex, 1_000_003)) | 0).nextBytes(initial); }
      payloads[payloadIndex] = initial[payloadIndex];
    };
    const blockFirstBit = lba * CHANNEL_BITS_PER_SECTOR, firstPsn = lba + options.psnOffset;
    let cached: Sample = 0, reusableUntil = -Infinity, reuseMisses = 0, nextReusePayload = 0, reuseCooldown = 256;
    for (let sector = 0; sector < SECTOR_COUNT; sector++) {
      const payloadOffset = sector * PAYLOAD_BYTES_PER_SECTOR, mask = scramblerMask(firstPsn + sector);
      // The dither keeps to the place of the byte in the whole image, so that a part gives the same as the whole.
      const toneIndexBase = (lba + sector) * PAYLOAD_BYTES_PER_SECTOR;
      let byteIndex = 0;
      while (byteIndex < PAYLOAD_BYTES_PER_SECTOR) {
        if (useReuse && payloadOffset + byteIndex >= nextReusePayload) {
          for (; byteIndex < PAYLOAD_BYTES_PER_SECTOR; byteIndex++) {
            const payloadIndex = payloadOffset + byteIndex, channel = blockFirstBit + centres[payloadIndex];
            if (channel >= reusableUntil) {
              cached = sampler.sampleWithRegion(channel); reusableUntil = sampler.reusableUntil;
              const nextChannel = payloadIndex + 1 < centres.length ? blockFirstBit + centres[payloadIndex + 1] : Infinity;
              reuseMisses = nextChannel < reusableUntil ? 0 : reuseMisses + 1;
            } else reuseMisses = 0;
            if (reuseMisses === 0) reuseCooldown = 256;
            // Only the raw sample is kept: the dither and the scrambler mask are those of each byte's own place.
            const sample = sampler.mapSample(cached, toneIndexBase + byteIndex);
            if ((sample >>> 8) >= alphaThreshold) { payloads[payloadIndex] = (sample & 0xff) ^ mask[byteIndex]; controlledWords++; } else keep(payloadIndex);
            if (reuseMisses >= 8) {
              // A stretch of fine detail must not switch reuse off for the rest of the block: try again after
              // a while, and wait longer each time, at most one sector.
              nextReusePayload = payloadIndex + 1 + reuseCooldown; reuseCooldown = Math.min(2048, reuseCooldown * 2);
              reuseMisses = 0; reusableUntil = -Infinity; byteIndex++;
              break;
            }
          }
        }
        const fallbackEnd = useReuse ? Math.min(PAYLOAD_BYTES_PER_SECTOR, Math.max(byteIndex, nextReusePayload - payloadOffset)) : PAYLOAD_BYTES_PER_SECTOR;
        if (useSegments) {
          // Each byte keeps its true place on the track across the gaps of headers, sync codes and parity.
          for (; byteIndex <= fallbackEnd - SEGMENT; byteIndex += SEGMENT) {
            sampler.sampleBinarySegment(blockFirstBit, centres, payloadOffset + byteIndex, lanes, toneIndexBase + byteIndex);
            for (let lane = 0; lane < SEGMENT; lane++) {
              const sample = lanes[lane];
              if ((sample >>> 8) < alphaThreshold) { keep(payloadOffset + byteIndex + lane); continue; }
              payloads[payloadOffset + byteIndex + lane] = (sample & 0xff) ^ mask[byteIndex + lane]; controlledWords++;
            }
          }
        }
        for (; byteIndex < fallbackEnd; byteIndex++) {
          const payloadIndex = payloadOffset + byteIndex, sample = sampler.sampleGlobalChannelBit(blockFirstBit + centres[payloadIndex], toneIndexBase + byteIndex);
          if ((sample >>> 8) < alphaThreshold) { keep(payloadIndex); continue; }
          payloads[payloadIndex] = (sample & 0xff) ^ mask[byteIndex]; controlledWords++;
        }
      }
    }
    yield payloads;
  }
  return { completedBlocks: totalBlocks, sectorsWritten: options.fillSectors, bytesWritten: options.fillSectors * PAYLOAD_BYTES_PER_SECTOR, controlledWords };
}

/** The blocks for a picture (WriteStream). */
export const rasterBlocks = (picture: Raster, options: WriteOptions) => writeBlocks({ kind: 'raster', image: new RasterImage(picture) }, options);
/** The blocks for a pattern given as a function of the spot, in millimetres with y downwards (WritePatternStream). */
export const patternBlocks = (sample: (xMm: number, yMm: number) => number, options: WriteOptions) => writeBlocks({ kind: 'gray', sample }, options);
/** The blocks for a pattern given as a function of the word of the track (WriteCodewordPatternStream). */
export const codewordBlocks = (sample: (at: CodewordSample) => number, options: WriteOptions) => writeBlocks({ kind: 'codeword', sample }, options);
/** The blocks for scrambled bytes given word by word, taken as they are (WriteScrambledCodewordPatternStream). */
export const scrambledCodewordBlocks = (sample: (at: CodewordSample) => number, options: WriteOptions) => writeBlocks({ kind: 'scrambled', sample }, options);

// ---- a whole disc, as the program's own window asks for it (DvdStreamingGenerator) ------------------------------
/** A kind of blank disc. */
export interface DvdPreset {
  id: string;
  totalSectors: number;
  usableSectors?: number;
  innerRadiusMm: number;
  outerRadiusMm: number;
  pitchLinear?: number;
  pitchQuadratic?: number;
  pitchCubic?: number;
}
/** The 120 mm single-layer DVD as Disc Image Studio assumes it: its default. */
export const DVD5: DvdPreset = { id: 'dvd-5-120mm', totalSectors: 2_295_104, usableSectors: 2_295_104, innerRadiusMm: 24.0, outerRadiusMm: 58.0 };
/** The 80 mm single-layer DVD. */
export const DVD5_80MM: DvdPreset = { id: 'dvd-5-80mm', totalSectors: 714_544, usableSectors: 713_936, innerRadiusMm: 24.0, outerRadiusMm: 38.0 };
/** Sectors to write on a disc of which only the whole size is known: a careful guess, a little short of all. */
export const resolveUsableSectors = (totalSectors: number, usableSectors?: number) => usableSectors ?? (totalSectors > 608 ? Math.floor((totalSectors - 608) / 16) * 16 : 0);

/** What a caller says about the disc and the picture (DvdStreamingOptions). */
export interface StreamingOptions {
  totalSectors: number;
  innerRadiusMm: number;
  outerRadiusMm: number;
  channelBitLengthNm?: number;
  startAngleDegrees?: number;
  luminanceThreshold?: number;
  alphaThreshold?: number;
  randomSeed?: number;
  pitchLinear?: number;
  pitchQuadratic?: number;
  pitchCubic?: number;
  tone?: ToneProfile;
  useSampleReuse?: boolean;
  usableSectors?: number;
  /** The radius the edge of the picture stands for; without it, the radius the written part reaches. */
  sourceImageOuterRadiusMm?: number;
}
/** The options for a preset. */
export const presetOptions = (p: DvdPreset): StreamingOptions => ({
  totalSectors: p.totalSectors, usableSectors: resolveUsableSectors(p.totalSectors, p.usableSectors), innerRadiusMm: p.innerRadiusMm, outerRadiusMm: p.outerRadiusMm,
  pitchLinear: p.pitchLinear, pitchQuadratic: p.pitchQuadratic, pitchCubic: p.pitchCubic,
});
/** Sectors of the image that is written. */
export const streamSectors = (o: StreamingOptions) => o.usableSectors ?? o.totalSectors;
/** The radius the written part of the track reaches. */
export function outputOuterRadiusMm(o: StreamingOptions): number {
  const out = streamSectors(o), bit = (o.channelBitLengthNm ?? CHANNEL_BIT_NM) * 1e-6;
  if (out === o.totalSectors) return o.outerRadiusMm;
  return TrackGeometry.create(o.innerRadiusMm, o.outerRadiusMm, o.totalSectors * CHANNEL_BITS_PER_SECTOR * bit, o.pitchLinear ?? 0, o.pitchQuadratic ?? 0, o.pitchCubic ?? 0)
    .radiusAtArcLength(out * CHANNEL_BITS_PER_SECTOR * bit);
}
/** Throws unless the options describe a disc (DvdStreamingOptions.Validate). */
export function validateStreaming(o: StreamingOptions) {
  validatePitchCoefficients(o.pitchLinear ?? 0, o.pitchQuadratic ?? 0, o.pitchCubic ?? 0);
  if (o.tone) validateTone(o.tone);
  const out = streamSectors(o);
  if (!Number.isInteger(o.totalSectors) || !Number.isInteger(out) || o.totalSectors <= 0 || out <= 0 || out > o.totalSectors || out % SECTOR_COUNT !== 0) throw new RangeError('DVD streaming sector count must be a positive multiple of 16.');
  if (!Number.isFinite(o.innerRadiusMm) || !Number.isFinite(o.outerRadiusMm) || o.innerRadiusMm <= 0 || o.outerRadiusMm <= o.innerRadiusMm) throw new RangeError('DVD outer radius must be greater than its positive inner radius.');
  const bit = o.channelBitLengthNm ?? CHANNEL_BIT_NM;
  if (!Number.isFinite(bit) || bit <= 0) throw new RangeError('DVD channel-bit length must be positive.');
  if (!Number.isFinite(o.startAngleDegrees ?? 0)) throw new RangeError('The start angle must be a number.');
  if (o.sourceImageOuterRadiusMm !== undefined && (!Number.isFinite(o.sourceImageOuterRadiusMm) || o.sourceImageOuterRadiusMm <= 0)) throw new RangeError('Source image radius must be positive and finite.');
  // The whole curve is solved here, so that a pitch that cannot be resolved is found before anything is written.
  TrackGeometry.create(o.innerRadiusMm, o.outerRadiusMm, o.totalSectors * CHANNEL_BITS_PER_SECTOR * bit * 1e-6, o.pitchLinear ?? 0, o.pitchQuadratic ?? 0, o.pitchCubic ?? 0);
}
/** The writer's options for a part of a disc (DvdStreamingGenerator.CreateSolveOptions). */
export function createWriteOptions(o: StreamingOptions, startLba: number, fillSectors: number): WriteOptions {
  return {
    startLba, fillSectors, psnOffset: PSN_OFFSET, randomSeed: o.randomSeed ?? 1, zeroInitialPayload: false, useSampleReuse: o.useSampleReuse ?? true,
    mapping: {
      totalSectors: o.totalSectors, innerRadiusMm: o.innerRadiusMm, outerRadiusMm: o.outerRadiusMm, channelBitLengthNm: o.channelBitLengthNm ?? CHANNEL_BIT_NM,
      startAngleDegrees: o.startAngleDegrees ?? 0, clockwise: true, luminanceThreshold: o.luminanceThreshold ?? 128, alphaThreshold: o.alphaThreshold ?? 1, sampleEveryChannelBits: 1,
      pitchLinear: o.pitchLinear ?? 0, pitchQuadratic: o.pitchQuadratic ?? 0, pitchCubic: o.pitchCubic ?? 0, tone: o.tone, usableSectors: o.usableSectors,
      imageOuterRadiusMm: o.sourceImageOuterRadiusMm ?? (o.usableSectors !== undefined ? outputOuterRadiusMm(o) : undefined),
    },
  };
}

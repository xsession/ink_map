// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (c) 2026 Disc Image Studio contributors
//
// What a DVD image will look like on the disc, worked out from its bytes. This file is a TypeScript port of
// IsoReadbackRenderer.cs (DvdImageSolver/Solver) of Disc Image Studio
// (https://github.com/JiaFeiMiao-K-Cat/DiscImageStudio), ported for InkMap in 2026-12: the `simulate` command.
// Not ported: reading the image and its JSON sidecar from files and writing a PNG (the caller hands blocks in
// and gets grey values out), and the extra bytes of the "read compatibility" modes.
//
// How it works: some bytes of every sector are taken, unscrambled with the sector's mask, and looked up: 0xA5 is
// black, 0x92 is white, anything else is no tone and is left out. Each is painted at the spot of the disc where
// the middle of its word lies, found from the spiral in the same way as on writing, and a pixel that gets
// several shows their mean. This checks that an image holds a picture, and where, without a disc.

import { CHANNEL_BITS_PER_SECTOR, PAYLOAD_BYTES_PER_BLOCK, PAYLOAD_BYTES_PER_SECTOR, payloadChannelOffset, SECTOR_COUNT } from './ecc.ts';
import { scramblerMask } from './frame.ts';
import { TrackGeometry } from './geometry.ts';
import { roundEven } from './raster.ts';
import { luminanceOf } from './tone.ts';

/** Half of the 16-bit word the generator aims at. */
const CODE_WORD_CENTER = 8;

/** Which part of which disc to draw (IsoReadbackOptions). */
export interface ReadbackOptions {
  /** Sectors of the whole disc, as on writing. */
  totalSectors: number;
  /** The part of the image that holds the picture: both multiples of 16. */
  startLba: number;
  fillSectors: number;
  psnOffset: number;
  innerRadiusMm: number;
  outerRadiusMm: number;
  channelBitLengthNm: number;
  clockwise: boolean;
  /** Side of the picture drawn, 64 to 8192 pixels. */
  previewSize: number;
  /** Bytes looked at in every sector, 1 to 2048, evenly spread. */
  samplesPerSector: number;
  pitchLinear?: number;
  pitchQuadratic?: number;
  pitchCubic?: number;
  /** The radius the edge of the drawn picture stands for, when not the outer radius. */
  previewOuterRadiusMm?: number;
}
/** The drawn picture and figures about it (IsoReadbackSummary). */
export interface Readback {
  /** Grey values row by row, 0 black; where nothing was painted it is white. */
  data: Uint8Array<ArrayBuffer>;
  size: number;
  /** How many samples fell on each pixel. */
  counts: Int32Array;
  totalSamples: number;
  /** Samples that were one of the tones and fell inside the picture. */
  classifiedSamples: number;
  trackLengthMetres: number;
  trackPitchMicrometres: number;
  totalTurns: number;
  mappingMode: 'payload-scramble-classify-splat';
}

function validate(o: ReadbackOptions) {
  if (!(o.totalSectors >= SECTOR_COUNT)) throw new RangeError('Total sector count must cover at least one ECC Block.');
  if (!(o.fillSectors > 0) || o.fillSectors % SECTOR_COUNT !== 0 || o.startLba % SECTOR_COUNT !== 0 || o.startLba + o.fillSectors > o.totalSectors) throw new RangeError('The visible range must be ECC-Block aligned and fit inside the disc.');
  if (!Number.isFinite(o.channelBitLengthNm) || o.channelBitLengthNm <= 0) throw new RangeError('Channel-bit length must be positive.');
  if (!Number.isInteger(o.previewSize) || o.previewSize < 64 || o.previewSize > 8192) throw new RangeError('Preview size must be 64..8192 pixels.');
  if (!Number.isInteger(o.samplesPerSector) || o.samplesPerSector < 1 || o.samplesPerSector > PAYLOAD_BYTES_PER_SECTOR) throw new RangeError(`Preview samples per sector must be 1..${PAYLOAD_BYTES_PER_SECTOR}.`);
}

/**
 * Draws an image block by block, so that the image never has to be held as a whole: `add` every ECC block of the
 * visible range in any order, then `finish`.
 */
export class ReadbackRenderer {
  private options: ReadbackOptions;
  private spiral: TrackGeometry;
  private bitLengthMm: number;
  private levelSums: Int32Array;
  private counts: Int32Array;
  private classified = 0;
  constructor(options: ReadbackOptions) {
    validate(options);
    this.options = options; this.bitLengthMm = options.channelBitLengthNm * 1e-6;
    this.spiral = TrackGeometry.create(options.innerRadiusMm, options.outerRadiusMm, options.totalSectors * CHANNEL_BITS_PER_SECTOR * this.bitLengthMm,
      options.pitchLinear ?? 0, options.pitchQuadratic ?? 0, options.pitchCubic ?? 0);
    this.levelSums = new Int32Array(options.previewSize * options.previewSize); this.counts = new Int32Array(this.levelSums.length);
  }
  /** One ECC block: `block` holds the 32768 bytes of the image from sector `blockStartLba` on. */
  add(blockStartLba: number, block: Uint8Array) {
    const o = this.options;
    if (block.length !== PAYLOAD_BYTES_PER_BLOCK) throw new RangeError(`A block holds ${PAYLOAD_BYTES_PER_BLOCK} bytes.`);
    if (blockStartLba % SECTOR_COUNT !== 0 || blockStartLba < o.startLba || blockStartLba + SECTOR_COUNT > o.startLba + o.fillSectors) throw new RangeError('The block is outside the visible range.');
    const size = o.previewSize, centre = (size - 1) / 2.0, direction = o.clockwise ? -1.0 : 1.0, samples = o.samplesPerSector;
    const byteStep = PAYLOAD_BYTES_PER_SECTOR / samples, previewOuter = o.previewOuterRadiusMm ?? o.outerRadiusMm;
    for (let sector = 0; sector < SECTOR_COUNT; sector++) {
      const mask = scramblerMask(blockStartLba + sector + o.psnOffset), offset = sector * PAYLOAD_BYTES_PER_SECTOR;
      for (let sample = 0; sample < samples; sample++) {
        let byteIndex = Math.trunc((sample + 0.5) * byteStep);
        if (byteIndex >= PAYLOAD_BYTES_PER_SECTOR) byteIndex = PAYLOAD_BYTES_PER_SECTOR - 1;
        const level = luminanceOf(block[offset + byteIndex] ^ mask[byteIndex]);
        if (level < 0) continue;
        // The middle of the word, as the generator aimed: without the half word the spot would be eight channel
        // bits off, about a micrometre of track.
        const globalBit = blockStartLba * CHANNEL_BITS_PER_SECTOR + payloadChannelOffset(offset + byteIndex) + CODE_WORD_CENTER;
        const [radius, trackAngle] = this.spiral.atArcLengthFast(globalBit * this.bitLengthMm);
        const polar = direction * trackAngle, pixelRadius = centre * radius / previewOuter;
        const pixelX = roundEven(centre + pixelRadius * Math.cos(polar)), pixelY = roundEven(centre - pixelRadius * Math.sin(polar));
        if (!(pixelX >= 0 && pixelX < size && pixelY >= 0 && pixelY < size)) continue;
        const at = pixelY * size + pixelX;
        this.levelSums[at] += level; this.counts[at]++; this.classified++;
      }
    }
  }
  /** The picture of all that was added. */
  finish(): Readback {
    const o = this.options, data = new Uint8Array(this.counts.length).fill(255);
    for (let i = 0; i < data.length; i++) { const count = this.counts[i]; if (count) data[i] = Math.floor((this.levelSums[i] + (count >> 1)) / count); }
    return {
      data, size: o.previewSize, counts: this.counts, totalSamples: o.fillSectors * o.samplesPerSector, classifiedSamples: this.classified,
      trackLengthMetres: this.spiral.trackLengthMm / 1000.0, trackPitchMicrometres: this.spiral.trackPitchMm * 1000.0, totalTurns: this.spiral.totalAngleRadians / (2 * Math.PI),
      mappingMode: 'payload-scramble-classify-splat',
    };
  }
}
/**
 * Draws the visible range of an image (IsoReadbackRenderer.Render). `readBlock` gives the 32768 bytes of the
 * image from a sector on; it is asked for every ECC block of the range, in order.
 */
export function renderReadback(readBlock: (blockStartLba: number) => Uint8Array, options: ReadbackOptions): Readback {
  const renderer = new ReadbackRenderer(options);
  for (let lba = options.startLba; lba < options.startLba + options.fillSectors; lba += SECTOR_COUNT) renderer.add(lba, readBlock(lba));
  return renderer.finish();
}

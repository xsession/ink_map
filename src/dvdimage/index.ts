// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (c) 2026 Disc Image Studio contributors
//
// A picture on the data side of a DVD: the two calls another part of InkMap needs. The engine behind them is a
// TypeScript port of the DVD path of Disc Image Studio (https://github.com/JiaFeiMiao-K-Cat/DiscImageStudio);
// this file stands for DvdImageGenerator.cs (DiscImageStudio.Dvd) and for the `simulate` command of Program.cs
// (DvdImageSolver), without their files, sidecars and progress reports. Ported for InkMap in 2026-12.
//
// How it is used: `dvdImage(picture)` gives the image of a whole DVD, 32768 bytes at a time, to be written to a
// file or straight to a burner as a plain data track (2048-byte sectors from sector 0; there is no file system on
// it). `simulate(blocks)` takes such blocks back and draws what the disc will show. Both take the same options;
// with none, the disc is the 120 mm single-layer DVD that Disc Image Studio assumes by default.

import { PAYLOAD_BYTES_PER_BLOCK, PAYLOAD_BYTES_PER_SECTOR, SECTOR_COUNT } from './ecc.ts';
import { ReadbackRenderer, type Readback, type ReadbackOptions } from './readback.ts';
import { CHANNEL_BIT_NM, createWriteOptions, DVD5, outputOuterRadiusMm, presetOptions, PSN_OFFSET, rasterBlocks, streamSectors, validateStreaming, type StreamingOptions, type WriteSummary } from './writer.ts';

export * from './ecc.ts';
export * from './efm.ts';
export * from './efmtables.ts';
export * from './frame.ts';
export * from './geometry.ts';
export * from './mapper.ts';
export * from './netrandom.ts';
export * from './raster.ts';
export * from './readback.ts';
export * from './tone.ts';
export * from './writer.ts';

/** A square picture in grey values, the whole disc across, row by row; 0 is black. */
export interface Grey { data: Uint8Array; size: number }

/** The disc and, when not all of it is wanted, the part: anything left out is that of the default DVD. */
export interface DvdImageOptions extends Partial<StreamingOptions> {
  /** The first sector to give, a multiple of 16; 0 without it. */
  startSector?: number;
  /** How many sectors to give, a multiple of 16; without it, all from `startSector` to the end. */
  sectors?: number;
}
/** The options with the default DVD filled in where nothing is said. */
export function dvdOptions(options: DvdImageOptions = {}): StreamingOptions {
  const { startSector: _start, sectors: _count, ...disc } = options, base = presetOptions(DVD5);
  // A disc of another size has its own count of sectors that can be written, unless that is said too.
  if (disc.totalSectors !== undefined && disc.usableSectors === undefined) base.usableSectors = undefined;
  return { ...base, ...disc };
}
/** How many sectors `dvdImage` gives for these options: the size of the image file is this times 2048. */
export function dvdImageSectors(options: DvdImageOptions = {}): number {
  const all = streamSectors(dvdOptions(options)), start = options.startSector ?? 0;
  return options.sectors ?? all - start;
}
/**
 * The DVD image for a picture, in pieces of 32768 bytes (16 sectors) in the order of the file. Dark parts of the
 * picture (grey below 128) will look dark on the disc, light parts light. Every piece is a new array; nothing of
 * the image is kept, so a whole disc of 4.7 GB can be passed on as it comes. To make only a part, give
 * `startSector` and `sectors`: the pieces are the same as those of the whole image at that place. (Only where the
 * picture does not reach, which cannot happen unless `sourceImageOuterRadiusMm` is made smaller than the disc, the
 * filling random bytes are numbered from the first piece given, as in the original.)
 */
export function dvdImage(picture: Grey, options: DvdImageOptions = {}): Generator<Uint8Array<ArrayBuffer>, WriteSummary, void> {
  const disc = dvdOptions(options);
  validateStreaming(disc);
  if (!Number.isInteger(picture.size) || picture.size < 2 || picture.data.length !== picture.size * picture.size) throw new RangeError('The picture must be square and hold size × size grey values.');
  const start = options.startSector ?? 0;
  return rasterBlocks({ data: picture.data, width: picture.size, height: picture.size }, createWriteOptions(disc, start, dvdImageSectors(options)));
}

/** How a simulated disc is drawn. */
export interface SimulateOptions extends DvdImageOptions {
  /** Side of the drawn picture in pixels, 64 to 8192; 1024 without it. */
  previewSize?: number;
  /** Bytes looked at in every sector, 1 to 2048; 16 without it. */
  samplesPerSector?: number;
}
/** The read-back options that belong to the options an image was made with. */
export function readbackOptions(options: SimulateOptions = {}): ReadbackOptions {
  const disc = dvdOptions(options);
  return {
    totalSectors: disc.totalSectors, startLba: options.startSector ?? 0, fillSectors: dvdImageSectors(options), psnOffset: PSN_OFFSET,
    innerRadiusMm: disc.innerRadiusMm, outerRadiusMm: disc.outerRadiusMm, channelBitLengthNm: disc.channelBitLengthNm ?? CHANNEL_BIT_NM, clockwise: true,
    previewSize: options.previewSize ?? 1024, samplesPerSector: options.samplesPerSector ?? 16,
    pitchLinear: disc.pitchLinear, pitchQuadratic: disc.pitchQuadratic, pitchCubic: disc.pitchCubic,
    // The edge of the drawn picture stands for the same radius as the edge of the picture that was written.
    previewOuterRadiusMm: disc.sourceImageOuterRadiusMm ?? (disc.usableSectors !== undefined ? outputOuterRadiusMm(disc) : undefined),
  };
}
/**
 * What an image will show on the disc. `blocks` are the pieces `dvdImage` gave (or the same bytes read back from
 * a file, 32768 at a time), beginning at `startSector`; the options must be those the image was made with. The
 * answer is a square of grey values, white where the track does not come, with a count of samples for each pixel.
 * A start angle is not turned back: the drawn picture shows the track as it lies from angle 0.
 */
export function simulate(blocks: Iterable<Uint8Array>, options: SimulateOptions = {}): Readback {
  const o = readbackOptions(options), renderer = new ReadbackRenderer(o);
  let lba = o.startLba;
  for (const block of blocks) {
    if (block.length !== PAYLOAD_BYTES_PER_BLOCK) throw new RangeError(`Every piece must hold ${PAYLOAD_BYTES_PER_BLOCK} bytes (${SECTOR_COUNT} sectors of ${PAYLOAD_BYTES_PER_SECTOR}).`);
    if (lba >= o.startLba + o.fillSectors) break;
    renderer.add(lba, block); lba += SECTOR_COUNT;
  }
  return renderer.finish();
}

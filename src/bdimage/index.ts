// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (c) 2026 Disc Image Studio contributors
//
// The entry to the Blu-ray picture path: one function that turns a picture into the chunks of an image, and one
// that shows what such chunks will look like on the disc. Ported for InkMap in 2026-12 from Disc Image Studio
// (https://github.com/JiaFeiMiao-K-Cat/DiscImageStudio); it stands for what BluRayDiscModule.cs (`bd-generate`
// with its defaults) and RenderReadback of BluRayPreviewRenderer.cs do there. The work is in the files beside it.

export * from './channel.ts';
export * from './ecc.ts';
export * from './generate.ts';
export * from './mapping.ts';
export * from './params.ts';
export * from './preview.ts';
export * from './scramble.ts';

import { iso } from './generate.ts';
import type { Grey } from './mapping.ts';
import { BD, CLUSTER, CLUSTER_SECTORS, SECTOR, checkParams, outputSectors, type BdParams } from './params.ts';
import { readback, type Preview } from './preview.ts';

export interface BdImageOptions {
  /** The disc; without it a 25 GB BD-R as Disc Image Studio assumes it. */
  disc?: BdParams;
  /** Swaps which of the two bytes stands for dark. */
  invert?: boolean;
  /** A part of the image: the first sector (a multiple of 32) and how many (a multiple of 32). */
  startSector?: number; sectors?: number;
}
/** Sectors of the whole image for these options; each has 2048 bytes. */
export function bdImageSectors(options: BdImageOptions = {}): number {
  const disc = options.disc ?? BD;
  checkParams(disc);
  return outputSectors(disc);
}
/**
 * The image for a picture, as chunks of 65536 bytes (32 sectors) that follow each other in the file. Without
 * `startSector` and `sectors` it is the whole image, 25 GB for a whole disc, so write each chunk away as it comes.
 */
export function bdImage(picture: Grey, options: BdImageOptions = {}): Generator<Uint8Array> {
  return iso(picture, options.disc ?? BD, { invert: options.invert, startSector: options.startSector, sectorCount: options.sectors });
}
/**
 * What chunks of an image will look like on the disc, as a square picture `size` pixels across (64..8192):
 * black where the byte for dark lies, white for light, grey where there is something else or where the chunks
 * given do not reach. The chunks are those of `bdImage` with the same options, held in memory for this, so give a
 * part or a small test disc; for a whole image on disk use `readback` with a function that reads a sector.
 */
export function simulate(chunks: Iterable<Uint8Array>, size: number, options: BdImageOptions = {}): Preview {
  const disc = options.disc ?? BD, start = options.startSector ?? 0, all = [...chunks];
  if (start % CLUSTER_SECTORS !== 0 || all.some(chunk => chunk.length !== CLUSTER)) throw new RangeError('The chunks must be whole clusters of 65536 bytes that begin on a cluster.');
  const view = readback(sector => {
    const chunk = all[Math.floor((sector - start) / CLUSTER_SECTORS)], at = ((sector - start) % CLUSTER_SECTORS) * SECTOR;
    return sector < start || !chunk ? null : chunk.subarray(at, at + SECTOR);
  }, disc, size);
  // The picture shows the byte for dark as black, also when the two bytes were swapped.
  if (options.invert) for (let i = 0; i < view.data.length; i++) if (view.covered[i] && view.data[i] !== 128) view.data[i] = 255 - view.data[i];
  return view;
}

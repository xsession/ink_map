// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (c) 2026 Disc Image Studio contributors
//
// A picture on the data side of a Blu-ray disc, written as a plain image of its sectors. A TypeScript port of the
// path that `bd-generate --input <picture> --output <file.iso>` of Disc Image Studio
// (https://github.com/JiaFeiMiao-K-Cat/DiscImageStudio) takes with its defaults: BluRayDiscModule.cs,
// BluRayImageGenerator.cs, BluRayIsoGenerator.cs (the plan without a file system) and BluRayStreamingGenerator.cs.
// Ported for InkMap in 2026-12. Left out are the file system with the user's files, the colour artwork, the tone
// profiles other than plain two-level, the side file with the parameters, and the worker threads: the clusters
// come one after the other.
//
// How it works: without files the image has no file system at all. Every sector of it is picture: for each cluster
// of 32 sectors the bytes that should stand on the disc are worked out (see mapping.ts) and then turned over with
// the mask that the drive will apply again while writing (see scramble.ts). A whole disc is 25 GB, so the image
// is handed out cluster by cluster and never held as a whole.

import { ImageMapping, type Grey } from './mapping.ts';
import { BD, CLUSTER, CLUSTER_SECTORS, SECTOR, checkParams, outputSectors, physicalSector, type BdParams } from './params.ts';
import { mask } from './scramble.ts';

/** Fills the 65536 bytes of the cluster that begins at `firstSector` with the bytes wanted on the disc. */
export type ClusterFill = (firstSector: number, cluster: Uint8Array) => void;
/** A part of the image: it begins on a cluster and holds whole clusters. Without it the whole image is meant. */
export interface SectorRange { startSector?: number; sectorCount?: number }

function checkRange(p: BdParams, range: SectorRange): [start: number, count: number] {
  checkParams(p);
  const start = range.startSector ?? 0, count = range.sectorCount ?? outputSectors(p) - start;
  if (!Number.isInteger(start) || !Number.isInteger(count) || start < 0 || start % 32 !== 0 || count <= 0 || count % 32 !== 0 || start >= outputSectors(p) || count > outputSectors(p) - start)
    throw new RangeError('BD range must be inside the disc, start on a 32-sector boundary, and contain a positive multiple of 32 sectors.');
  return [start, count];
}
/**
 * The sectors of an image, cluster by cluster: `fill` says what should stand on the disc, and what is handed out
 * is what has to be given to the drive for that. Every cluster is a new array of 65536 bytes.
 */
export function* clusters(p: BdParams, fill: ClusterFill, range: SectorRange = {}): Generator<Uint8Array> {
  const [start, count] = checkRange(p, range);
  for (let first = start; first < start + count; first += CLUSTER_SECTORS) {
    const cluster = new Uint8Array(CLUSTER), m = mask(physicalSector(p, first));
    fill(first, cluster);
    // The drive resets its scrambler to the same seed for every sector of a cluster.
    for (let sector = 0; sector < CLUSTER_SECTORS; sector++) {
      const at = sector * SECTOR;
      for (let i = 0; i < SECTOR; i++) cluster[at + i] ^= m[i];
    }
    yield cluster;
  }
}

export interface IsoOptions extends SectorRange {
  /** Swaps the two bytes: dark spots get the byte for long runs, light ones the byte for short runs. */
  invert?: boolean;
  /** The radius that the edge of the picture stands for; without it, the end of the written track. */
  imageOuter?: number;
}
/**
 * The image for a picture, as chunks of 65536 bytes that follow each other in the file; there are
 * `contentLength(p) / 65536` of them unless a range is asked for. The picture covers the whole disc, a grey value
 * below 128 is dark. Burn the image without spare areas, so that sector 0 lands at the start of the data zone.
 */
export function iso(g: Grey, p: BdParams = BD, options: IsoOptions = {}): Generator<Uint8Array> {
  const mapping = new ImageMapping(p, g, options.invert ?? false, options.imageOuter);
  return clusters(p, (first, cluster) => mapping.fillCluster(first, cluster), options);
}
/** What the image for these parameters is, in the words of the summary that Disc Image Studio prints. */
export function summary(p: BdParams, invert = false): string {
  checkParams(p);
  const sectors = outputSectors(p);
  return `BD full-area drawing, no filesystem: ${sectors * SECTOR} bytes, ${sectors} sectors; 0 inner files; drawing sectors 0..${sectors - 1}; ${invert ? 'dark-to-6T / light-to-3T' : 'dark-to-3T / light-to-6T'} run-count bias.`;
}

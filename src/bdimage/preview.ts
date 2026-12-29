// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (c) 2026 Disc Image Studio contributors
//
// What a Blu-ray picture will look like, without a disc. A TypeScript port of RenderProjection and RenderReadback
// of src/DiscImageStudio.App/Services/BluRayPreviewRenderer.cs of Disc Image Studio
// (https://github.com/JiaFeiMiao-K-Cat/DiscImageStudio), ported for InkMap in 2026-12. Its calibration and colour
// previews are left out, and where the original writes a PNG file this hands back the grey values.
//
// Black stands for the byte AA and white for 44; grey for anything else. This shows which of the two bytes lies
// where, not how bright a real disc will be, and it models neither error correction nor modulation.

import { CHANNEL_OFFSETS, ImageMapping, PHYSICAL_ORDER, SIX_T, THREE_T, type Grey } from './mapping.ts';
import { CLUSTER, CLUSTER_SECTORS, FIRST_PSN, SECTOR, TrackGeometry, UNIT_BITS, bitDecrement, checkParams, ieeeRemainder, outputOuterRadius, outputSectors, type BdParams } from './params.ts';
import { mask } from './scramble.ts';

/** A square picture of the disc. `covered` is 1 where a pixel lies on the written ring and 0 at the hub and outside. */
export interface Preview extends Grey { covered: Uint8Array }
const UNKNOWN = 128, BATCH = 262_144;

/** Finds for a pixel of the preview the sector position on the turn of the spiral that runs nearest to it. */
class PixelProjection {
  private p: BdParams;
  private size: number;
  private mmPerPixel: number;
  private outer: number;
  private growth: number;
  private innerPrimitive: number;
  private sectorsPerMm: number;
  private angleOffset: number;
  /** The sector position that `find` last found. */
  sector = 0;

  constructor(p: BdParams, size: number) {
    const geometry = new TrackGeometry(p);
    this.p = p; this.size = size;
    this.outer = outputOuterRadius(p);
    this.mmPerPixel = this.outer * 2 / size;
    this.growth = geometry.pitchMicrometers / (2 * Math.PI * 1000);
    this.innerPrimitive = this.primitive(p.inner);
    this.sectorsPerMm = p.totalSectors / geometry.trackLength;
    this.angleOffset = p.startAngle % 360 * Math.PI / 180;
  }
  private primitive(radius: number) {
    const b = this.growth;
    return (radius * Math.sqrt(radius * radius + b * b) + b * b * Math.asinh(radius / b)) / (2 * b);
  }
  /** False for a pixel at the hub or beyond the written ring. */
  find(pixelX: number, pixelY: number): boolean {
    const p = this.p, x = (pixelX + 0.5 - this.size / 2.0) * this.mmPerPixel, y = (this.size / 2.0 - pixelY - 0.5) * this.mmPerPixel;
    const radius = Math.sqrt(x * x + y * y);
    this.sector = 0;
    if (radius < p.inner || radius >= this.outer) return false;
    // The spiral passes this radius at some angle; the pixel lies a part of a turn away from it.
    const spiralAngle = this.angleOffset - (radius - p.inner) / this.growth;
    const difference = ieeeRemainder(Math.atan2(y, x) - spiralAngle, 2 * Math.PI);
    const nearest = radius - difference * this.growth;
    if (nearest < p.inner || nearest >= this.outer) return false;
    this.sector = Math.min(Math.max((this.primitive(nearest) - this.innerPrimitive) * this.sectorsPerMm, 0), bitDecrement(outputSectors(p)));
    return true;
  }
}
function check(p: BdParams, size: number) {
  checkParams(p);
  if (!Number.isInteger(size) || size < 64 || size > 8192) throw new RangeError('BD preview size must be 64..8192 pixels.');
}

/**
 * The picture as it is laid on the disc, before any image is made: every pixel of the preview is led to the
 * nearest turn of the track, and the picture is asked there, as it is when the image is made.
 */
export function projection(g: Grey, p: BdParams, size: number, invert = false): Preview {
  check(p, size);
  const mapping = new ImageMapping(p, g), geometry = mapping.geometry, pixels = new PixelProjection(p, size);
  const data = new Uint8Array(size * size), covered = new Uint8Array(size * size);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      if (!pixels.find(x, y)) continue;
      geometry.locate(pixels.sector);
      const dark = mapping.sample(geometry.radius * Math.cos(geometry.angle), geometry.radius * Math.sin(geometry.angle)) < 128;
      data[y * size + x] = dark !== invert ? 0 : 255; covered[y * size + x] = 1;
    }
  return { data, size, covered };
}

/** The user byte of a cluster whose middle lies nearest to a place given in channel bits from the start of the unit. */
function nearestCell(channel: number): number {
  let low = 0, high = CLUSTER - 1;
  while (low < high) {
    const mid = low + ((high - low) >> 1);
    if (CHANNEL_OFFSETS[PHYSICAL_ORDER[mid]] < channel) low = mid + 1; else high = mid;
  }
  if (low > 0 && channel - CHANNEL_OFFSETS[PHYSICAL_ORDER[low - 1]] < CHANNEL_OFFSETS[PHYSICAL_ORDER[low]] - channel) low--;
  return PHYSICAL_ORDER[low];
}
/**
 * What a finished image holds: for every pixel of the preview the user byte that lies nearest on the disc is
 * read from the image, the mask of the drive is applied, and AA is painted black, 44 white and all else grey.
 * Checksums, parity, addresses and sync have no byte in the image, so the nearest user byte stands for them.
 *
 * `read(sector)` gives the 2048 bytes of a sector of the image, or null where the image has none (the original
 * insists on a whole image; here a part can be looked at, and the rest stays grey). It is asked for one sector at
 * a time, in rising order within each batch of pixels. Sectors outside `drawingStart`..`drawingEnd` are painted grey.
 */
export function readback(read: (sector: number) => Uint8Array | null, p: BdParams, size: number, drawingStart = 0, drawingEnd = outputSectors(p)): Preview {
  check(p, size);
  if (drawingStart >= drawingEnd || drawingEnd > outputSectors(p)) throw new RangeError('The drawing range must lie inside the disc.');
  const pixels = new PixelProjection(p, size), data = new Uint8Array(size * size), covered = new Uint8Array(size * size);
  // Offsets into the image reach 25 GB, more than 32 bits, so they are kept as doubles.
  const offsets = new Float64Array(Math.min(size * size, BATCH)), targets = new Int32Array(offsets.length);
  let count = 0;
  const flush = () => {
    const order = Array.from({ length: count }, (_, i) => i).sort((a, b) => offsets[a] - offsets[b]);
    let loaded = -1, buffer: Uint8Array | null = null;
    for (const i of order) {
      const sector = Math.floor(offsets[i] / SECTOR), byteOffset = offsets[i] % SECTOR;
      if (sector !== loaded) { buffer = read(sector); loaded = sector; }
      if (!buffer) { data[targets[i]] = UNKNOWN; continue; }
      const value = buffer[byteOffset] ^ mask(FIRST_PSN + sector)[byteOffset];
      data[targets[i]] = value === THREE_T ? 0 : value === SIX_T ? 255 : UNKNOWN;
    }
    count = 0;
  };
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      if (!pixels.find(x, y)) continue;
      const pixel = y * size + x, sector = pixels.sector;
      covered[pixel] = 1;
      if (sector < drawingStart || sector >= drawingEnd) { data[pixel] = UNKNOWN; continue; }
      const clusterPosition = sector / CLUSTER_SECTORS, cluster = Math.trunc(clusterPosition);
      const channel = (clusterPosition - cluster) * UNIT_BITS;
      offsets[count] = cluster * CLUSTER + nearestCell(channel); targets[count++] = pixel;
      if (count === BATCH) flush();
    }
  flush();
  return { data, size, covered };
}

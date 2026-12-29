// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (c) 2026 Disc Image Studio contributors
//
// From a picture to the bytes of a cluster. A TypeScript port of BluRayImageMapping.cs (BluRayGray8Raster,
// BluRayImagePayloadMapping and its PayloadLayout) and BluRayRunLengthMapping.cs of Disc Image Studio
// (https://github.com/JiaFeiMiao-K-Cat/DiscImageStudio), ported for InkMap in 2026-12. Of the original only the
// square raster with the built-in two-tone mapping is here: no procedural patterns, no other mappings, and no
// clipping to a ring, which its calibration uses.
//
// How it works: every byte of user data has a known place in the cluster as a drive records it, after the
// checksums, the interleave, the address bytes, the balancing bits and the sync are counted in. That place is a
// distance along the track, so it has a radius and an angle, and the picture is asked for its grey value there.
// A dark spot gets the byte AA, which a drive turns mostly into marks and spaces three channel bits long; a light
// spot gets 44, which gives mostly six. The two look different on the disc. Which of them looks darker on a
// given disc is not known beforehand; `invert` swaps them.

import { CLUSTER, CLUSTER_SECTORS, FIRST_PSN, SECTOR, TrackGeometry, UNIT_BITS, checkParams, outputOuterRadius, type BdParams } from './params.ts';

/** A square picture in grey values, the whole disc across; 0 is black. */
export interface Grey { data: Uint8Array; size: number }
/** The byte, as it stands on the disc after scrambling, that favours runs of three channel bits, and of six. */
export const THREE_T = 0xaa, SIX_T = 0x44;

/** Turns grey values into the two bytes in place: below 128 is dark. */
export function mapLuminances(values: Uint8Array, invert = false) {
  const dark = invert ? SIX_T : THREE_T, light = invert ? THREE_T : SIX_T;
  for (let i = 0; i < values.length; i++) values[i] = values[i] < 128 ? dark : light;
}

// ---- where the bytes of a cluster lie ---------------------------------------------------------
/** The middle of a user byte as channel bits from the start of its recording unit. `index` counts through the cluster. */
function channelOffset(index: number): number {
  // Four bytes of checksum follow each sector before the columns of the long distance code are cut.
  const serial = Math.trunc(index / SECTOR) * 2052 + index % SECTOR, column = Math.trunc(serial / 216), row = serial % 216;
  const frame = 2 * row + column % 2, ldcColumn = ((column >> 1) + 152 - (row * 3) % 152) % 152;
  // One address byte follows each of the first three groups of 38 bytes.
  const eccColumn = ldcColumn + Math.trunc(ldcColumn / 38), midpoint = eccColumn * 8 + 4;
  const dc = midpoint < 25 ? 0 : 1 + Math.trunc((midpoint - 25) / 45);
  return 2760 + frame * 1932 + 30 + (midpoint + dc) * 1.5;
}
/** For every user byte of a cluster, the middle of its place in channel bits. The same for every cluster. */
export const CHANNEL_OFFSETS: Float64Array = Float64Array.from({ length: CLUSTER }, (_, index) => channelOffset(index));
/** The user bytes of a cluster in the order in which they lie along the track. No two share a place. */
export const PHYSICAL_ORDER: Int32Array = Int32Array.from({ length: CLUSTER }, (_, index) => index).sort((left, right) => CHANNEL_OFFSETS[left] - CHANNEL_OFFSETS[right]);
/** The places of the bytes in that order, so that a walk along the track reads them one after the other. */
const ORDERED_OFFSETS: Float64Array = Float64Array.from(PHYSICAL_ORDER, payload => CHANNEL_OFFSETS[payload]);
/** Bytes that are sampled together along one tangent. */
const ARC = 64;
/** Half the longest stretch of track that one such group covers, in channel bits. */
const MAX_HALF_SPAN = (() => {
  let most = -Infinity;
  for (let i = 0; i < CLUSTER / ARC; i++) most = Math.max(most, (CHANNEL_OFFSETS[PHYSICAL_ORDER[(i + 1) * ARC - 1]] - CHANNEL_OFFSETS[PHYSICAL_ORDER[i * ARC]]) * 0.5);
  return most;
})();

export interface BytePosition {
  sector: number; byteOffset: number;
  /** The physical sector number of the sector. */
  psn: number;
  /** The recording frame (0..495) and the byte within its 152 code bytes and within its 155 bytes. */
  frame: number; ldcColumn: number; eccColumn: number;
  /** The middle of the byte in channel bits from the start of the data zone. */
  channel: number;
  /** Where that is on the disc: millimetres from the middle, and the angle in radians. */
  radius: number; angle: number;
}

// ---- how far a sample holds -------------------------------------------------------------------
/** How far the track can run before it may have left a distance `edge`, with a speed `tangent` towards the edge and a bound on its bending. */
function safeTravel(edge: number, tangent: number, curvature: number): number {
  if (edge <= 0) return 0;
  // Solve k·s² + v·s < distance, in the form that loses no digits for either sign of v.
  const root = Math.sqrt(tangent * tangent + 4 * curvature * edge);
  return tangent >= 0 ? 2 * edge / (root + tangent) : (root - tangent) / (2 * curvature);
}

/** A picture laid on one disc: gives the bytes for a sector or for a whole cluster, before scrambling. */
export class ImageMapping {
  readonly params: BdParams;
  readonly geometry: TrackGeometry;
  readonly invert: boolean;
  /** Pixels of the picture in a millimetre of disc. */
  readonly scale: number;
  private grey: Grey;
  /** Millimetres of track for which the last sample of `sampleWithTravel` surely holds. */
  private travel = 0;

  /**
   * `imageOuter` is the radius that the edge of the picture stands for; without it the picture reaches as far as
   * the written part of the track.
   */
  constructor(p: BdParams, g: Grey, invert = false, imageOuter?: number) {
    checkParams(p);
    if (!Number.isInteger(g.size) || g.size <= 0 || g.data.length !== g.size * g.size) throw new RangeError('A grey picture needs exactly size × size bytes.');
    const outer = imageOuter ?? outputOuterRadius(p);
    if (!Number.isFinite(outer) || outer <= 0) throw new RangeError('Image outer radius must be positive.');
    this.params = p; this.grey = g; this.invert = invert;
    this.geometry = new TrackGeometry(p);
    this.scale = g.size / (2 * outer);
  }

  /** The grey value at a point of the disc in millimetres, y upwards. Outside the picture it is white. */
  sample(xMm: number, yMm: number): number {
    const size = this.grey.size, x = size / 2.0 + xMm * this.scale, y = size / 2.0 - yMm * this.scale;
    if (x < 0 || y < 0 || x >= size || y >= size) return 255;
    return this.grey.data[Math.trunc(y) * size + Math.trunc(x)];
  }
  /** The same, and leaves in `travel` how far along the track the value surely stays the same. */
  private sampleWithTravel(xMm: number, yMm: number, tangentX: number, tangentY: number, curvature: number, margin: number, tangentMargin: number): number {
    const size = this.grey.size, scale = this.scale, x = size / 2.0 + xMm * scale, y = size / 2.0 - yMm * scale;
    // The picture's y points down, against the y of the tangent.
    tangentY = -tangentY;
    if (x < 0 || y < 0 || x >= size || y >= size) {
      // Outside the picture all is white: it is enough to stay beyond one edge.
      let travel = 0;
      if (x < 0) travel = Math.max(travel, safeTravel(-x / scale - margin, tangentX + tangentMargin, curvature));
      if (x >= size) travel = Math.max(travel, safeTravel((x - size) / scale - margin, -tangentX + tangentMargin, curvature));
      if (y < 0) travel = Math.max(travel, safeTravel(-y / scale - margin, tangentY + tangentMargin, curvature));
      if (y >= size) travel = Math.max(travel, safeTravel((y - size) / scale - margin, -tangentY + tangentMargin, curvature));
      this.travel = travel;
      return 255;
    }
    const ix = Math.trunc(x), iy = Math.trunc(y);
    const left = (x - ix) / scale - margin, right = (ix + 1.0 - x) / scale - margin, top = (y - iy) / scale - margin, bottom = (iy + 1.0 - y) / scale - margin;
    if (left <= 0 || right <= 0 || top <= 0 || bottom <= 0) { this.travel = 0; return this.grey.data[iy * size + ix]; }
    // Inside a pixel the value holds until the nearest of its four edges may be reached.
    this.travel = Math.min(
      Math.min(safeTravel(left, -tangentX + tangentMargin, curvature), safeTravel(right, tangentX + tangentMargin, curvature)),
      Math.min(safeTravel(top, -tangentY + tangentMargin, curvature), safeTravel(bottom, tangentY + tangentMargin, curvature)));
    return this.grey.data[iy * size + ix];
  }

  /** Where a byte of user data lies once a drive has recorded it. */
  position(sector: number, byteOffset: number): BytePosition {
    if (!Number.isInteger(sector) || sector < 0 || sector >= this.params.totalSectors) throw new RangeError('The sector is outside the disc.');
    if (!Number.isInteger(byteOffset) || byteOffset < 0 || byteOffset >= SECTOR) throw new RangeError('A sector has 2048 bytes.');
    const serial = (sector % 32) * 2052 + byteOffset, column = Math.trunc(serial / 216), row = serial % 216;
    const frame = 2 * row + column % 2, ldcColumn = ((column >> 1) + 152 - (row * 3) % 152) % 152, eccColumn = ldcColumn + Math.trunc(ldcColumn / 38);
    const midpoint = eccColumn * 8 + 4, dc = midpoint < 25 ? 0 : 1 + Math.trunc((midpoint - 25) / 45);
    const channel = Math.trunc(sector / 32) * UNIT_BITS + 2760 + frame * 1932 + 30 + (midpoint + dc) * 1.5;
    this.geometry.locate(channel / (UNIT_BITS / 32.0));
    return { sector, byteOffset, psn: FIRST_PSN + sector, frame, ldcColumn, eccColumn, channel, radius: this.geometry.radius, angle: this.geometry.angle };
  }

  /** Fills the 2048 bytes of one sector, each from the picture at the byte's own place. */
  fillSector(sector: number, destination: Uint8Array) {
    if (destination.length !== SECTOR) throw new RangeError('A Blu-ray payload contains exactly 2048 bytes.');
    if (!Number.isInteger(sector) || sector < 0 || sector >= this.params.totalSectors) throw new RangeError('The sector is outside the disc.');
    const geometry = this.geometry, first = (sector % 32) * SECTOR, clusterBase = Math.trunc(sector / 32) * UNIT_BITS;
    for (let offset = 0; offset < SECTOR; offset++) {
      geometry.locate((clusterBase + CHANNEL_OFFSETS[first + offset]) / (UNIT_BITS / 32.0));
      destination[offset] = this.sample(geometry.radius * Math.cos(geometry.angle), geometry.radius * Math.sin(geometry.angle));
    }
    mapLuminances(destination, this.invert);
  }

  /**
   * Fills the 65536 bytes of a whole cluster with the same result as 32 calls of `fillSector`, but much faster:
   * the bytes are walked in the order in which they lie along the track, and a grey value is kept for as long
   * as the track surely stays in the same pixel. Returns false, having written nothing, where the spiral or the
   * picture is such that the bounds do not hold; then `fillSector` has to do it.
   */
  tryFillCluster(firstSector: number, destination: Uint8Array): boolean {
    const geometry = this.geometry;
    if (!geometry.supportsPixelReuse || geometry.reuseMargin >= 1 / (this.scale * 16)) return false;
    if (firstSector % 32 !== 0 || firstSector < 0 || firstSector >= this.params.totalSectors || destination.length !== CLUSTER)
      throw new RangeError('A complete aligned image cluster is required.');
    const clusterBase = Math.trunc(firstSector / 32) * UNIT_BITS, margin = geometry.reuseMargin, mmPerBit = geometry.mmPerBit;
    const curvature = geometry.reuseCurvature, tangentMargin = geometry.reuseTangentMargin;
    // In a very large picture a pixel spans too few bytes for the long reuse to pay; there short arcs are taken instead.
    if (12 * mmPerBit * this.scale >= 1.0 / 16) {
      const error = geometry.tangentErrorPixels(MAX_HALF_SPAN * mmPerBit, this.scale, this.grey.size);
      if (error < 0.5) {
        this.sampleShortArcs(clusterBase, destination, error);
        mapLuminances(destination, this.invert);
        return true;
      }
    }
    let safeUntil = -Infinity, luminance = 255;
    // The order of the bytes in a sector jumps about the spiral, so the walk goes by place and writes each value
    // back to the byte's own address. Near an edge of a pixel every byte is sampled by itself again.
    for (let index = 0; index < CLUSTER; index++) {
      const channel = ORDERED_OFFSETS[index];
      if (channel >= safeUntil) {
        geometry.locate((clusterBase + channel) / (UNIT_BITS / 32.0));
        const radius = geometry.radius, x = radius * Math.cos(geometry.angle), y = radius * Math.sin(geometry.angle);
        const tangent = geometry.unitTangent(x, y, radius);
        luminance = this.sampleWithTravel(x, y, tangent[0], tangent[1], curvature, margin, tangentMargin);
        safeUntil = Math.min(UNIT_BITS, channel + this.travel / mmPerBit);
      }
      destination[PHYSICAL_ORDER[index]] = luminance;
    }
    mapLuminances(destination, this.invert);
    return true;
  }

  /**
   * Groups of 64 neighbouring bytes are placed along the tangent at their middle. `error` bounds how many pixels
   * that can be off; where a byte might fall on either side of a change from dark to light, it is sampled exactly.
   */
  private sampleShortArcs(clusterBase: number, destination: Uint8Array, error: number) {
    const geometry = this.geometry, bitsPerSector = UNIT_BITS / 32.0, size = this.grey.size, pixels = this.grey.data, scale = this.scale;
    const pixelsPerBit = geometry.mmPerBit * scale;
    for (let start = 0; start < CLUSTER; start += ARC) {
      const end = start + ARC, center = (CHANNEL_OFFSETS[PHYSICAL_ORDER[start]] + CHANNEL_OFFSETS[PHYSICAL_ORDER[end - 1]]) * 0.5;
      geometry.locate((clusterBase + center) / bitsPerSector);
      const radius = geometry.radius, x = radius * Math.cos(geometry.angle), y = radius * Math.sin(geometry.angle);
      const [tx, ty] = geometry.unitTangent(x, y, radius);
      const u = size * 0.5 + x * scale, v = size * 0.5 - y * scale, du = tx * pixelsPerBit, dv = -ty * pixelsPerBit;
      for (let i = start; i < end; i++) {
        const payload = PHYSICAL_ORDER[i], delta = CHANNEL_OFFSETS[payload] - center, px = u + delta * du, py = v + delta * dv;
        if (px - error >= 0 && py - error >= 0 && px + error < size && py + error < size) {
          // The box of the error covers at most two pixels each way, and only dark or light matters.
          const x0 = Math.trunc(px - error), x1 = Math.trunc(px + error), y0 = Math.trunc(py - error) * size, y1 = Math.trunc(py + error) * size, value = pixels[y0 + x0];
          if ((x0 === x1 && y0 === y1) || (((value ^ pixels[y0 + x1]) | (value ^ pixels[y1 + x0]) | (value ^ pixels[y1 + x1])) & 128) === 0) { destination[payload] = value; continue; }
        } else if (px + error < 0 || py + error < 0 || px - error >= size || py - error >= size) { destination[payload] = 255; continue; }
        geometry.locate((clusterBase + CHANNEL_OFFSETS[payload]) / bitsPerSector);
        destination[payload] = this.sample(geometry.radius * Math.cos(geometry.angle), geometry.radius * Math.sin(geometry.angle));
      }
    }
  }

  /** Fills a whole cluster: the fast way where it is safe, else sector by sector. */
  fillCluster(firstSector: number, destination: Uint8Array) {
    if (this.tryFillCluster(firstSector, destination)) return;
    for (let sector = 0; sector < CLUSTER_SECTORS; sector++) this.fillSector(firstSector + sector, destination.subarray(sector * SECTOR, (sector + 1) * SECTOR));
  }
}

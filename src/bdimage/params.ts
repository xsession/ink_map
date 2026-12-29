// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (c) 2026 Disc Image Studio contributors
//
// The measures of a single-layer Blu-ray disc and the spiral of its track. A TypeScript port of
// BluRayDiscParameters.cs and BluRayTrackGeometry.cs of Disc Image Studio
// (https://github.com/JiaFeiMiao-K-Cat/DiscImageStudio), ported for InkMap in 2026-12.
// Only the even track pitch is here: the presets with a cubic pitch, which need DvdTrackGeometry, and the
// drive-verified layout of a BD-RE (WithPhysicalLayout) are left out.
//
// How it works: the data zone is one spiral from the inner to the outer radius. Its length follows from the
// number of sectors, because 32 sectors always make one recording unit of 962 136 channel bits of 74.5 nm. The
// pitch that winds exactly that length between the two radii is found by bisection, and from then on every
// sector position has a radius and an angle.

/** Bytes of user data in a sector, sectors in a cluster, and bytes of user data in a cluster. */
export const SECTOR = 2048, CLUSTER_SECTORS = 32, CLUSTER = SECTOR * CLUSTER_SECTORS;
/** Sectors of a 25 GB single-layer disc, and the physical sector number of its first one. */
export const LAYER_SECTORS = 12_219_392, FIRST_PSN = 0x00100000;
/** Channel bits of the 496 recording frames of a cluster, and of the whole unit with its run-in and run-out. */
export const CLUSTER_BITS = 496 * 1932, UNIT_BITS = 2760 + CLUSTER_BITS + 1104;
/** Length of a channel bit in nanometres, and the track pitch of the standard in micrometres. */
export const BIT_NM = 74.5, NOMINAL_PITCH_UM = 0.320;
const EPSILON = 2.2204460492503131e-16;

export interface BdParams {
  /** Sectors of the whole geometry: these decide how tightly the spiral is wound. A multiple of 32. */
  totalSectors: number;
  /** Where the data zone begins and ends, in millimetres from the middle. */
  inner: number; outer: number;
  /** Angle at which the track begins, in degrees. */
  startAngle: number;
  /** Sectors that are written, from the inside; without it the whole geometry is written. A multiple of 32. */
  usableSectors?: number;
}
/** A 25 GB BD-R as Disc Image Studio assumes it (its preset `bd-r-sl-25gb`). */
export const BD: BdParams = { totalSectors: LAYER_SECTORS, inner: 24, outer: 58, startAngle: 0 };
/** The measured discs of Disc Image Studio that have an even pitch, by the name of their preset. */
export const PRESETS: Readonly<Record<string, BdParams>> = {
  'bd-r-sl-25gb': BD,
  'bd-r-ritek-10x': { totalSectors: LAYER_SECTORS, inner: 23.98822105616562, outer: 58.023234731100764, startAngle: 0 },
  'bd-r-ritek-12x': { totalSectors: LAYER_SECTORS, inner: 23.98795, outer: 58.02236, startAngle: 0 },
  'bd-r-verbatim-64099': { totalSectors: LAYER_SECTORS, inner: 23.987042157339335, outer: 57.987960341783236, startAngle: 0 },
  'bd-r-verbatim-64293': { totalSectors: LAYER_SECTORS, inner: 23.987042157339335, outer: 57.987960341783236, startAngle: 0 },
  // Nominal 24–38 mm data zone of an 8 cm disc, rounded down to a cluster.
  'bd-80mm': { totalSectors: 3_804_288, inner: 24, outer: 38, startAngle: 0 },
};

/** Sectors that the image holds. */
export const outputSectors = (p: BdParams) => p.usableSectors ?? p.totalSectors;
/** Bytes of the whole image. */
export const contentLength = (p: BdParams) => outputSectors(p) * SECTOR;

export function checkParams(p: BdParams) {
  const out = outputSectors(p);
  if (!Number.isInteger(p.totalSectors) || p.totalSectors <= 0 || p.totalSectors % CLUSTER_SECTORS !== 0 || p.totalSectors > LAYER_SECTORS)
    throw new RangeError(`BD total sectors must be a positive multiple of 32, no greater than ${LAYER_SECTORS}.`);
  if (!Number.isInteger(out) || out <= 0 || out > p.totalSectors || out % CLUSTER_SECTORS !== 0)
    throw new RangeError('BD output sectors must be a positive multiple of 32 within the geometry.');
  if (!Number.isFinite(p.inner) || !Number.isFinite(p.outer) || p.inner <= 0 || p.outer <= p.inner || p.outer > 60)
    throw new RangeError('BD radii must satisfy 0 < inner < outer <= 60 mm.');
  if (!Number.isFinite(p.startAngle)) throw new RangeError('The start angle must be a number.');
}
/** The physical sector number of a sector of the image. */
export function physicalSector(p: BdParams, sector: number): number {
  checkParams(p);
  if (!Number.isInteger(sector) || sector < 0 || sector >= p.totalSectors) throw new RangeError('The sector is outside the disc.');
  return FIRST_PSN + sector;
}

/** Length of the spiral r = b·θ from the middle out to `radius`, where `b` is the growth of the radius per radian. */
const primitive = (radius: number, b: number) => (radius * Math.sqrt(radius * radius + b * b) + b * b * Math.asinh(radius / b)) / (2 * b);

/** The spiral of one disc: where a sector lies, and which sector lies at a point. */
export class TrackGeometry {
  readonly params: BdParams;
  /** Length of the whole track in millimetres. */
  readonly trackLength: number;
  /** Millimetres that the radius grows in one radian of turning. */
  readonly growth: number;
  /** Where `locate` last pointed: millimetres from the middle, and the angle in radians. */
  radius = 0; angle = 0;
  private innerPrimitive: number;
  private angleOffset: number;

  constructor(p: BdParams) {
    checkParams(p);
    this.params = p;
    this.trackLength = p.totalSectors / CLUSTER_SECTORS * UNIT_BITS * BIT_NM * 1e-6;
    this.angleOffset = (p.startAngle % 360) * Math.PI / 180;
    // The wider the pitch, the shorter the track between the two radii: halve the range until the length fits.
    let lo = 1e-15, hi = 1;
    while (primitive(p.outer, hi) - primitive(p.inner, hi) > this.trackLength) hi *= 2;
    for (let i = 0; i < 100; i++) {
      const b = (lo + hi) / 2, length = primitive(p.outer, b) - primitive(p.inner, b);
      if (length > this.trackLength) lo = b; else hi = b;
    }
    this.growth = (lo + hi) / 2;
    this.innerPrimitive = primitive(p.inner, this.growth);
  }
  /** The distance between two turns of the track, in micrometres. */
  get pitchMicrometers() { return 2 * Math.PI * this.growth * 1000; }
  /** Millimetres of track that one channel bit takes. */
  get mmPerBit() { return this.trackLength / this.params.totalSectors / (UNIT_BITS / 32.0); }

  /**
   * Finds the place of a fraction of the track (0 at its beginning, 1 at its end) and leaves it in `radius` and
   * `angle`. Seen from the data side the track runs outward and clockwise, so the angle falls.
   */
  locateFraction(progress: number) {
    if (!Number.isFinite(progress) || progress < 0 || progress > 1) throw new RangeError('The place on the track must be between 0 and 1.');
    const p = this.params, b = this.growth, target = progress * this.trackLength;
    // For a thin spiral this first guess is already close; Newton's steps then keep the exact length of the arc.
    let radius = Math.sqrt(p.inner * p.inner + 2 * b * target);
    for (let i = 0; i < (b <= 0.01 ? 2 : 8); i++) {
      const error = primitive(radius, b) - this.innerPrimitive - target;
      radius = Math.min(Math.max(radius - error * b / Math.sqrt(radius * radius + b * b), p.inner), p.outer);
    }
    radius = progress === 0 ? p.inner : progress === 1 ? p.outer : radius;
    this.radius = radius;
    this.angle = this.angleOffset - (radius - p.inner) / b;
  }
  /** The same for a sector position, which may lie between two sectors. */
  locate(sector: number) {
    if (!Number.isFinite(sector) || sector < 0 || sector > this.params.totalSectors) throw new RangeError('The sector position is outside the disc.');
    this.locateFraction(sector / this.params.totalSectors);
  }
  /** Where a sector position lies: millimetres from the middle, and the angle in radians. */
  atSector(sector: number): [radius: number, angle: number] { this.locate(sector); return [this.radius, this.angle]; }

  // ---- how far one sample of the picture may be reused along the track --------------------
  // The bounds below cover the rounding of both end points and of the step from channel bits to arc length.
  /** Whether the spiral is thin enough for the bounds to hold. */
  get supportsPixelReuse() { return this.params.inner >= 10 && this.growth >= 1e-6 && this.growth <= 1e-3; }
  get reuseMargin() {
    const p = this.params;
    return 8192 * EPSILON * p.outer * p.outer / this.growth * Math.max(1, p.outer / p.inner) + 256 * EPSILON * this.trackLength + 1e-8 + 0;
  }
  get reuseCurvature() { return 1 / this.params.inner; }
  get reuseTangentMargin() { return 0 + 4 * this.reuseMargin / this.params.inner + 64 * EPSILON; }
  /** How many pixels a point may be off when a short arc is replaced by its tangent. */
  tangentErrorPixels(distance: number, scale: number, extent: number) {
    return (this.reuseMargin + Math.abs(distance) * this.reuseTangentMargin + distance * distance * this.reuseCurvature) * scale + 64 * EPSILON * extent;
  }
  /** The direction in which the track runs at a point. */
  unitTangent(x: number, y: number, radius: number): [x: number, y: number] {
    const b = this.growth, length = Math.sqrt(radius * radius + b * b);
    return [(b * (x / radius) + y) / length, (b * (y / radius) - x) / length];
  }
}

/** The radius up to which the written part of the track reaches. */
export function outputOuterRadius(p: BdParams): number {
  checkParams(p);
  return outputSectors(p) === p.totalSectors ? p.outer : new TrackGeometry(p).atSector(outputSectors(p))[0];
}

/** The remainder of IEEE 754, as .NET's Math.IEEERemainder works it out: the quotient is rounded to the nearest whole number. */
export function ieeeRemainder(x: number, y: number): number {
  if (Number.isNaN(x)) return x;
  if (Number.isNaN(y)) return y;
  const regular = x % y;
  if (Number.isNaN(regular)) return NaN;
  if (regular === 0 && (x < 0 || Object.is(x, -0))) return -0;
  const alternative = regular - Math.abs(y) * Math.sign(x);
  if (Math.abs(alternative) === Math.abs(regular)) {
    // Exactly half way: the even quotient wins.
    const division = x / y, floor = Math.floor(division), half = division - floor;
    const rounded = half < 0.5 ? floor : half > 0.5 ? floor + 1 : floor % 2 === 0 ? floor : floor + 1;
    return Math.abs(rounded) > Math.abs(division) ? alternative : regular;
  }
  return Math.abs(alternative) < Math.abs(regular) ? alternative : regular;
}
/** The largest number below a positive one. */
export function bitDecrement(value: number): number {
  const bits = new BigInt64Array(1), float = new Float64Array(bits.buffer);
  float[0] = value; bits[0] -= 1n;
  return float[0];
}

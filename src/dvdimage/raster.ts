// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (c) 2026 Disc Image Studio contributors
//
// The picture as the disc engine reads it: its grey value at a spot given in millimetres from the middle of the
// disc. This file is a TypeScript port of RasterImage.cs and of SampleRectangle in
// CalibrationReferenceImageSampler.cs (DvdImageSolver/Solver) of Disc Image Studio
// (https://github.com/JiaFeiMiao-K-Cat/DiscImageStudio), ported for InkMap in 2026-12. The original holds four
// bytes of colour for every pixel; here a picture is grey, with an optional sheet of opacity. Not ported: loading
// of picture files, and the "stable region" of a cell whose four corners differ (TryGetBilinearRegion), which
// only lengthens the runs over which one sample may be used again and changes no result.
//
// How it works: the middle of the picture is the middle of the disc, and the shorter side of the picture spans
// the diameter given as the outer radius. A picture of pure black and white is read pixel by pixel (the nearest
// one), so that a dithered picture keeps its dots; any other is read between its four nearest pixels.

/** A square (or any) picture in grey values, row by row, 0 black. `alpha` is its opacity; without it all is opaque. */
export interface Raster { data: Uint8Array; width: number; height: number; alpha?: Uint8Array }
/** A grey value and an opacity in one number: `luminance | alpha << 8`. Zero is "nothing here". */
export type Sample = number;
export const luminance = (s: Sample) => s & 0xff, alpha = (s: Sample) => s >>> 8;

/** As Math.Round of .NET: a half goes to the even neighbour. */
export function roundEven(x: number): number {
  const floor = Math.floor(x), diff = x - floor;
  return diff < 0.5 ? floor : diff > 0.5 ? floor + 1 : floor % 2 === 0 ? floor : floor + 1;
}
const clampByte = (v: number) => v < 0 ? 0 : v > 255 ? 255 : v;

/** A picture made ready for sampling. */
export class RasterImage {
  readonly width: number;
  readonly height: number;
  /** True when every pixel is opaque and either black (0) or white (255). */
  readonly hasBinaryPalette: boolean;
  private data: Uint8Array;
  private opacity: Uint8Array | null;

  constructor(picture: Raster) {
    const { width, height, data } = picture;
    if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0 || data.length !== width * height) throw new RangeError('The picture must hold width × height grey values.');
    if (picture.alpha && picture.alpha.length !== data.length) throw new RangeError('The opacity must hold one value for every pixel.');
    this.width = width; this.height = height; this.data = data; this.opacity = picture.alpha ?? null;
    let binary = true;
    for (let i = 0; i < data.length && binary; i++) binary = (data[i] === 0 || data[i] === 255) && (!this.opacity || this.opacity[i] === 255);
    this.hasBinaryPalette = binary;
  }

  /**
   * The picture at a spot of the disc. `xMm` goes to the right and `yMm` upwards from the middle; `outerRadiusMm`
   * is the radius that the edge of the picture stands for. `preserveDiscrete` reads a black-and-white picture by
   * its nearest pixel. Outside the picture, or where it is fully transparent, the answer is 0.
   */
  sampleDisc(xMm: number, yMm: number, outerRadiusMm: number, preserveDiscrete = false): Sample {
    const width = this.width, height = this.height, data = this.data;
    const scale = (Math.min(width, height) - 1) / (2.0 * outerRadiusMm);
    const pixelX = (width - 1) / 2.0 + xMm * scale, pixelY = (height - 1) / 2.0 - yMm * scale;
    if (pixelX < 0 || pixelY < 0 || pixelX > width - 1 || pixelY > height - 1) return 0;
    if (preserveDiscrete && this.hasBinaryPalette) return data[Math.floor(pixelY + 0.5) * width + Math.floor(pixelX + 0.5)] | 0xff00;
    const x0 = Math.floor(pixelX), y0 = Math.floor(pixelY), x1 = Math.min(x0 + 1, width - 1), y1 = Math.min(y0 + 1, height - 1);
    const horizontal = pixelX - x0, vertical = pixelY - y0, opacity = this.opacity;
    // Each of the four pixels counts by its nearness and by its opacity; the grey is the weighted mean.
    let totalAlpha = 0, weighted = 0;
    let at = y0 * width + x0, w = (1 - horizontal) * (1 - vertical) * (opacity ? opacity[at] : 255); totalAlpha += w; weighted += w * data[at];
    at = y0 * width + x1; w = horizontal * (1 - vertical) * (opacity ? opacity[at] : 255); totalAlpha += w; weighted += w * data[at];
    at = y1 * width + x0; w = (1 - horizontal) * vertical * (opacity ? opacity[at] : 255); totalAlpha += w; weighted += w * data[at];
    at = y1 * width + x1; w = horizontal * vertical * (opacity ? opacity[at] : 255); totalAlpha += w; weighted += w * data[at];
    if (totalAlpha <= 0) return 0;
    // The original works on red, green and blue apart and weighs them for brightness; for grey all three are the
    // same number, and the sum is kept in its form so that the rounding is the same.
    const grey = weighted * (1.0 / totalAlpha);
    return clampByte(roundEven(0.2126 * grey + 0.7152 * grey + 0.0722 * grey)) | (clampByte(roundEven(totalAlpha)) << 8);
  }

  /**
   * Nearest-pixel reading of a black-and-white picture for a spot that is only known to within `positionMarginMm`.
   * Gives -1 when the spot is so near the edge of a pixel or of the picture that the margin could change the
   * answer; the caller then works the spot out exactly. Otherwise as `sampleDisc`.
   */
  trySampleBinaryDisc(xMm: number, yMm: number, outerRadiusMm: number, positionMarginMm = 0): Sample {
    const width = this.width, height = this.height;
    const scale = (Math.min(width, height) - 1) / (2.0 * outerRadiusMm);
    const pixelX = (width - 1) / 2.0 + xMm * scale, pixelY = (height - 1) / 2.0 - yMm * scale;
    // A wide guard for the rounding of sine and cosine, in the measure of the picture; it moves no sample.
    const guard = Math.max(width, height) * 1e-10 + positionMarginMm * scale;
    if (!Number.isFinite(pixelX) || !Number.isFinite(pixelY) || Math.abs(pixelX) <= guard || Math.abs(pixelY) <= guard
      || Math.abs(pixelX - (width - 1)) <= guard || Math.abs(pixelY - (height - 1)) <= guard) return -1;
    if (pixelX < 0 || pixelY < 0 || pixelX > width - 1 || pixelY > height - 1) return 0;
    const roundedX = Math.floor(pixelX + 0.5), roundedY = Math.floor(pixelY + 0.5);
    const fractionX = pixelX + 0.5 - roundedX, fractionY = pixelY + 0.5 - roundedY;
    if (fractionX <= guard || 1 - fractionX <= guard || fractionY <= guard || 1 - fractionY <= guard) return -1;
    return this.data[roundedY * width + roundedX] | 0xff00;
  }

  /**
   * A rectangle of the disc, in millimetres with y upwards, around a spot, inside which every reading gives the
   * same answer as at the spot: one pixel of a black-and-white picture, or a cell between four opaque pixels of
   * the same grey. `region` receives [minX, maxX, minY, maxY]. Gives the sample, or -1 when no such rectangle is
   * known here.
   */
  stableRegion(xMm: number, yMm: number, outerRadiusMm: number, preserveDiscrete: boolean, region: Float64Array): Sample {
    const width = this.width, height = this.height, data = this.data, opacity = this.opacity;
    const scale = (Math.min(width, height) - 1) / (2.0 * outerRadiusMm), centreX = (width - 1) / 2.0, centreY = (height - 1) / 2.0;
    const x = centreX + xMm * scale, y = centreY - yMm * scale;
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(scale) || scale <= 0 || x < 0 || y < 0 || x > width - 1 || y > height - 1) return -1;
    let left: number, right: number, top: number, bottom: number, gray: number;
    if (preserveDiscrete && this.hasBinaryPalette) {
      const pixelX = Math.floor(x + 0.5), pixelY = Math.floor(y + 0.5);
      gray = data[pixelY * width + pixelX];
      left = Math.max(0, pixelX - 0.5); right = Math.min(width - 1, pixelX + 0.5); top = Math.max(0, pixelY - 0.5); bottom = Math.min(height - 1, pixelY + 0.5);
    } else {
      const x0 = Math.floor(x), y0 = Math.floor(y);
      if (x0 >= width - 1 || y0 >= height - 1) return -1;
      const at = y0 * width + x0;
      gray = data[at];
      // Four opaque corners of one grey: the weighted mean is that grey, far from any rounding edge.
      if (data[at + 1] !== gray || data[at + width] !== gray || data[at + width + 1] !== gray
        || (opacity && (opacity[at] !== 255 || opacity[at + 1] !== 255 || opacity[at + width] !== 255 || opacity[at + width + 1] !== 255))) return -1;
      left = x0; right = x0 + 1; top = y0; bottom = y0 + 1;
    }
    // From pixels back to millimetres, drawn in by a guard for the rounding of both ways.
    const minX = (left - centreX) / scale, maxX = (right - centreX) / scale, minY = (centreY - bottom) / scale, maxY = (centreY - top) / scale;
    const extent = Math.max(Math.max(Math.abs(minX), Math.abs(maxX)), Math.max(Math.abs(minY), Math.abs(maxY)));
    const guard = 128 * 2.2204460492503131e-16 * (extent + (Math.abs(centreX) + Math.abs(centreY) + 1) / scale);
    if (!Number.isFinite(guard)) return -1;
    region[0] = minX + guard; region[1] = maxX - guard; region[2] = minY + guard; region[3] = maxY - guard;
    if (!(xMm > region[0] && xMm < region[1] && yMm > region[2] && yMm < region[3])) return -1;
    return gray | 0xff00;
  }
}

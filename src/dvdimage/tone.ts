// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (c) 2026 Disc Image Studio contributors
//
// The two tones of a DVD picture, and how a grey value is turned into one of them. This file is a TypeScript port
// of DvdGrayscalePalette.cs and DvdToneMapping.cs (DvdImageSolver/Solver) and of BinaryGrayscale.cs and
// ToneProfile.cs (DiscImageStudio.Core) of Disc Image Studio (https://github.com/JiaFeiMiao-K-Cat/DiscImageStudio),
// ported for InkMap in 2026-12. Of ToneProfile only the two-level use is here; four levels are for CDs.
//
// How it works: a DVD picture is not made of pits against lands but of two textures. The byte 0xA5 is written by
// the drive as a 16-bit word with five changes between pit and land, the byte 0x92 as one with two, whatever state
// the modulator is in. An area of many short marks scatters light differently from one of few long marks, and the
// eye sees the first as dark and the second as light. Both bytes are meant as the scrambled byte, the one the
// modulator gets; what goes into the image file is that byte XOR the sector's scrambler mask.

/** The scrambled byte of a dark spot: five transitions in its word. */
export const BLACK_BYTE = 0xa5;
/** The scrambled byte of a light spot: two transitions in its word. */
export const WHITE_BYTE = 0x92;

/** 0 for a grey value that counts as black (below 128), 1 for white. */
export const levelIndex = (luminance: number) => luminance < 128 ? 0 : 1;
/** The scrambled byte for a level: 0 black, 1 white. */
export function scrambledByteForLevel(level: number): number {
  if (level === 0) return BLACK_BYTE;
  if (level === 1) return WHITE_BYTE;
  throw new RangeError('Grayscale level must be 0..1.');
}
/** The scrambled byte for a grey value. */
export const scrambledByte = (luminance: number) => luminance < 128 ? BLACK_BYTE : WHITE_BYTE;
/**
 * The grey value a scrambled byte shows as, or -1 for a byte that is no tone. Besides the two tones it knows two
 * bytes of older images: 0x66, which looks black on a disc, and 0xB9, a dark grey.
 */
export function luminanceOf(scrambled: number): number {
  switch (scrambled) {
    case BLACK_BYTE: return 0;
    case WHITE_BYTE: return 255;
    case 0x66: return 0;
    case 0xb9: return 85;
    default: return -1;
  }
}

/** How the greys of a picture are spread over the two tones. Without one, grey below 128 is black. */
export interface ToneProfile {
  /** 0 keeps a hard threshold; up to 1 mixes the tones from byte to byte so that middle greys survive. */
  ditherStrength: number;
  /** Shifts all greys, in steps of the 0 to 255 scale, between -64 and 64. */
  brightness: number;
  /** Whether grey values are first taken from sRGB to linear light. */
  srgbLinearization?: boolean;
}
/** True for a profile that changes nothing against the plain rule. */
export const isLegacyBinary = (t: ToneProfile) => t.ditherStrength <= 0 && t.brightness === 0 && !t.srgbLinearization;
export function validateTone(t: ToneProfile) {
  if (!Number.isFinite(t.ditherStrength) || t.ditherStrength < 0 || t.ditherStrength > 1) throw new RangeError('tone.ditherStrength must be a finite number between 0 and 1.');
  if (!Number.isFinite(t.brightness) || t.brightness < -64 || t.brightness > 64) throw new RangeError('tone.brightness must be between -64 and 64.');
}
const SRGB_LINEAR = Float64Array.from({ length: 256 }, (_, gray) => { const v = gray / 255.0; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
/** A grey value after linearization (when asked for) and the brightness shift. */
export function adjustedGray(t: ToneProfile, gray: number): number {
  let value = t.srgbLinearization ? SRGB_LINEAR[gray] : gray / 255.0;
  value = Math.min(1, Math.max(0, value + t.brightness / 255.0));
  return Math.round(value * 255.0);
}
/**
 * A number from 0 up to 1 for every sample, the same each time, with no pattern from one sample to the next. It
 * is hashed from the index of the sample and not laid out as a regular matrix, because a preview that looks at
 * every Nth byte would beat against any regular order and show rings.
 */
export function ditherPhase(sampleIndex: number): number {
  let value = Math.imul(sampleIndex >>> 0, 2654435761 | 0) >>> 0;
  value ^= value >>> 16; value = Math.imul(value, 0x7feb352d) >>> 0;
  value ^= value >>> 15; value = Math.imul(value, 0x846ca68b | 0) >>> 0;
  value ^= value >>> 16;
  return (value >>> 0) / 4294967296.0;
}
/** Whether a grey value becomes the white tone. `threshold` is the grey from which on it does, without dither. */
export function useWhite(luminance: number, threshold: number, tone: ToneProfile | undefined, sampleIndex: number): boolean {
  if (!tone || isLegacyBinary(tone)) return luminance >= threshold;
  const strength = tone.ditherStrength > 1 ? 1 : tone.ditherStrength;
  return adjustedGray(tone, luminance) >= threshold + strength * 255.0 * (ditherPhase(sampleIndex) - 0.5);
}

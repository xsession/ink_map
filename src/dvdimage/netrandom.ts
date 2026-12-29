// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (c) 2026 Disc Image Studio contributors
//
// The random numbers of .NET's `new Random(seed)`. Disc Image Studio (https://github.com/JiaFeiMiao-K-Cat/DiscImageStudio)
// fills every ECC block with such numbers before it draws on it (FastDispersionImageWriter.GenerateBlock), and
// its self-tests take their test data from them, so a port that is to give the same bytes needs the same
// generator. Written for InkMap in 2026-12 after the published algorithm of the .NET runtime for a seeded Random
// (the subtractive generator of Knuth, "Net5CompatSeedImpl"); it is not a port of a file of Disc Image Studio.
// The first values for seed 1 are tested against the ones .NET is known to give.

const INT_MAX = 2147483647;

/** `System.Random` made with a seed: the same seed gives the same numbers as in .NET. */
export class NetRandom {
  private seedArray = new Int32Array(56);
  private inext = 0;
  private inextp = 21;
  constructor(seed: number) {
    seed |= 0;
    const subtraction = seed === -2147483648 ? INT_MAX : Math.abs(seed), a = this.seedArray;
    let mj = 161803398 - subtraction, mk = 1, ii = 0;
    a[55] = mj;
    for (let i = 1; i < 55; i++) {
      if ((ii += 21) >= 55) ii -= 55;
      a[ii] = mk;
      mk = mj - mk; if (mk < 0) mk += INT_MAX;
      mj = a[ii];
    }
    for (let k = 1; k < 5; k++) {
      for (let i = 1; i < 56; i++) {
        let n = i + 30; if (n >= 55) n -= 55;
        // The Int32Array wraps this difference round as the int of the original does.
        a[i] -= a[1 + n];
        if (a[i] < 0) a[i] += INT_MAX;
      }
    }
  }
  /** A whole number from 0 up to, not including, 2147483647. */
  private internalSample(): number {
    let next = this.inext, nextp = this.inextp;
    if (++next >= 56) next = 1;
    if (++nextp >= 56) nextp = 1;
    const a = this.seedArray;
    let value = (a[next] - a[nextp]) | 0;
    if (value === INT_MAX) value--;
    if (value < 0) value += INT_MAX;
    a[next] = value; this.inext = next; this.inextp = nextp;
    return value;
  }
  /** `Next()`. */
  next(): number { return this.internalSample(); }
  /** `Next(max)`: a whole number from 0 up to, not including, `max`. */
  nextBelow(max: number): number { return Math.floor(this.internalSample() * (1.0 / INT_MAX) * max); }
  /** `Next(min, max)` for ranges that fit an int. */
  nextBetween(min: number, max: number): number { return Math.floor(this.internalSample() * (1.0 / INT_MAX) * (max - min)) + min; }
  /** `NextDouble()`. */
  nextDouble(): number { return this.internalSample() * (1.0 / INT_MAX); }
  /** `NextBytes`: every byte is the low byte of one sample. */
  nextBytes(buffer: Uint8Array) { for (let i = 0; i < buffer.length; i++) buffer[i] = this.internalSample() & 0xff; }
}

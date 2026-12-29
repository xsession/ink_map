// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (c) 2026 Disc Image Studio contributors
//
// The spiral of a disc's track: which radius and angle belong to a length along the track. This file is a
// TypeScript port of DvdTrackGeometry.cs (DiscImageStudio.Core) and ArchimedeanSpiral.cs (DvdImageSolver/Solver)
// of Disc Image Studio (https://github.com/JiaFeiMiao-K-Cat/DiscImageStudio), ported for InkMap in 2026-12.
// Not ported: the four-at-once (Vector256) variants, which give the same numbers as the plain ones, and the
// functions that follow the spiral beyond its two radii, which only the calibration from photographs uses.
//
// How it works: the track winds outwards from the inner radius, and the distance between two turns (the pitch)
// is b·(1 + c1·x + c2·x² + c3·x³) per radian, x running from 0 at the inner to 1 at the outer radius. The scale b
// is not given: it is solved so that the whole track, whose length is known from the number of sectors, ends at
// the outer radius. With all c zero this is the plain Archimedean spiral, for which there are closed formulas;
// otherwise the curve is cut into pieces that are integrated once and then looked up.

const EPSILON = 2.2204460492503131e-16;
// The positive half of the eight-point Gauss-Legendre rule.
const NODES = [0.1834346424956498, 0.5255324099163290, 0.7966664774136267, 0.9602898564975363];
const WEIGHTS = [0.3626837833783620, 0.3137066458778873, 0.2223810344533745, 0.1012285362903763];

/** As Math.Clamp of .NET: a value that is not a number stays so. */
const clamp = (v: number, low: number, high: number) => v < low ? low : v > high ? high : v;
function hypot(first: number, second: number): number {
  first = Math.abs(first); second = Math.abs(second);
  const maximum = Math.max(first, second);
  if (maximum === 0) return 0;
  const ratio = Math.min(first, second) / maximum;
  return maximum * Math.sqrt(1 + ratio * ratio);
}
/** The integral of sqrt(r² + b²): the length of a plain spiral is the difference of two of these, over b. */
const primitive = (radius: number, b: number) => 0.5 * (radius * Math.sqrt(radius * radius + b * b) + b * b * Math.asinh(radius / b));
const constantArc = (first: number, second: number, b: number) => (primitive(second, b) - primitive(first, b)) / b;
const polynomial = (linear: number, quadratic: number, cubic: number, x: number) => ((cubic * x + quadratic) * x + linear) * x + 1;

/** Whether 1 + c1·x + c2·x² + c3·x³ stays above zero between `first` and `last`: at both ends and at every turning point. */
function positiveOnInterval(linear: number, quadratic: number, cubic: number, first: number, last: number): boolean {
  const positive = (x: number) => { const v = polynomial(linear, quadratic, cubic, x); return Number.isFinite(v) && v > 0; };
  if (!positive(first) || !positive(last)) return false;
  // The derivative is scaled before it is solved, so that its discriminant cannot overflow.
  const scale = Math.max(Math.abs(linear), Math.max(Math.abs(quadratic), Math.abs(cubic)));
  if (scale === 0) return true;
  const a = 3 * (cubic / scale), b = 2 * (quadratic / scale), c = linear / scale;
  const check = (x: number) => !(x > first && x < last) || positive(x);
  if (a === 0) return b === 0 || check(-c / b);
  const discriminant = b * b - 4 * a * c;
  if (discriminant < 0) return true;
  // Math.CopySign: the root takes the sign of b, and a b of minus zero counts as negative.
  const root = Math.sqrt(discriminant), q = -0.5 * (b + (b < 0 || Object.is(b, -0) ? -root : root));
  if (q === 0) return check(-b / (2 * a));
  return check(q / a) && check(c / q);
}
/** Throws unless the pitch coefficients are numbers and keep the pitch above zero all the way. */
export function validatePitchCoefficients(linear: number, quadratic: number, cubic: number) {
  if (!Number.isFinite(linear) || !Number.isFinite(quadratic) || !Number.isFinite(cubic) || !positiveOnInterval(linear, quadratic, cubic, 0, 1))
    throw new RangeError('Pitch coefficients must be finite and 1 + c1*x + c2*x² + c3*x³ must stay positive for 0 <= x <= 1.');
}

function hermite(t: number, delta: number, derivativeStart: number, derivativeEnd: number): number {
  return t * (derivativeStart + t * (3 * delta - 2 * derivativeStart - derivativeEnd + t * (derivativeStart + derivativeEnd - 2 * delta)));
}
/** The t between 0 and 1 at which the Hermite curve reaches `value`: four Newton steps. */
function invertHermite(value: number, delta: number, derivativeStart: number, derivativeEnd: number): number {
  let t = clamp(value / delta, 0, 1);
  const quadratic = 3 * delta - 2 * derivativeStart - derivativeEnd, cubic = derivativeStart + derivativeEnd - 2 * delta;
  for (let i = 0; i < 4; i++) {
    const error = t * (derivativeStart + t * (quadratic + t * cubic)) - value;
    const derivative = derivativeStart + t * (2 * quadratic + 3 * t * cubic);
    t = clamp(t - error / derivative, 0, 1);
  }
  return t;
}

/** Length, angle, and the derivative of the length by 1/b, of a stretch of the spiral. */
interface Integral { length: number; angle: number; derivative: number }
const add = (a: Integral, b: Integral): Integral => ({ length: a.length + b.length, angle: a.angle + b.angle, derivative: a.derivative + b.derivative });
/** A piece of a spiral of varying pitch: arc length and angle over it are cubic curves in the radius. */
interface Segment {
  radiusStart: number; width: number; arcStart: number; angleStart: number; arcDelta: number; angleDelta: number;
  arcDerivativeStart: number; arcDerivativeEnd: number; angleDerivativeStart: number; angleDerivativeEnd: number;
}
class PitchResolutionError extends RangeError {}

/** The spiral between two radii whose whole length is known. All lengths are in millimetres, angles in radians. */
export class TrackGeometry {
  readonly innerRadiusMm: number;
  readonly outerRadiusMm: number;
  readonly trackLengthMm: number;
  /** The scale b: how far the track moves outwards per radian (times the pitch polynomial). */
  readonly radialGrowthPerRadianMm: number;
  /** The angle the whole track turns through. */
  readonly totalAngleRadians: number;
  /** True for the plain spiral with the same pitch everywhere. */
  readonly isConstantPitch: boolean;
  private linear: number;
  private quadratic: number;
  private cubic: number;
  private range: number;
  private segments: Segment[] = [];
  private lengthScale = 1;
  private innerSquared = 0;
  private growthSquared = 0;
  private twiceGrowth = 0;
  private innerPrimitive = 0;

  /** Checks its arguments and solves the scale. `trackLengthMm` is sectors × 38688 × the length of a channel bit. */
  static create(innerRadiusMm: number, outerRadiusMm: number, trackLengthMm: number, pitchLinear = 0, pitchQuadratic = 0, pitchCubic = 0): TrackGeometry {
    if (!Number.isFinite(innerRadiusMm) || innerRadiusMm <= 0) throw new RangeError('Inner radius must be positive.');
    if (!Number.isFinite(outerRadiusMm) || outerRadiusMm <= innerRadiusMm) throw new RangeError('Outer radius must exceed inner radius.');
    if (!Number.isFinite(trackLengthMm) || trackLengthMm <= outerRadiusMm - innerRadiusMm) throw new RangeError('Track length must exceed the radial distance between the two radii.');
    validatePitchCoefficients(pitchLinear, pitchQuadratic, pitchCubic);
    return new TrackGeometry(innerRadiusMm, outerRadiusMm, trackLengthMm, pitchLinear, pitchQuadratic, pitchCubic);
  }

  private constructor(inner: number, outer: number, trackLength: number, linear: number, quadratic: number, cubic: number) {
    this.innerRadiusMm = inner; this.outerRadiusMm = outer; this.trackLengthMm = trackLength;
    this.range = outer - inner; this.linear = linear; this.quadratic = quadratic; this.cubic = cubic;
    this.isConstantPitch = linear === 0 && quadratic === 0 && cubic === 0;
    if (this.isConstantPitch) {
      // Halving search for b: a larger b means fewer turns and so a shorter track.
      let low = 1e-15, high = Math.max(outer, 1.0);
      while (constantArc(inner, outer, high) > trackLength) high *= 2;
      for (let i = 0; i < 120; i++) {
        const middle = (low + high) / 2;
        if (constantArc(inner, outer, middle) > trackLength) low = middle; else high = middle;
      }
      const b = this.radialGrowthPerRadianMm = (low + high) / 2;
      this.innerSquared = inner * inner; this.growthSquared = b * b; this.twiceGrowth = 2 * b; this.innerPrimitive = primitive(inner, b);
      this.totalAngleRadians = this.range / b;
      return;
    }
    // Solve in 1/b: the length grows with it and is well behaved for the small pitch of a DVD. The length of an
    // infinitely thin track gives an upper bound, since sqrt(1+z²) >= z.
    const thinLength = this.integrate(inner, outer, 1, true).length;
    let lower = 0, upper = trackLength / thinLength, inverseGrowth = upper;
    for (let i = 0; i < 80; i++) {
      const value = this.integrate(inner, outer, inverseGrowth), error = value.length - trackLength;
      if (Math.abs(error) <= trackLength * 2e-15) break;
      if (error > 0) upper = inverseGrowth; else lower = inverseGrowth;
      let next = inverseGrowth - error / value.derivative;
      if (!Number.isFinite(next) || next <= lower || next >= upper) next = lower + (upper - lower) / 2;
      if (next === inverseGrowth) break;
      inverseGrowth = next;
    }
    this.radialGrowthPerRadianMm = 1 / inverseGrowth;
    if (!Number.isFinite(this.radialGrowthPerRadianMm) || this.radialGrowthPerRadianMm <= 0) throw new RangeError('The pitch coefficients cannot be resolved at this track length.');
    this.buildSegments(inner, outer, inverseGrowth, 0);
    // Sum the pieces with compensation, so that the rounding of thousands of additions does not add up.
    let arc = 0, angle = 0, arcError = 0, angleError = 0;
    for (const segment of this.segments) {
      segment.arcStart = arc; segment.angleStart = angle;
      let adjusted = segment.arcDelta - arcError, next = arc + adjusted; arcError = (next - arc) - adjusted; arc = next;
      adjusted = segment.angleDelta - angleError; next = angle + adjusted; angleError = (next - angle) - adjusted; angle = next;
    }
    // Take out the last few bits of rounding, so that the end of the track is exactly at the outer radius.
    this.lengthScale = trackLength / arc;
    this.totalAngleRadians = angle;
  }

  /** The distance between two turns at the inner radius (everywhere, for a plain spiral). */
  get trackPitchMm(): number { return 2 * Math.PI * this.radialGrowthPerRadianMm; }

  /** The radius at a length along the track, to full accuracy. Throws outside the track. */
  radiusAtArcLength(arcLengthMm: number): number {
    if (!Number.isFinite(arcLengthMm) || arcLengthMm < 0 || arcLengthMm > this.trackLengthMm) throw new RangeError('Arc length is outside the track.');
    if (!this.isConstantPitch) return this.radiusAtArcLengthFast(arcLengthMm);
    const b = this.radialGrowthPerRadianMm, inner = this.innerRadiusMm, outer = this.outerRadiusMm;
    let radius = clamp(Math.sqrt(inner * inner + 2 * b * arcLengthMm), inner, outer);
    for (let i = 0; i < 5; i++) {
      const error = constantArc(inner, radius, b) - arcLengthMm, derivative = Math.sqrt(radius * radius + b * b) / b;
      radius = clamp(radius - error / derivative, inner, outer);
    }
    return radius;
  }
  /** The radius at a length along the track, as the generator's inner loop takes it: one Newton step, or a lookup. */
  radiusAtArcLengthFast(arcLengthMm: number): number {
    if (this.isConstantPitch) return this.constantRadiusFast(arcLengthMm);
    if (arcLengthMm <= 0) return this.innerRadiusMm;
    if (arcLengthMm >= this.trackLengthMm) return this.outerRadiusMm;
    if (!Number.isFinite(arcLengthMm)) throw new RangeError('Arc length must be a number.');
    const unscaled = arcLengthMm / this.lengthScale, s = this.segments[this.findSegment(unscaled, false)];
    return s.radiusStart + s.width * invertHermite(unscaled - s.arcStart, s.arcDelta, s.width * s.arcDerivativeStart, s.width * s.arcDerivativeEnd);
  }
  private constantRadiusFast(arcLengthMm: number): number {
    // The thin-spiral guess, then one Newton step on the true length; the operations stand in the order of the
    // original so that every result is the same double.
    const b = this.radialGrowthPerRadianMm;
    const radius = clamp(Math.sqrt(this.innerSquared + this.twiceGrowth * arcLengthMm), this.innerRadiusMm, this.outerRadiusMm);
    const root = Math.sqrt(radius * radius + this.growthSquared);
    const prim = 0.5 * (radius * root + this.growthSquared * Math.asinh(radius / b));
    const error = (prim - this.innerPrimitive) / b - arcLengthMm, derivative = root / b;
    return clamp(radius - error / derivative, this.innerRadiusMm, this.outerRadiusMm);
  }
  /** Radius and angle at a length along the track, as the generator's inner loop takes them. */
  atArcLengthFast(arcLengthMm: number): [radius: number, angle: number] {
    if (this.isConstantPitch) {
      const radius = this.constantRadiusFast(arcLengthMm);
      return [radius, (radius - this.innerRadiusMm) / this.radialGrowthPerRadianMm];
    }
    if (arcLengthMm <= 0) return [this.innerRadiusMm, 0];
    if (arcLengthMm >= this.trackLengthMm) return [this.outerRadiusMm, this.totalAngleRadians];
    if (!Number.isFinite(arcLengthMm)) throw new RangeError('Arc length must be a number.');
    const unscaled = arcLengthMm / this.lengthScale, s = this.segments[this.findSegment(unscaled, false)];
    const t = invertHermite(unscaled - s.arcStart, s.arcDelta, s.width * s.arcDerivativeStart, s.width * s.arcDerivativeEnd);
    return [s.radiusStart + s.width * t, s.angleStart + hermite(t, s.angleDelta, s.width * s.angleDerivativeStart, s.width * s.angleDerivativeEnd)];
  }
  /** The angle the track has turned through when it reaches a radius between the inner and the outer one. */
  angleAtRadius(radius: number): number {
    if (this.isConstantPitch) return (radius - this.innerRadiusMm) / this.radialGrowthPerRadianMm;
    if (radius < this.innerRadiusMm || radius > this.outerRadiusMm) throw new RangeError('Radius is outside the track.');
    const s = this.segments[this.findRadiusSegment(radius)], t = (radius - s.radiusStart) / s.width;
    return s.angleStart + hermite(t, s.angleDelta, s.width * s.angleDerivativeStart, s.width * s.angleDerivativeEnd);
  }
  angleAtArcLength(arcLengthMm: number): number { return this.angleAtRadius(this.radiusAtArcLength(arcLengthMm)); }
  /** The length of track from the inner radius up to a radius. */
  arcLengthAtRadius(radius: number): number {
    if (this.isConstantPitch) return constantArc(this.innerRadiusMm, radius, this.radialGrowthPerRadianMm);
    if (radius < this.innerRadiusMm || radius > this.outerRadiusMm) throw new RangeError('Radius is outside the track.');
    if (radius === this.outerRadiusMm) return this.trackLengthMm;
    const s = this.segments[this.findRadiusSegment(radius)], t = (radius - s.radiusStart) / s.width;
    return this.lengthScale * (s.arcStart + hermite(t, s.arcDelta, s.width * s.arcDerivativeStart, s.width * s.arcDerivativeEnd));
  }
  /** The length of track up to an angle; angles outside the track count as its ends. */
  arcLengthAtAngle(angleRadians: number): number {
    const angle = clamp(angleRadians, 0, this.totalAngleRadians);
    if (this.isConstantPitch) return constantArc(this.innerRadiusMm, this.innerRadiusMm + this.radialGrowthPerRadianMm * angle, this.radialGrowthPerRadianMm);
    if (angle === 0) return 0;
    if (angle === this.totalAngleRadians) return this.trackLengthMm;
    const s = this.segments[this.findSegment(angle, true)];
    const t = invertHermite(angle - s.angleStart, s.angleDelta, s.width * s.angleDerivativeStart, s.width * s.angleDerivativeEnd);
    return this.lengthScale * (s.arcStart + hermite(t, s.arcDelta, s.width * s.arcDerivativeStart, s.width * s.arcDerivativeEnd));
  }
  /** How far the track moves outwards per radian at a radius. */
  radialGrowthAtRadius(radius: number): number { return this.radialGrowthPerRadianMm * this.shape(radius); }

  /**
   * Bounds for taking many samples from one evaluated point (see the writer's segments): how far a point found by
   * the fast lookup may be from the true one, how far the direction of travel is from that of a circle, and how
   * strongly the path may bend. False when the spiral is of a kind for which no bound is known; then every sample
   * is evaluated on its own. `startAngle` is the angle at which the track begins.
   */
  sampleReuseBounds(startAngle: number): { positionMargin: number; tangentError: number; accelerationBound: number } | null {
    const inner = this.innerRadiusMm, outer = this.outerRadiusMm, growth = this.radialGrowthPerRadianMm;
    if (inner < 10 || growth < 1e-6 || growth > 1e-3 || !Number.isFinite(startAngle) || Math.abs(startAngle) + this.totalAngleRadians > 1_000_000) return null;
    let positionMargin: number, tangentError: number, accelerationBound: number;
    if (!this.isConstantPitch) {
      const fast = this.fastSamplingBounds();
      if (!fast) return null;
      ({ tangentError, accelerationBound } = fast);
      positionMargin = fast.positionErrorMm + 512 * EPSILON * outer * (1 + Math.abs(startAngle));
    } else {
      // The thin-spiral guess leaves out at most b/2·log(ro/ri) of arc length, so its radius is off by at most
      // b²/(2ri)·log(ro/ri); one Newton step leaves error²/(2ri). The angle is (r-ri)/b, which turns an error of
      // the radius into one of the position.
      const seedError = growth * growth / (2 * inner) * Math.log(outer / inner);
      const inverseError = seedError * seedError / (2 * inner) * (1 + outer / growth);
      // Both points that are compared may be off: cancellation in the primitive, radius to angle, channel bit
      // to arc length, and the rounding of sine and cosine.
      positionMargin = 2 * inverseError + 8192 * EPSILON * outer * outer / growth * Math.max(1, outer / inner)
        + 256 * EPSILON * this.trackLengthMm + 512 * EPSILON * outer * (1 + Math.abs(startAngle) + this.totalAngleRadians) + 1e-8;
      // Against a circle the track moves outwards by at most b/ri per unit of length and along by b²/(2ri²) less;
      // nowhere between the two radii does it bend more than 2/ri.
      tangentError = growth / inner + growth * growth / (2 * inner * inner);
      accelerationBound = 2 / inner;
    }
    return Number.isFinite(positionMargin) && positionMargin < .01 && Number.isFinite(tangentError) && tangentError >= 0
      && Number.isFinite(accelerationBound) && accelerationBound > 0 ? { positionMargin, tangentError, accelerationBound } : null;
  }
  /** The same bounds for a spiral of varying pitch, taken from the cubic pieces themselves. */
  private fastSamplingBounds(): { positionErrorMm: number; tangentError: number; accelerationBound: number } | null {
    if (this.isConstantPitch || this.innerRadiusMm < 10 || this.radialGrowthPerRadianMm < 1e-6 || this.radialGrowthPerRadianMm > 1e-3
      || Math.abs(this.linear) + Math.abs(this.quadratic) + Math.abs(this.cubic) > .5) return null;
    let positionErrorMm = 0, tangentError = 0, accelerationBound = 0;
    const scale = this.lengthScale;
    for (const segment of this.segments) {
      const width = segment.width, radius = segment.radiusStart + width;
      const s0 = width * segment.arcDerivativeStart, s1 = width * segment.arcDerivativeEnd;
      const sq = 3 * segment.arcDelta - 2 * s0 - s1, sc = s0 + s1 - 2 * segment.arcDelta;
      const derivativeBudget = 128 * EPSILON * (Math.abs(s0) + 2 * Math.abs(sq) + 3 * Math.abs(sc));
      let minimum = Math.min(s0, s0 + 2 * sq + 3 * sc);
      if (sc !== 0) {
        const vertex = -sq / (3 * sc);
        if (vertex > 0 && vertex < 1) minimum = Math.min(minimum, s0 + vertex * (2 * sq + 3 * sc * vertex));
      }
      minimum -= derivativeBudget;
      const second = Math.max(Math.abs(2 * sq), Math.abs(2 * sq + 6 * sc)) + derivativeBudget;
      if (!Number.isFinite(minimum) || minimum <= 0 || second / minimum > .5) return null;
      const a0 = width * segment.angleDerivativeStart, a1 = width * segment.angleDerivativeEnd;
      const aq = 3 * segment.angleDelta - 2 * a0 - a1, ac = a0 + a1 - 2 * segment.angleDelta;
      const angularBudget = 128 * EPSILON * (Math.abs(a0) + 2 * Math.abs(aq) + 3 * Math.abs(ac));
      const angularFirst = Math.abs(a0) + 2 * Math.abs(aq) + 3 * Math.abs(ac) + angularBudget;
      const angularSecond = Math.max(Math.abs(2 * aq), Math.abs(2 * aq + 6 * ac)) + angularBudget;
      const scaledMinimum = scale * minimum * (1 - 16 * EPSILON), scaledSecond = scale * second * (1 + 16 * EPSILON);
      const firstPosition = width + radius * angularFirst;
      const secondPosition = radius * angularFirst * angularFirst + 2 * width * angularFirst + radius * angularSecond;
      const acceleration = secondPosition / (scaledMinimum * scaledMinimum) + firstPosition * scaledSecond / (scaledMinimum * scaledMinimum * scaledMinimum);
      accelerationBound = Math.max(accelerationBound, acceleration * (1 + 128 * EPSILON));
      // r·A' - scale·S' is a cubic; the sum of its coefficients bounds how far the speed along the track is from one.
      const r0 = segment.radiusStart;
      const speedDifference = Math.abs(r0 * a0 - scale * s0) + Math.abs(width * a0 + 2 * r0 * aq - 2 * scale * sq)
        + Math.abs(2 * width * aq + 3 * r0 * ac - 3 * scale * sc) + Math.abs(3 * width * ac)
        + 256 * EPSILON * (radius * angularFirst + scale * (Math.abs(s0) + 2 * Math.abs(sq) + 3 * Math.abs(sc)));
      tangentError = Math.max(tangentError, (width + speedDifference) / scaledMinimum);
      // What four clamped Newton steps begun inside [0,1] leave, rounding of each step included.
      const iterationError = 128 * EPSILON * (Math.abs(s0) + Math.abs(sq) + Math.abs(sc) + segment.arcDelta) / minimum + 32 * EPSILON;
      let tError = 1;
      for (let i = 0; i < 4; i++) tError = second / (2 * minimum) * tError * tError + iterationError;
      const error = firstPosition * tError;
      if (!Number.isFinite(error)) return null;
      positionErrorMm = Math.max(positionErrorMm, error);
    }
    positionErrorMm = 2 * (positionErrorMm + 256 * EPSILON * this.trackLengthMm * (1 + tangentError) + 256 * EPSILON * this.outerRadiusMm * (1 + this.totalAngleRadians));
    return Number.isFinite(positionErrorMm) && Number.isFinite(tangentError) && Number.isFinite(accelerationBound) && tangentError < .01 && positionErrorMm < .01
      ? { positionErrorMm, tangentError, accelerationBound } : null;
  }

  private shape(radius: number): number { return polynomial(this.linear, this.quadratic, this.cubic, (radius - this.innerRadiusMm) / this.range); }
  /** Length and angle between two radii for a given 1/b, halving the stretch until both halves agree with the whole. */
  private integrate(first: number, last: number, inverseGrowth: number, thin = false): Integral {
    const budget = { evaluations: 0 };
    const adaptive = (from: number, to: number, depth: number): Integral => {
      budget.evaluations += 3;
      if (budget.evaluations > 32768) throw new PitchResolutionError('The DVD pitch integral exceeded its numerical resolution budget.');
      const whole = this.quadrature(from, to, inverseGrowth, thin);
      if (!Number.isFinite(whole.length) || !Number.isFinite(whole.angle)) throw new PitchResolutionError('The DVD pitch integral cannot be resolved numerically.');
      const middle = from + (to - from) / 2;
      const split = add(this.quadrature(from, middle, inverseGrowth, thin), this.quadrature(middle, to, inverseGrowth, thin));
      if (Math.abs(split.length - whole.length) <= Math.abs(split.length) * 8e-15 && Math.abs(split.angle - whole.angle) <= Math.abs(split.angle) * 8e-15) return split;
      if (depth >= 24 || middle === from || middle === to) throw new PitchResolutionError('The DVD pitch integral did not converge at the requested accuracy.');
      const left = adaptive(from, middle, depth + 1);
      return add(left, adaptive(middle, to, depth + 1));
    };
    return adaptive(first, last, 0);
  }
  private quadrature(first: number, last: number, inverseGrowth: number, thin = false): Integral {
    const middle = first + (last - first) / 2, half = (last - first) / 2;
    let length = 0, angle = 0, derivative = 0;
    for (let i = 0; i < NODES.length; i++) {
      for (let sign = -1; sign <= 1; sign += 2) {
        const radius = middle + sign * half * NODES[i], inverseShape = 1 / this.shape(radius), radial = radius * inverseShape;
        const z = inverseGrowth * radial, ds = thin ? radial : hypot(1, z);
        length += WEIGHTS[i] * ds;
        angle += WEIGHTS[i] * inverseShape * inverseGrowth;
        if (!thin) derivative += WEIGHTS[i] * radial * (z / ds);
      }
    }
    return { length: half * length, angle: half * angle, derivative: half * derivative };
  }
  /** Cuts a stretch into pieces on which a cubic curve follows length and angle closely enough. */
  private buildSegments(first: number, last: number, inverseGrowth: number, depth: number) {
    if (this.segments.length >= 32768) throw new PitchResolutionError('The pitch curve is too close to zero to resolve numerically.');
    const width = last - first, middle = first + width / 2;
    const whole = this.quadrature(first, last, inverseGrowth), left = this.quadrature(first, middle, inverseGrowth), right = this.quadrature(middle, last, inverseGrowth);
    const split = add(left, right);
    const a0 = inverseGrowth / this.shape(first), a1 = inverseGrowth / this.shape(last);
    const s0 = hypot(1, first * a0), s1 = hypot(1, last * a1);
    // Tested at the quarter points too: an error that is odd about the middle vanishes there.
    const angleTolerance = 5e-10, lengthTolerance = angleTolerance * this.innerRadiusMm;
    let accepted = Math.abs(split.angle - whole.angle) < angleTolerance / 16 && Math.abs(split.length - whole.length) < lengthTolerance / 16;
    for (let i = 1; accepted && i <= 3; i++) {
      const t = i / 4.0, actual = i === 2 ? left : this.quadrature(first, first + width * t, inverseGrowth);
      accepted = Math.abs(hermite(t, split.angle, width * a0, width * a1) - actual.angle) < angleTolerance
        && Math.abs(hermite(t, split.length, width * s0, width * s1) - actual.length) < lengthTolerance;
    }
    if (!accepted && depth < 24 && middle !== first && middle !== last) {
      this.buildSegments(first, middle, inverseGrowth, depth + 1);
      this.buildSegments(middle, last, inverseGrowth, depth + 1);
      return;
    }
    if (!accepted || !Number.isFinite(split.length) || !Number.isFinite(split.angle) || split.length <= 0) throw new PitchResolutionError('The pitch curve cannot be resolved numerically.');
    this.segments.push({ radiusStart: first, width, arcStart: 0, angleStart: 0, arcDelta: split.length, angleDelta: split.angle,
      arcDerivativeStart: s0, arcDerivativeEnd: s1, angleDerivativeStart: a0, angleDerivativeEnd: a1 });
  }
  private findRadiusSegment(radius: number): number {
    let low = 0, high = this.segments.length - 1;
    while (low < high) { const middle = (low + high + 1) >> 1; if (this.segments[middle].radiusStart <= radius) low = middle; else high = middle - 1; }
    return low;
  }
  private findSegment(value: number, byAngle: boolean): number {
    let low = 0, high = this.segments.length - 1;
    while (low < high) {
      const middle = (low + high + 1) >> 1, start = byAngle ? this.segments[middle].angleStart : this.segments[middle].arcStart;
      if (start <= value) low = middle; else high = middle - 1;
    }
    return low;
  }
}

/* True peak by oversampling (BS.1770 annex 2 uses 4x and 12 taps per phase). 48 taps per
   phase keep the interpolator flat to 0.45 fs (20 kHz at 44.1 kHz): with 16 it already
   lost 1.8 dB there and under-read treble peaks. Phase 0 of the filter is a unit impulse,
   so original samples pass through exactly. */

export const OVERSAMPLE = 4;
/** taps per phase; the detector's latency is TAPS / 2 input samples */
export const TAPS = 48;
export const LATENCY = TAPS / 2;

/** @param {number} x */
function besselI0(x) {
  let sum = 1;
  let term = 1;
  for (let k = 1; k < 50; k++) {
    term *= (x / (2 * k)) ** 2;
    sum += term;
    if (term < 1e-12 * sum) break;
  }
  return sum;
}

/**
 * @param {number} factor
 * @returns {Float64Array[]} factor phases of TAPS coefficients each
 */
function design(factor) {
  const M = factor * TAPS;
  const c = M / 2;
  const beta = 8;
  const phases = Array.from({ length: factor }, () => new Float64Array(TAPS));
  for (let m = 0; m < M; m++) {
    const t = (m - c) / factor;
    const sinc = t === 0 ? 1 : Math.sin(Math.PI * t) / (Math.PI * t);
    const r = (m - c) / c;
    const w = besselI0(beta * Math.sqrt(Math.max(0, 1 - r * r))) / besselI0(beta);
    phases[m % factor][Math.floor(m / factor)] = sinc * w;
  }
  /* unity DC gain per phase: a constant signal must not ripple */
  for (const p of phases) {
    const s = p.reduce((a, b) => a + b, 0);
    for (let k = 0; k < TAPS; k++) p[k] /= s;
  }
  return phases;
}

/** @type {Map<number, Float64Array[]>} */
const designs = new Map();

/**
 * Streaming 4x interpolator for one channel. step(x) feeds one input sample and returns
 * the largest absolute value among the interpolated points at positions
 * n - LATENCY + p / factor, p = 0 .. factor - 1. The meter uses 4x as BS.1770 does; the
 * limiter uses 8x, whose grid misses a sine's top by at most 0.14 dB instead of 0.54 dB.
 * @param {number} [factor]
 */
export function createUpsampler(factor = OVERSAMPLE) {
  if (!designs.has(factor)) designs.set(factor, design(factor));
  const PHASES = /** @type {Float64Array[]} */ (designs.get(factor));
  /* doubled ring so the newest TAPS samples are always contiguous: no modulo per tap */
  const hist = new Float64Array(TAPS * 2);
  let pos = 0;
  return {
    /** @param {number} x */
    step(x) {
      hist[pos] = x;
      hist[pos + TAPS] = x;
      const base = pos + TAPS; /* newest sample at base, older at base - k */
      pos = (pos + 1) % TAPS;
      let peak = 0;
      for (let p = 0; p < factor; p++) {
        const h = PHASES[p];
        let y = 0;
        for (let k = 0; k < TAPS; k++) y += h[k] * hist[base - k];
        const a = y < 0 ? -y : y;
        if (a > peak) peak = a;
      }
      return peak;
    },
    reset() {
      hist.fill(0);
      pos = 0;
    },
  };
}

/** @param {number} lin */
export const toDb = (lin) => (lin > 0 ? 20 * Math.log10(lin) : -Infinity);

/**
 * Streaming true-peak meter over planar channels.
 * @param {number} channels
 */
export function createTruePeakMeter(channels) {
  const ups = Array.from({ length: channels }, () => createUpsampler());
  let max = 0;
  const flush = () => {
    for (const u of ups)
      for (let k = 0; k < TAPS; k++) {
        const v = u.step(0);
        if (v > max) max = v;
      }
  };
  return {
    /** @param {ArrayLike<number>[]} planar */
    push(planar) {
      for (let c = 0; c < channels; c++) {
        const x = planar[c];
        const u = ups[c];
        for (let n = 0; n < x.length; n++) {
          const v = u.step(x[n]);
          if (v > max) max = v;
        }
      }
    },
    /** linear peak including the filter tail of the last samples; ends the stream */
    finish() {
      flush();
      return max;
    },
    /** linear peak so far (the last LATENCY samples are not yet seen) */
    value: () => max,
    reset() {
      for (const u of ups) u.reset();
      max = 0;
    },
  };
}

/**
 * One-shot true peak of whole planar channels, linear.
 * @param {ArrayLike<number>[]} planar
 */
export function truePeak(planar) {
  const m = createTruePeakMeter(planar.length);
  m.push(planar);
  return m.finish();
}

/* True peak by 4x oversampling (BS.1770 annex 2), with a longer Kaiser-windowed sinc than
   the annex's 48 taps so the error stays well inside EBU Tech 3341's +0.2/-0.4 dB.
   Phase 0 of the filter is a unit impulse, so original samples pass through exactly. */

export const OVERSAMPLE = 4;
/** taps per phase; the detector's latency is TAPS / 2 input samples */
export const TAPS = 16;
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

/** @returns {Float64Array[]} OVERSAMPLE phases of TAPS coefficients each */
function design() {
  const M = OVERSAMPLE * TAPS;
  const c = M / 2;
  const beta = 8;
  const phases = Array.from({ length: OVERSAMPLE }, () => new Float64Array(TAPS));
  for (let m = 0; m < M; m++) {
    const t = (m - c) / OVERSAMPLE;
    const sinc = t === 0 ? 1 : Math.sin(Math.PI * t) / (Math.PI * t);
    const r = (m - c) / c;
    const w = besselI0(beta * Math.sqrt(Math.max(0, 1 - r * r))) / besselI0(beta);
    phases[m % OVERSAMPLE][Math.floor(m / OVERSAMPLE)] = sinc * w;
  }
  /* unity DC gain per phase: a constant signal must not ripple */
  for (const p of phases) {
    const s = p.reduce((a, b) => a + b, 0);
    for (let k = 0; k < TAPS; k++) p[k] /= s;
  }
  return phases;
}

const PHASES = design();

/**
 * Streaming 4x interpolator for one channel. step(x) feeds one input sample and returns
 * the largest absolute value among the 4 interpolated points at positions
 * n - LATENCY + {0, 1/4, 2/4, 3/4}.
 */
export function createUpsampler() {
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
      for (let p = 0; p < OVERSAMPLE; p++) {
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

/* Null test: subtract a reference and report what is left. Optional alignment searches a
   lag range by cross-correlation (lossy decoders may differ in priming), and the gain
   estimate exposes level errors that a pure residual number would blur. */
import { toDb } from './level.mjs';
import { fft, nextPow2 } from './fft.mjs';

/**
 * Lag (in samples) by which b must be shifted to line up with a, within ±maxLag.
 * @param {Float32Array} a @param {Float32Array} b @param {number} maxLag
 */
export function findLag(a, b, maxLag) {
  if (!maxLag) return 0;
  const len = Math.min(a.length, b.length, 1 << 17);
  const n = nextPow2(2 * len);
  const ar = new Float64Array(n), ai = new Float64Array(n); // prettier-ignore
  const br = new Float64Array(n), bi = new Float64Array(n); // prettier-ignore
  for (let i = 0; i < len; i++) {
    ar[i] = a[i];
    br[i] = b[i];
  }
  fft(ar, ai);
  fft(br, bi);
  for (let i = 0; i < n; i++) {
    /* B * conj(A): peaks at the lag where b[n + lag] matches a[n] */
    const r = ar[i] * br[i] + ai[i] * bi[i];
    const im = bi[i] * ar[i] - br[i] * ai[i];
    ar[i] = r;
    ai[i] = im;
  }
  fft(ar, ai, true);
  let best = 0;
  let bestV = -Infinity;
  for (let lag = -maxLag; lag <= maxLag; lag++) {
    const v = ar[(lag + n) % n];
    if (v > bestV) {
      bestV = v;
      best = lag;
    }
  }
  return best;
}

/**
 * @param {Float32Array[]} test
 * @param {Float32Array[]} ref
 * @param {{maxLag?: number, from?: number, to?: number}} [o]  range in reference samples
 * @returns {{lag: number, residualDb: number, peakResidualDb: number, gainDb: number, frames: number, residual: Float32Array[]}}
 */
export function nullTest(test, ref, o = {}) {
  const lag = findLag(ref[0], test[0], o.maxLag ?? 0);
  const from = Math.max(0, o.from ?? 0, -lag);
  const to = Math.min(o.to ?? Infinity, ref[0].length, test[0].length - lag);
  let sq = 0, peak = 0, tr = 0, rr = 0; // prettier-ignore
  const residual = ref.map(() => new Float32Array(Math.max(0, to - from)));
  const nch = Math.min(test.length, ref.length);
  for (let c = 0; c < nch; c++)
    for (let i = from; i < to; i++) {
      const t = test[c][i + lag];
      const r = ref[c][i];
      const d = t - r;
      residual[c][i - from] = d;
      sq += d * d;
      peak = Math.max(peak, Math.abs(d));
      tr += t * r;
      rr += r * r;
    }
  const n = Math.max(1, (to - from) * nch);
  return {
    lag,
    residualDb: 10 * Math.log10(sq / n),
    peakResidualDb: toDb(peak),
    gainDb: rr ? toDb(tr / rr) : 0,
    frames: Math.max(0, to - from),
    residual,
  };
}

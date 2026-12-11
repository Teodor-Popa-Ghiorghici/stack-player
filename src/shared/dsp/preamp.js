/* Automatic headroom: lower the signal by the highest boost of the summed EQ curve so the
   EQ itself can never push a full-scale sine past 0 dBFS. */
import { chainDb, logFreqs } from './biquad.js';

/** @typedef {import('./biquad.js').Band} Band */

/**
 * Highest positive gain of the summed curve, in dB (0 when the curve never boosts).
 * Searches a dense log grid plus every band centre, then refines around the best point.
 * @param {Band[]} bands
 * @param {number} sampleRate
 * @param {{fmin?: number, fmax?: number}} [opts]
 */
export function headroomDb(bands, sampleRate, opts = {}) {
  const fmin = opts.fmin ?? 10;
  const fmax = Math.min(opts.fmax ?? 24000, sampleRate * 0.4999);
  const grid = [...logFreqs(512, fmin, fmax), ...bands.map((b) => b.freq)].filter(
    (f) => f >= fmin && f <= fmax,
  );
  let bestF = fmin;
  let best = -Infinity;
  for (const f of grid) {
    const v = chainDb(bands, f, sampleRate);
    if (v > best) [best, bestF] = [v, f];
  }
  /* golden-section refine on log f within one grid step either side */
  const step = Math.pow(fmax / fmin, 1 / 511);
  let lo = Math.log(Math.max(fmin, bestF / step));
  let hi = Math.log(Math.min(fmax, bestF * step));
  const g = (Math.sqrt(5) - 1) / 2;
  const at = (/** @type {number} */ x) => chainDb(bands, Math.exp(x), sampleRate);
  for (let i = 0; i < 40; i++) {
    const a = hi - g * (hi - lo);
    const b = lo + g * (hi - lo);
    if (at(a) > at(b)) hi = b;
    else lo = a;
  }
  best = Math.max(best, at((lo + hi) / 2));
  return Math.max(0, best);
}

/**
 * The preamp to apply: the user's (or file's) preamp, lowered further only if the curve
 * would still boost above 0 dB.
 * @param {Band[]} bands
 * @param {number} sampleRate
 * @param {number} [userPreampDb]
 */
export function autoPreampDb(bands, sampleRate, userPreampDb = 0) {
  /* 0 - x, not -x: no headroom must read 0, not -0 */
  const need = 0 - headroomDb(bands, sampleRate);
  return Math.min(userPreampDb, need);
}

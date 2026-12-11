/* The 8-knob graphic EQ is a view of the parametric EQ: each knob is one band, the ends
   are shelves and the middle are peaking filters. B02 passes the legacy app's exact
   frequencies if they differ from these defaults; the shape of the mapping stays. */
import { Q_BUTTERWORTH } from './biquad.js';

/** @typedef {import('./biquad.js').Band} Band */

export const GRAPHIC_FREQS = Object.freeze([60, 150, 400, 1000, 2400, 6000, 10000, 15000]);
/* about 1.3 octaves wide: neighbours overlap enough that equal knobs give a flat shelf */
export const GRAPHIC_Q = 1.0;
export const GRAPHIC_RANGE_DB = 12;

/**
 * @param {number[]} gains   dB per knob, low to high
 * @param {{freqs?: readonly number[], q?: number, rangeDb?: number}} [opts]
 * @returns {Band[]}
 */
export function graphicBands(gains, opts = {}) {
  const freqs = opts.freqs ?? GRAPHIC_FREQS;
  const q = opts.q ?? GRAPHIC_Q;
  const range = opts.rangeDb ?? GRAPHIC_RANGE_DB;
  if (gains.length !== freqs.length)
    throw new Error(`graphic EQ needs ${freqs.length} gains, got ${gains.length}`);
  const last = freqs.length - 1;
  return freqs.map((freq, i) => {
    const gain = Math.max(-range, Math.min(range, Number(gains[i]) || 0));
    if (i === 0) return { type: 'lowshelf', freq, gain, q: Q_BUTTERWORTH };
    if (i === last) return { type: 'highshelf', freq, gain, q: Q_BUTTERWORTH };
    return { type: 'peaking', freq, gain, q };
  });
}

/**
 * Reads knob positions back from bands made by graphicBands (for the knob view of a
 * stored parametric curve). Returns null when the bands are not a graphic layout.
 * @param {Band[]} bands
 * @param {readonly number[]} [freqs]
 * @returns {number[] | null}
 */
export function graphicGains(bands, freqs = GRAPHIC_FREQS) {
  if (bands.length !== freqs.length) return null;
  for (let i = 0; i < freqs.length; i++) if (bands[i].freq !== freqs[i]) return null;
  return bands.map((b) => b.gain);
}

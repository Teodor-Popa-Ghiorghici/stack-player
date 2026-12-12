/* The curve editor's geometry (pure): log frequency across, dB up, the handles where the
   bands are, and what a drag or a wheel turn means for a band. */
import { KNOB_FREQS } from '../engine/eq/model.js';

/** @typedef {import('../../shared/dsp/biquad.js').Band} Band */
/** @typedef {{kind: 'band' | 'knob', i: number, x: number, y: number}} Handle */

export const FMIN = 20;
export const FMAX = 20000;

/**
 * @param {number} w @param {number} h @param {number} [range] dB shown either side of 0
 * @param {number} [pad] px kept clear at the edges for the handles
 */
export function axes(w, h, range = 15, pad = 10) {
  const lr = Math.log(FMAX / FMIN);
  const iw = Math.max(1, w - 2 * pad);
  const ih = Math.max(1, h - 2 * pad);
  return {
    w, h, range, pad,
    fx: (/** @type {number} */ f) => pad + (Math.log(Math.max(FMIN, Math.min(FMAX, f)) / FMIN) / lr) * iw,
    xf: (/** @type {number} */ x) => FMIN * Math.exp((Math.max(0, Math.min(iw, x - pad)) / iw) * lr),
    gy: (/** @type {number} */ db) => pad + ((range - Math.max(-range, Math.min(range, db))) / (2 * range)) * ih,
    yg: (/** @type {number} */ y) => range - ((Math.max(0, Math.min(ih, y - pad))) / ih) * 2 * range,
  };
}

/** The dB range that shows the whole curve: 15 dB, or 24 when it goes further. @param {ArrayLike<number>} db */
export const rangeFor = (db) => (Array.prototype.some.call(db, (/** @type {number} */ v) => Math.abs(v) > 14.5) ? 24 : 15);

/**
 * @param {ReturnType<typeof axes>} ax @param {Band[]} bands @param {number[]} knobs  [] hides the knob handles
 * @returns {Handle[]}
 */
export function handles(ax, bands, knobs) {
  /** @type {Handle[]} */
  const out = bands.map((b, i) => ({ kind: 'band', i, x: ax.fx(b.freq), y: ax.gy(b.type.endsWith('pass') ? 0 : b.gain) }));
  knobs.forEach((g, i) => out.push({ kind: 'knob', i, x: ax.fx(KNOB_FREQS[i]), y: ax.gy(g) }));
  return out;
}

/** The handle under (x, y), nearest first; bands win over knobs at the same spot. @param {Handle[]} hs @param {number} x @param {number} y */
export function hit(hs, x, y, r = 9) {
  /** @type {Handle | null} */
  let best = null;
  let bd = r * r;
  for (const h of hs) {
    const d = (h.x - x) ** 2 + (h.y - y) ** 2 - (h.kind === 'band' ? 1 : 0);
    if (d <= bd) (bd = d), (best = h);
  }
  return best;
}

/** Frequencies as people type them: whole hertz to 1 kHz, then 10 Hz steps. @param {number} f */
export const roundFreq = (f) => (f < 1000 ? Math.round(f) : Math.round(f / 10) * 10);
/** @param {number} db */
export const roundGain = (db) => Math.round(db * 10) / 10;

/** A drag to (x, y): the band's new frequency and gain (a pass filter keeps gain 0). @param {ReturnType<typeof axes>} ax @param {Band} b @param {number} x @param {number} y */
export function dragBand(ax, b, x, y) {
  return { freq: roundFreq(ax.xf(x)), gain: b.type.endsWith('pass') ? 0 : roundGain(ax.yg(y)) };
}

/** A wheel step: Q a sixth of an octave narrower (up) or wider (down). @param {number} q @param {number} deltaY */
export const wheelQ = (q, deltaY) => Math.round(Math.max(0.1, Math.min(20, q * Math.pow(2, (deltaY < 0 ? 1 : -1) / 6))) * 1000) / 1000;

/** Compact frequency words for the axis: 20, 100, 1k, 10k. @param {number} f */
export const freqLabel = (f) => (f >= 1000 ? `${f / 1000}k` : String(f));

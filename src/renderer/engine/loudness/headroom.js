/* Automatic headroom (pure): the face's tone controls (the 8-band EQ, BASS and LOUD) as
   parametric bands, and how far their summed curve boosts anywhere. The signal is lowered
   by that much before the chain, so a boost reshapes the sound without pushing it into the
   limiter. The TRIM knob is left out on purpose: it is a level control, and cancelling it
   would make the knob do nothing. The limiter still catches whatever trim and volume add. */
import { EQ_BANDS } from '../chain/chain.js';
import { headroomDb } from '../../../shared/dsp/preamp.js';

/** @typedef {import('../chain/chain.js').ChainParams} ChainParams */
/** @typedef {import('../../../shared/dsp/biquad.js').Band} Band */

/* Web Audio shelves have a fixed slope (Q 1/sqrt 2); peaking bands without a Q use 1 */
const SHELF_Q = Math.SQRT1_2;

/** The tone stages that are in circuit, as the chain sets them (chain.js apply). @param {ChainParams} P @returns {Band[]} */
export function toneBands(P) {
  /** @type {Band[]} */
  const out = [];
  if (P.eqOn && !P.ab)
    EQ_BANDS.forEach((b, i) => {
      const gain = P.eq[i] || 0;
      if (gain) out.push({ type: /** @type {any} */ (b.type), freq: b.f, gain, q: b.type === 'peaking' ? b.q || 1 : SHELF_Q });
    });
  if (P.bassBoost) out.push({ type: 'lowshelf', freq: 90, gain: 7.5, q: SHELF_Q });
  if (P.loud) {
    const lift = (1 - Math.min(1, P.vol)) * 9 + 2.5;
    out.push({ type: 'lowshelf', freq: 120, gain: lift, q: SHELF_Q }, { type: 'highshelf', freq: 8000, gain: lift * 0.65, q: SHELF_Q });
  }
  return out;
}

/** dB to take away before the chain (0 when nothing boosts). @param {ChainParams} P @param {number} sampleRate */
export function toneHeadroomDb(P, sampleRate) {
  const bands = toneBands(P);
  if (!bands.some((b) => b.gain > 0)) return 0;
  return Math.round(headroomDb(bands, sampleRate) * 100) / 100;
}

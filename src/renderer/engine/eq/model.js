/* The parametric EQ as data (pure, B17): a profile is a list of B07 bands with a preamp;
   the face's 8 knobs are 8 more bands (the graphic view); plan() turns both, plus the
   stereo tools, into what the worklet runs and what stages() reports. */
import { BAND_TYPES, Q_BUTTERWORTH, chainDb, logFreqs } from '../../../shared/dsp/biquad.js';
import { graphicBands } from '../../../shared/dsp/graphic.js';
import { autoPreampDb } from '../../../shared/dsp/preamp.js';
import { parseEqApo, formatEqApo } from '../../../shared/dsp/autoeq.js';

/** @typedef {import('../../../shared/dsp/biquad.js').Band} Band */
/** @typedef {{name: string, bands: Band[], preamp: number, auto: boolean}} Profile */
/** @typedef {'none' | 'left' | 'right' | 'both'} Invert */
/**
 * What the worklet runs. identity: nothing changes the samples (copied as they are).
 * @typedef {{identity: boolean, gain: number, bands: Band[], crossfeed: number, swap: boolean, invert: Invert}} Plan
 */

export const MAX_BANDS = 20;
export const INVERTS = /** @type {const} */ (['none', 'left', 'right', 'both']);
export const LIMITS = Object.freeze({ fmin: 10, fmax: 24000, gain: 24, qmin: 0.1, qmax: 20, preamp: 30 });

/* The face's knobs as the legacy chain built them (engine/chain/chain.js EQ_BANDS): the
   same frequencies, peaking Q 1.1, shelves at Web Audio's fixed slope. Kept here, not
   imported, so this file stays free of the chain's Web Audio code. */
export const KNOB_FREQS = Object.freeze([80, 160, 320, 640, 1300, 2600, 5200, 10000]);
export const KNOB_Q = 1.1;

const clamp = (/** @type {number} */ v, /** @type {number} */ lo, /** @type {number} */ hi, /** @type {number} */ d) =>
  Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d;

/** A band from anywhere (settings, a file, a drag), made safe. @param {any} b @returns {Band} */
export function cleanBand(b) {
  const type = BAND_TYPES.includes(b?.type) ? b.type : 'peaking';
  /** @type {Band} */
  const out = {
    type,
    freq: clamp(Number(b?.freq), LIMITS.fmin, LIMITS.fmax, 1000),
    gain: clamp(Number(b?.gain), -LIMITS.gain, LIMITS.gain, 0),
    q: clamp(Number(b?.q), LIMITS.qmin, LIMITS.qmax, type === 'peaking' ? 1 : Q_BUTTERWORTH),
  };
  if (b?.on === false) out.on = false;
  return out;
}

/** @param {any} p @returns {Profile} */
export function cleanProfile(p) {
  return {
    name: typeof p?.name === 'string' ? p.name.slice(0, 80) : '',
    bands: Array.isArray(p?.bands) ? p.bands.slice(0, MAX_BANDS).map(cleanBand) : [],
    preamp: clamp(Number(p?.preamp), -LIMITS.preamp, LIMITS.preamp, 0),
    auto: p?.auto !== false,
  };
}

/**
 * An AutoEq ParametricEQ.txt (or any Equalizer APO config) as a profile. Bands past 20
 * are dropped and said so.
 * @param {string} text @param {string} name
 * @returns {{profile: Profile, warnings: {line: number, msg: string}[], dropped: number}}
 */
export function importEqApo(text, name) {
  const f = parseEqApo(text);
  const dropped = Math.max(0, f.bands.length - MAX_BANDS);
  return { profile: cleanProfile({ name, bands: f.bands, preamp: f.preamp, auto: true }), warnings: f.warnings, dropped };
}

/** @param {Profile} p */
export const exportEqApo = (p) => formatEqApo({ preamp: p.preamp, bands: p.bands });

/** The 8 knobs as bands; knobs at 0 are left out. @param {number[]} gains @returns {Band[]} */
export function knobBands(gains) {
  if (!gains || gains.length !== KNOB_FREQS.length) return [];
  return graphicBands(gains, { freqs: KNOB_FREQS, q: KNOB_Q }).filter((b) => b.gain !== 0);
}

/** The preamp that plays: the profile's, lowered further when auto and the curve still boosts. @param {Profile} p @param {number} sr */
export const profilePreampDb = (p, sr) => (p.auto ? autoPreampDb(p.bands, sr, p.preamp) : p.preamp);

/**
 * How much louder (+) or quieter (-) the EQ makes pink noise, 20 Hz to 20 kHz: the gain the
 * bypassed sound gets while comparing, so A/B is not won by the louder side.
 * @param {Band[]} bands @param {number} preampDb @param {number} sr
 */
export function matchDb(bands, preampDb, sr) {
  if (!bands.some((b) => b.on !== false)) return preampDb;
  const fs = logFreqs(96, 20, Math.min(20000, sr * 0.45));
  let p = 0;
  for (const f of fs) p += Math.pow(10, chainDb(bands, f, sr) / 10);
  return Math.round((10 * Math.log10(p / fs.length) + preampDb) * 100) / 100;
}

/**
 * What the worklet runs.
 * @param {{profile: Profile | null, on: boolean, knobs: number[], knobsOn: boolean, compare: boolean,
 *   levelMatch: boolean, crossfeed: number, swap: boolean, invert: Invert, sampleRate: number}} s
 * @returns {Plan & {preampDb: number, matchDb: number, profileBands: number, knobBands: number}}
 */
export function plan(s) {
  const prof = s.on && s.profile ? s.profile : null;
  const pb = prof ? prof.bands.filter((b) => b.on !== false) : [];
  const kb = s.knobsOn ? knobBands(s.knobs) : [];
  const preampDb = prof && (pb.length || prof.preamp) ? profilePreampDb(prof, s.sampleRate) : 0;
  const bands = [...pb, ...kb];
  const match = matchDb(bands, preampDb, s.sampleRate);
  const crossfeed = Math.max(0, Math.min(3, Math.round(s.crossfeed) || 0));
  const invert = INVERTS.includes(s.invert) ? s.invert : 'none';
  /* comparing: the EQ (profile, knobs and preamp) is out; the stereo tools stay, they are
     not what is being compared */
  const gainDb = s.compare ? (s.levelMatch ? Math.min(0, match) : 0) : preampDb;
  const live = s.compare ? [] : bands;
  const gain = Math.pow(10, gainDb / 20);
  return {
    identity: !live.length && gainDb === 0 && !crossfeed && !s.swap && invert === 'none',
    gain,
    bands: live,
    crossfeed,
    swap: !!s.swap,
    invert,
    preampDb,
    matchDb: match,
    profileBands: pb.length,
    knobBands: kb.length,
  };
}

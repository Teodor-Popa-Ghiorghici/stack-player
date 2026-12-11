/* Bauer stereophonic-to-binaural crossfeed, the bs2b design: each ear gets the other
   channel low-passed and attenuated, and its own channel through a matching high shelf,
   so a mono (centre) signal keeps the same level and tone. */

/** @typedef {{fc: number, feedDb: number}} CrossfeedLevel */
/**
 * @typedef {object} CrossfeedCoefs
 * @property {number} loA0   cross path one-pole low-pass: y = loA0 * x + loB1 * y'
 * @property {number} loB1
 * @property {number} hiA0   direct path shelf: y = hiA0 * x + hiA1 * x' + hiB1 * y'
 * @property {number} hiA1
 * @property {number} hiB1
 * @property {number} gain   output trim that keeps mono at unity
 */

/* strength 1..3 are bs2b's presets from lightest to strongest: Jan Meier, Chu Moy, and
   bs2b's default. feedDb is how far the cross path sits under the direct one in the
   bass, so a larger number is a lighter effect. */
/** @type {Readonly<Record<number, CrossfeedLevel>>} */
export const CROSSFEED_LEVELS = Object.freeze({
  1: { fc: 650, feedDb: 9.5 },
  2: { fc: 700, feedDb: 6.0 },
  3: { fc: 700, feedDb: 4.5 },
});

/**
 * @param {CrossfeedLevel} level
 * @param {number} sampleRate
 * @returns {CrossfeedCoefs}
 */
export function crossfeedCoefs(level, sampleRate) {
  const { fc, feedDb } = level;
  const gbLo = feedDb * (-5 / 6) - 3;
  const gbHi = feedDb / 6 - 3;
  const gLo = Math.pow(10, gbLo / 20);
  const gHi = 1 - Math.pow(10, gbHi / 20);
  const fHi = fc * Math.pow(2, (gbLo - 20 * Math.log10(gHi)) / 12);
  let x = Math.exp((-2 * Math.PI * fc) / sampleRate);
  const loB1 = x;
  const loA0 = gLo * (1 - x);
  x = Math.exp((-2 * Math.PI * fHi) / sampleRate);
  return {
    loA0,
    loB1,
    hiA0: 1 - gHi * (1 - x),
    hiA1: -x,
    hiB1: x,
    gain: 1 / (1 - gHi + gLo),
  };
}

/**
 * Stateful stereo crossfeed for blocks; strength 0 passes audio through untouched.
 * @param {number} strength  0 (off) .. 3
 * @param {number} sampleRate
 */
export function createCrossfeed(strength, sampleRate) {
  const level = CROSSFEED_LEVELS[strength];
  const c = level ? crossfeedCoefs(level, sampleRate) : null;
  /* lo L, lo R, hi L, hi R, previous input L, R */
  const s = new Float64Array(6);
  return {
    /**
     * @param {Float32Array} left   processed in place
     * @param {Float32Array} right  processed in place
     */
    process(left, right) {
      if (!c) return;
      /* indexed reads: destructuring a typed array makes an iterator per block */
      let loL = s[0],
        loR = s[1],
        hiL = s[2],
        hiR = s[3],
        xl = s[4],
        xr = s[5];
      for (let n = 0; n < left.length; n++) {
        const l = left[n];
        const r = right[n];
        loL = c.loA0 * l + c.loB1 * loL;
        loR = c.loA0 * r + c.loB1 * loR;
        hiL = c.hiA0 * l + c.hiA1 * xl + c.hiB1 * hiL;
        hiR = c.hiA0 * r + c.hiA1 * xr + c.hiB1 * hiR;
        xl = l;
        xr = r;
        left[n] = (hiL + loR) * c.gain;
        right[n] = (hiR + loL) * c.gain;
      }
      s[0] = loL;
      s[1] = loR;
      s[2] = hiL;
      s[3] = hiR;
      s[4] = xl;
      s[5] = xr;
    },
    reset: () => s.fill(0),
    active: !!c,
  };
}

/* ITU-R BS.1770 K-weighting at any sample rate. The standard lists coefficients only for
   48 kHz; these are the analogue prototypes behind them (as derived for libebur128),
   bilinear-transformed per rate, so 44.1 kHz and hi-res files measure the same. */

/** @typedef {import('./biquad.js').Coefs} Coefs */

/**
 * @param {number} sampleRate
 * @returns {[Coefs, Coefs]}  high-shelf pre-filter, then the RLB high-pass
 */
export function kWeighting(sampleRate) {
  let f0 = 1681.974450955533;
  const G = 3.999843853973347;
  let Q = 0.7071752369554196;
  let K = Math.tan((Math.PI * f0) / sampleRate);
  const Vh = Math.pow(10, G / 20);
  const Vb = Math.pow(Vh, 0.4996667741545416);
  let a0 = 1 + K / Q + K * K;
  const shelf = {
    b0: (Vh + (Vb * K) / Q + K * K) / a0,
    b1: (2 * (K * K - Vh)) / a0,
    b2: (Vh - (Vb * K) / Q + K * K) / a0,
    a1: (2 * (K * K - 1)) / a0,
    a2: (1 - K / Q + K * K) / a0,
  };
  f0 = 38.13547087602444;
  Q = 0.5003270373238773;
  K = Math.tan((Math.PI * f0) / sampleRate);
  a0 = 1 + K / Q + K * K;
  const hp = {
    b0: 1,
    b1: -2,
    b2: 1,
    a1: (2 * (K * K - 1)) / a0,
    a2: (1 - K / Q + K * K) / a0,
  };
  return [shelf, hp];
}

/**
 * BS.1770 channel weights by channel count, in WAV/FLAC order (L R C LFE Ls Rs).
 * 5-channel input is taken as L R C Ls Rs.
 * @param {number} channels
 */
export function channelWeights(channels) {
  if (channels === 5) return [1, 1, 1, 1.41, 1.41];
  if (channels === 6) return [1, 1, 1, 0, 1.41, 1.41];
  if (channels === 8) return [1, 1, 1, 0, 1.41, 1.41, 1.41, 1.41];
  return new Array(channels).fill(1);
}

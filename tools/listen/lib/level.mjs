/* Sample peak, true peak (4x oversampled, as ITU-R BS.1770-4 Annex 2), RMS and DC offset. */

/** @param {number} x linear amplitude @returns {number} dB (-Infinity for 0) */
export const toDb = (x) => 20 * Math.log10(x);
/** @param {number} db */
export const fromDb = (db) => 10 ** (db / 20);

/** @param {Float32Array[]} channels @returns {number} dBFS */
export function peakDb(channels) {
  let p = 0;
  for (const ch of channels) for (let i = 0; i < ch.length; i++) p = Math.max(p, Math.abs(ch[i]));
  return toDb(p);
}

/* 4-phase polyphase interpolator: 48 taps, Hann-windowed sinc, 12 taps per phase */
const TAPS = 12;
const PHASES = (() => {
  const L = 4;
  const N = TAPS * L;
  /** @type {Float64Array[]} */
  const ph = Array.from({ length: L }, () => new Float64Array(TAPS));
  for (let n = 0; n < N; n++) {
    const t = (n - (N - 1) / 2) / L;
    const sinc = t === 0 ? 1 : Math.sin(Math.PI * t) / (Math.PI * t);
    const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * (n + 0.5)) / N);
    ph[n % L][Math.floor(n / L)] = sinc * w;
  }
  return ph;
})();

/** @param {Float32Array[]} channels @returns {number} dBTP */
export function truePeakDb(channels) {
  let p = 0;
  for (const ch of channels) {
    for (let i = 0; i < ch.length; i++) p = Math.max(p, Math.abs(ch[i]));
    for (let i = 0; i + TAPS <= ch.length; i++) {
      for (const h of PHASES) {
        let s = 0;
        for (let k = 0; k < TAPS; k++) s += h[k] * ch[i + TAPS - 1 - k];
        if (Math.abs(s) > p) p = Math.abs(s);
      }
    }
  }
  return toDb(p);
}

/** @param {Float32Array[]} channels @param {number} [from] @param {number} [to] @returns {number} dBFS */
export function rmsDb(channels, from = 0, to = channels[0]?.length ?? 0) {
  let s = 0;
  let n = 0;
  for (const ch of channels)
    for (let i = from; i < to; i++) {
      s += ch[i] * ch[i];
      n++;
    }
  return n ? 10 * Math.log10(s / n) : -Infinity;
}

/** Mean of each channel (linear). @param {Float32Array[]} channels */
export function dcOffset(channels) {
  return channels.map((ch) => {
    let s = 0;
    for (let i = 0; i < ch.length; i++) s += ch[i];
    return ch.length ? s / ch.length : 0;
  });
}

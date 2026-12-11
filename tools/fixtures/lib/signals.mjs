/* Deterministic test signals (pure). Every generator returns {sampleRate, channels} with
   Float32Array channels; randomness comes from a seeded PRNG so runs are byte-identical. */
import { rng } from '../library-fake.mjs';
import { integratedLufs } from '../../listen/lib/loudness.mjs';

/** @typedef {{sampleRate: number, channels: Float32Array[]}} Audio */

/** @param {number} db */
const amp = (db) => 10 ** (db / 20);

/** Raised-cosine fade in over `n` samples and out over `m`. @param {Float32Array} x */
export function fade(x, n, m = n) {
  for (let i = 0; i < n && i < x.length; i++) x[i] *= 0.5 - 0.5 * Math.cos((Math.PI * i) / n);
  for (let i = 0; i < m && i < x.length; i++) x[x.length - 1 - i] *= 0.5 - 0.5 * Math.cos((Math.PI * i) / m);
  return x;
}

/**
 * The gapless reference: 1 kHz sine plus a slow log sweep (40 Hz to 4 kHz over the whole
 * length), right channel a quarter cycle ahead so a channel swap would show.
 * @param {number} sampleRate @param {number} seconds
 * @returns {Audio}
 */
export function gaplessSignal(sampleRate, seconds) {
  const n = Math.round(sampleRate * seconds);
  const L = new Float32Array(n);
  const R = new Float32Array(n);
  const f1 = 40;
  const f2 = 4000;
  const k = Math.log(f2 / f1);
  for (let i = 0; i < n; i++) {
    const t = i / sampleRate;
    const ph = ((2 * Math.PI * f1 * seconds) / k) * (Math.exp((k * t) / seconds) - 1);
    const tone = 2 * Math.PI * 1000 * t;
    L[i] = amp(-12) * Math.sin(tone) + amp(-12) * Math.sin(ph);
    R[i] = amp(-12) * Math.cos(tone) + amp(-12) * Math.sin(ph + Math.PI / 2);
  }
  const f = Math.round(sampleRate * 0.01);
  return { sampleRate, channels: [fade(L, f), fade(R, f)] };
}

/**
 * Exponential sine sweep (Farina), stereo identical, with short fades.
 * @param {number} sampleRate @param {number} seconds @param {number} [dbfs]
 * @returns {Audio}
 */
export function logSweep(sampleRate, seconds, dbfs = -6) {
  const n = Math.round(sampleRate * seconds);
  const f1 = 10;
  const f2 = Math.min(sampleRate * 0.45, 40000);
  const k = Math.log(f2 / f1);
  const x = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / sampleRate;
    x[i] = amp(dbfs) * Math.sin(((2 * Math.PI * f1 * seconds) / k) * (Math.exp((k * t) / seconds) - 1));
  }
  fade(x, Math.round(sampleRate * 0.05), Math.round(sampleRate * 0.005));
  return { sampleRate, channels: [x, Float32Array.from(x)] };
}

/** One full-band click at 100 ms, -6 dBFS. @param {number} sampleRate @param {number} seconds */
export function impulse(sampleRate, seconds) {
  const x = new Float32Array(Math.round(sampleRate * seconds));
  x[Math.round(sampleRate * 0.1)] = amp(-6);
  return { sampleRate, channels: [x, Float32Array.from(x)] };
}

/**
 * Pink noise (Paul Kellet's filter on seeded white noise), decorrelated stereo, scaled to
 * `lufs` integrated. Loud targets cannot fit pink noise's crest factor, so samples are
 * clipped at `ceiling` and the level re-measured until it lands within 0.01 LU.
 * @param {number} sampleRate @param {number} seconds @param {number} lufs @param {number} seed
 * @returns {Audio}
 */
export function pinkNoise(sampleRate, seconds, lufs, seed, ceiling = 0.98) {
  const r = rng(seed);
  const n = Math.round(sampleRate * seconds);
  const raw = [0, 1].map(() => {
    const x = new Float32Array(n);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0; // prettier-ignore
    for (let i = 0; i < n; i++) {
      const w = r() * 2 - 1;
      b0 = 0.99886 * b0 + w * 0.0555179;
      b1 = 0.99332 * b1 + w * 0.0750759;
      b2 = 0.969 * b2 + w * 0.153852;
      b3 = 0.8665 * b3 + w * 0.3104856;
      b4 = 0.55 * b4 + w * 0.5329522;
      b5 = -0.7616 * b5 - w * 0.016898;
      x[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
      b6 = w * 0.115926;
    }
    return fade(x, Math.round(sampleRate * 0.01));
  });
  let gain = 1;
  /** @type {Audio} */
  let out = { sampleRate, channels: raw };
  for (let it = 0; it < 12; it++) {
    out = {
      sampleRate,
      channels: raw.map((x) => x.map((v) => Math.max(-ceiling, Math.min(ceiling, v * gain)))),
    };
    const err = lufs - integratedLufs(out);
    if (Math.abs(err) < 0.01) break;
    gain *= amp(err);
  }
  return out;
}

/**
 * Silence-edged track for smart crossfade: `lead` s of digital silence, a tone that fades
 * in over 10 ms, and a `tail` s fade-out (linear in dB down to -60, then silence).
 * @param {number} sampleRate @param {number} seconds @param {number} freq
 */
export function edged(sampleRate, seconds, freq, lead = 1, tail = 2) {
  const n = Math.round(sampleRate * seconds);
  const a = Math.round(sampleRate * lead);
  const fadeStart = n - Math.round(sampleRate * tail);
  const x = new Float32Array(n);
  for (let i = a; i < n; i++) {
    const g = i < fadeStart ? 1 : amp((-60 * (i - fadeStart)) / (n - fadeStart));
    x[i] = amp(-9) * g * Math.sin((2 * Math.PI * freq * (i - a)) / sampleRate);
  }
  fade(x.subarray(a), Math.round(sampleRate * 0.01), 1);
  x[n - 1] = 0;
  return { audio: { sampleRate, channels: [x, Float32Array.from(x)] }, leadSamples: a, fadeStart };
}

/**
 * Intersample-peak torture: a sine at fs/4 sampled at 45 degrees, so every sample is at
 * ±1.0 (0 dBFS) while the waveform between them reaches +3.01 dBTP. Bursts alternate with
 * a quieter 440 Hz tone so limiters have something to release into.
 * @param {number} sampleRate @param {number} seconds
 */
export function hot(sampleRate, seconds) {
  const n = Math.round(sampleRate * seconds);
  const x = new Float32Array(n);
  const burst = Math.round(sampleRate * 0.5);
  for (let i = 0; i < n; i++) {
    x[i] =
      Math.floor(i / burst) % 2 === 0
        ? Math.SQRT2 * Math.sin((Math.PI / 2) * i + Math.PI / 4)
        : amp(-6) * Math.sin((2 * Math.PI * 440 * i) / sampleRate);
  }
  return { sampleRate, channels: [x, Float32Array.from(x)] };
}

/** Digital silence. @param {number} sampleRate @param {number} seconds @param {number} [nch] */
export const silence = (sampleRate, seconds, nch = 2) => ({
  sampleRate,
  channels: Array.from({ length: nch }, () => new Float32Array(Math.round(sampleRate * seconds))),
});

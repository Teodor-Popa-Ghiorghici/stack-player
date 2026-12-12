/* Spectrum tools (B26): a radix-2 FFT, an averaged magnitude spectrum, and the cutoff test
   for "fake lossless": lossy encoders low-pass the music (MP3 at 128 kb/s near 16 kHz, at
   320 near 19-20 kHz), so a FLAC whose energy stops well below Nyquist was likely made from
   an MP3. The cutoff is the highest band still within 60 dB of the spectrum's loudest band,
   and a cliff is a sharp drop there rather than a gentle roll-off. */

/** In place, re/im of length 2^k. @param {Float64Array} re @param {Float64Array} im */
export function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wr = Math.cos(ang), wi = Math.sin(ang); // prettier-ignore
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0; // prettier-ignore
      for (let k = 0; k < len / 2; k++) {
        const a = i + k, b = a + len / 2; // prettier-ignore
        const tr = re[b] * cr - im[b] * ci;
        const ti = re[b] * ci + im[b] * cr;
        re[b] = re[a] - tr;
        im[b] = im[a] - ti;
        re[a] += tr;
        im[a] += ti;
        const nr = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = nr;
      }
    }
  }
}

/** Averages Hann-windowed power spectra of mono frames. @param {number} size power of two */
export function createAverager(size = 4096) {
  const acc = new Float64Array(size / 2);
  const win = Float64Array.from({ length: size }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (size - 1)));
  const re = new Float64Array(size);
  const im = new Float64Array(size);
  let frames = 0;
  return {
    size,
    /** @param {ArrayLike<number>} x at least `size` samples */
    push(x) {
      for (let i = 0; i < size; i++) (re[i] = x[i] * win[i]), (im[i] = 0); // prettier-ignore
      fft(re, im);
      for (let k = 0; k < size / 2; k++) acc[k] += re[k] * re[k] + im[k] * im[k];
      frames++;
    },
    /** dB per bin */
    db: () => Float64Array.from(acc, (p) => (frames && p > 0 ? 10 * Math.log10(p / frames) : -200)),
  };
}

/**
 * @param {ArrayLike<number>} db power per bin (dB), bins spread evenly up to sampleRate / 2
 * @param {number} sampleRate
 * @returns {{cutoffHz: number, cliff: boolean}}
 */
export function findCutoff(db, sampleRate) {
  const n = db.length;
  const hz = (/** @type {number} */ k) => (k * sampleRate) / 2 / n;
  /* smooth over ~200 Hz bands */
  const w = Math.max(1, Math.round((200 / (sampleRate / 2)) * n));
  const band = (/** @type {number} */ k) => {
    let s = 0, c = 0; // prettier-ignore
    for (let i = Math.max(0, k - w); i <= Math.min(n - 1, k + w); i++) (s += db[i]), c++; // prettier-ignore
    return s / c;
  };
  let top = -Infinity;
  for (let k = Math.floor(n * 0.01); k < n; k += w) top = Math.max(top, band(k));
  let k = n - 1 - w;
  while (k > w && band(k) < top - 60) k -= w;
  const below = band(Math.max(0, k - 4 * w));
  const above = band(Math.min(n - 1, k + 4 * w));
  return { cutoffHz: Math.round(hz(k)), cliff: below - above > 30 };
}

/** A lossless file whose music stops early with a cliff, where lossy encoders put their
 * low-pass (11 to 20.5 kHz; a test tone or a dull recording that ends far lower is not one).
 * @param {{cutoffHz: number, cliff: boolean}} c @param {number} sampleRate */
export const looksTranscoded = (c, sampleRate) => c.cliff && c.cutoffHz >= 11000 && c.cutoffHz < Math.min(20500, sampleRate * 0.45);

/* Magnitude response of a system from its input and output sweeps: |FFT(out) / FFT(in)|,
   averaged in fractional-octave bands so the result is stable and easy to compare. */
import { spectrum, nextPow2 } from './fft.mjs';

/** ISO-ish log-spaced centre frequencies, 1/3 octave by default. */
export function bandCentres(lo = 20, hi = 20000, perOctave = 3) {
  const out = [];
  for (let f = lo; f <= hi * 1.0001; f *= 2 ** (1 / perOctave)) out.push(f);
  return out;
}

/**
 * @param {Float32Array} input @param {Float32Array} output
 * @param {number} sampleRate
 * @param {number[]} [freqs]   band centres (Hz); bands span ±1/6 octave
 * @returns {{f: number, db: number}[]}
 */
export function magnitudeResponse(input, output, sampleRate, freqs = bandCentres()) {
  const n = nextPow2(Math.max(input.length, output.length));
  const X = spectrum(input, n);
  const Y = spectrum(output, n);
  const bin = sampleRate / n;
  return freqs
    .filter((f) => f < sampleRate / 2)
    .map((f) => {
      const lo = Math.max(1, Math.floor((f * 2 ** (-1 / 6)) / bin));
      const hi = Math.min(n / 2, Math.ceil((f * 2 ** (1 / 6)) / bin));
      let py = 0;
      let px = 0;
      for (let k = lo; k <= hi; k++) {
        py += Y.re[k] ** 2 + Y.im[k] ** 2;
        px += X.re[k] ** 2 + X.im[k] ** 2;
      }
      return { f, db: px > 0 ? 10 * Math.log10(py / px) : -Infinity };
    });
}

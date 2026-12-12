/* Analyser bins -> a few bands a visual can draw. The bins of an AnalyserNode are linear
   in frequency; ears are not, so bands are spaced on a log scale between `lo` and `hi`
   and each takes the loudest bin it covers (a mean would flatten the treble). */

/**
 * The [from, to) bin range of every band, computed once per size.
 * @param {number} n  bands
 * @param {{bins: number, rate: number, lo?: number, hi?: number}} o  bins = fftSize / 2
 * @returns {Int32Array}  2n entries: from0, to0, from1, to1 ...
 */
export function bandEdges(n, o) {
  const lo = o.lo ?? 30, hi = Math.min(o.hi ?? 16000, o.rate / 2);
  const hz = o.rate / 2 / o.bins;
  const out = new Int32Array(n * 2);
  let prev = Math.max(1, Math.floor(lo / hz));
  for (let i = 0; i < n; i++) {
    const f = lo * Math.pow(hi / lo, (i + 1) / n);
    const to = Math.min(o.bins, Math.max(prev + 1, Math.round(f / hz)));
    out[i * 2] = Math.min(prev, o.bins - 1);
    out[i * 2 + 1] = Math.max(to, out[i * 2] + 1);
    prev = to;
  }
  return out;
}

/**
 * Bands 0..1 from byte frequency data, written into `out`.
 * @param {ArrayLike<number>} freq @param {Int32Array} edges @param {Float32Array} out
 */
export function readBands(freq, edges, out) {
  for (let i = 0; i < out.length; i++) {
    let m = 0;
    for (let k = edges[i * 2], e = edges[i * 2 + 1]; k < e && k < freq.length; k++) if (freq[k] > m) m = freq[k];
    out[i] = m / 255;
  }
  return out;
}

/**
 * Peak hold: a peak jumps up at once and falls `fall` per second.
 * @param {Float32Array} peaks @param {Float32Array} now @param {number} dt seconds @param {number} [fall]
 */
export function holdPeaks(peaks, now, dt, fall = 0.6) {
  for (let i = 0; i < peaks.length; i++) peaks[i] = Math.max(now[i], peaks[i] - fall * dt);
  return peaks;
}

/** How loud overall, 0..1 (the bands' mean, low bands weighted up: they carry the beat). @param {Float32Array} b */
export function energy(b) {
  if (!b.length) return 0;
  let s = 0, w = 0;
  for (let i = 0; i < b.length; i++) {
    const k = i < b.length / 4 ? 2 : 1;
    s += b[i] * k; w += k;
  }
  return s / w;
}

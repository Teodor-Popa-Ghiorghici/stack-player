/* EBU R128 / ITU-R BS.1770-4 loudness. Local copy until B07 lands src/shared/dsp/r128.js;
   then this file should re-export that one. K-weighting is designed for any sample rate
   with the same formulas as libebur128, so 44.1 to 192 kHz all measure the same. */

/** @param {number} fs */
function kFilters(fs) {
  let f0 = 1681.974450955533;
  const G = 3.999843853973347;
  let Q = 0.7071752369554196;
  let K = Math.tan((Math.PI * f0) / fs);
  const Vh = 10 ** (G / 20);
  const Vb = Vh ** 0.4996667741545416;
  let a0 = 1 + K / Q + K * K;
  const shelf = {
    b: [(Vh + (Vb * K) / Q + K * K) / a0, (2 * (K * K - Vh)) / a0, (Vh - (Vb * K) / Q + K * K) / a0],
    a: [(2 * (K * K - 1)) / a0, (1 - K / Q + K * K) / a0],
  };
  f0 = 38.13547087602444;
  Q = 0.5003270373238773;
  K = Math.tan((Math.PI * f0) / fs);
  a0 = 1 + K / Q + K * K;
  const hp = { b: [1, -2, 1], a: [(2 * (K * K - 1)) / a0, (1 - K / Q + K * K) / a0] };
  return [shelf, hp];
}

/** K-weighted squares of one channel. @param {Float32Array} x @param {number} fs */
function weightedSquares(x, fs) {
  let y = Float64Array.from(x);
  for (const { b, a } of kFilters(fs)) {
    const out = new Float64Array(y.length);
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0; // prettier-ignore
    for (let i = 0; i < y.length; i++) {
      const v = b[0] * y[i] + b[1] * x1 + b[2] * x2 - a[0] * y1 - a[1] * y2;
      x2 = x1;
      x1 = y[i];
      y2 = y1;
      y1 = v;
      out[i] = v;
    }
    y = out;
  }
  for (let i = 0; i < y.length; i++) y[i] *= y[i];
  return y;
}

/** Mean-square power per block, summed over channels (weights 1.0 for L, R, C). */
function blockPowers(/** @type {Float32Array[]} */ channels, /** @type {number} */ fs, /** @type {number} */ win, /** @type {number} */ hop) {
  const sq = channels.slice(0, 3).map((c) => weightedSquares(c, fs));
  const n = sq[0]?.length ?? 0;
  const W = Math.round(win * fs);
  const H = Math.round(hop * fs);
  /** @type {number[]} */
  const out = [];
  const prefix = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (const c of sq) s += c[i];
    prefix[i + 1] = prefix[i] + s;
  }
  for (let start = 0; start + W <= n; start += H) out.push((prefix[start + W] - prefix[start]) / W);
  return out;
}

/** @param {number} p */
const lufs = (p) => -0.691 + 10 * Math.log10(p);

/**
 * Integrated loudness with absolute (-70 LUFS) and relative (-10 LU) gates.
 * @param {{sampleRate: number, channels: Float32Array[]}} audio
 * @returns {number} LUFS (-Infinity for silence)
 */
export function integratedLufs({ sampleRate, channels }) {
  const blocks = blockPowers(channels, sampleRate, 0.4, 0.1).filter((p) => lufs(p) > -70);
  if (!blocks.length) return -Infinity;
  const rel = lufs(blocks.reduce((a, b) => a + b, 0) / blocks.length) - 10;
  const gated = blocks.filter((p) => lufs(p) > rel);
  return lufs(gated.reduce((a, b) => a + b, 0) / gated.length);
}

/**
 * Short-term (3 s window) loudness, one value per 100 ms.
 * @param {{sampleRate: number, channels: Float32Array[]}} audio
 * @returns {number[]}
 */
export function shortTermLufs({ sampleRate, channels }) {
  return blockPowers(channels, sampleRate, 3, 0.1).map(lufs);
}

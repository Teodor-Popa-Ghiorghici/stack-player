/* Clicks: samples the local signal does not predict. Each block of 2048 samples gets its own
   order-16 linear predictor (autocorrelation method), so tones and sweeps leave a tiny
   residual and a one-sample jump stands out. A block's residual scale is its median
   absolute residual, so one click cannot hide itself by raising the threshold. */

const BLOCK = 2048;
const ORDER = 16;
/* Hann window for the autocorrelation: without it, block edges bias the predictor and
   a pure tone leaves a residual near -45 dB, which would hide small clicks */
const w = Float64Array.from({ length: BLOCK }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * (i + 0.5)) / BLOCK));

/** Levinson-Durbin. @param {Float64Array} r autocorrelation, r[0..order] @returns {Float64Array} */
function lpc(r, order) {
  const a = new Float64Array(order + 1);
  a[0] = 1;
  let err = r[0] * (1 + 1e-9) + 1e-20; /* tiny white-noise floor keeps it stable */
  for (let i = 1; i <= order; i++) {
    let acc = r[i];
    for (let j = 1; j < i; j++) acc += a[j] * r[i - j];
    const k = -acc / err;
    const prev = a.slice();
    for (let j = 1; j < i; j++) a[j] = prev[j] + k * prev[i - j];
    a[i] = k;
    err *= 1 - k * k;
    if (err <= 0) break;
  }
  return a;
}

/**
 * Prediction residual of one channel.
 * @param {Float32Array} x
 * @returns {Float64Array}
 */
export function residual(x) {
  const e = new Float64Array(x.length);
  for (let start = 0; start < x.length; start += BLOCK) {
    const end = Math.min(x.length, start + BLOCK);
    const r = new Float64Array(ORDER + 1);
    for (let lag = 0; lag <= ORDER; lag++) {
      let s = 0;
      for (let i = start + lag; i < end; i++) s += w[i - start] * x[i] * w[i - start - lag] * x[i - lag];
      r[lag] = s;
    }
    const a = lpc(r, ORDER);
    for (let i = start; i < end; i++) {
      let p = x[i];
      for (let j = 1; j <= ORDER && i - j >= 0; j++) p += a[j] * x[i - j];
      e[i] = p;
    }
  }
  return e;
}

/**
 * @param {Float32Array[]} channels
 * @param {{ratio?: number, floor?: number}} [o]  ratio: times the block's median residual;
 *   floor: absolute residual below which nothing counts (default -50 dBFS: fast sweeps near Nyquist leave about -60)
 * @returns {{at: number, channel: number, size: number}[]}  one entry per event, size = |residual|
 */
export function findClicks(channels, o = {}) {
  const ratio = o.ratio ?? 20;
  const floor = o.floor ?? 10 ** (-50 / 20);
  /** @type {{at: number, channel: number, size: number}[]} */
  const out = [];
  channels.forEach((x, channel) => {
    const e = residual(x);
    let last = -Infinity;
    for (let start = 0; start < e.length; start += BLOCK) {
      const end = Math.min(e.length, start + BLOCK);
      const abs = Array.from(e.subarray(start, end), Math.abs).sort((p, q) => p - q);
      const limit = Math.max(floor, ratio * abs[abs.length >> 1]);
      /* the first ORDER samples have no history to predict from */
      for (let i = Math.max(start, ORDER); i < end; i++) {
        const v = Math.abs(e[i]);
        if (v <= limit) continue;
        /* a single jump disturbs the next ORDER residuals; report it once */
        if (i - last <= ORDER && out.length && out[out.length - 1].channel === channel) {
          const prev = out[out.length - 1];
          if (v > prev.size) prev.size = v;
        } else out.push({ at: i, channel, size: v });
        last = i;
      }
    }
  });
  return out.sort((p, q) => p.at - q.at || p.channel - q.channel);
}

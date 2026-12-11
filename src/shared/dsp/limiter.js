/* Look-ahead true-peak limiter. Every allocation happens at creation, so process() is
   safe in an AudioWorklet's 128-frame callback.

   Why it cannot overshoot: each sample's required gain (ceiling / true peak) goes through
   a running minimum of W = L + 2S samples, then a box average of L samples. Every value in
   the box at the peak's output time holds that peak's gain or lower, so the average does
   too; S samples of slack each side cover the detector's quarter-sample positions and the
   interpolation spread. Release is a one-pole return toward unity that is always clamped
   under the running minimum, so it never weakens the guarantee. */
import { createUpsampler, LATENCY as TP_LATENCY } from './truepeak.js';

const SLACK = 4;

/**
 * @typedef {object} LimiterOptions
 * @property {number} sampleRate
 * @property {number} channels
 * @property {number} [ceilingDb]    true-peak ceiling, default -1 dBTP
 * @property {number} [lookaheadMs]  attack ramp length, default 1.5 ms
 * @property {number} [releaseMs]    time constant back to unity, default 80 ms
 */

/** @param {LimiterOptions} o */
export function createLimiter(o) {
  const { sampleRate, channels } = o;
  /* under the ceiling by the 8x grid's worst miss (0.14 dB at 0.45 fs) plus a hair for the
     gain still changing across the samples that shape an inter-sample peak */
  const ceiling = Math.pow(10, ((o.ceilingDb ?? -1) - 0.16) / 20);
  const L = Math.max(1, Math.round(((o.lookaheadMs ?? 1.5) * sampleRate) / 1000));
  const W = L + 2 * SLACK;
  const latency = TP_LATENCY + L - 1 + SLACK;
  const rel = 1 - Math.exp(-1000 / ((o.releaseMs ?? 80) * sampleRate));

  const ups = Array.from({ length: channels }, () => createUpsampler(8));
  /* audio delay line per channel */
  const dlen = latency;
  const delay = Array.from({ length: channels }, () => new Float32Array(dlen));
  let dpos = 0;
  /* running-minimum deque (values and sample times), capacity W + 1 */
  const cap = W + 1;
  const qv = new Float64Array(cap);
  const qt = new Float64Array(cap);
  let qh = 0;
  let qn = 0;
  let t = 0;
  let release = 1;
  /* box average */
  const box = new Float64Array(L).fill(1);
  let bpos = 0;
  let bsum = L;
  let lastGain = 1;
  let blockMin = 1;

  /** @param {number} g */
  const minPush = (g) => {
    while (qn > 0 && qv[(qh + qn - 1) % cap] >= g) qn--;
    const i = (qh + qn) % cap;
    qv[i] = g;
    qt[i] = t;
    qn++;
    while (qt[qh] <= t - W) {
      qh = (qh + 1) % cap;
      qn--;
    }
    return qv[qh];
  };

  return {
    /** output lags input by this many samples; report it to the engine's clock */
    latency,
    /**
     * Processes one block. Input and output arrays may be the same.
     * @param {Float32Array[]} input
     * @param {Float32Array[]} output
     */
    process(input, output) {
      /* a disconnected worklet input arrives as [], a mono source may feed a stereo
         limiter: missing channels count as silence instead of throwing */
      const len = output[0].length;
      blockMin = 1;
      for (let n = 0; n < len; n++) {
        let peak = 0;
        for (let c = 0; c < channels; c++) {
          const ic = input[c];
          const p = ups[c].step(ic ? ic[n] : 0);
          if (p > peak) peak = p;
        }
        const need = peak > ceiling ? ceiling / peak : 1;
        const m = minPush(need);
        t++;
        release += (1 - release) * rel;
        if (release > m) release = m;
        bsum += release - box[bpos];
        box[bpos] = release;
        bpos++;
        if (bpos === L) {
          bpos = 0;
          /* resync the running sum so float drift cannot leave a gain of 0.9999999 */
          bsum = 0;
          for (let i = 0; i < L; i++) bsum += box[i];
        }
        const g = bsum / L;
        if (g < blockMin) blockMin = g;
        for (let c = 0; c < channels; c++) {
          const d = delay[c];
          const ic = input[c];
          const x = ic ? ic[n] : 0;
          output[c][n] = g === 1 ? d[dpos] : d[dpos] * g;
          d[dpos] = x;
        }
        dpos = dpos + 1 === dlen ? 0 : dpos + 1;
        lastGain = g;
      }
    },
    /** gain reduction now, in dB (positive number), for the meter */
    reduction: () => (lastGain >= 1 ? 0 : -20 * Math.log10(lastGain)),
    /** deepest gain reduction during the last block, in dB */
    blockReduction: () => (blockMin >= 1 ? 0 : -20 * Math.log10(blockMin)),
    reset() {
      for (const u of ups) u.reset();
      for (const d of delay) d.fill(0);
      dpos = qh = qn = t = bpos = 0;
      release = lastGain = blockMin = 1;
      box.fill(1);
      bsum = L;
    },
  };
}

/* Pitch shifter for "speed with pitch kept" (B26). The player's varispeed reads the track
   faster or slower, which moves the pitch by the same factor; this stage moves it back by
   1/speed. Two read taps glide through a short delay line half a window apart and are
   cross-faded with sin² / cos² gains that always sum to one, so the level holds.
   A ratio of exactly 1 is a plain copy: the bit-perfect path stays bit-perfect. Pure: the
   AudioWorklet in src/renderer/engine/pitch/ wraps it. */

export const WINDOW_S = 0.05;

/**
 * @param {{sampleRate: number, channels?: number, windowS?: number}} o
 */
export function createPitchShift(o) {
  const ch = o.channels || 2;
  const W = Math.max(64, Math.round((o.windowS || WINDOW_S) * o.sampleRate));
  const size = W + 8;
  const buf = Array.from({ length: ch }, () => new Float32Array(size));
  let w = 0; /* write index */
  let p = 0; /* phase of tap A through the window, [0, 1) */
  let ratio = 1;
  let primed = 0; /* samples written since the last reset: taps never read unwritten memory */

  /** @param {Float32Array} b @param {number} d delay in samples */
  function tap(b, d) {
    let x = w - d;
    while (x < 0) x += size;
    const i = Math.floor(x);
    const f = x - i;
    const a = b[i % size];
    const c = b[(i + 1) % size];
    return a + (c - a) * f;
  }

  return {
    latency: W / 2,
    /** @param {number} r pitch factor (0.5 to 2); 1 = untouched */
    setRatio(r) {
      const next = Math.max(0.5, Math.min(2, +r || 1));
      if (next !== ratio && (ratio === 1 || next === 1)) this.reset();
      ratio = next;
    },
    ratio: () => ratio,
    reset() {
      for (const b of buf) b.fill(0);
      w = 0;
      p = 0;
      primed = 0;
    },
    /**
     * In place, one block per channel (all the same length).
     * @param {Float32Array[]} io
     */
    process(io) {
      if (ratio === 1) return;
      const n = io[0].length;
      const step = (1 - ratio) / W;
      for (let i = 0; i < n; i++) {
        for (let c = 0; c < ch; c++) buf[c][w] = (io[c] || io[0])[i];
        /* the taps read behind the write head by d = phase * W samples (+1 for interpolation) */
        const pa = p;
        const pb = (p + 0.5) % 1;
        const ga = Math.sin(Math.PI * pa) ** 2;
        const gb = 1 - ga;
        const da = 1 + pa * W;
        const db = 1 + pb * W;
        const ok = primed > W + 2;
        for (let c = 0; c < ch; c++) {
          if (!io[c]) continue;
          io[c][i] = ok ? tap(buf[c], da) * ga + tap(buf[c], db) * gb : 0;
        }
        w = (w + 1) % size;
        if (!ok) primed++;
        p += step;
        p -= Math.floor(p);
      }
    },
  };
}

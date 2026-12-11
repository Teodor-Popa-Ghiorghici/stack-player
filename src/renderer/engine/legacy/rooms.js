/* Rooms and surface noise, made out of noise (the gift's apps/hifi/index.js). */

/** A room: noise that decays. @param {BaseAudioContext} ctx @param {number} secs @param {number} decay @param {number} bright */
export function impulse(ctx, secs, decay, bright) {
  const n = Math.max(1, Math.floor(ctx.sampleRate * secs));
  const b = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c);
    let lp = 0;
    for (let i = 0; i < n; i++) {
      const e = Math.pow(1 - i / n, decay);
      const white = Math.random() * 2 - 1;
      lp += (white - lp) * bright;                     /* darker tails sound like rooms */
      d[i] = lp * e;
    }
  }
  return b;
}

/** Four seconds of hiss or crackle, looped by the caller. @param {BaseAudioContext} ctx @param {string} kind */
export function noiseBuffer(ctx, kind) {
  const secs = 4, n = ctx.sampleRate * secs;
  const b = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c);
    if (kind === 'hiss') { let lp = 0; for (let i = 0; i < n; i++) { lp += ((Math.random() * 2 - 1) - lp) * 0.42; d[i] = lp * 0.5; } }
    else {
      for (let i = 0; i < n; i++) d[i] = 0;
      const pops = Math.floor(secs * 42);
      for (let k = 0; k < pops; k++) {
        const at = Math.floor(Math.random() * (n - 400));
        const amp = (0.15 + Math.random() * 0.85) * (Math.random() < 0.08 ? 1 : 0.28);
        const len = 40 + Math.floor(Math.random() * 260);
        for (let i = 0; i < len; i++) d[at + i] += (Math.random() * 2 - 1) * amp * Math.pow(1 - i / len, 3);
      }
    }
  }
  return b;
}

/**
 * Peaks: one min/max pair per bucket, so the scrubber has a shape to draw the instant a
 * track lands rather than after it has been played.
 * @param {AudioBuffer} buf @param {number} buckets
 */
export function analysePeaks(buf, buckets) {
  const out = new Float32Array(buckets * 2);
  const ch = buf.numberOfChannels > 1 ? [buf.getChannelData(0), buf.getChannelData(1)] : [buf.getChannelData(0)];
  const per = Math.max(1, Math.floor(buf.length / buckets));
  for (let b = 0; b < buckets; b++) {
    let lo = 0, hi = 0;
    const s0 = b * per, s1 = Math.min(buf.length, s0 + per);
    for (let i = s0; i < s1; i += 2) {
      for (let c = 0; c < ch.length; c++) {
        const v = ch[c][i];
        if (v < lo) lo = v; if (v > hi) hi = v;
      }
    }
    out[b * 2] = lo; out[b * 2 + 1] = hi;
  }
  return out;
}

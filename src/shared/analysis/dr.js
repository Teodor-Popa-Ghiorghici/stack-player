/* Dynamic range score (B26), the way the classic DR meter counts it: per channel, 3 s
   blocks; each block's RMS (x √2, so a full-scale sine reads 0 dB) and peak; the loudest 20 %
   of blocks by RMS give the RMS level; the second-highest block peak gives the peak.
   DR = peak - RMS in dB, averaged over channels and rounded. An album's DR is the rounded
   mean of its tracks' unrounded values. */

export const BLOCK_S = 3;

/** @param {{sampleRate: number, channels?: number}} o */
export function createDrMeter(o) {
  const ch = o.channels || 2;
  const len = Math.round(BLOCK_S * o.sampleRate);
  const sum = new Float64Array(ch);
  const pk = new Float64Array(ch);
  /** @type {{rms: number[], peak: number[]}[]} per channel, per block */
  const blocks = Array.from({ length: ch }, () => ({ rms: /** @type {number[]} */ ([]), peak: /** @type {number[]} */ ([]) }));
  let n = 0;
  const close = () => {
    if (!n) return;
    for (let c = 0; c < ch; c++) {
      blocks[c].rms.push(Math.sqrt((2 * sum[c]) / n));
      blocks[c].peak.push(pk[c]);
      sum[c] = pk[c] = 0;
    }
    n = 0;
  };
  return {
    /** planar float channels @param {Float32Array[]} x */
    push(x) {
      const m = x[0].length;
      for (let i = 0; i < m; i++) {
        for (let c = 0; c < ch; c++) {
          const v = (x[c] || x[0])[i];
          sum[c] += v * v;
          const a = v < 0 ? -v : v;
          if (a > pk[c]) pk[c] = a;
        }
        if (++n === len) close();
      }
    },
    /** @returns {{dr: number, peakDb: number, rmsDb: number} | null} unrounded; null for silence */
    result() {
      close();
      const per = blocks.map((b) => {
        if (!b.rms.length) return null;
        const top = b.rms.slice().sort((p, q) => q - p).slice(0, Math.max(1, Math.round(b.rms.length * 0.2)));
        const rms = Math.sqrt(top.reduce((s, r) => s + r * r, 0) / top.length);
        const peaks = b.peak.slice().sort((p, q) => q - p);
        const peak = peaks.length > 1 ? peaks[1] : peaks[0];
        return rms > 0 && peak > 0 ? { peak, rms } : null;
      });
      if (per.some((p) => !p)) return null;
      const db = (/** @type {number} */ v) => 20 * Math.log10(v);
      const drs = per.map((p) => db(/** @type {any} */ (p).peak) - db(/** @type {any} */ (p).rms));
      return {
        dr: drs.reduce((s, d) => s + d, 0) / drs.length,
        peakDb: Math.max(...per.map((p) => db(/** @type {any} */ (p).peak))),
        rmsDb: Math.max(...per.map((p) => db(/** @type {any} */ (p).rms))),
      };
    },
  };
}

/** @param {(number | null | undefined)[]} trackDrs @returns {number | null} */
export function albumDr(trackDrs) {
  const v = trackDrs.filter((d) => d != null && Number.isFinite(d));
  return v.length ? Math.round(/** @type {number[]} */ (v).reduce((s, d) => s + d, 0) / v.length) + 0 : null;
}

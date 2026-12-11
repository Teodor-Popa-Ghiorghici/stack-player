/* EBU R128 / ITU-R BS.1770-4 loudness: momentary (400 ms), short-term (3 s), gated
   integrated and loudness range (EBU Tech 3342). */
import { kWeighting, channelWeights } from './kweight.js';

const ABS_GATE = -70;
const REL_GATE_I = -10;
const REL_GATE_LRA = -20;

/** @param {number} e  mean weighted energy */
export const energyToLufs = (e) => (e > 0 ? -0.691 + 10 * Math.log10(e) : -Infinity);
/** @param {number} l */
const lufsToEnergy = (l) => Math.pow(10, (l + 0.691) / 10);

/**
 * Gated integrated loudness of 400 ms block energies (one track, or every block of an
 * album for album gain).
 * @param {ArrayLike<number>} blocks
 */
export function gatedLoudness(blocks) {
  const absE = lufsToEnergy(ABS_GATE);
  let sum = 0;
  let n = 0;
  for (let i = 0; i < blocks.length; i++)
    if (blocks[i] > absE) {
      sum += blocks[i];
      n++;
    }
  if (!n) return -Infinity;
  const relE = lufsToEnergy(energyToLufs(sum / n) + REL_GATE_I);
  const gate = Math.max(absE, relE);
  sum = 0;
  n = 0;
  for (let i = 0; i < blocks.length; i++)
    if (blocks[i] > gate) {
      sum += blocks[i];
      n++;
    }
  return n ? energyToLufs(sum / n) : -Infinity;
}

/**
 * Loudness range in LU from short-term (3 s) energies, per EBU Tech 3342.
 * @param {ArrayLike<number>} shortTerm
 */
export function loudnessRange(shortTerm) {
  const absE = lufsToEnergy(ABS_GATE);
  /** @type {number[]} */
  const above = [];
  let sum = 0;
  for (let i = 0; i < shortTerm.length; i++)
    if (shortTerm[i] > absE) {
      above.push(shortTerm[i]);
      sum += shortTerm[i];
    }
  if (!above.length) return 0;
  const relE = lufsToEnergy(energyToLufs(sum / above.length) + REL_GATE_LRA);
  const l = above
    .filter((e) => e > relE)
    .map(energyToLufs)
    .sort((a, b) => a - b);
  if (!l.length) return 0;
  const pct = (/** @type {number} */ p) => l[Math.round((l.length - 1) * p)];
  return pct(0.95) - pct(0.1);
}

/**
 * Streaming loudness meter over planar float channels.
 * @param {{sampleRate: number, channels: number, weights?: number[]}} opts
 */
export function createLoudnessMeter(opts) {
  const { sampleRate, channels } = opts;
  const weights = opts.weights ?? channelWeights(channels);
  const [s, h] = kWeighting(sampleRate);
  /* per channel: shelf z1 z2, high-pass z1 z2 */
  const z = Array.from({ length: channels }, () => new Float64Array(4));
  /* energy is kept per 10 ms tick: gating blocks and LRA values advance every 10 ticks
     (the 75 % overlap BS.1770 asks for), while the max momentary and short-term values
     are tracked every tick so a 400 ms burst is caught wherever it starts */
  const RING = 300;
  const ring = new Float64Array(RING);
  let ticks = 0;
  /** @param {number} k */
  const tickLen = (k) =>
    Math.round(((k + 1) * sampleRate) / 100) - Math.round((k * sampleRate) / 100);
  let curLen = tickLen(0);
  let tickPos = 0;
  const acc = new Float64Array(channels);
  /** @type {number[]} */
  const blocks = [];
  /** @type {number[]} */
  const shorts = [];
  let maxM = -Infinity;
  let maxS = -Infinity;

  /** mean energy of the last k ticks, or -1 when fewer exist */
  const meanLast = (/** @type {number} */ k) => {
    if (ticks < k) return -1;
    let e = 0;
    for (let i = ticks - k; i < ticks; i++) e += ring[i % RING];
    return e / k;
  };

  const closeTick = () => {
    let e = 0;
    for (let c = 0; c < channels; c++) e += (weights[c] ?? 1) * (acc[c] / curLen);
    acc.fill(0);
    ring[ticks % RING] = e;
    ticks++;
    tickPos = 0;
    curLen = tickLen(ticks);
    const m = meanLast(40);
    const st = meanLast(300);
    const step = ticks % 10 === 0;
    if (m >= 0) {
      if (step) blocks.push(m);
      maxM = Math.max(maxM, energyToLufs(m));
    }
    if (st >= 0) {
      if (step) shorts.push(st);
      maxS = Math.max(maxS, energyToLufs(st));
    }
  };

  return {
    /**
     * @param {ArrayLike<number>[]} planar  one array per channel, equal lengths
     */
    push(planar) {
      const len = planar[0].length;
      let n = 0;
      while (n < len) {
        const end = Math.min(len, n + curLen - tickPos);
        for (let c = 0; c < channels; c++) {
          const x = planar[c];
          const st = z[c];
          let s1 = st[0],
            s2 = st[1],
            h1 = st[2],
            h2 = st[3];
          let sum = 0;
          for (let i = n; i < end; i++) {
            const v = x[i];
            const y = s.b0 * v + s1;
            s1 = s.b1 * v - s.a1 * y + s2;
            s2 = s.b2 * v - s.a2 * y;
            const k = h.b0 * y + h1;
            h1 = h.b1 * y - h.a1 * k + h2;
            h2 = h.b2 * y - h.a2 * k;
            sum += k * k;
          }
          st[0] = s1;
          st[1] = s2;
          st[2] = h1;
          st[3] = h2;
          acc[c] += sum;
        }
        tickPos += end - n;
        n = end;
        if (tickPos === curLen) closeTick();
      }
    },
    momentary: () => energyToLufs(Math.max(0, meanLast(40))),
    shortTerm: () => energyToLufs(Math.max(0, meanLast(300))),
    integrated: () => gatedLoudness(blocks),
    range: () => loudnessRange(shorts),
    maxMomentary: () => maxM,
    maxShortTerm: () => maxS,
    /** 400 ms block energies, for album loudness over several tracks */
    blocks: () => Float64Array.from(blocks),
    /** short-term energies, one per 100 ms once 3 s are in */
    shortTerms: () => Float64Array.from(shorts),
    reset() {
      for (const a of z) a.fill(0);
      acc.fill(0);
      ticks = tickPos = 0;
      curLen = tickLen(0);
      blocks.length = shorts.length = 0;
      maxM = maxS = -Infinity;
    },
  };
}

/**
 * Album loudness from each track's block energies (gating runs over all blocks together,
 * as BS.1770 asks, not an average of track values).
 * @param {ArrayLike<number>[]} trackBlocks
 */
export function albumLoudness(trackBlocks) {
  const all = [];
  for (const b of trackBlocks) for (let i = 0; i < b.length; i++) all.push(b[i]);
  return gatedLoudness(all);
}

/* One call that measures everything the suites need from a signal. */
import { peakDb, truePeakDb, rmsDb, dcOffset } from './level.mjs';
import { integratedLufs, shortTermLufs } from './loudness.mjs';
import { findClicks } from './clicks.mjs';
import { silenceRuns, checkJoins } from './gaps.mjs';
import { nullTest } from './nulltest.mjs';
import { formatInfo } from './format.mjs';

/**
 * @param {{sampleRate: number, channels: Float32Array[]}} audio
 * @param {{ref?: {sampleRate: number, channels: Float32Array[]}, joins?: number[], maxLag?: number, gapMs?: number}} [o]
 */
export function analyze(audio, o = {}) {
  const { channels, sampleRate } = audio;
  const st = shortTermLufs(audio);
  const minGap = Math.max(2, Math.round(((o.gapMs ?? 1) / 1000) * sampleRate));
  const out = {
    ...formatInfo(audio),
    peakDb: peakDb(channels),
    truePeakDb: truePeakDb(channels),
    rmsDb: rmsDb(channels),
    dc: dcOffset(channels),
    lufs: integratedLufs(audio),
    shortTermMaxLufs: st.length ? Math.max(...st) : -Infinity,
    clicks: findClicks(channels),
    gaps: silenceRuns(channels, { minLength: minGap }),
    /** @type {ReturnType<typeof checkJoins> | undefined} */
    joins: undefined,
    /** @type {Omit<ReturnType<typeof nullTest>, 'residual'> | undefined} */
    null: undefined,
  };
  if (o.joins) out.joins = checkJoins(channels, o.joins);
  if (o.ref) {
    const { residual, ...rest } = nullTest(channels, o.ref.channels, { maxLag: o.maxLag });
    out.null = rest;
  }
  return out;
}

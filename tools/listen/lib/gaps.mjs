/* Gaps: runs of digital silence (all channels below a threshold), and checks around the
   known join points of a gapless set. */
import { findClicks } from './clicks.mjs';

/**
 * @param {Float32Array[]} channels
 * @param {{minLength?: number, threshold?: number}} [o]  threshold 0 = exact digital silence
 * @returns {{at: number, length: number}[]}
 */
export function silenceRuns(channels, o = {}) {
  const min = o.minLength ?? 2;
  const thr = o.threshold ?? 0;
  const n = channels[0]?.length ?? 0;
  /** @type {{at: number, length: number}[]} */
  const out = [];
  let start = -1;
  for (let i = 0; i <= n; i++) {
    const silent = i < n && channels.every((c) => Math.abs(c[i]) <= thr);
    if (silent && start < 0) start = i;
    else if (!silent && start >= 0) {
      if (i - start >= min) out.push({ at: start, length: i - start });
      start = -1;
    }
  }
  return out;
}

/**
 * Inspect a window around each join of a gapless playback.
 * @param {Float32Array[]} channels  the played signal
 * @param {number[]} joins            sample positions of the joins
 * @param {{window?: number, sampleRate?: number}} [o]  window in samples each side (default 2048)
 * @returns {{at: number, silence: number, clicks: number, ok: boolean}[]}
 *   silence = longest silent run touching the window (samples); a pass needs silence <= 1 and no click
 */
export function checkJoins(channels, joins, o = {}) {
  const w = o.window ?? 2048;
  /* clicks are found on the whole signal: a cut-out window has no history to predict from */
  const all = findClicks(channels);
  return joins.map((at) => {
    const from = Math.max(0, at - w);
    const to = Math.min(channels[0].length, at + w);
    const part = channels.map((c) => c.subarray(from, to));
    const silence = Math.max(0, ...silenceRuns(part, { minLength: 1 }).map((r) => r.length));
    const clicks = all.filter((c) => c.at >= from && c.at < to).length;
    return { at, silence, clicks, ok: silence <= 1 && clicks === 0 };
  });
}

/* L2 through the engine (B09): two tracks of a format queued, played across their join with
   the DSP chain at unity, recorded with the output tap. The recording must null against the
   decoded tracks joined end to end (no gap, no click, no dropped or repeated sample). */
import { recordTap } from '../app.mjs';
import { findLag } from '../lib/nulltest.mjs';
import { findClicks } from '../lib/clicks.mjs';
import { silenceRuns } from '../lib/gaps.mjs';
import { toDb } from '../lib/level.mjs';

const LEAD = 0.75; /* seconds played before the join */
const REC = 1.6;

/**
 * Queues files[k], files[k + 1], seeks to LEAD before the end of k and plays through.
 * @param {import('playwright').Page} page @param {string[]} files @param {number} k
 * @param {number} seekTo seconds @param {{fade: boolean, mode?: string, seconds?: number}} o
 */
export async function playJoin(page, files, k, seekTo, o) {
  await page.evaluate(
    async ({ files, k, seekTo, o }) => {
      const h = /** @type {any} */ (window).__stack;
      const e = h.engine;
      if (o.mode) {
        const s = h.settings;
        if (s) {
          s.set('engine.crossfade', o.mode);
          s.set('engine.crossfadeSeconds', o.seconds);
        }
      }
      for (const [k2, v] of Object.entries({ vol: 1, eqOn: false, pre: 0, bal: 0, width: 1, speed: 1, room: 0, bassBoost: false, loud: false, mono: false, texture: 'off', ab: false }))
        e.setParam('amp', k2, v);
      for (const [k2, v] of Object.entries({ fade: o.fade, auto: true, repeat: 0, shuffle: false })) e.setParam('transport', k2, v);
      e.applyXfade();
      const tracks = files.map((p, i) => ({ id: `join-${i}-${Math.random()}`, path: p, title: `j${i}`, artist: '', album: '', duration: 0 }));
      await e.queue.set(tracks, k);
      e.seek(seekTo);
      await new Promise((r) => setTimeout(r, 150));
      await e.play();
    },
    { files, k, seekTo, o },
  );
  const rec = await recordTap(page, REC);
  const after = await page.evaluate(() => {
    const e = /** @type {any} */ (window).__stack.engine;
    const r = { index: e.queue.index(), clock: e.clock() };
    e.pause();
    return r;
  });
  return { rec, after };
}

/**
 * Lines the recording up with the continuous decode and reports the worst residual.
 * @param {Float32Array[]} rec @param {Float32Array[]} ref  ref starts at the seek point's track
 * @param {number} expectAt  frame of ref where the recording should begin (roughly)
 * @param {number} rate
 */
export function nullAgainst(rec, ref, expectAt, rate) {
  /* skip what precedes the first sound, the play fade-in, the seek's declick and the chain's
     knob ramps (unity set while the context slept settles only once it runs) */
  let s = 0;
  while (s < rec[0].length && Math.abs(rec[0][s]) < 1e-6 && Math.abs(rec[1][s]) < 1e-6) s++;
  s += Math.round(0.35 * rate);
  const a = rec.map((c) => c.subarray(s));
  const from = Math.max(0, expectAt - Math.round(0.2 * rate));
  const b = ref.map((c) => c.subarray(from, from + a[0].length + Math.round(0.8 * rate)));
  const lag = findLag(a[0], b[0], Math.round(0.8 * rate));
  if (lag < 0) return { worst: Infinity, frames: 0 };
  let worst = 0;
  const n = Math.min(a[0].length, b[0].length - lag);
  for (let c = 0; c < a.length; c++) for (let i = 0; i < n; i++) worst = Math.max(worst, Math.abs(a[c][i] - b[c][i + lag]));
  return { worst: toDb(worst), frames: n };
}

/** No silence over 1 ms and no click in a recording (crossfade rows). @param {{sampleRate: number, channels: Float32Array[]}} rec */
export function overlapClean(rec) {
  let s = 0;
  while (s < rec.channels[0].length && Math.abs(rec.channels[0][s]) < 1e-6) s++;
  const body = rec.channels.map((c) => c.subarray(s + 512));
  const gaps = silenceRuns(body, { minLength: Math.round(rec.sampleRate / 1000), threshold: 1e-6 });
  const clicks = findClicks(body);
  return { gaps: gaps.length, clicks: clicks.length };
}

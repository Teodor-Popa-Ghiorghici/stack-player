/* Tap self-test: a 1 kHz, -6 dBFS oscillator through insertTap() into a null-sink
   AudioContext, recorded with window.__stack.tap. Proves the tap records exact output
   samples with STACK_AUDIO_SINK=none, before any engine exists. */
import { recordTap } from '../app.mjs';
import { peakDb } from '../lib/level.mjs';
import { findClicks } from '../lib/clicks.mjs';
import { silenceRuns } from '../lib/gaps.mjs';

export const COLS = ['check', 'value', 'expected', 'status'];

/** @param {import('./index.mjs').SuiteCtx} ctx */
export async function run(ctx) {
  const sink = await ctx.page.evaluate(async () => {
    /* resolved by the page (stack://app/src/renderer/), not by Node */
    const url = './engine/tap/tap.js';
    const { insertTap } = await import(url);
    /* the null sink: renders on the audio clock without a device (Chromium sinkId none) */
    const ac = new AudioContext(/** @type {any} */ ({ sinkId: { type: 'none' } }));
    const osc = new OscillatorNode(ac, { frequency: 1000 });
    const gain = new GainNode(ac, { gain: 0.5 });
    osc.connect(gain);
    await insertTap(ac, gain, ac.destination, true);
    osc.start();
    await ac.resume();
    /** @type {any} */ (window).__listenAc = ac;
    return { sinkId: String(/** @type {any} */ (ac).sinkId?.type ?? /** @type {any} */ (ac).sinkId), rate: ac.sampleRate };
  });
  const rec = await recordTap(ctx.page, 1);
  await ctx.page.evaluate(() => /** @type {any} */ (window).__listenAc.close());
  const x = rec.channels[0];
  let crossings = 0;
  for (let i = 1; i < x.length; i++) if (x[i - 1] < 0 && x[i] >= 0) crossings++;
  const freq = crossings / (x.length / rec.sampleRate);
  const peak = peakDb(rec.channels);
  const clicks = findClicks(rec.channels).length;
  const gaps = silenceRuns(rec.channels, { minLength: 2 }).length;
  const exact = rec.channels[0].every((v, i) => v === rec.channels[1][i]);
  const rows = [
    { check: 'sink', value: sink.sinkId, expected: 'none', status: sink.sinkId === 'none' ? 'pass' : 'FAIL' },
    { check: 'frames', value: x.length, expected: rec.sampleRate, status: x.length === rec.sampleRate ? 'pass' : 'FAIL' },
    { check: 'frequency Hz', value: freq, expected: 1000, status: Math.abs(freq - 1000) <= 2 ? 'pass' : 'FAIL' },
    { check: 'peak dBFS', value: peak, expected: -6.02, status: Math.abs(peak + 6.02) < 0.05 ? 'pass' : 'FAIL' },
    { check: 'clicks', value: clicks, expected: 0, status: clicks === 0 ? 'pass' : 'FAIL' },
    { check: 'gaps', value: gaps, expected: 0, status: gaps === 0 ? 'pass' : 'FAIL' },
    { check: 'L == R (mono upmix exact)', value: exact, expected: true, status: exact ? 'pass' : 'FAIL' },
  ];
  return { cols: COLS, rows };
}

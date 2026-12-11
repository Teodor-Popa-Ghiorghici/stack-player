/* The acceptance tests of B04: analyze finds a planted click, a 10 ms gap and a 0.5 dB
   level error, and stays quiet on clean signals. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gaplessSignal, pinkNoise, logSweep } from '../../fixtures/lib/signals.mjs';
import { analyze } from './analyze.mjs';
import { findClicks } from './clicks.mjs';
import { checkJoins, silenceRuns } from './gaps.mjs';
import { nullTest } from './nulltest.mjs';

const FS = 44100;
const clean = () => gaplessSignal(FS, 3);
const copy = (/** @type {{sampleRate: number, channels: Float32Array[]}} */ a) => ({
  sampleRate: a.sampleRate,
  channels: a.channels.map((c) => Float32Array.from(c)),
});

test('clean tone + sweep, pink noise and a log sweep have no clicks or gaps', () => {
  for (const a of [clean(), pinkNoise(FS, 3, -14, 7), logSweep(FS, 3)]) {
    const r = analyze(a);
    assert.equal(r.clicks.length, 0, `clicks at ${r.clicks.map((c) => c.at)}`);
    assert.equal(r.gaps.length, 0);
  }
});

test('detects a planted 1-sample click of 0.02 (-34 dBFS) on a -6 dBFS signal', () => {
  const a = copy(clean());
  a.channels[1][70001] += 0.02;
  const r = analyze(a);
  assert.equal(r.clicks.length, 1);
  assert.ok(Math.abs(r.clicks[0].at - 70001) <= 1, `at ${r.clicks[0].at}`);
  assert.equal(r.clicks[0].channel, 1);
});

test('detects a planted click in pink noise at -23 LUFS', () => {
  const a = pinkNoise(FS, 2, -23, 3);
  a.channels[0][50000] += 0.6;
  const c = findClicks(a.channels);
  assert.equal(c.length, 1);
  assert.ok(Math.abs(c[0].at - 50000) <= 1);
});

test('detects a 10 ms gap (digital silence) and reports its length', () => {
  const a = copy(clean());
  const at = 60000;
  const len = Math.round(FS * 0.01);
  for (const ch of a.channels) ch.fill(0, at, at + len);
  const r = analyze(a);
  assert.deepEqual(r.gaps, [{ at, length: len }]);
  assert.ok(r.clicks.length >= 1, 'the hard edges of the gap are also clicks');
  const j = checkJoins(a.channels, [at + len, 100000]);
  assert.equal(j[0].ok, false);
  assert.equal(j[0].silence, len);
  assert.equal(j[1].ok, true);
});

test('a 10 ms gap that shifts the rest (no silence left behind) fails the null test', () => {
  const ref = clean();
  const at = 60000;
  const len = Math.round(FS * 0.01);
  const shifted = ref.channels.map((c) => {
    const x = new Float32Array(c.length);
    x.set(c.subarray(0, at));
    x.set(c.subarray(at, c.length - len), at + len);
    return x;
  });
  assert.ok(nullTest(shifted, ref.channels, { from: at + len }).residualDb > -20);
  assert.equal(silenceRuns(shifted, { minLength: 2 }).length, 1);
});

test('detects a 0.5 dB level error by gain and by residual', () => {
  const ref = clean();
  const g = 10 ** (-0.5 / 20);
  const test = ref.channels.map((c) => c.map((v) => v * g));
  const r = nullTest(test, ref.channels);
  assert.ok(Math.abs(r.gainDb + 0.5) < 0.001, `gain ${r.gainDb}`);
  assert.ok(r.residualDb > -40, `residual ${r.residualDb}`);
  const same = nullTest(ref.channels, ref.channels);
  assert.equal(same.residualDb, -Infinity);
  assert.equal(same.gainDb, 0);
  const lufsDiff = analyze({ sampleRate: FS, channels: test }).lufs - analyze(ref).lufs;
  assert.ok(Math.abs(lufsDiff + 0.5) < 0.01, `LUFS diff ${lufsDiff}`);
});

test('null test aligns a delayed copy (lossy decoder priming) and reports the lag', () => {
  const ref = clean();
  const delayed = ref.channels.map((c) => {
    const x = new Float32Array(c.length + 1105);
    x.set(c, 1105);
    return x;
  });
  const r = nullTest(delayed, ref.channels, { maxLag: 4096 });
  assert.equal(r.lag, 1105);
  assert.equal(r.residualDb, -Infinity);
});

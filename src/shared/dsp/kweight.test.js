import { test } from 'node:test';
import assert from 'node:assert/strict';
import { kWeighting, channelWeights } from './kweight.js';
import { coefsDb } from './biquad.js';

/* ITU-R BS.1770-4 table 1 and 2 coefficients at 48 kHz */
const SHELF = {
  b0: 1.53512485958697,
  b1: -2.69169618940638,
  b2: 1.19839281085285,
  a1: -1.69065929318241,
  a2: 0.73248077421585,
};
const HP = { b0: 1, b1: -2, b2: 1, a1: -1.99004745483398, a2: 0.99007225036621 };

test('48 kHz coefficients match the BS.1770 tables', () => {
  const [s, h] = kWeighting(48000);
  for (const [got, want] of [
    [s, SHELF],
    [h, HP],
  ])
    for (const k of /** @type {const} */ (['b0', 'b1', 'b2', 'a1', 'a2']))
      assert.ok(Math.abs(got[k] - want[k]) < 1e-8, `${k}: ${got[k]} vs ${want[k]}`);
});

test('response is the same curve at 44.1 and 96 kHz', () => {
  const at = (/** @type {number} */ sr, /** @type {number} */ f) =>
    kWeighting(sr).reduce((a, c) => a + coefsDb(c, f, sr), 0);
  for (const f of [30, 100, 1000, 4000, 10000])
    for (const sr of [44100, 96000])
      assert.ok(Math.abs(at(sr, f) - at(48000, f)) < 0.05, `${f} Hz at ${sr}`);
  assert.ok(Math.abs(at(48000, 1000) - 0.691) < 0.01, 'the -0.691 offset cancels the 1 kHz gain');
});

test('channel weights', () => {
  assert.deepEqual(channelWeights(2), [1, 1]);
  assert.deepEqual(channelWeights(6), [1, 1, 1, 0, 1.41, 1.41]);
});

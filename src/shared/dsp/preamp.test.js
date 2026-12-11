import { test } from 'node:test';
import assert from 'node:assert/strict';
import { headroomDb, autoPreampDb } from './preamp.js';
import { chainDb, logFreqs } from './biquad.js';
import { graphicBands } from './graphic.js';

test('no boost means no headroom needed', () => {
  assert.equal(headroomDb([], 48000), 0);
  assert.equal(headroomDb([{ type: 'peaking', freq: 1000, gain: -6, q: 1 }], 48000), 0);
});

test('headroom equals the highest point of the summed curve', () => {
  const bands = graphicBands([4, 3, 0, 2, 5, 3, 1, 0]);
  const h = headroomDb(bands, 48000);
  let max = 0;
  for (const f of logFreqs(20000, 10, 23999)) max = Math.max(max, chainDb(bands, f, 48000));
  assert.ok(h >= max - 1e-6 && h - max < 0.01, `headroom ${h}, brute force ${max}`);
  assert.ok(h > 5, 'overlapping boosts add up above the largest single knob');
});

test('a narrow boost between grid points is still found', () => {
  const bands = [{ type: /** @type {const} */ ('peaking'), freq: 3333, gain: 9, q: 30 }];
  assert.ok(Math.abs(headroomDb(bands, 44100) - 9) < 0.01);
});

test('auto preamp keeps the lower of user preamp and required headroom', () => {
  const bands = [{ type: /** @type {const} */ ('lowshelf'), freq: 100, gain: 6, q: 0.7 }];
  assert.ok(Math.abs(autoPreampDb(bands, 48000) + 6) < 0.01);
  assert.equal(autoPreampDb(bands, 48000, -10), -10);
  assert.equal(autoPreampDb([], 48000, 2), 0);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { graphicBands, graphicGains, GRAPHIC_FREQS } from './graphic.js';
import { chainDb } from './biquad.js';

test('flat knobs give a flat curve', () => {
  const bands = graphicBands(new Array(8).fill(0));
  for (const f of [20, 100, 1000, 10000, 20000]) assert.equal(chainDb(bands, f, 48000), 0);
});

test('shelves at the ends, peaking in the middle, one band per knob', () => {
  const bands = graphicBands([1, 2, 3, 4, 5, 6, 7, 8]);
  assert.equal(bands.length, 8);
  assert.equal(bands[0].type, 'lowshelf');
  assert.equal(bands[7].type, 'highshelf');
  assert.ok(bands.slice(1, 7).every((b) => b.type === 'peaking'));
  assert.deepEqual(graphicGains(bands), [1, 2, 3, 4, 5, 6, 7, 8]);
});

test('a single boosted knob peaks near its own frequency', () => {
  for (let i = 1; i < 7; i++) {
    const gains = new Array(8).fill(0);
    gains[i] = 6;
    const bands = graphicBands(gains);
    assert.ok(Math.abs(chainDb(bands, GRAPHIC_FREQS[i], 48000) - 6) < 1e-9);
  }
});

test('gains clamp to the range; wrong knob count throws; custom freqs work', () => {
  assert.equal(graphicBands([99, -99, 0, 0, 0, 0, 0, 0])[0].gain, 12);
  assert.equal(graphicBands([99, -99, 0, 0, 0, 0, 0, 0])[1].gain, -12);
  assert.throws(() => graphicBands([1, 2]));
  const custom = graphicBands([0, 1, 0], { freqs: [100, 1000, 10000] });
  assert.equal(custom[1].freq, 1000);
  assert.equal(graphicGains(custom), null);
  assert.deepEqual(graphicGains(custom, [100, 1000, 10000]), [0, 1, 0]);
});

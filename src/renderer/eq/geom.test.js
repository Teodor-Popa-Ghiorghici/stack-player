import { test } from 'node:test';
import assert from 'node:assert/strict';
import { axes, handles, hit, dragBand, wheelQ, rangeFor, roundFreq, freqLabel } from './geom.js';

test('axes map both ways and clamp at the edges', () => {
  const ax = axes(600, 300);
  assert.equal(ax.fx(20), 10);
  assert.equal(ax.fx(20000), 590);
  assert.ok(Math.abs(ax.xf(ax.fx(1234)) - 1234) < 1e-6);
  assert.equal(ax.gy(15), 10);
  assert.equal(ax.gy(-99), 290);
  assert.ok(Math.abs(ax.yg(ax.gy(3.3)) - 3.3) < 1e-9);
  assert.equal(ax.xf(-50), 20);
});

test('handles, hit testing and drags', () => {
  const ax = axes(600, 300);
  const bands = [{ type: /** @type {const} */ ('peaking'), freq: 1000, gain: 6, q: 1 }, { type: /** @type {const} */ ('highpass'), freq: 30, gain: 0, q: 0.7 }];
  const hs = handles(ax, bands, [0, 0, 0, 0, 0, 0, 0, 0]);
  assert.equal(hs.length, 10);
  assert.deepEqual(hit(hs, ax.fx(1000) + 3, ax.gy(6) - 2), hs[0]);
  assert.equal(hit(hs, 300, 20), null);
  assert.deepEqual(dragBand(ax, bands[0], ax.fx(2346), ax.gy(-3.04)), { freq: 2350, gain: -3 });
  assert.deepEqual(dragBand(ax, bands[1], ax.fx(40), ax.gy(9)), { freq: 40, gain: 0 });
});

test('wheel, range, rounding, labels', () => {
  assert.ok(wheelQ(1, -1) > 1 && wheelQ(1, 1) < 1);
  assert.equal(wheelQ(20, -1), 20);
  assert.equal(rangeFor([0, 3, -16]), 24);
  assert.equal(rangeFor([0, 3]), 15);
  assert.equal(roundFreq(99.6), 100);
  assert.equal(roundFreq(12345), 12350);
  assert.equal(freqLabel(10000), '10k');
});

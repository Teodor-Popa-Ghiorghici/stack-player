import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toneBands, toneHeadroomDb } from './headroom.js';
import { defaultParams } from '../chain/chain.js';

const P = (/** @type {Record<string, unknown>} */ o = {}) => ({ ...defaultParams(), ...o });

test('flat, cuts only, or bypassed: no headroom', () => {
  assert.equal(toneHeadroomDb(P(), 48000), 0);
  assert.equal(toneHeadroomDb(P({ eq: [-6, -3, 0, 0, 0, 0, 0, -2] }), 48000), 0);
  assert.equal(toneHeadroomDb(P({ eq: [12, 0, 0, 0, 0, 0, 0, 0], eqOn: false }), 48000), 0);
  assert.equal(toneHeadroomDb(P({ eq: [12, 0, 0, 0, 0, 0, 0, 0], ab: true }), 48000), 0);
});

test('a boost is matched by the summed curve: one shelf, overlapping bands, BASS on top', () => {
  assert.ok(Math.abs(toneHeadroomDb(P({ eq: [6, 0, 0, 0, 0, 0, 0, 0] }), 48000) - 6) < 0.05);
  /* neighbouring peaks add up past either one */
  const two = toneHeadroomDb(P({ eq: [0, 0, 0, 6, 6, 0, 0, 0] }), 48000);
  assert.ok(two > 6.5 && two < 12, String(two));
  const bass = toneHeadroomDb(P({ eq: [6, 0, 0, 0, 0, 0, 0, 0], bassBoost: true }), 48000);
  assert.ok(bass > 12 && bass < 14, String(bass));
  /* LOUD lifts more the lower the volume */
  assert.ok(toneHeadroomDb(P({ loud: true, vol: 0.2 }), 48000) > toneHeadroomDb(P({ loud: true, vol: 1 }), 48000));
});

test('trim is a level, not a tone: left to the limiter', () => {
  assert.equal(toneHeadroomDb(P({ pre: 12 }), 48000), 0);
  assert.deepEqual(toneBands(P({ pre: 12 })), []);
});

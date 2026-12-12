import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decideGain, gainDetail } from './decide.js';

const cfg = { mode: /** @type {const} */ ('auto'), preamp: 0, untagged: 0, preventClipping: true };
const t = (/** @type {number} */ n, album = 'A', gain = { trackGain: -3 - n, trackPeak: 0.5, albumGain: -6, albumPeak: 0.9 }) =>
  /** @type {any} */ ({ id: String(n), title: `t${n}`, artist: 'X', album, trackNo: n, duration: 1, gain });

test('auto: album gain inside an album run in order, track gain when shuffled', () => {
  const q = [t(1), t(2), t(3)];
  assert.equal(decideGain(q[1], q, 1, cfg).db, -6);
  assert.equal(decideGain(q[1], q, 1, cfg).mode, 'album');
  const shuffled = [t(3), t(1, 'B'), t(2)];
  assert.equal(decideGain(shuffled[0], shuffled, 0, cfg).db, -6);
  assert.equal(decideGain(shuffled[0], shuffled, 0, cfg).mode, 'track');
  /* not in the queue (played by hand): track gain */
  assert.equal(decideGain(t(1), q, -1, cfg).db, -4);
});

test('modes, preamps and clipping prevention', () => {
  const q = [t(1)];
  assert.deepEqual(decideGain(q[0], q, 0, { ...cfg, mode: 'off' }), { db: 0, gain: 1, mode: 'off', source: 'off', clipLimited: false });
  assert.equal(decideGain(q[0], q, 0, { ...cfg, mode: 'track', preamp: 2 }).db, -2);
  /* +10 on a 0.5 peak would clip: held at +6.02 */
  const loud = t(1, 'A', { trackGain: 10, trackPeak: 0.5, albumGain: -6, albumPeak: 0.9 });
  const d = decideGain(loud, [loud], 0, { ...cfg, mode: 'track' });
  assert.ok(Math.abs(d.db - 6.0206) < 0.001 && d.clipLimited);
  assert.ok(decideGain(loud, [loud], 0, { ...cfg, mode: 'track', preventClipping: false }).db === 10);
  const none = /** @type {any} */ ({ ...t(1), gain: undefined });
  assert.equal(decideGain(none, [none], 0, { ...cfg, mode: 'track', untagged: -4 }).db, -4);
  assert.equal(decideGain(none, [none], 0, { ...cfg, mode: 'track', untagged: -4 }).source, 'untagged');
  assert.ok(Math.abs(decideGain(q[0], q, 0, { ...cfg, mode: 'track' }).gain - Math.pow(10, -4 / 20)) < 1e-12);
});

test('a broken tag is clamped', () => {
  const bad = t(1, 'A', /** @type {any} */ ({ trackGain: 80 }));
  assert.equal(decideGain(bad, [bad], 0, { ...cfg, mode: 'track', preventClipping: false }).db, 20);
  assert.equal(decideGain(null, [], -1, cfg).gain, 1);
  assert.equal(gainDetail(decideGain(t(1), [t(1)], 0, { ...cfg, mode: 'track' })), 'track -4.00 dB');
});

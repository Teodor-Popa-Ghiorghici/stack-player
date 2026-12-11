import { test } from 'node:test';
import assert from 'node:assert/strict';
import { crossfeedCoefs, createCrossfeed, CROSSFEED_LEVELS } from './crossfeed.js';

const sr = 48000;

/** steady-state gains for a sine fed to the left channel only, and to both */
function response(strength, f) {
  const len = sr;
  const mk = () => {
    const a = new Float32Array(len);
    for (let n = 0; n < len; n++) a[n] = 0.5 * Math.sin((2 * Math.PI * f * n) / sr);
    return a;
  };
  const rms = (/** @type {Float32Array} */ a) => {
    let e = 0;
    for (let n = len / 2; n < len; n++) e += a[n] * a[n];
    return 10 * Math.log10(e / (len / 2) / 0.125);
  };
  const L = mk();
  const R = new Float32Array(len);
  createCrossfeed(strength, sr).process(L, R);
  const ML = mk();
  const MR = mk();
  createCrossfeed(strength, sr).process(ML, MR);
  return { direct: rms(L), cross: rms(R), mono: rms(ML) };
}

test('at low frequencies the cross path sits feedDb under the direct path', () => {
  for (const s of [1, 2, 3]) {
    const r = response(s, 40);
    const want = -CROSSFEED_LEVELS[s].feedDb;
    assert.ok(Math.abs(r.cross - r.direct - want) < 0.3, `level ${s}: ${r.cross - r.direct}`);
  }
});

test('mono (centre) material keeps unity gain at low frequencies', () => {
  for (const s of [1, 2, 3]) assert.ok(Math.abs(response(s, 40).mono) < 0.1);
});

test('stronger levels feed more of the other channel', () => {
  const a = response(1, 300);
  const c = response(3, 300);
  assert.ok(c.cross - c.direct > a.cross - a.direct);
});

test('strength 0 passes through untouched; coefficients are finite at any rate', () => {
  const L = Float32Array.of(0.1, -0.2, 0.3);
  const R = Float32Array.of(0, 0, 0);
  const cf = createCrossfeed(0, sr);
  cf.process(L, R);
  assert.equal(cf.active, false);
  assert.deepEqual(
    [...L, ...R].map((v) => Math.round(v * 10) / 10),
    [0.1, -0.2, 0.3, 0, 0, 0],
  );
  for (const rate of [44100, 96000, 384000])
    assert.ok(Object.values(crossfeedCoefs(CROSSFEED_LEVELS[2], rate)).every(Number.isFinite));
});

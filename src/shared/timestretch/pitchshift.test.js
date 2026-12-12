import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPitchShift } from './pitchshift.js';

const SR = 48000;
/** @param {number} hz @param {number} sec */
const sine = (hz, sec) => Float32Array.from({ length: Math.round(SR * sec) }, (_, n) => 0.5 * Math.sin((2 * Math.PI * hz * n) / SR));

/** strongest frequency by a coarse DFT scan @param {Float32Array} x @param {number} lo @param {number} hi */
function peakHz(x, lo, hi) {
  let best = 0, bestP = -1; // prettier-ignore
  for (let f = lo; f <= hi; f += 2) {
    let re = 0, im = 0; // prettier-ignore
    for (let n = 0; n < x.length; n++) {
      re += x[n] * Math.cos((2 * Math.PI * f * n) / SR);
      im -= x[n] * Math.sin((2 * Math.PI * f * n) / SR);
    }
    const p = re * re + im * im;
    if (p > bestP) (bestP = p), (best = f);
  }
  return best;
}

/** @param {number} ratio @param {Float32Array} x */
function run(ratio, x) {
  const ps = createPitchShift({ sampleRate: SR, channels: 1 });
  ps.setRatio(ratio);
  const y = Float32Array.from(x);
  for (let i = 0; i < y.length; i += 128) ps.process([y.subarray(i, i + 128)]);
  return y;
}

test('ratio 1 is a bit-exact copy', () => {
  const x = sine(997, 0.2);
  assert.deepEqual(run(1, x), x);
});

test('moves a tone by the ratio (up and down), level held', () => {
  for (const [r, want] of [[1.25, 550], [0.8, 352], [1 / 1.5, 293]]) {
    const y = run(r, sine(440, 0.6)).subarray(SR * 0.1);
    const hz = peakHz(y.subarray(0, 8192), 200, 700);
    assert.ok(Math.abs(hz - want) <= 6, `ratio ${r}: ${hz} Hz, want ${want}`);
    let rms = 0;
    for (const v of y) rms += v * v;
    rms = Math.sqrt(rms / y.length);
    assert.ok(rms > 0.25 && rms < 0.45, `ratio ${r}: rms ${rms}`);
  }
});

test('output stays bounded and silent until the line is filled', () => {
  const ps = createPitchShift({ sampleRate: SR });
  ps.setRatio(1.3);
  const L = new Float32Array(128).fill(1), R = new Float32Array(128).fill(-1); // prettier-ignore
  ps.process([L, R]);
  assert.equal(L[0], 0);
  for (let k = 0; k < 40; k++) {
    const a = new Float32Array(128).fill(1), b = new Float32Array(128).fill(-1); // prettier-ignore
    ps.process([a, b]);
    for (let i = 0; i < 128; i++) assert.ok(Math.abs(a[i]) <= 1.0001 && Math.abs(b[i]) <= 1.0001);
  }
});

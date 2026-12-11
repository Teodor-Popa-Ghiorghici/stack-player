import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  coefficients,
  coefsDb,
  chainDb,
  curve,
  createChain,
  logFreqs,
  BAND_TYPES,
} from './biquad.js';

const sr = 48000;
const near = (/** @type {number} */ a, /** @type {number} */ b, tol = 0.01) =>
  assert.ok(Math.abs(a - b) <= tol, `got ${a}, want ${b} ±${tol}`);
/** @param {import('./biquad.js').Band} b @param {number} f */
const db = (b, f) => coefsDb(coefficients(b, sr), f, sr);

test('peaking: full gain at the centre, flat far away', () => {
  for (const gain of [-12, -3, 3, 12]) {
    const b = { type: /** @type {const} */ ('peaking'), freq: 1000, gain, q: 1.4 };
    near(db(b, 1000), gain, 1e-9);
    near(db(b, 20), 0, 0.05);
    near(db(b, 20000), 0, 0.05);
  }
});

test('shelves: half gain at the corner, full gain on the shelf', () => {
  near(db({ type: 'lowshelf', freq: 200, gain: 6, q: Math.SQRT1_2 }, 200), 3, 1e-9);
  near(db({ type: 'lowshelf', freq: 200, gain: 6, q: Math.SQRT1_2 }, 10), 6, 0.05);
  near(db({ type: 'highshelf', freq: 4000, gain: -8, q: Math.SQRT1_2 }, 4000), -4, 1e-9);
  near(db({ type: 'highshelf', freq: 4000, gain: -8, q: Math.SQRT1_2 }, 23000), -8, 0.05);
});

test('pass filters: -3 dB at the corner for Butterworth Q, pass band flat', () => {
  near(db({ type: 'lowpass', freq: 5000, gain: 0, q: Math.SQRT1_2 }, 5000), -3.0103, 1e-3);
  near(db({ type: 'lowpass', freq: 5000, gain: 0, q: Math.SQRT1_2 }, 50), 0, 1e-3);
  near(db({ type: 'highpass', freq: 80, gain: 9, q: Math.SQRT1_2 }, 80), -3.0103, 1e-3);
  assert.ok(db({ type: 'highpass', freq: 80, gain: 0, q: Math.SQRT1_2 }, 10) < -30);
});

test('chain magnitude is the sum of its bands, and off bands are skipped', () => {
  const a = { type: /** @type {const} */ ('peaking'), freq: 300, gain: 4, q: 1 };
  const b = { type: /** @type {const} */ ('highshelf'), freq: 6000, gain: -2, q: 0.7 };
  near(chainDb([a, b], 1234, sr), db(a, 1234) + db(b, 1234), 1e-12);
  near(chainDb([a, { ...b, on: false }], 1234, sr), db(a, 1234), 1e-12);
  assert.equal(chainDb([], 1000, sr), 0);
});

test('curve: log spaced, clipped to Nyquist, values equal chainDb', () => {
  const bands = [{ type: /** @type {const} */ ('peaking'), freq: 1000, gain: 6, q: 2 }];
  const c = curve(bands, 32000, { points: 64 });
  assert.equal(c.freqs.length, 64);
  near(c.freqs[0], 20, 1e-9);
  assert.ok(c.freqs[63] < 16000);
  near(c.freqs[1] / c.freqs[0], c.freqs[2] / c.freqs[1], 1e-9);
  for (let i = 0; i < 64; i += 9) near(c.db[i], chainDb(bands, c.freqs[i], 32000), 1e-12);
  assert.equal(logFreqs(1).length, 1);
});

test('processing matches the predicted magnitude for every type', () => {
  for (const type of BAND_TYPES) {
    const band = { type, freq: 900, gain: 5, q: 1.1 };
    for (const f of [100, 900, 5000]) {
      const len = sr;
      const x = new Float32Array(len);
      for (let n = 0; n < len; n++) x[n] = 0.5 * Math.sin((2 * Math.PI * f * n) / sr);
      const ch = createChain([band], sr);
      /* two halves through the same chain: state must carry across blocks */
      ch.process(x.subarray(0, 1000));
      ch.process(x.subarray(1000));
      let e = 0;
      for (let n = len / 2; n < len; n++) e += x[n] * x[n];
      near(10 * Math.log10(e / (len / 2) / 0.125), db(band, f), 0.02);
    }
  }
});

test('bands above Nyquist are clamped, not NaN; bad Q falls back to Butterworth', () => {
  const v = db({ type: 'peaking', freq: 30000, gain: 6, q: 1 }, 1000);
  assert.ok(Number.isFinite(v));
  near(db({ type: 'lowpass', freq: 1000, gain: 0, q: 0 }, 1000), -3.0103, 1e-3);
  assert.throws(() =>
    coefficients(/** @type {any} */ ({ type: 'notch', freq: 1, gain: 0, q: 1 }), sr),
  );
});

test('reset clears filter memory', () => {
  const ch = createChain([{ type: 'lowpass', freq: 100, gain: 0, q: 0.7 }], sr);
  const x = new Float32Array(64).fill(1);
  ch.process(x);
  ch.reset();
  const y = new Float32Array(4);
  ch.process(y);
  assert.deepEqual([...y], [0, 0, 0, 0]);
});

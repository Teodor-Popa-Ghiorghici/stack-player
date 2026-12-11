import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLimiter } from './limiter.js';
import { truePeak, toDb } from './truepeak.js';
import { fadedSine, rng, tones } from './testdata/signals.js';

/**
 * The hot fixture: dense "mastered" music up to +6 dBFS sample peak, with clipped drum
 * hits, a full-scale fs/4 tone at 45 deg (inter-sample peaks 3 dB over its samples),
 * single-sample spikes and silence gaps, so attack, release and recovery all run.
 * @param {number} sr
 */
function hotSignal(sr, sec = 6) {
  const len = Math.round(sr * sec);
  const r = rng(7);
  const L = new Float32Array(len);
  const R = new Float32Array(len);
  for (let n = 0; n < len; n++) {
    const t = n / sr;
    const beat = (t * 2) % 1;
    const kick = beat < 0.08 ? Math.sin(2 * Math.PI * 55 * t) * 2.2 * (1 - beat / 0.08) : 0;
    const music =
      0.6 * Math.sin(2 * Math.PI * 220 * t) +
      0.4 * Math.sin(2 * Math.PI * 331 * t + 1) +
      0.3 * Math.sin(2 * Math.PI * 2750 * t) +
      0.5 * (r() - 0.5);
    const gap = t > 3 && t < 3.3 ? 0 : 1;
    L[n] = gap * Math.max(-2, Math.min(2, music + kick));
    R[n] = gap * Math.max(-2, Math.min(2, 0.8 * music - kick));
    if (n % 9973 === 0) L[n] = 2;
  }
  const tone = fadedSine(sr, sr / 4, 1, 45, Math.min(0.5, sec * 0.3));
  L.set(tone, Math.round(sr * sec * 0.6));
  R.set(tone, Math.round(sr * sec * 0.6));
  return [L, R];
}

/** @param {Float32Array[]} input @param {ReturnType<typeof createLimiter>} lim */
function run(input, lim, block = 128) {
  const out = input.map((c) => new Float32Array(c.length));
  for (let i = 0; i < input[0].length; i += block) {
    lim.process(
      input.map((c) => c.subarray(i, i + block)),
      out.map((c) => c.subarray(i, i + block)),
    );
  }
  return out;
}

for (const sr of [44100, 48000, 96000]) {
  test(`limiter output never exceeds -1 dBTP on the hot fixture (${sr} Hz)`, () => {
    const input = hotSignal(sr);
    assert.ok(toDb(truePeak(input)) > 5, 'fixture is hot');
    const out = run(input, createLimiter({ sampleRate: sr, channels: 2 }));
    const tp = toDb(truePeak(out));
    assert.ok(tp <= -1, `output ${tp.toFixed(3)} dBTP`);
    assert.ok(tp > -1.5, `limiter should not over-limit: ${tp.toFixed(3)} dBTP`);
  });
}

test('other ceilings and the 128-frame worklet block hold too', () => {
  const input = hotSignal(48000, 3);
  for (const ceilingDb of [-0.1, -3, -6]) {
    const out = run(input, createLimiter({ sampleRate: 48000, channels: 2, ceilingDb }), 128);
    assert.ok(toDb(truePeak(out)) <= ceilingDb, `ceiling ${ceilingDb}`);
  }
});

test('quiet audio passes through bit-exact, only delayed by the latency', () => {
  const sr = 48000;
  const x = fadedSine(sr, 440, 0.5, 0, 0.2);
  const lim = createLimiter({ sampleRate: sr, channels: 1 });
  const [y] = run([x], lim, 100);
  for (let n = lim.latency; n < x.length; n++) assert.equal(y[n], x[n - lim.latency]);
  assert.equal(lim.reduction(), 0);
});

test('gain reduction is reported and recovers after the release', () => {
  const sr = 48000;
  const lim = createLimiter({ sampleRate: sr, channels: 1, releaseMs: 50 });
  run([tones(sr, [[0.3, 0]])], lim);
  /* a 0 dBFS sine needs just over 1 dB to reach -1 dBTP */
  const gr = lim.reduction();
  assert.ok(gr > 0.95 && gr < 1.2 && lim.blockReduction() >= gr, `${gr}`);
  run([new Float32Array(sr)], lim);
  assert.ok(lim.reduction() < 0.01, `${lim.reduction()}`);
  lim.reset();
  assert.equal(lim.reduction(), 0);
});

test('in-place processing works (input and output the same arrays)', () => {
  const sr = 48000;
  const [L, R] = hotSignal(sr, 1);
  const lim = createLimiter({ sampleRate: sr, channels: 2 });
  for (let i = 0; i < L.length; i += 128) {
    const blk = [L.subarray(i, i + 128), R.subarray(i, i + 128)];
    lim.process(blk, blk);
  }
  assert.ok(toDb(truePeak([L, R])) <= -1);
});

test('adversarial noise bursts at +12 dB stay under the ceiling at every setting', () => {
  for (const sr of [44100, 48000]) {
    for (const lookaheadMs of [0.5, 5]) {
      for (const releaseMs of [5, 200]) {
        const r = rng(sr + lookaheadMs);
        const len = sr;
        const L = new Float32Array(len);
        const R = new Float32Array(len);
        for (let n = 0; n < len; n++) {
          const burst = n % 4000 < 200 ? 8 : 0.5;
          L[n] = (r() - 0.5) * burst;
          R[n] = n % 7 === 0 ? 4 : r() - 0.5;
        }
        const lim = createLimiter({ sampleRate: sr, channels: 2, lookaheadMs, releaseMs });
        const tp = toDb(truePeak(run([L, R], lim)));
        assert.ok(tp <= -1, `${sr} Hz ${lookaheadMs} ms ${releaseMs} ms: ${tp}`);
      }
    }
  }
});

/** independent reference: 32x, Hann-tapered sinc over ±64 samples, away from the edges */
function refPeak(/** @type {Float32Array} */ x) {
  let m = 0;
  for (let n = 64; n < x.length - 64; n++)
    for (let p = 0; p < 32; p++) {
      let y = 0;
      for (let k = -64; k <= 64; k++) {
        const t = p / 32 - k;
        const s = t === 0 ? 1 : Math.sin(Math.PI * t) / (Math.PI * t);
        y += x[n + k] * s * (0.5 + 0.5 * Math.cos((Math.PI * t) / 65));
      }
      m = Math.max(m, Math.abs(y));
    }
  return m;
}

test('a finer independent meter agrees: treble tones up to 0.45 fs stay under -1 dBTP', () => {
  const sr = 48000;
  for (const f of [0.05, 0.23, 0.37, 0.45]) {
    const x = new Float32Array(9000);
    for (let n = 0; n < x.length; n++) x[n] = 1.5 * Math.sin(2 * Math.PI * f * n + 0.7);
    const [y] = run([x], createLimiter({ sampleRate: sr, channels: 1 }));
    const tp = toDb(refPeak(y.subarray(5000, 6000)));
    assert.ok(tp <= -1, `${f} fs: ${tp.toFixed(3)} dBTP`);
  }
});

test('missing input channels are silence, not a crash', () => {
  const lim = createLimiter({ sampleRate: 48000, channels: 2 });
  const out = [new Float32Array(128), new Float32Array(128)];
  lim.process([], out);
  lim.process([new Float32Array(128).fill(0.5)], out);
  assert.ok(out[1].every((v) => v === 0));
});

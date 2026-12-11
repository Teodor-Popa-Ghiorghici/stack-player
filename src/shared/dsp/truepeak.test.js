import { test } from 'node:test';
import assert from 'node:assert/strict';
import { truePeak, toDb, createTruePeakMeter, LATENCY } from './truepeak.js';
import { fadedSine } from './testdata/signals.js';

/* EBU Tech 3341 cases 15-19: expected dBTP with tolerance +0.2 / -0.4 dB */
const cases = [
  [15, 4, 0.5, 0, -6],
  [16, 4, 0.5, 45, -6],
  [17, 6, 0.5, 60, -6],
  [18, 8, 0.5, 67.5, -6],
  [19, 4, 1.41, 45, 3],
];
for (const sr of [44100, 48000]) {
  for (const [id, div, amp, phase, want] of cases) {
    test(`3341 case ${id}: fs/${div} sine, ${amp} FFS, ${phase} deg at ${sr} Hz`, () => {
      const x = fadedSine(sr, sr / div, amp, phase);
      const db = toDb(truePeak([x, x]));
      assert.ok(db <= want + 0.2 && db >= want - 0.4, `got ${db.toFixed(3)} dBTP, want ${want}`);
    });
  }
}

test('sample peaks pass through exactly (phase 0 is the original sample)', () => {
  const x = new Float32Array(64);
  x[20] = 0.25;
  assert.ok(Math.abs(truePeak([x]) - 0.25) < 1e-6, `got ${truePeak([x])}`);
});

test('the true peak of a fs/4 sine at 45 deg is 3 dB above its sample peak', () => {
  const sr = 48000;
  const x = fadedSine(sr, sr / 4, 0.5, 45);
  const samplePeak = x.reduce((a, v) => Math.max(a, Math.abs(v)), 0);
  const diff = toDb(truePeak([x])) - toDb(samplePeak);
  assert.ok(Math.abs(diff - 3.01) < 0.2, `diff ${diff}`);
});

test('streaming in chunks equals one-shot, and finish flushes the tail', () => {
  const x = fadedSine(48000, 997, 0.9, 10, 0.2);
  const m = createTruePeakMeter(1);
  for (let i = 0; i < x.length; i += 100) m.push([x.subarray(i, i + 100)]);
  assert.equal(m.finish(), truePeak([x]));
  /* a spike in the last sample is only seen after the flush */
  const y = new Float32Array(32);
  y[31] = 0.8;
  const m2 = createTruePeakMeter(1);
  m2.push([y]);
  assert.ok(m2.value() < 0.8 && LATENCY > 0);
  assert.ok(m2.finish() >= 0.79);
});

test('toDb of silence is -Infinity', () => assert.equal(toDb(0), -Infinity));

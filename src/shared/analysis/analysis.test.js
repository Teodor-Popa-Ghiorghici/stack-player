import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDrMeter, albumDr } from './dr.js';
import { createAverager, findCutoff, looksTranscoded, fft } from './spectrum.js';
import { gonioPoint, correlation } from './gonio.js';

const SR = 44100;
const sine = (/** @type {number} */ hz, /** @type {number} */ sec, amp = 1) => Float32Array.from({ length: SR * sec }, (_, n) => amp * Math.sin((2 * Math.PI * hz * n) / SR));

test('DR: a steady sine scores 0 dB; quiet blocks with loud peaks score high', () => {
  const m = createDrMeter({ sampleRate: SR });
  const s = sine(1000, 12, 0.5);
  m.push([s, s]);
  const r = m.result();
  assert.ok(r && Math.abs(r.dr) < 0.1, `sine DR ${r?.dr}`);
  assert.ok(r && Math.abs(r.peakDb - 20 * Math.log10(0.5)) < 0.05);
  const m2 = createDrMeter({ sampleRate: SR });
  const x = sine(1000, 15, 0.05);
  for (let b = 0; b < 5; b++) x[b * SR * 3 + 100] = 0.9;
  m2.push([x, x]);
  const dr = m2.result()?.dr ?? 0;
  assert.ok(dr > 20 && dr < 27, `spiky DR ${dr}`);
  assert.equal(createDrMeter({ sampleRate: SR }).result(), null);
  assert.equal(albumDr([8.4, 9.1, null, 10.2]), 9);
});

test('FFT: a bin-centred tone lands in its bin', () => {
  const n = 1024;
  const re = Float64Array.from({ length: n }, (_, i) => Math.cos((2 * Math.PI * 64 * i) / n));
  const im = new Float64Array(n);
  fft(re, im);
  assert.ok(Math.abs(re[64] - n / 2) < 1e-6);
  assert.ok(Math.abs(re[65]) < 1e-6);
});

test('cutoff: white noise low-passed at 16 kHz is caught; full-band noise is not', () => {
  let seed = 1;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
  for (const [cut, expect] of [[16000, true], [0, false]]) {
    const avg = createAverager(4096);
    for (let f = 0; f < 40; f++) {
      const re = Float64Array.from({ length: 4096 }, rnd);
      const im = new Float64Array(4096);
      fft(re, im);
      /* brick-wall in the frequency domain, then back (conjugate trick for the inverse) */
      if (cut) for (let k = 0; k < 4096; k++) { const hz = (Math.min(k, 4096 - k) * SR) / 4096; if (hz > cut) re[k] = im[k] = 0; } // prettier-ignore
      for (let k = 0; k < 4096; k++) im[k] = -im[k];
      fft(re, im);
      avg.push(Float64Array.from(re, (v) => v / 4096));
    }
    const c = findCutoff(avg.db(), SR);
    assert.equal(looksTranscoded(c, SR), expect, JSON.stringify(c));
    if (cut) assert.ok(Math.abs(c.cutoffHz - cut) < 400, JSON.stringify(c));
  }
});

test('goniometer: mono is upright, out of phase is flat; correlation', () => {
  const [x, y] = gonioPoint(0.5, 0.5);
  assert.ok(Math.abs(x) < 1e-12 && y > 0.7);
  const [x2, y2] = gonioPoint(0.5, -0.5);
  assert.ok(Math.abs(y2) < 1e-12 && x2 > 0.7);
  const s = sine(440, 1);
  assert.ok(Math.abs(correlation(s, s) - 1) < 1e-9);
  assert.ok(Math.abs(correlation(s, s.map((v) => -v)) + 1) < 1e-9);
});

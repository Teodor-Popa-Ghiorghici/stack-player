import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseEqApo, formatEqApo } from './autoeq.js';
import { chainDb, createChain } from './biquad.js';

/* The three sample files in testdata/ are synthetic, written in the AutoEq / Equalizer APO
   format for these tests; they are not measurements of real headphones. */
const read = (/** @type {string} */ f) =>
  readFileSync(new URL(`./testdata/${f}`, import.meta.url), 'utf8');
const FILES = ['autoeq-open-back.txt', 'autoeq-iem.txt', 'apo-handmade.txt'];

/**
 * Independent check of a curve: play a steady sine through the real filter chain and
 * measure the output level once the filters have settled.
 * @param {import('./biquad.js').Band[]} bands @param {number} f @param {number} sr
 */
function measuredDb(bands, f, sr) {
  const len = Math.round(sr * 1.5);
  const x = new Float64Array(len);
  for (let n = 0; n < len; n++) x[n] = Math.sin((2 * Math.PI * f * n) / sr);
  createChain(bands, sr).process(x);
  /* RMS over the last 0.5 s, a whole number of cycles' worth of samples is not needed
     at this length: the error is far under 0.01 dB */
  let e = 0;
  const from = len - Math.round(sr * 0.5);
  for (let n = from; n < len; n++) e += x[n] * x[n];
  return 10 * Math.log10(e / (len - from) / 0.5);
}

test('AutoEq file parses into the exact filters', () => {
  const eq = parseEqApo(read('autoeq-open-back.txt'));
  assert.equal(eq.preamp, -6.4);
  assert.equal(eq.bands.length, 10);
  assert.deepEqual(eq.bands[0], { type: 'lowshelf', freq: 105, gain: 5.9, q: 0.7 });
  assert.deepEqual(eq.bands[4], { type: 'peaking', freq: 4400, gain: 4.6, q: 3.2 });
  assert.deepEqual(eq.bands[9], { type: 'highshelf', freq: 10000, gain: -3, q: 0.7 });
  assert.deepEqual(eq.warnings, []);
});

test('hand-made APO file: spacing, comments, CRLF, OFF, k suffix, BW, unknown types', () => {
  const eq = parseEqApo(read('apo-handmade.txt'));
  assert.equal(eq.preamp, -3.5);
  const [pk, hp, off, hs, bw] = eq.bands;
  assert.deepEqual(pk, { type: 'peaking', freq: 250, gain: -3.5, q: 1.2 });
  assert.deepEqual(hp, { type: 'highpass', freq: 20, gain: 0, q: Math.SQRT1_2 });
  assert.equal(off.on, false);
  assert.deepEqual(hs, { type: 'highshelf', freq: 8000, gain: 2, q: 0.71 });
  assert.ok(Math.abs(bw.q - 1.4142) < 1e-3, `BW 1 octave is Q ${bw.q}`);
  assert.equal(eq.bands.length, 5);
  assert.deepEqual(
    eq.warnings.map((w) => w.line),
    [8, 10, 11],
  );
});

for (const file of FILES) {
  for (const sr of [44100, 48000]) {
    test(`${file} at ${sr} Hz: curve matches the filtered signal within 0.1 dB at each band centre`, () => {
      const { bands } = parseEqApo(read(file));
      for (const b of bands) {
        if (b.on === false || b.freq < 20) continue;
        const want = measuredDb(bands, b.freq, sr);
        const got = chainDb(bands, b.freq, sr);
        assert.ok(
          Math.abs(got - want) <= 0.1,
          `${b.type} ${b.freq} Hz: curve ${got}, measured ${want}`,
        );
      }
    });
  }
}

test('format then parse round-trips', () => {
  for (const file of FILES) {
    const eq = parseEqApo(read(file));
    const again = parseEqApo(formatEqApo(eq));
    assert.equal(again.preamp, eq.preamp);
    assert.equal(again.bands.length, eq.bands.length);
    again.bands.forEach((b, i) => {
      const a = eq.bands[i];
      assert.equal(b.type, a.type);
      assert.equal(b.on, a.on);
      assert.ok(Math.abs(b.freq - a.freq) < 0.01 && Math.abs(b.gain - a.gain) < 0.01);
      assert.ok(Math.abs(b.q - a.q) < 0.001);
    });
  }
});

test('garbage and empty input give no bands and no throw', () => {
  assert.deepEqual(parseEqApo('').bands, []);
  const eq = parseEqApo('hello\nFilter 1: ON PK Gain 3 dB\nFilter 2: ON PK Fc -5 Hz Gain 1 Q 1\n﻿');
  assert.equal(eq.bands.length, 0);
  assert.equal(eq.warnings.length, 3);
});

test('short numbers and suspicious frequencies', () => {
  const eq = parseEqApo(
    'Filter 1: ON PK Fc 1e3 Hz Gain .5 dB Q .5\nFilter 2: ON PK Fc 1,000 Hz Gain 1 dB Q 1',
  );
  assert.deepEqual(eq.bands[0], { type: 'peaking', freq: 1000, gain: 0.5, q: 0.5 });
  assert.equal(eq.bands[1].freq, 1);
  assert.match(eq.warnings[0].msg, /below 10 Hz/);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encodeWav, decodeWav } from './wav.mjs';
import { fft } from './fft.mjs';
import { peakDb, truePeakDb, rmsDb, dcOffset } from './level.mjs';
import { integratedLufs, shortTermLufs } from './loudness.mjs';
import { effectiveBitDepth, formatInfo } from './format.mjs';
import { magnitudeResponse } from './response.mjs';
import { table } from './table.mjs';
import { hot, logSweep, pinkNoise } from '../../fixtures/lib/signals.mjs';

/** @param {number} fs @param {number} s @param {number} f @param {number} a @param {number} [nch] */
const sine = (fs, s, f, a, nch = 2) => ({
  sampleRate: fs,
  channels: Array.from({ length: nch }, () =>
    Float32Array.from({ length: fs * s }, (_, i) => a * Math.sin((2 * Math.PI * f * i) / fs)),
  ),
});

test('WAV round trips: s16/s24 exact on their grid, f32 exact', () => {
  const a = sine(8000, 1, 440, 0.5);
  for (const [fmt, bits] of /** @type {const} */ ([['s16', 16], ['s24', 24], ['s32', 32], ['f32', 32]])) {
    const b = decodeWav(encodeWav(a, fmt));
    assert.equal(b.sampleRate, 8000);
    assert.equal(b.bitDepth, bits);
    assert.equal(b.channels.length, 2);
    const tol = fmt === 'f32' ? 0 : 2 ** -(bits - 1);
    for (let i = 0; i < a.channels[0].length; i++) assert.ok(Math.abs(b.channels[1][i] - a.channels[1][i]) <= tol);
    if (fmt !== 'f32' && fmt !== 's32') assert.equal(effectiveBitDepth(b.channels), bits);
  }
  assert.equal(effectiveBitDepth(a.channels), 'float');
  assert.throws(() => decodeWav(Buffer.from('not a wav file at all')), /RIFF/);
});

test('FFT of a bin-centred cosine has one peak', () => {
  const n = 64;
  const re = Float64Array.from({ length: n }, (_, i) => Math.cos((2 * Math.PI * 5 * i) / n));
  const im = new Float64Array(n);
  fft(re, im);
  assert.ok(Math.abs(re[5] - n / 2) < 1e-9 && Math.abs(re[n - 5] - n / 2) < 1e-9);
  assert.ok(Math.abs(re[4]) < 1e-9);
  fft(re, im, true);
  assert.ok(Math.abs(re[1] - Math.cos((2 * Math.PI * 5) / n)) < 1e-9);
});

test('levels: peak, RMS and DC of a known sine', () => {
  const a = sine(48000, 1, 1000, 0.5);
  assert.ok(Math.abs(peakDb(a.channels) - -6.02) < 0.01);
  assert.ok(Math.abs(rmsDb(a.channels) - -9.03) < 0.01);
  assert.ok(Math.abs(dcOffset(a.channels)[0]) < 1e-6);
});

test('true peak finds the +3 dB intersample peak of the hot signal', () => {
  const a = hot(44100, 0.4);
  assert.ok(Math.abs(peakDb(a.channels)) < 0.01);
  const tp = truePeakDb(a.channels);
  assert.ok(tp > 2.7 && tp < 3.2, `true peak ${tp}`);
  const s = sine(48000, 1, 997, 0.5);
  assert.ok(Math.abs(truePeakDb(s.channels) - -6.02) < 0.05);
});

test('EBU Tech 3341 case 1: stereo 1 kHz at -23 dBFS reads -23.0 LUFS at any rate', () => {
  for (const fs of [44100, 48000, 96000, 192000]) {
    const l = integratedLufs(sine(fs, 3, 1000, 10 ** (-23 / 20)));
    assert.ok(Math.abs(l - -23) < 0.1, `${fs}: ${l}`);
  }
  const st = shortTermLufs(sine(48000, 4, 1000, 10 ** (-33 / 20)));
  assert.ok(Math.abs(st[st.length - 1] - -33) < 0.1);
  assert.equal(integratedLufs(sine(48000, 1, 1000, 0)), -Infinity);
});

test('pink noise lands on its loudness target, including loud ones', () => {
  for (const t of [-23, -9]) {
    const a = pinkNoise(48000, 3, t, 1);
    assert.ok(Math.abs(integratedLufs(a) - t) < 0.02, `${t}`);
    assert.ok(peakDb(a.channels) < 0);
  }
});

test('magnitude response of identity is flat, of half gain is -6 dB', () => {
  const s = logSweep(48000, 2).channels[0];
  for (const { f, db } of magnitudeResponse(s, s, 48000)) assert.ok(Math.abs(db) < 1e-6, `${f}`);
  const half = s.map((v) => v / 2);
  for (const { db } of magnitudeResponse(s, half, 48000)) assert.ok(Math.abs(db + 6.02) < 0.01);
});

test('formatInfo and table', () => {
  const info = formatInfo(sine(8000, 2, 100, 0.25, 1));
  assert.deepEqual([info.sampleRate, info.channels, info.frames, info.seconds], [8000, 1, 16000, 2]);
  const t = table(['a', 'bb'], [{ a: 1.234, bb: -Infinity }, { a: 'x' }]);
  assert.equal(t.split('\n')[2], '1.23  -inf');
});

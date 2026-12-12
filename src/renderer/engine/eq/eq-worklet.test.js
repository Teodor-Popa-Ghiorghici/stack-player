/* The worklet in Node: AudioWorkletGlobalScope stubbed, the processor driven block by block. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createChain } from '../../../shared/dsp/biquad.js';
import { plan, importEqApo } from './model.js';
import { readFileSync } from 'node:fs';

const G = /** @type {any} */ (globalThis);
G.sampleRate = 48000;
G.AudioWorkletProcessor = class { constructor() { this.port = { onmessage: null, postMessage() {} }; } }; // prettier-ignore
/** @type {any} */
let Proc = null;
G.registerProcessor = (/** @type {string} */ _n, /** @type {any} */ c) => (Proc = c);
await import('./eq-worklet.js');

const base = { profile: null, on: true, knobs: [0, 0, 0, 0, 0, 0, 0, 0], knobsOn: true, compare: false, levelMatch: true, crossfeed: 0, swap: false, invert: /** @type {const} */ ('none'), sampleRate: 48000 };
const noise = (/** @type {number} */ n, seed = 1) => {
  const a = new Float32Array(n);
  for (let i = 0; i < n; i++) a[i] = ((seed = (seed * 1103515245 + 12345) >>> 0) / 2 ** 32 - 0.5) * 0.5;
  return a;
};
/** Runs L/R through the processor in 128-frame blocks. @param {any} p @param {Float32Array} L @param {Float32Array} R */
function runAll(p, L, R) {
  const oL = new Float32Array(L.length), oR = new Float32Array(R.length);
  for (let i = 0; i < L.length; i += 128) {
    const out = [new Float32Array(128), new Float32Array(128)];
    p.process([[L.subarray(i, i + 128), R.subarray(i, i + 128)]], [out]);
    oL.set(out[0], i), oR.set(out[1], i);
  }
  return [oL, oR];
}
const make = (/** @type {any} */ pl) => {
  const p = new Proc();
  p.port.onmessage({ data: { cmd: 'plan', plan: pl, now: true } });
  return p;
};

test('identity copies every sample exactly (bit-perfect bypass)', () => {
  const L = noise(4096), R = noise(4096, 7);
  const [oL, oR] = runAll(make(plan(base)), L, R);
  assert.deepEqual(oL, L);
  assert.deepEqual(oR, R);
});

test('bands run the B07 chain: the same samples as the filter offline', () => {
  const prof = importEqApo(readFileSync(new URL('../../../shared/dsp/testdata/autoeq-iem.txt', import.meta.url), 'utf8'), 'iem').profile;
  const pl = plan({ ...base, profile: prof });
  const L = noise(4096);
  const [oL] = runAll(make(pl), L, L.slice());
  const ch = createChain(pl.bands, 48000);
  const r32 = Float32Array.from(L, (v) => v * pl.gain);
  ch.process(r32);
  let worst = 0;
  for (let i = 0; i < L.length; i++) worst = Math.max(worst, Math.abs(oL[i] - r32[i]));
  assert.ok(worst < 1e-6, String(worst));
});

test('swap and polarity', () => {
  const L = noise(1024), R = noise(1024, 3);
  let [oL, oR] = runAll(make(plan({ ...base, swap: true })), L, R);
  assert.deepEqual([oL, oR], [R, L]);
  [oL, oR] = runAll(make(plan({ ...base, invert: 'right' })), L, R);
  assert.deepEqual(oL, L);
  assert.deepEqual(oR, R.map((v) => -v));
  [oL, oR] = runAll(make(plan({ ...base, invert: 'both', swap: true })), L, R);
  assert.deepEqual(oL, R.map((v) => -v));
});

test('crossfeed keeps a centred (mono) bass at its level', () => {
  const s = Float32Array.from({ length: 48000 }, (_, i) => 0.5 * Math.sin((2 * Math.PI * 40 * i) / 48000));
  const [oL] = runAll(make(plan({ ...base, crossfeed: 3 })), s, s.slice());
  const rms = (/** @type {Float32Array} */ a) => Math.sqrt(a.subarray(24000).reduce((x, v) => x + v * v, 0) / 24000);
  assert.ok(Math.abs(20 * Math.log10(rms(oL) / rms(s))) < 0.1);
});

test('a new plan fades in over 10 ms with no jump', () => {
  const p = make(plan(base));
  const L = Float32Array.from({ length: 4096 }, () => 0.5);
  p.port.onmessage({ data: { cmd: 'plan', plan: plan({ ...base, invert: 'both' }), now: false } });
  const [oL] = runAll(p, L, L.slice());
  let jump = 0;
  for (let i = 1; i < oL.length; i++) jump = Math.max(jump, Math.abs(oL[i] - oL[i - 1]));
  assert.ok(jump < 0.01, String(jump));
  assert.equal(oL[0] > 0.49, true);
  assert.equal(oL[4095], -0.5);
});

test('no input: silence', () => {
  const p = make(plan(base));
  const out = [new Float32Array(128).fill(1), new Float32Array(128).fill(1)];
  p.process([[]], [out]);
  assert.equal(out[0].every((v) => v === 0), true);
});

test('a knob moved while bass plays: no thump (the filters keep their state)', () => {
  const n = 128 * 376;
  const h = n / 2;
  const s = Float32Array.from({ length: n }, (_, i) => 0.5 * Math.sin((2 * Math.PI * 30 * i) / 48000));
  const a = plan({ ...base, knobs: [6, 0, 0, 0, 0, 0, 0, 0] });
  const b = plan({ ...base, knobs: [6.5, 0, 0, 0, 0, 0, 0, 0] });
  const onlyA = runAll(make(a), s, s.slice())[0];
  const onlyB = runAll(make(b), s, s.slice())[0];
  const p = make(a);
  runAll(p, s.subarray(0, h), s.slice(0, h));
  p.port.onmessage({ data: { cmd: 'plan', plan: b, now: false } });
  const after = runAll(p, s.subarray(h), s.slice(h))[0];
  /* during and after the switch the sound stays between the two settings' sounds */
  let apart = 0;
  let off = 0;
  for (let i = 0; i < 4800; i++) {
    const lo = Math.min(onlyA[h + i], onlyB[h + i]);
    const hi = Math.max(onlyA[h + i], onlyB[h + i]);
    apart = Math.max(apart, hi - lo);
    off = Math.max(off, after[i] < lo ? lo - after[i] : after[i] > hi ? after[i] - hi : 0);
  }
  assert.ok(off < apart * 0.05, `${off} outside, settings ${apart} apart`);
});

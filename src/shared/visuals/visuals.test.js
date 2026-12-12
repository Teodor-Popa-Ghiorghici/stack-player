import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  bandEdges, readBands, holdPeaks, energy, STYLES, styleOf, nextStyle, shouldAnimate, frameDue,
  createFpsMeter, createParticles, stepParticles, particleAt, heatTable, rgb,
} from './index.js';

test('band edges are increasing, inside the bins, and never empty', () => {
  const e = bandEdges(48, { bins: 1024, rate: 48000 });
  for (let i = 0; i < 48; i++) {
    assert.ok(e[i * 2 + 1] > e[i * 2], `band ${i} has bins`);
    assert.ok(e[i * 2 + 1] <= 1024);
    if (i) assert.ok(e[i * 2] >= e[i * 2 - 2], 'ascending');
  }
  /* log spacing: the top band is much wider than the bottom one */
  assert.ok(e[95] - e[94] > (e[1] - e[0]) * 4);
});

test('a band takes its loudest bin', () => {
  const freq = new Uint8Array(1024);
  const e = bandEdges(8, { bins: 1024, rate: 44100 });
  freq[e[6] + 1 < e[7] ? e[6] + 1 : e[6]] = 255;
  const b = readBands(freq, e, new Float32Array(8));
  assert.equal(b[3], 1);
  assert.equal(b[0], 0);
});

test('peaks jump up and fall slowly; energy is 0..1', () => {
  const p = new Float32Array([0.2, 0.9]);
  holdPeaks(p, new Float32Array([0.5, 0.1]), 0.5, 0.6);
  assert.equal(p[0], 0.5);
  assert.ok(Math.abs(p[1] - 0.6) < 1e-6);
  assert.equal(energy(new Float32Array(4)), 0);
  assert.equal(energy(new Float32Array([1, 1, 1, 1])), 1);
});

test('styles: the rack three first, unknown is mirrored, next wraps both ways', () => {
  assert.deepEqual(STYLES.slice(0, 3), ['mirrored', 'bargraph', 'scope']);
  assert.equal(styleOf('nope'), 'mirrored');
  assert.equal(nextStyle('art-bars'), 'mirrored');
  assert.equal(nextStyle('mirrored', -1), 'art-bars');
});

test('frames only when seen and playing; reduced motion is a few a second', () => {
  const on = { onScreen: true, pageVisible: true, playing: true, paused: false };
  assert.equal(shouldAnimate(on), true);
  for (const k of ['onScreen', 'pageVisible', 'playing']) assert.equal(shouldAnimate({ ...on, [k]: false }), false, k);
  assert.equal(shouldAnimate({ ...on, paused: true }), false);
  assert.equal(frameDue(16, 0, false), true);
  assert.equal(frameDue(100, 0, true), false);
  assert.equal(frameDue(250, 0, true), true);
});

test('fps meter', () => {
  const m = createFpsMeter(1000);
  for (let i = 0; i <= 60; i++) m.tick(i * (1000 / 60));
  assert.ok(Math.abs(m.fps() - 60) < 0.5);
  assert.equal(m.frames(), 61);
});

test('particles are seeded, stay in the picture, and move faster with energy', () => {
  const a = createParticles(50, 3), b = createParticles(50, 3);
  assert.deepEqual([...a.p], [...b.p]);
  const slow = createParticles(50, 3), fast = createParticles(50, 3);
  for (let k = 0; k < 30; k++) { stepParticles(slow, 1 / 60, 0, 0); stepParticles(fast, 1 / 60, 1, 1); }
  const dist = (/** @type {any} */ ps) => { let s = 0; for (let i = 0; i < 50; i++) { const q = particleAt(ps, i); s += Math.hypot(q.x, q.y); } return s; };
  assert.ok(dist(fast) > dist(slow));
  for (let k = 0; k < 2000; k++) stepParticles(fast, 1 / 30, 1, 1);
  for (let i = 0; i < 50; i++) { const q = particleAt(fast, i); assert.ok(Math.abs(q.x) <= 1.06 && Math.abs(q.y) <= 1.06); }
});

test('heat table runs from the background through the main ink to the hot ink', () => {
  assert.deepEqual(rgb('#fa0'), [255, 170, 0]);
  assert.deepEqual(rgb('bogus'), [0, 0, 0]);
  const t = heatTable('#000000', '#ffb43c', '#ff4a3c');
  assert.deepEqual([...t.slice(0, 4)], [0, 0, 0, 255]);
  assert.deepEqual([...t.slice(255 * 4, 255 * 4 + 4)], [255, 74, 60, 255]);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateTexture, gradientCss, rng, TILE } from './generate.js';
import { PATTERNS } from './tokens.js';

test('every pattern: a full tile, same seed same pixels, new seed new pixels', () => {
  for (const pattern of PATTERNS) {
    const a = generateTexture({ pattern, seed: 7, tint: '#806040' });
    assert.equal(a.data.length, TILE * TILE * 4, pattern);
    assert.deepEqual(generateTexture({ pattern, seed: 7, tint: '#806040' }).data, a.data, pattern);
    if (pattern !== 'crt') assert.notDeepEqual(generateTexture({ pattern, seed: 8, tint: '#806040' }).data, a.data, pattern);
    let lo = 255, hi = 0;
    for (let i = 0; i < a.data.length; i += 4) { lo = Math.min(lo, a.data[i]); hi = Math.max(hi, a.data[i]); }
    assert.ok(hi - lo > 8, `${pattern} has texture (${lo}..${hi})`);
  }
});

test('opacity scales alpha; the tile wraps without a seam (wood, felt)', () => {
  const half = generateTexture({ pattern: 'paper', seed: 1, tint: '#ffffff', opacity: 0.5 });
  assert.ok(half.data[3] > 120 && half.data[3] < 135);
  for (const pattern of ['wood', 'felt']) {
    const t = generateTexture({ pattern, seed: 3, tint: '#808080' }), n = TILE;
    let edge = 0, inner = 0;
    for (let y = 0; y < n; y++) {
      edge += Math.abs(t.data[(y * n + n - 1) * 4] - t.data[(y * n) * 4]);
      inner += Math.abs(t.data[(y * n + 64) * 4] - t.data[(y * n + 63) * 4]);
    }
    assert.ok(edge < inner * 3 + n * 6, `${pattern} seam ${edge} vs ${inner}`);
  }
});

test('rng is deterministic; gradients carry opacity into the stops', () => {
  assert.equal(rng(5)(), rng(5)());
  assert.equal(gradientCss({ angle: 90, stops: [['#000', 0], ['#ffffff80', 1]], opacity: 0.5 }),
    'linear-gradient(90deg, rgba(0, 0, 0, 0.5) 0%, rgba(255, 255, 255, 0.251) 100%)');
});

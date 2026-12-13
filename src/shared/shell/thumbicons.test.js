import { test } from 'node:test';
import assert from 'node:assert/strict';
import { thumbIcon } from './thumbicons.js';

const alpha = (/** @type {ReturnType<typeof thumbIcon>} */ i, /** @type {number} */ x, /** @type {number} */ y) => i.rgba[(y * i.width + x) * 4 + 3];

test('each glyph has pixels, is 32 x 32 RGBA and stays inside its box', () => {
  for (const n of /** @type {const} */ (['play', 'pause', 'next', 'prev'])) {
    const i = thumbIcon(n);
    assert.equal(i.rgba.length, 32 * 32 * 4);
    const on = [...i.rgba].filter((_, k) => k % 4 === 3 && i.rgba[k] > 0).length;
    assert.ok(on > 100 && on < 700, `${n}: ${on} pixels`);
    assert.equal(alpha(i, 0, 0), 0, `${n}: corner is clear`);
  }
});

test('pause is two bars with a gap, play is one triangle', () => {
  const p = thumbIcon('pause');
  assert.ok(alpha(p, 10, 16) > 200 && alpha(p, 21, 16) > 200 && alpha(p, 16, 16) === 0);
  const pl = thumbIcon('play');
  assert.ok(alpha(pl, 10, 16) > 200 && alpha(pl, 28, 16) === 0 && alpha(pl, 10, 2) === 0);
});

test('next and prev mirror each other', () => {
  const n = thumbIcon('next');
  const p = thumbIcon('prev');
  let same = 0;
  for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) if (Math.abs(alpha(n, x, y) - alpha(p, 31 - x, y)) < 30) same++;
  assert.ok(same > 32 * 32 * 0.95, `${same} of 1024 match`);
});

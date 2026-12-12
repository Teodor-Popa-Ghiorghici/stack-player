import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stepScale, clampScale, smallTargets, SCALES } from './scale.js';

test('scale steps from 75 to 200 and stays inside', () => {
  assert.equal(SCALES[0], 75);
  assert.equal(SCALES.at(-1), 200);
  assert.equal(stepScale(100, 1), 110);
  assert.equal(stepScale(100, -1), 90);
  assert.equal(stepScale(200, 1), 200);
  assert.equal(stepScale(75, -1), 75);
  assert.equal(stepScale(133, 1), 150);
  assert.equal(clampScale(500), 200);
  assert.equal(clampScale(Number.NaN), 100);
});

const t = (name, x, y, w, h) => ({ name, x, y, w, h });

test('24 px targets pass; a small one passes only when nothing is within its circle', () => {
  assert.deepEqual(smallTargets([t('a', 0, 0, 24, 24), t('b', 24, 0, 24, 24)]), []);
  assert.deepEqual(smallTargets([t('lone', 0, 0, 16, 16), t('far', 100, 0, 24, 24)]), []);
  assert.deepEqual(smallTargets([t('a', 0, 0, 16, 16), t('b', 18, 0, 16, 16)]).map((x) => x.name), ['a', 'b']);
  assert.deepEqual(smallTargets([t('a', 0, 0, 16, 16), t('b', 18, 0, 24, 24)]).map((x) => x.name), ['a']);
});

test('a small target inside a big one (a button on a panel) is not counted against it', () => {
  assert.deepEqual(smallTargets([t('panel', 0, 0, 400, 400), t('x', 200, 200, 30, 30)]), []);
});

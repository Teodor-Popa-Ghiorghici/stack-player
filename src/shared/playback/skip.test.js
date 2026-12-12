import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SKIPS, nextSkip, jumpTo, skipWords } from './skip.js';

test('cycle walks the list and wraps; an unknown length starts it', () => {
  assert.equal(nextSkip(5), 10);
  assert.equal(nextSkip(60), 5);
  assert.equal(nextSkip(7), SKIPS[0]);
});

test('a jump stays inside the track', () => {
  assert.equal(jumpTo(3, -10, 200), 0);
  assert.equal(jumpTo(190, 30, 200), 199.5);
  assert.equal(jumpTo(10, 15, 0), 25);
});

test('words for a length', () => {
  assert.deepEqual(skipWords(15), { n: 15, unit: 's' });
  assert.deepEqual(skipWords(60), { n: 1, unit: 'min' });
});

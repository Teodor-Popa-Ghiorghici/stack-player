import { test } from 'node:test';
import assert from 'node:assert/strict';
import { empty, all, has, count, click, clamp, indices } from './select.js';

test('plain, ctrl and shift clicks', () => {
  let s = click(empty(), 5);
  assert.deepEqual(s.ranges, [[5, 6]]);
  s = click(s, 9, { shift: true });
  assert.deepEqual(s.ranges, [[5, 10]]);
  assert.equal(count(s), 5);
  s = click(s, 7, { ctrl: true });
  assert.deepEqual(s.ranges, [[5, 7], [8, 10]]);
  assert.ok(!has(s, 7) && has(s, 8) && has(s, 5) && !has(s, 10));
  s = click(s, 7, { ctrl: true });
  assert.deepEqual(s.ranges, [[5, 10]]);
  s = click(s, 20, { ctrl: true });
  s = click(s, 22, { ctrl: true, shift: true });
  assert.deepEqual(s.ranges, [[5, 10], [20, 23]]);
  assert.deepEqual(indices(s, 7), [5, 6, 7, 8, 9, 20, 21]);
  assert.deepEqual(click(s, 3).ranges, [[3, 4]]);
});

test('select all is one range, even for 100,000 rows', () => {
  const s = all(100000);
  assert.equal(s.ranges.length, 1);
  assert.equal(count(s), 100000);
  assert.ok(has(s, 99999) && !has(s, 100000));
  assert.deepEqual(all(0), empty());
});

test('clamp follows a view that shrank', () => {
  const s = clamp({ ranges: [[2, 5], [8, 12]], anchor: 9 }, 4);
  assert.deepEqual(s, { ranges: [[2, 4]], anchor: -1 });
});

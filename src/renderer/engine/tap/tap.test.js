import { test } from 'node:test';
import assert from 'node:assert/strict';
import { joinBlocks, installTap } from './tap.js';

test('joinBlocks concatenates render quanta per channel', () => {
  const b = (/** @type {number} */ v, /** @type {number} */ n) => [new Float32Array(n).fill(v), new Float32Array(n).fill(-v)];
  const out = joinBlocks([b(1, 128), b(2, 128), b(3, 40)], 2);
  assert.equal(out[0].length, 296);
  assert.deepEqual([out[0][0], out[0][128], out[0][295], out[1][295]], [1, 2, 3, -3]);
  assert.deepEqual(joinBlocks([], 2).map((c) => c.length), [0, 0]);
});

test('installTap replaces the hook stubs and explains when no engine inserted a tap', async () => {
  const hook = { tap: {} };
  installTap(hook);
  await assert.rejects(() => /** @type {any} */ (hook.tap).start(), /no engine has inserted a tap/);
  installTap(undefined);
});

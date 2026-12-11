import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createUndo } from './undo.js';

test('undo takes back the newest action, up to a limit', async () => {
  const u = createUndo(2);
  const done = [];
  u.push({ key: 'a', undo: () => done.push('a') });
  u.push({ key: 'b', undo: () => done.push('b') });
  u.push({ key: 'c', undo: async () => done.push('c') });
  assert.equal(u.size(), 2);
  assert.equal(u.peek()?.key, 'c');
  assert.equal((await u.undo())?.key, 'c');
  assert.equal((await u.undo())?.key, 'b');
  assert.equal(await u.undo(), null);
  assert.deepEqual(done, ['c', 'b']);
});

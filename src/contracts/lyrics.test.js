import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyDoc, checkDoc } from './lyrics.js';

test('empty doc is valid', () => assert.deepEqual(checkDoc(emptyDoc()), []));

test('checkDoc finds problems', () => {
  assert.deepEqual(checkDoc(null), ['not an object']);
  const bad = {
    kind: 'synced',
    lines: [{ t: 5, text: 'b' }, { t: 1, text: 'a' }, { t: 'x' }],
    meta: {},
  };
  assert.deepEqual(checkDoc(bad), [
    'line 1: out of order',
    'line 2: text missing',
    'line 2: t must be a number',
  ]);
  assert.deepEqual(
    checkDoc({
      kind: 'synced',
      lines: [{ t: 0, text: 'a', words: [{ t: 0, text: 'a' }] }],
      meta: {},
    }),
    [],
  );
});

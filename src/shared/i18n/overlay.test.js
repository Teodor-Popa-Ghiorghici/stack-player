import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanLabels, renameLabel, resetLabel, toFile, MAX_LABEL } from './overlay.js';

test('rename, reset, rename back to the original is a reset', () => {
  let l = renameLabel({}, 'face:btn.shuffle', '  MIX  ');
  assert.deepEqual(l, { 'face:btn.shuffle': 'MIX' });
  l = renameLabel(l, 'face:btn.shuffle', 'SHF', 'SHF');
  assert.deepEqual(l, {});
  l = renameLabel({ 'a:b': 'x' }, 'a:b', '');
  assert.deepEqual(l, {});
  assert.deepEqual(resetLabel({ 'a:b': 'x', 'a:c': 'y' }, 'a:b'), { 'a:c': 'y' });
  assert.throws(() => renameLabel({}, 'not a key', 'x'));
  assert.equal(renameLabel({}, 'a:b', 'x'.repeat(200))['a:b'].length, MAX_LABEL);
});

test('a damaged labels.json keeps only good entries', () => {
  assert.deepEqual(cleanLabels(null), {});
  assert.deepEqual(cleanLabels([1]), {});
  assert.deepEqual(cleanLabels(toFile({ 'face:x': 'Y', bad: 'z', 'face:n': 3, 'face:e': '  ' })), { 'face:x': 'Y' });
  assert.deepEqual(cleanLabels({ 'face:x': 'a\nb' }), { 'face:x': 'a b' }, 'old flat shape, newlines flattened');
});

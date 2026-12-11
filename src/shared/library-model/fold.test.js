import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fold, queryWords, sortKey } from './fold.js';

test('fold removes accents, widths and case, keeps CJK meaning', () => {
  assert.equal(fold('Beyoncé Ñandú'), 'beyonce nandu');
  assert.equal(fold('ＡＢＣ１２３'), 'abc123');
  assert.equal(fold('Straße Øresund'), 'strasse oresund');
  assert.equal(fold('カタカナ'), 'かたかな');
  assert.equal(fold('ｶﾞｷﾞ'), 'がぎ');
  assert.notEqual(fold('が'), fold('か'));
  assert.equal(fold('방탄소년단'), '방탄소년단');
  assert.equal(fold('  a \n b '), 'a b');
});

test('query words and sort keys', () => {
  assert.deepEqual(queryWords('Björk, Homogenic'), ['bjork', 'homogenic']);
  assert.equal(sortKey('The Beatles'), 'beatles');
  assert.ok(sortKey('Track 2') < sortKey('Track 10'));
});

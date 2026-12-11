import { test } from 'node:test';
import assert from 'node:assert/strict';
import { score, rank, pushRecent, fold } from './fuzzy.js';

test('score: substring beats scattered; order matters; accents fold', () => {
  assert.equal(score('', 'anything'), 0);
  assert.equal(score('xyz', 'Play or pause'), null);
  assert.ok(
    /** @type {number} */ (score('pause', 'Play or pause')) >
      /** @type {number} */ (score('pse', 'Play or pause')),
  );
  assert.equal(score('esuap', 'Play or pause'), null);
  assert.notEqual(score('kori', 'Kōri Tides'), null);
  assert.ok(/** @type {number} */ (score('tides', 'Kōri Tides')) > 100);
  assert.notEqual(score('night amber', 'Amber Rivers · Long Night'), null, 'words in any order');
  assert.equal(fold('Ăstra'), 'astra');
});

test('rank: best first, word starts win, recent rises', () => {
  const items = [
    { key: 'a', text: 'Equaliser bypass' },
    { key: 'b', text: 'Next disc' },
    { key: 'c', text: 'Play next' },
  ];
  assert.deepEqual(
    rank(items, 'next').map((i) => i.key),
    ['b', 'c'],
  );
  assert.deepEqual(
    rank(items, 'next', { recent: ['c'] }).map((i) => i.key),
    ['c', 'b'],
  );
  assert.deepEqual(
    rank(items, '', { recent: ['b'] }).map((i) => i.key),
    ['b', 'a', 'c'],
  );
  assert.equal(rank(items, '', { limit: 1 }).length, 1);
});

test('pushRecent moves to front, caps', () => {
  assert.deepEqual(pushRecent(['a', 'b', 'c'], 'c'), ['c', 'a', 'b']);
  assert.deepEqual(pushRecent(['a', 'b'], 'z', 2), ['z', 'a']);
});

test('boost breaks ties between kinds', () => {
  const items = [
    { key: 't', text: 'Night · A · B' },
    { key: 'a', text: 'Night Home · A', boost: 6 },
  ];
  assert.deepEqual(
    rank(items, 'nig').map((i) => i.key),
    ['a', 't'],
  );
});

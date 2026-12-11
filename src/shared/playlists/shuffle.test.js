import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shuffleOrder, reshuffle, seeded, MODES } from './shuffle.js';

/** @param {number} n @param {number} [perAlbum] */
const lib = (n, perAlbum = 4) =>
  Array.from({ length: n }, (_, i) => ({ id: String(i), path: `/m/${i}`, title: `T${i}`, artist: 'A', album: `Al${Math.floor(i / perAlbum)}`, albumId: `al${Math.floor(i / perAlbum)}`, trackNo: (i % perAlbum) + 1, duration: 100, rating: i % 6 }));
const ids = (/** @type {{id: string}[]} */ l) => l.map((t) => t.id);
const sorted = (/** @type {string[]} */ l) => [...l].sort((a, b) => Number(a) - Number(b));

test('every mode is a permutation: each track once, none lost', () => {
  const l = lib(40);
  for (const m of MODES) assert.deepEqual(sorted(ids(shuffleOrder(l, m, { rand: seeded(7) }))), ids(l), m);
  assert.deepEqual(ids(shuffleOrder(l, 'off')), ids(l));
});

test('album shuffle keeps each album whole and in track order', () => {
  const out = shuffleOrder(lib(40), 'albums', { rand: seeded(3) });
  for (let i = 0; i < out.length; i += 4) {
    assert.ok(out.slice(i, i + 4).every((t) => t.albumId === out[i].albumId));
    assert.deepEqual(out.slice(i, i + 4).map((t) => t.trackNo), [1, 2, 3, 4]);
  }
  assert.notDeepEqual(ids(out), ids(lib(40)), 'albums moved');
});

test('albums together: albums whole, tracks shuffled inside', () => {
  const out = shuffleOrder(lib(40), 'together', { rand: seeded(5) });
  for (let i = 0; i < out.length; i += 4) assert.ok(out.slice(i, i + 4).every((t) => t.albumId === out[i].albumId));
  assert.ok(out.some((t, i) => t.trackNo !== (i % 4) + 1), 'some album plays out of order');
});

test('rating-weighted: high ratings tend to come first', () => {
  const l = lib(600);
  let five = 0;
  let zero = 0;
  for (let s = 1; s <= 20; s++) {
    const out = shuffleOrder(l, 'rated', { rand: seeded(s) });
    const pos = (/** @type {number} */ r) => out.reduce((a, t, i) => a + (t.rating === r ? i : 0), 0) / out.filter((t) => t.rating === r).length;
    five += pos(5);
    zero += pos(0);
  }
  assert.ok(five / 20 < 230 && zero / 20 > 380, `mean place of 5 stars ${five / 20}, of 0 stars ${zero / 20}`);
});

test('reshuffle keeps the past and the current track; the current album finishes first', () => {
  const q = lib(20);
  const out = reshuffle(q, 5, 'albums', { rand: seeded(9) });
  assert.deepEqual(ids(out.slice(0, 6)), ids(q.slice(0, 6)));
  assert.deepEqual(ids(out.slice(6, 8)), ['6', '7'], 'rest of album 1, in order');
  assert.deepEqual(sorted(ids(out)), ids(q));
  assert.equal(seeded(1)(), seeded(1)(), 'seeded is repeatable');
});

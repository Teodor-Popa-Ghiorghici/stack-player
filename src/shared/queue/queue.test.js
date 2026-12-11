import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createQueue, albumInOrder } from './queue.js';

/** @param {number} n */
const tracks = (n) => Array.from({ length: n }, (_, i) => ({ id: `t${i}`, path: `/m/${i}.flac`, title: `T${i}`, artist: 'A', album: 'X', trackNo: i + 1, duration: 60 }));
const ids = (/** @type {any} */ q) => q.list().map((/** @type {any} */ t) => t.id);
/** a fixed sequence of random numbers */
const rng = (/** @type {number[]} */ xs) => { let i = 0; return () => xs[i++ % xs.length]; };

test('in order: advance stops at the end unless repeat all; next wraps', () => {
  const q = createQueue();
  q.set(tracks(3), 1);
  assert.equal(q.peekNext(), 2);
  assert.equal(q.advance(), 2);
  assert.equal(q.peekNext(), -1);
  assert.equal(q.advance(), -1);
  assert.equal(q.next(), 0, 'the next button wraps round');
  q.setRepeat('all');
  q.jump(2);
  assert.equal(q.advance(), 0);
  q.setRepeat('one');
  assert.equal(q.advance(), 0, 'repeat one plays it again');
  assert.equal(q.next(), 1, 'but next still moves on');
});

test('add, play next, remove and move keep the current track', () => {
  const q = createQueue();
  const ts = tracks(5);
  q.set(ts.slice(0, 3), 1);
  q.add([ts[3]]);
  q.playNext([ts[4]]);
  assert.deepEqual(ids(q), ['t0', 't1', 't4', 't2', 't3']);
  assert.equal(q.current()?.id, 't1');
  q.move(0, 4);
  assert.equal(q.current()?.id, 't1');
  assert.equal(q.index(), 0);
  q.remove(0);
  assert.equal(q.current()?.id, 't4', 'removing the playing row lands on the one after it');
  q.add(tracks(1), 0);
  assert.equal(q.current()?.id, 't4');
});

test('the decision is kept until the queue changes (no re-roll under the preload)', () => {
  const q = createQueue({ random: rng([0.1, 0.9, 0.5, 0.3]) });
  q.set(tracks(10), 0);
  q.setShuffle(true);
  const first = q.peekNext();
  for (let i = 0; i < 5; i++) assert.equal(q.peekNext(), first);
  assert.equal(q.advance(), first);
  q.add(tracks(1));
  const again = q.peekNext();
  assert.ok(again >= 0);
});

test('shuffle plays every track once before any repeats, then stops (or refills on repeat all)', () => {
  const q = createQueue({ random: rng([0.37, 0.81, 0.05, 0.66, 0.92, 0.18]) });
  q.set(tracks(6), 0);
  q.setShuffle(true);
  const seen = new Set([q.current()?.id]);
  for (let i = 0; i < 5; i++) {
    assert.ok(q.advance() >= 0);
    const id = /** @type {string} */ (q.current()?.id);
    assert.ok(!seen.has(id), `no repeat: ${id}`);
    seen.add(id);
  }
  assert.equal(q.advance(), -1, 'round over');
  q.setRepeat('all');
  assert.ok(q.advance() >= 0, 'repeat all starts a new round');
});

test('prev in shuffle walks back through what played', () => {
  const q = createQueue({ random: rng([0.5, 0.2, 0.8]) });
  q.set(tracks(8), 3);
  q.setShuffle(true);
  const a = q.current()?.id;
  q.advance();
  const b = q.current()?.id;
  q.advance();
  q.prev();
  assert.equal(q.current()?.id, b);
  q.prev();
  assert.equal(q.current()?.id, a);
});

test('album in order: next track, next disc; not across albums or out of order', () => {
  const [a, b, c] = tracks(3);
  assert.equal(albumInOrder(a, b), true);
  assert.equal(albumInOrder(a, c), false);
  assert.equal(albumInOrder({ ...a, discNo: 1, trackNo: 12 }, { ...b, discNo: 2, trackNo: 1 }), true);
  assert.equal(albumInOrder(a, { ...b, album: 'Y' }), false);
  assert.equal(albumInOrder(a, { ...b, trackNo: undefined }), false);
});

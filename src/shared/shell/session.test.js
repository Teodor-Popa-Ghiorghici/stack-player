import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeSession, sameSession, readSession, planOpen, slimTrack } from './session.js';

const tr = (/** @type {string} */ id, extra = {}) => ({
  id,
  path: `/m/${id}.wav`,
  title: id,
  artist: '',
  album: '',
  duration: 10,
  ...extra,
});

test('makeSession slims tracks, clamps and rounds', () => {
  const s = makeSession({
    tracks: [tr('a', { gain: { trackGain: -3 } }), tr('b')],
    index: 7,
    position: 3.14159,
    volume: 1.5,
    view: 'library',
  });
  assert.equal(s.index, 1);
  assert.equal(s.position, 3.1);
  assert.equal(s.volume, 1);
  assert.equal('gain' in s.queue[0], false);
  assert.deepEqual(slimTrack(tr('x')), tr('x'));
});

test('sameSession ignores sub-tenth movement only', () => {
  const base = { tracks: [tr('a')], index: 0, position: 1.01, volume: 1, view: '' };
  assert.ok(sameSession(makeSession(base), makeSession({ ...base, position: 1.04 })));
  assert.ok(!sameSession(makeSession(base), makeSession({ ...base, position: 1.2 })));
  assert.ok(!sameSession(makeSession(base), makeSession({ ...base, tracks: [tr('b')] })));
});

test('readSession validates stored data', () => {
  assert.equal(readSession(null), null);
  assert.equal(readSession({ queue: [] }), null);
  assert.equal(readSession({ queue: [{ id: 1 }] }), null);
  const s = readSession({
    queue: [{ id: 'a', path: '/a', duration: 'x' }],
    index: 'q',
    position: 2,
  });
  assert.deepEqual(s, {
    queue: [{ id: 'a', path: '/a', title: '', artist: '', album: '', duration: 0 }],
    index: 0,
    position: 2,
    volume: 1,
    view: '',
  });
});

test('planOpen', () => {
  assert.deepEqual(planOpen('play', 0, 3), { op: 'none' });
  assert.deepEqual(planOpen('play', 2, 3), { op: 'set', start: 0, play: true });
  assert.deepEqual(planOpen('enqueue', 2, 0), { op: 'set', start: 0, play: false });
  assert.deepEqual(planOpen('enqueue', 2, 3), { op: 'add' });
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { commandFor, metadataFor, positionState } from './media.js';

test('player.* wins over the shell stand-ins', () => {
  const ids = new Set(['shell.toggle', 'player.next', 'shell.next']);
  const has = (/** @type {string} */ id) => ids.has(id);
  assert.equal(commandFor('toggle', has), 'shell.toggle');
  assert.equal(commandFor('next', has), 'player.next');
  assert.equal(commandFor('prev', has), null);
  assert.equal(commandFor('rm -rf', has), null);
});

test('metadata falls back to the file name', () => {
  const t = {
    id: 'a',
    path: 'C:\\m\\Song One.flac',
    title: '',
    artist: '',
    album: '',
    duration: 1,
  };
  assert.deepEqual(metadataFor(t), { title: 'Song One', artist: '', album: '', artwork: [] });
  assert.equal(metadataFor({ ...t, title: 'T' }, 'blob:x').artwork[0].src, 'blob:x');
});

test('position state is clamped and skipped for unknown durations', () => {
  assert.equal(positionState(0, 1), null);
  assert.equal(positionState(Infinity, 1), null);
  assert.deepEqual(positionState(10, 12), { duration: 10, position: 10, playbackRate: 1 });
  assert.deepEqual(positionState(10, NaN), { duration: 10, position: 0, playbackRate: 1 });
});

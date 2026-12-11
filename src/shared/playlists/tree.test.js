import { test } from 'node:test';
import assert from 'node:assert/strict';
import { flatten, canMove, descendants } from './tree.js';
import { toListenBrainz, months } from './listens.js';

/** @type {import('./tree.js').PlaylistRow[]} */
const ROWS = [
  { id: '1', parent: null, kind: 'folder', name: 'Moods', pos: 0 },
  { id: '2', parent: '1', kind: 'list', name: 'Night', pos: 1 },
  { id: '3', parent: '1', kind: 'smart', name: 'Ąnew', pos: 0 },
  { id: '4', parent: null, kind: 'list', name: 'Car', pos: 1 },
  { id: '5', parent: '1', kind: 'folder', name: 'Deep', pos: 2 },
  { id: '6', parent: '5', kind: 'list', name: 'Rain', pos: 0 },
  { id: '7', parent: '99', kind: 'list', name: 'Orphan', pos: 5 },
];

test('flatten: depth first, by position, collapsed folders hide their children', () => {
  assert.deepEqual(flatten(ROWS).map((x) => `${x.depth}${x.row.name}`), ['0Moods', '1Ąnew', '1Night', '1Deep', '2Rain', '0Car', '0Orphan']);
  assert.deepEqual(flatten(ROWS, new Set(['5'])).map((x) => x.row.name), ['Moods', 'Ąnew', 'Night', 'Deep', 'Car', 'Orphan']);
});

test('moves: never into itself, a descendant or a playlist', () => {
  assert.equal(canMove(ROWS, '1', '5'), false);
  assert.equal(canMove(ROWS, '1', '1'), false);
  assert.equal(canMove(ROWS, '4', '2'), false);
  assert.equal(canMove(ROWS, '4', '5'), true);
  assert.equal(canMove(ROWS, '5', null), true);
  assert.deepEqual(descendants(ROWS, '1').sort(), ['2', '3', '5', '6']);
});

test('ListenBrainz import payload', () => {
  const p = toListenBrainz([{ at: 1765400000123, ms: 90000, title: 'Straße', artist: 'Żółw', album: '夜明け', duration: 181.2, trackNo: 3, discNo: null }]);
  assert.deepEqual(p, {
    listen_type: 'import',
    payload: [{ listened_at: 1765400000, track_metadata: { artist_name: 'Żółw', track_name: 'Straße', release_name: '夜明け', additional_info: { duration_ms: 181200, tracknumber: 3, media_player: 'The Stack', submission_client: 'The Stack' } } }],
  });
  assert.deepEqual(months([{ month: 3, ms: 5, plays: 1 }]).map((m) => m.plays), [0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
});

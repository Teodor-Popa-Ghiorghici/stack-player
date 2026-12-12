import { test } from 'node:test';
import assert from 'node:assert/strict';
import { groupAlbums, albumRows } from './plan.js';

const c = (/** @type {number} */ id, album = 'A') => ({ id, path: `/m/${id}.flac`, album, album_key: album.toLowerCase(), fingerprint: `f${id}`, sample_rate: 44100 });

test('groups by album; tracks without an album stand alone', () => {
  const g = groupAlbums([c(1), c(2, ''), c(3), c(4, 'B'), c(5, '')]);
  assert.deepEqual(g.map((a) => a.map((x) => x.id)), [[1, 3], [2], [4], [5]]);
});

test('album gain is gated over the whole album, failures keep an empty row', () => {
  /* two tracks: one block each, energies for -20 and -10 LUFS (energy = 10^((L + 0.691) / 10)) */
  const e = (/** @type {number} */ l) => Math.pow(10, (l + 0.691) / 10);
  const m = new Map([
    [1, { lufs: -20, peak: 0.25, blocks: [e(-20)] }],
    [2, { lufs: -10, peak: 0.9, blocks: [e(-10)] }],
    [3, new Error('bad file')],
  ]);
  const rows = albumRows([c(1), c(2), c(3)], /** @type {any} */ (m));
  assert.equal(rows[0].trackGain, 2);
  assert.equal(rows[1].trackGain, -8);
  /* energy mean of the blocks (-12.6 LUFS), not the mean of the dB values (-15) */
  assert.equal(rows[0].albumGain, -5.4);
  assert.equal(rows[0].albumPeak, 0.9);
  assert.deepEqual(rows[2], { id: 3, fingerprint: 'f3', lufs: null, trackGain: null, trackPeak: null, albumGain: null, albumPeak: null });
});

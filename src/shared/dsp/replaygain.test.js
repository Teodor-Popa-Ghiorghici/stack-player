import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rgGainFromLufs, rgDecide, resolveMode, isAlbumRun, dbToGain } from './replaygain.js';
import { createLoudnessMeter } from './r128.js';
import { tones } from './testdata/signals.js';

/** @param {Partial<import('../../contracts/library.js').Track>} p */
const tr = (p) =>
  /** @type {import('../../contracts/library.js').Track} */ ({
    id: 'x',
    path: '',
    title: '',
    artist: 'A',
    album: 'One',
    duration: 1,
    ...p,
  });

test('RG2 gain is -18 LUFS minus integrated loudness', () => {
  assert.equal(rgGainFromLufs(-23), 5);
  assert.equal(rgGainFromLufs(-9.37), -8.63);
  assert.equal(rgGainFromLufs(-Infinity), 0);
});

test('a -23 LUFS tone measures to +5 dB of ReplayGain 2', () => {
  const sr = 48000;
  const x = tones(sr, [[10, -23]]);
  const m = createLoudnessMeter({ sampleRate: sr, channels: 2 });
  m.push([x, x]);
  assert.ok(Math.abs(rgGainFromLufs(m.integrated()) - 5) <= 0.1);
});

test('track, album, off and fallbacks', () => {
  const tags = { trackGain: -6, trackPeak: 0.5, albumGain: -4, albumPeak: 0.5 };
  assert.deepEqual(rgDecide(tags, 'track'), { gainDb: -6, source: 'track', clipLimited: false });
  assert.deepEqual(rgDecide(tags, 'album'), { gainDb: -4, source: 'album', clipLimited: false });
  assert.deepEqual(rgDecide(tags, 'off'), { gainDb: 0, source: 'off', clipLimited: false });
  assert.equal(rgDecide({ trackGain: -6 }, 'album').source, 'track');
  assert.equal(rgDecide({ albumGain: -3 }, 'track').source, 'album');
});

test('preamp for tagged files, a separate one for untagged', () => {
  const o = { preampDb: 3, untaggedDb: -7, preventClipping: false };
  assert.equal(rgDecide({ trackGain: -6 }, 'track', o).gainDb, -3);
  assert.deepEqual(rgDecide(undefined, 'track', o), {
    gainDb: -7,
    source: 'untagged',
    clipLimited: false,
  });
  assert.equal(rgDecide({}, 'album', o).gainDb, -7);
});

test('clipping prevention caps gain at the peak', () => {
  const r = rgDecide({ trackGain: 8, trackPeak: 0.8 }, 'track');
  assert.ok(r.clipLimited);
  assert.ok(Math.abs(dbToGain(r.gainDb) * 0.8 - 1) < 1e-12);
  const off = rgDecide({ trackGain: 8, trackPeak: 0.8 }, 'track', { preventClipping: false });
  assert.equal(off.gainDb, 8);
  /* album mode uses the album peak */
  const a = rgDecide({ trackGain: 1, trackPeak: 0.5, albumGain: 2, albumPeak: 0.99 }, 'album');
  assert.ok(a.clipLimited && a.gainDb < 0.1);
});

test('auto mode: album for a run of the same album in track order', () => {
  const album = [1, 2, 3].map((n) => tr({ trackNo: n }));
  assert.equal(resolveMode('auto', album, 0), 'album');
  assert.equal(resolveMode('auto', album, 2), 'album');
  const shuffled = [tr({ trackNo: 3 }), tr({ trackNo: 1 }), tr({ album: 'Two', trackNo: 2 })];
  assert.equal(resolveMode('auto', shuffled, 0), 'track');
  assert.equal(resolveMode('auto', shuffled, 1), 'track');
  assert.equal(resolveMode('auto', shuffled, 2), 'track');
  assert.equal(resolveMode('track', album, 1), 'track');
});

test('auto mode: two albums back to back each count; same name, other artist does not', () => {
  const q = [
    tr({ trackNo: 1 }),
    tr({ trackNo: 2 }),
    tr({ album: 'Hits', artist: 'B', trackNo: 1 }),
    tr({ album: 'Hits', artist: 'C', trackNo: 2 }),
  ];
  assert.ok(isAlbumRun(q, 1));
  assert.ok(!isAlbumRun(q, 2));
  assert.ok(!isAlbumRun(q, 3));
  const discs = [tr({ discNo: 1, trackNo: 12 }), tr({ discNo: 2, trackNo: 1 })];
  assert.ok(isAlbumRun(discs, 0));
  assert.ok(!isAlbumRun([tr({ trackNo: 1 })], 0), 'a single track is not an album run');
  assert.ok(!isAlbumRun([tr({}), tr({})], 0), 'no track numbers, no order to trust');
});

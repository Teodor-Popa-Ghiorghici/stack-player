import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toRecord, albumKey } from './record.js';
import { planScan, matchMoves } from './moves.js';
import { folderOf, nameOf, extOf, isUnder, folderChain, toSlash } from './paths.js';
import { emptyTags } from '../tags/model.js';

const tech = { container: 'flac', codec: 'flac', lossless: true, duration: 200 };

test('paths work the same for Windows and POSIX', () => {
  assert.equal(toSlash('C:\\Music\\A\\b.flac'), 'C:/Music/A/b.flac');
  assert.equal(folderOf('C:\\Music\\A\\b.flac'), 'C:/Music/A');
  assert.equal(nameOf('/m/a/b.FLAC'), 'b.FLAC');
  assert.equal(extOf('/m/a/b.FLAC'), 'flac');
  assert.ok(isUnder('c:/music/a/b.flac', 'C:/Music'));
  assert.ok(!isUnder('/music2/x', '/music'));
  assert.deepEqual(folderChain('/m/a/b', '/m'), ['/m', '/m/a', '/m/a/b']);
});

test('records fall back to file and folder names; compilations group under Various', () => {
  const r = toRecord({ path: 'C:\\M\\Disc\\01 Song.flac', size: 10, mtime: 5 }, emptyTags(), tech);
  assert.equal(r.title, '01 Song');
  assert.equal(r.folder, 'C:/M/Disc');
  assert.equal(r.albumKey, albumKey('', '', 'C:/M/Disc'));
  const t = { ...emptyTags(), title: 'X', artist: 'Björk', album: 'Début', compilation: true };
  const c = toRecord({ path: '/m/x.flac', size: 1, mtime: 1 }, t, tech);
  assert.equal(c.albumArtist, 'Various Artists');
  assert.match(c.search, /bjork/);
  assert.match(c.search, /debut/);
});

test('plan and moves: unchanged skipped, moved files keep their id', () => {
  const known = [
    { id: 1, path: '/m/a/1.flac', size: 10, mtime: 100, fingerprint: 'f1' },
    { id: 2, path: '/m/a/2.flac', size: 20, mtime: 100, fingerprint: 'f2' },
    { id: 3, path: '/m/a/3.flac', size: 30, mtime: 100, fingerprint: 'f3' },
  ];
  const seen = [
    { path: '/m/a/1.flac', size: 10, mtime: 100.4 },
    { path: '/m/b/2.flac', size: 20, mtime: 300 },
    { path: '/m/a/4.flac', size: 40, mtime: 300 },
  ];
  const plan = planScan(known, seen);
  assert.deepEqual(plan.unchanged.map((k) => k.id), [1]);
  assert.deepEqual(plan.toRead.map((f) => f.path), ['/m/b/2.flac', '/m/a/4.flac']);
  assert.deepEqual(plan.missing.map((k) => k.id), [2, 3]);
  const m = matchMoves(plan.missing, [
    { path: '/m/b/2.flac', fingerprint: 'f2' },
    { path: '/m/a/4.flac', fingerprint: 'f4' },
  ]);
  assert.deepEqual(m.moves.map((x) => [x.id, x.to.path]), [[2, '/m/b/2.flac']]);
  assert.deepEqual(m.added.map((x) => x.path), ['/m/a/4.flac']);
  assert.deepEqual(m.removed.map((x) => x.id), [3]);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toRecord, albumKey } from './record.js';
import { emptyTags } from '../tags/model.js';

const tech = { container: 'flac', codec: 'flac', lossless: true, duration: 200 };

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

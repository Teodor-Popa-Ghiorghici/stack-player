import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createFakeLibrary, albumId } from './library.js';
import { makeFakeLibraryData } from '../../tools/fixtures/library-fake.mjs';

const data = makeFakeLibraryData(300, 7);
const lib = createFakeLibrary(data);

test('fixture is deterministic', () => {
  assert.deepEqual(makeFakeLibraryData(50, 7), makeFakeLibraryData(50, 7));
  assert.equal(data.tracks.length, 300);
});

test('paged tracks', async () => {
  const p = await lib.tracks({ offset: 290, limit: 50 });
  assert.equal(p.total, 300);
  assert.equal(p.items.length, 10);
  const all = await lib.tracks({ limit: 5000, sort: 'year' });
  for (let i = 1; i < all.items.length; i++)
    assert.ok((all.items[i - 1].year || 0) <= (all.items[i].year || 0));
});

test('albums, artists and filters agree', async () => {
  const albums = await lib.albums({ limit: 5000 });
  const sum = albums.items.reduce((n, a) => n + a.trackCount, 0);
  assert.equal(sum, 300);
  const a = albums.items[0];
  const inAlbum = await lib.tracks({ albumId: a.id, limit: 5000 });
  assert.equal(inAlbum.total, a.trackCount);
  assert.ok(inAlbum.items.every((t) => albumId(t) === a.id));
  const artists = await lib.artists();
  assert.ok(artists.total > 0);
});

test('search ignores case and accents', async () => {
  const t = data.tracks[0];
  const r = await lib.search(t.title.toUpperCase());
  assert.ok(r.tracks.some((x) => x.id === t.id));
  const accent = data.tracks.find((x) => /Ă/.test(x.artist));
  if (accent) assert.ok((await lib.search('astra')).artists.length > 0);
});

test('folders and track lookup', async () => {
  const roots = await lib.folders();
  assert.deepEqual(
    roots.map((f) => f.path),
    ['/music'],
  );
  const kids = await lib.folders('/music');
  assert.ok(kids.length > 1 && kids.every((k) => k.path.startsWith('/music/') && k.children === 1));
  const albumsDirs = await lib.folders(kids[0].path);
  assert.ok(albumsDirs.length > 0 && albumsDirs.every((k) => k.children === 0));
  assert.equal((await lib.track(data.tracks[3].id))?.id, data.tracks[3].id);
  assert.equal(await lib.track('nope'), null);
});

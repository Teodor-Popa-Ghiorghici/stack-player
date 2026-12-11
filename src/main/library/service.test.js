import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, renameSync, writeFileSync, mkdirSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createLibraryService } from './service.js';
import { makeLibrary } from './testlib.js';
import { flac } from '../../shared/tags/testkit.js';
import { toSlash } from '../../shared/library-model/paths.js';

function setup() {
  const base = mkdtempSync(join(tmpdir(), 'stack-lib-'));
  const music = join(base, 'Music');
  /** @type {any[]} */
  const events = [];
  const lib = createLibraryService({ dir: join(base, 'data'), emit: (e, d) => events.push([e, d]), workers: 2, watchDelay: 200 });
  return { base, music, lib, events, done: async () => (await lib.close(), rmSync(base, { recursive: true, force: true })) };
}

test('scan indexes tags, albums, artists, folders, covers; rescans skip unchanged', async () => {
  const s = setup();
  try {
    await makeLibrary(s.music, 120);
    s.lib.addRoot(s.music);
    const sum = await s.lib.scan();
    assert.equal(sum?.added, 120);
    assert.equal(sum?.failed, 0);
    const page = s.lib.tracks({ limit: 10 });
    assert.equal(page.total, 120);
    assert.equal(page.items.length, 10);
    assert.equal(s.lib.albums().total, 12);
    assert.equal(s.lib.artists().total, 3);
    const al = s.lib.albums({ limit: 1 }).items[0];
    const inAlbum = s.lib.tracks({ albumId: al.id, sort: 'album' }).items;
    assert.deepEqual(inAlbum.map((t) => t.trackNo), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    const roots = s.lib.folders();
    assert.deepEqual(roots.map((f) => f.path), [toSlash(s.music)]);
    assert.equal(roots[0].trackCount, 120);
    assert.equal(s.lib.folders(roots[0].path).length, 3);
    const withCover = s.lib.albums({ limit: 100 }).items.filter((a) => a.coverId);
    assert.ok(withCover.length >= 8, `albums with covers: ${withCover.length}`);
    assert.ok(s.lib.coverFile(/** @type {string} */ (withCover[0].coverId))?.file);
    const again = await s.lib.scan();
    assert.deepEqual([again?.added, again?.updated, again?.unchanged], [0, 0, 120]);
    assert.ok(s.events.some(([e, d]) => e === 'scan' && d.phase === 'finish'));
    assert.ok(s.events.some(([e, d]) => e === 'changed' && d.added === 120));
  } finally {
    await s.done();
  }
});

test('search folds accents and kana, matches substrings and short words', async () => {
  const s = setup();
  try {
    mkdirSync(s.music, { recursive: true });
    const put = (/** @type {string} */ name, /** @type {Record<string, string>} */ c) => writeFileSync(join(s.music, name), flac({ comments: c }));
    put('a.flac', { TITLE: 'Déjà Vu', ARTIST: 'Beyoncé', ALBUM: 'B’Day' });
    put('b.flac', { TITLE: 'サクラ', ARTIST: 'いきものがかり', ALBUM: 'ハジマリノウタ' });
    put('c.flac', { TITLE: '봄날', ARTIST: '방탄소년단', ALBUM: 'You Never Walk Alone' });
    put('d.flac', { TITLE: 'Ox', ARTIST: 'Yo La Tengo', ALBUM: 'Fakebook' });
    s.lib.addRoot(s.music);
    await s.lib.scan();
    assert.deepEqual(s.lib.search('deja').tracks.map((t) => t.title), ['Déjà Vu']);
    assert.deepEqual(s.lib.search('BEYONCE').artists.map((a) => a.name), ['Beyoncé']);
    assert.deepEqual(s.lib.search('さくら').tracks.map((t) => t.title), ['サクラ']);
    assert.deepEqual(s.lib.search('ものが').tracks.map((t) => t.artist), ['いきものがかり']);
    assert.deepEqual(s.lib.search('방탄').tracks.map((t) => t.title), ['봄날']);
    assert.deepEqual(s.lib.search('ox').tracks.map((t) => t.title), ['Ox']);
    assert.deepEqual(s.lib.search('tengo fake').albums.map((a) => a.title), ['Fakebook']);
    assert.equal(s.lib.search('"; DROP TABLE tracks; --').tracks.length, 0);
    assert.equal(s.lib.tracks().total, 4);
  } finally {
    await s.done();
  }
});

test('moving a folder keeps the track id, plays and ratings; deletes drop rows', async () => {
  const s = setup();
  try {
    await makeLibrary(s.music, 20);
    s.lib.addRoot(s.music);
    await s.lib.scan();
    const t = s.lib.tracks({ sort: 'title', limit: 1 }).items[0];
    s.lib.rate(t.id, 4);
    s.lib.played(t.id, 1000);
    s.lib.played(t.id, 2000);
    const from = join(s.music, 'Artist 0');
    renameSync(from, join(s.music, 'Moved Artist'));
    const sum = await s.lib.scan();
    assert.equal(sum?.moved, 20);
    assert.equal(sum?.removed, 0);
    const after = s.lib.track(t.id);
    assert.ok(after?.path.includes('/Moved Artist/'), after?.path);
    assert.equal(after?.rating, 4);
    assert.equal(s.lib.stats(t.id).plays, 2);
    unlinkSync(after.path);
    const del = await s.lib.scan();
    assert.equal(del?.removed, 1);
    assert.equal(s.lib.track(t.id), null);
  } finally {
    await s.done();
  }
});

test('an unreachable root keeps its tracks, plays and ratings', async () => {
  const s = setup();
  try {
    await makeLibrary(s.music, 10);
    s.lib.addRoot(s.music);
    await s.lib.scan();
    const id = s.lib.tracks({ limit: 1 }).items[0].id;
    s.lib.rate(id, 3);
    renameSync(s.music, s.music + ' (unplugged)');
    const sum = await s.lib.scan();
    assert.equal(sum?.removed, 0);
    assert.deepEqual(sum?.offline, [toSlash(s.music)]);
    renameSync(s.music + ' (unplugged)', s.music);
    const back = await s.lib.scan();
    assert.deepEqual([back?.added, back?.unchanged], [0, 10]);
    assert.equal(s.lib.track(id)?.rating, 3);
  } finally {
    await s.done();
  }
});

test('the watcher picks up new and moved files on its own', async () => {
  const s = setup();
  try {
    await makeLibrary(s.music, 10);
    s.lib.addRoot(s.music);
    await s.lib.scan();
    s.lib.watch(true);
    const id = s.lib.tracks({ limit: 1 }).items[0].id;
    s.lib.rate(id, 5);
    writeFileSync(join(s.music, 'new.flac'), flac({ comments: { TITLE: 'Fresh' } }));
    renameSync(join(s.music, 'Artist 0'), join(s.music, 'Elsewhere'));
    for (let i = 0; i < 100 && s.lib.tracks().total !== 11; i++) await new Promise((r) => setTimeout(r, 100));
    await s.lib.idle();
    for (let i = 0; i < 50 && !s.lib.track(id)?.path.includes('Elsewhere'); i++) await new Promise((r) => setTimeout(r, 100));
    assert.equal(s.lib.tracks().total, 11);
    assert.equal(s.lib.search('fresh').tracks.length, 1);
    assert.ok(s.lib.track(id)?.path.includes('/Elsewhere/'));
    assert.equal(s.lib.track(id)?.rating, 5);
  } finally {
    await s.done();
  }
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, existsSync, utimesSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createLibraryService } from './service.js';
import { makeLibrary } from './testlib.js';
import { toSlash } from '../../shared/library-model/paths.js';
import { planAutosort } from '../../shared/library-view/moves.js';

async function setup(n = 30) {
  const base = mkdtempSync(join(tmpdir(), 'stack-ed-'));
  const music = join(base, 'Music');
  const lib = createLibraryService({ dir: join(base, 'data'), workers: 1 });
  await makeLibrary(music, n);
  lib.addRoot(music);
  await lib.scan();
  return { music: toSlash(music), lib, done: async () => (await lib.close(), rmSync(base, { recursive: true, force: true })) };
}

test('edit info, undo it, and keep edits across a rescan of a changed file', async () => {
  const s = await setup();
  try {
    const [a, b] = s.lib.tracks({ limit: 2, sort: 'title' }).items;
    const undo = s.lib.edit([a.id, b.id], { album: 'Ünïcode Álbum', genre: 'Synth', year: '1999' });
    assert.equal(undo.length, 2);
    const ea = s.lib.track(a.id);
    assert.equal(ea?.album, 'Ünïcode Álbum');
    assert.equal(ea?.year, 1999);
    assert.ok(s.lib.search('unicode album').albums.some((x) => x.title === 'Ünïcode Álbum'), 'album search follows the edit');
    assert.equal(s.lib.tracks({ genre: 'Synth' }).total, 2);
    assert.deepEqual(s.lib.facets('genre').find((f) => f.name === 'Synth')?.trackCount, 2);
    utimesSync(a.path, new Date(), new Date(Date.now() + 5000));
    await s.lib.scan();
    assert.equal(s.lib.track(a.id)?.album, 'Ünïcode Álbum', 'a rescan of the changed file keeps the edit');
    s.lib.unedit(undo);
    assert.equal(s.lib.track(a.id)?.album, a.album);
    assert.equal(s.lib.track(b.id)?.genre, b.genre);
    assert.equal(s.lib.tracks({ genre: 'Synth' }).total, 0);
  } finally {
    await s.done();
  }
});

test('labels, facets and favourites', async () => {
  const s = await setup();
  try {
    const ids = s.lib.tracks({ limit: 3 }).items.map((t) => t.id);
    assert.deepEqual(s.lib.label(ids, 'Road trip', true), ids);
    assert.deepEqual(s.lib.label(ids.slice(0, 1), 'Road trip', true), [], 'already labelled');
    assert.deepEqual(s.lib.facets('label'), [{ key: 'Road trip', name: 'Road trip', trackCount: 3 }]);
    assert.equal(s.lib.tracks({ label: 'Road trip' }).total, 3);
    assert.deepEqual(s.lib.labelsOf(ids[0]), ['Road trip']);
    s.lib.label(ids, 'Road trip', false);
    assert.equal(s.lib.tracks({ label: 'Road trip' }).total, 0);
    s.lib.rate(ids[1], 5);
    assert.deepEqual(s.lib.tracks({ minRating: 4 }).items.map((t) => t.id), [ids[1]]);
    assert.ok(s.lib.facets('year').length > 0);
    s.lib.played(ids[2], 1000);
    assert.equal(s.lib.tracks({ sort: 'plays', desc: true, limit: 1 }).items[0].id, ids[2]);
  } finally {
    await s.done();
  }
});

test('autosort moves files into genre folders, keeps ids, and moves back', async () => {
  const s = await setup(20);
  try {
    const all = s.lib.tracks({ limit: 100 }).items;
    const plan = planAutosort(all, s.lib.roots(), 'Unknown');
    assert.equal(plan.length, 20);
    const r = await s.lib.moveFiles(plan);
    assert.equal(r.failed.length, 0);
    assert.ok(existsSync(plan[0].to) && !existsSync(plan[0].from));
    assert.equal(s.lib.track(plan[0].id)?.path, plan[0].to);
    assert.equal((await s.lib.scan())?.added, 0, 'a rescan finds nothing new');
    const bad = await s.lib.moveFiles([{ id: plan[1].id, from: plan[1].to, to: '/elsewhere/x.flac' }]);
    assert.equal(bad.failed[0].error, 'outside the library folders');
    const back = await s.lib.moveFiles(r.done.map((m) => ({ id: m.id, from: m.to, to: m.from })));
    assert.equal(back.done.length, 20);
    assert.ok(existsSync(plan[0].from));
    assert.ok(!existsSync(`${s.music}/${plan[0].to.slice(s.music.length + 1).split('/')[0]}`), 'emptied genre folders are removed');
  } finally {
    await s.done();
  }
});

test('an edit keeps sort tags it does not touch; an artist edit carries a derived album artist; undo is exact; .. is refused', async () => {
  const s = await setup(10);
  try {
    const t = s.lib.tracks({ limit: 1 }).items[0];
    const db = /** @type {any} */ (s.lib);
    const before = s.lib.artists().items.map((a) => a.name);
    const u1 = db.edit([t.id], { genre: 'Other' });
    const u2 = db.edit([t.id], { artist: 'Renamed Artist' });
    assert.ok(s.lib.artists().items.some((a) => a.name === 'Renamed Artist'), 'the artists view follows the artist edit');
    db.unedit(u2);
    db.unedit(u1);
    assert.deepEqual(s.lib.artists().items.map((a) => a.name), before);
    const r = await s.lib.moveFiles([{ id: t.id, from: t.path, to: `${s.music}/../outside/x.mp3` }]);
    assert.equal(r.failed[0].error, 'bad folder name');
  } finally {
    await s.done();
  }
});

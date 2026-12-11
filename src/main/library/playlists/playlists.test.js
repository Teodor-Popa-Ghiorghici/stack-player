import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createLibraryService } from '../service.js';
import { openDb } from '../db.js';
import { makeLibrary } from '../testlib.js';
import { playlistMethods } from './index.js';
import { toSlash } from '../../../shared/library-model/paths.js';

const DAY = 86400000;
const NOW = Date.UTC(2026, 11, 11, 12);

/** A scanned library of n tracks; returns its folder and data dir. @param {number} n */
async function scanned(n) {
  const base = mkdtempSync(join(tmpdir(), 'stack-pl-'));
  const music = join(base, 'Música Ölmez');
  await makeLibrary(music, n);
  const lib = createLibraryService({ dir: join(base, 'data'), workers: 2 });
  lib.addRoot(music);
  await lib.scan();
  return { base, music, lib, done: async () => (await lib.close().catch(() => {}), rmSync(base, { recursive: true, force: true })) };
}

test('smart playlist "rated 4+, not played in 90 days" follows plays and ratings', async () => {
  const s = await scanned(30);
  await s.lib.close();
  const db = openDb(join(s.base, 'data', 'library.db'));
  let now = NOW;
  /** @type {any[]} */
  const events = [];
  const pm = playlistMethods(db, { now: () => now, emit: (e, d) => events.push([e, d]) });
  try {
    const ids = /** @type {any[]} */ (db.prepare('SELECT id FROM tracks ORDER BY id').all()).map((r) => String(r.id));
    pm.setRating(ids.slice(0, 6), 4.5);
    pm.setRating(ids.slice(6, 8), 3.5);
    assert.deepEqual(pm.setRating([ids[0]], 4.26), [[ids[0], 4.5]], 'undo info: the rating before');
    assert.equal(/** @type {any} */ (db.prepare('SELECT stars FROM ratings WHERE track_id = ?').get(Number(ids[0]))).stars, 4.5, 'rounded to a half');
    const id = pm.plCreate({ kind: 'smart', name: 'Forgotten gems', rules: { match: 'all', rules: [{ field: 'rating', op: 'gte', value: 4 }, { field: 'lastPlayed', op: 'notInLast', value: 90 }], sort: 'title' } });
    const titles = () => pm.plTracks(id).items.map((t) => t.id);
    assert.equal(pm.plTracks(id).total, 6);
    /* played 100 days ago: still forgotten; played now: gone at once */
    db.prepare('INSERT INTO plays (track_id, at, ms) VALUES (?, ?, 1000)').run(Number(ids[1]), NOW - 100 * DAY);
    assert.equal(pm.plTracks(id).total, 6);
    const play = pm.logPlay(ids[2], 60000);
    assert.ok(play > 0);
    assert.ok(!titles().includes(ids[2]));
    assert.equal(pm.plTracks(id).total, 5);
    assert.ok(events.some(([e, d]) => e === 'changed' && d.updated === 1), 'a play tells open lists to redraw');
    /* time passes: 91 days later it is forgotten again */
    now += 91 * DAY;
    assert.equal(pm.plTracks(id).total, 6);
    pm.setRating([ids[3]], 0);
    assert.equal(pm.plTracks(id).total, 5, 'unrated drops out');
    assert.equal(pm.plPreview({ match: 'any', rules: [{ field: 'rating', op: 'eq', value: 3.5 }, { field: 'plays', op: 'gte', value: 1 }] }), 4);
    /* limit and paging stay inside the limit */
    pm.plSetRules(id, { match: 'all', rules: [], limit: 7, sort: 'random' });
    const p1 = pm.plTracks(id, { offset: 0, limit: 5 });
    const p2 = pm.plTracks(id, { offset: 5, limit: 5 });
    assert.equal(p1.total, 7);
    assert.equal(p2.items.length, 2);
    assert.equal(new Set([...p1.items, ...p2.items].map((t) => t.id)).size, 7, 'a random order pages without repeats');
    assert.deepEqual(pm.plTracks(id).items.map((t) => t.id), [...p1.items, ...p2.items].map((t) => t.id), 'and is the same order each time');
    /* history and the year in review */
    assert.equal(pm.history().total, 2);
    assert.equal(pm.history().items[0].id, ids[2]);
    pm.logPlayMs(play, 180000);
    const rv = pm.review(new Date(NOW).getFullYear());
    assert.equal(rv.plays, 2, 'both plays are this year');
    assert.equal(rv.ms, 181000);
    assert.equal(rv.firsts, 2);
    assert.equal(rv.months.reduce((a, m) => a + m.plays, 0), 2);
    assert.equal(rv.tracks[0].id, ids[2]);
    /* resume points */
    pm.resumeSet(ids[4], 612.5);
    assert.equal(pm.resumeGet(ids[4]), 612.5);
    pm.resumeSet(ids[4], null);
    assert.equal(pm.resumeGet(ids[4]), null);
    pm.resumeSet('999999', 5);
    assert.equal(pm.resumeGet('999999'), null, 'no resume point for a track that is not there');
  } finally {
    db.close();
    await s.done();
  }
});

test('playlists, folders, items: create, move, reorder, delete and undo', async () => {
  const s = await scanned(20);
  try {
    const ids = s.lib.tracks({ limit: 20, sort: 'title' }).items.map((t) => t.id);
    const folder = s.lib.plCreate({ kind: 'folder', name: 'Moods' });
    const inner = s.lib.plCreate({ kind: 'folder', name: 'Deep', parent: folder });
    const list = s.lib.plCreate({ kind: 'list', name: '  Night\ndrive ', parent: inner, tracks: [ids[0], ids[1], 'nope', '424242'] });
    assert.deepEqual(s.lib.plItems(list), [ids[0], ids[1]], 'unknown ids are dropped');
    assert.equal(s.lib.plList().find((r) => r.id === list)?.name, 'Night drive');
    s.lib.plAdd(list, [ids[2], ids[3]], 1);
    assert.deepEqual(s.lib.plItems(list), [ids[0], ids[2], ids[3], ids[1]]);
    const before = s.lib.plReorder(list, [0, 3], 2);
    assert.deepEqual(s.lib.plItems(list), [ids[2], ids[0], ids[1], ids[3]]);
    s.lib.plSetItems(list, before);
    assert.deepEqual(s.lib.plItems(list), [ids[0], ids[2], ids[3], ids[1]], 'undo of a reorder');
    s.lib.plRemoveAt(list, [1, 2]);
    assert.deepEqual(s.lib.plItems(list), [ids[0], ids[1]]);
    s.lib.plAdd(list, [ids[0]]);
    assert.equal(s.lib.plTracks(list).total, 3, 'a track may be in a playlist twice');
    assert.throws(() => s.lib.plMove(folder, inner), /cannot move/);
    assert.throws(() => s.lib.plCreate({ kind: 'list', name: 'x', parent: list }), /not a folder/);
    const was = s.lib.plMove(list, null);
    assert.equal(s.lib.plList().find((r) => r.id === list)?.parent, null);
    s.lib.plPlace(list, was);
    assert.equal(s.lib.plList().find((r) => r.id === list)?.parent, inner);
    const snap = s.lib.plDelete(folder);
    assert.equal(s.lib.plList().length, 0, 'a folder takes what it holds');
    s.lib.plRestore(snap);
    assert.deepEqual(s.lib.plList().map((r) => r.id).sort(), [folder, inner, list].sort());
    assert.equal(s.lib.plTracks(list).total, 3, 'items come back too');
    assert.equal(s.lib.plRename(list, 'Day drive'), 'Night drive');
  } finally {
    await s.done();
  }
});

test('.m3u8 round trip: relative paths, non-ASCII names, back to the same tracks', async () => {
  const s = await scanned(40);
  try {
    const tracks = s.lib.tracks({ limit: 40, sort: 'title' }).items;
    const order = [tracks[7], tracks[0], tracks[33], tracks[12]];
    const id = s.lib.plCreate({ kind: 'list', name: 'Żółw ♫ 夜明け', tracks: order.map((t) => t.id) });
    const dir = join(s.music, 'Listy Ölmez');
    const r = await s.lib.plExport(id, join(dir, 'Café mix'));
    assert.equal(toSlash(r.file), toSlash(join(dir, 'Café mix.m3u8')));
    const text = readFileSync(r.file, 'utf8');
    const lines = text.split(/\r?\n/).filter((l) => l && !l.startsWith('#'));
    assert.equal(lines.length, 4);
    for (const l of lines) assert.match(l, /^\.\.[\\/]Artist \d[\\/]Album \d+[\\/]\d\d /, `relative: ${l}`);
    assert.ok(text.includes('#PLAYLIST:Żółw ♫ 夜明け'));
    assert.ok(lines.some((l) => /[^\x00-\x7f]/.test(l)), 'non-ASCII file names written as they are');
    if (process.platform === 'win32') assert.ok(text.includes('\r\n') && lines[0].includes('\\'));
    const back = await s.lib.plImport(r.file, null);
    assert.equal(back.matched, 4);
    assert.equal(back.missing, 0);
    assert.equal(back.name, 'Żółw ♫ 夜明け');
    assert.deepEqual(s.lib.plItems(back.id), order.map((t) => t.id));
    /* another player's file: a missing entry is reported, a Latin-1 .m3u is read */
    mkdirSync(join(s.music, 'old'), { recursive: true });
    const rel = toSlash(order[0].path).slice(toSlash(s.music).length + 1);
    writeFileSync(join(s.music, 'old', 'old.m3u'), Buffer.from(`#EXTM3U\n..\\${rel.replace(/\//g, '\\')}\nnot here Ü.mp3\n`, 'latin1'));
    const old = await s.lib.plImport(join(s.music, 'old', 'old.m3u'));
    assert.equal(old.name, 'old');
    assert.equal(old.matched, /[^\x00-\xff]/.test(rel) ? 0 : 1);
    assert.equal(old.missing, old.matched ? 1 : 2);
    assert.match(old.missingPaths[old.missingPaths.length - 1], /not here Ü\.mp3$/);
    await assert.rejects(() => s.lib.plImport(join(s.music, 'x.txt')), /not a playlist file/);
    const ex = await s.lib.exportListens(join(s.base, 'listens'));
    assert.deepEqual(JSON.parse(readFileSync(ex.file, 'utf8')), { listen_type: 'import', payload: [] });
  } finally {
    await s.done();
  }
});

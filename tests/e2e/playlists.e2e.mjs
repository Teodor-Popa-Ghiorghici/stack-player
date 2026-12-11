/* B16 acceptance: a smart playlist "rated 4+, not played in 90 days" updates on screen as
   a track from it is played; a playlist goes out as .m3u8 with relative, non-ASCII paths
   and comes back as the same tracks in the same order. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { launch, newProfile, closeApp } from './helpers.mjs';
import { makeLibrary } from '../../src/main/library/testlib.js';

/** @param {import('playwright').Page} page @param {string} id @param {unknown} [args] */
const run = (page, id, args) => page.evaluate(([i, a]) => /** @type {any} */ (window).__stack.run(i, a), /** @type {[string, unknown]} */ ([id, args]));
/** @param {import('playwright').Page} page @param {string} m @param {unknown[]} args */
const call = (page, m, ...args) => page.evaluate(([mm, a]) => /** @type {any} */ (window).stack.library.call(mm, ...a), /** @type {[string, unknown[]]} */ ([m, args]));
/** @param {import('playwright').Page} page */
const headCount = (page) => page.evaluate(() => document.querySelector('.lb-head .count')?.textContent || '');

test('smart playlist "rated 4+, not played in 90 days" updates while playing; .m3u8 round trip', { timeout: 180000 }, async () => {
  const profile = newProfile();
  const music = join(profile, 'Música Ölmez');
  mkdirSync(music);
  await makeLibrary(music, 40);
  const { app, page, consoleErrors } = await launch({ profile });
  try {
    await run(page, 'face.show-library');
    await run(page, 'library.add-folder', music);
    for (let i = 0; i < 240 && (await call(page, 'tracks', { limit: 1 })).total < 40; i++) await page.waitForTimeout(250);
    await page.waitForFunction(() => !document.querySelector('.lb-status')?.textContent);
    const all = /** @type {any[]} */ ((await call(page, 'tracks', { limit: 100, sort: 'title' })).items);
    /* the generated mp3s are half a second long: one plays to its end in a moment */
    const short = all.filter((t) => t.path.endsWith('.mp3')).slice(0, 3);
    const long = all.find((t) => t.path.endsWith('.flac'));
    assert.equal(short.length, 3);
    await run(page, 'playlists.rate', { stars: 4.5, tracks: short.map((t) => ({ id: t.id })) });
    await run(page, 'playlists.rate', { stars: 4, tracks: [{ id: long.id }] });
    await run(page, 'playlists.rate', { stars: 3.5, tracks: [{ id: all.find((t) => t.path.endsWith('.ogg')).id }] });

    const rules = { match: 'all', rules: [{ field: 'rating', op: 'gte', value: 4 }, { field: 'lastPlayed', op: 'notInLast', value: 90 }], sort: 'title' };
    const smart = await run(page, 'playlists.new-smart', { name: 'Forgotten gems', rules });
    await page.waitForFunction((id) => document.querySelector(`.lb-src.on[data-place="smart:${id}"]`), smart);
    await page.waitForFunction(() => document.querySelector('.lb-head .count')?.textContent === '4 ITEMS');
    await page.waitForSelector(`.lb-scroll [data-type="track"][data-id="${short[0].id}"]`);
    assert.ok(await page.locator('.lb-side .lb-src', { hasText: 'Forgotten gems' }).count(), 'the smart playlist is in the sidebar');

    /* play one of them, alone, to its end: the open list drops it by itself */
    const row = Number(await page.locator(`.lb-scroll [data-type="track"][data-id="${short[0].id}"]`).getAttribute('data-i'));
    await run(page, 'library.click', { i: row, n: 1 });
    await run(page, 'library.play');
    await page.waitForFunction(() => document.querySelector('.lb-head .count')?.textContent === '3 ITEMS', null, { timeout: 20000 });
    assert.equal(await page.locator(`.lb-scroll [data-id="${short[0].id}"]`).count(), 0, 'the played track left the list');
    const h = await call(page, 'history', { limit: 10 });
    assert.equal(h.total, 1, 'one play in the listening log');
    assert.equal(h.items[0].id, short[0].id);
    console.log('listening log', JSON.stringify(await page.evaluate(() => /** @type {any} */ (window).__stack.playlists().log)));

    /* history and the year in review show it */
    await run(page, 'library.show', 'history');
    await page.waitForFunction(() => document.querySelector('.lb-head .count')?.textContent === '1 ITEM');
    await run(page, 'playlists.show-review');
    await page.waitForSelector('.rv-card');
    assert.match((await page.locator('.rv-cards').textContent()) || '', /1\s*PLAYS/);

    /* .m3u8 out and back in */
    const pick = [all[9], all[0], all[31], all[17]];
    const listId = await run(page, 'playlists.new', { name: 'Żółw ♫ 夜明け', trackIds: pick.map((t) => t.id) });
    const out = /** @type {any} */ (await run(page, 'playlists.export', { id: listId, file: join(music, 'Listy Ölmez', 'Café mix') }));
    assert.equal(out.count, 4);
    const text = readFileSync(out.file, 'utf8');
    const lines = text.split(/\r?\n/).filter((l) => l && !l.startsWith('#'));
    for (const l of lines) assert.match(l, /^\.\.[\\/]Artist \d[\\/]Album \d+[\\/]/, `a relative path: ${l}`);
    assert.ok(lines.some((l) => /[^\x00-\x7f]/.test(l)), 'non-ASCII names written as they are');
    const back = /** @type {any} */ (await run(page, 'playlists.import', { file: out.file }));
    assert.equal(back.matched, 4);
    assert.equal(back.missing, 0);
    assert.deepEqual(await call(page, 'plItems', back.id), pick.map((t) => t.id), 'the same tracks in the same order');
    await page.waitForFunction(() => document.querySelector('.lb-head .count')?.textContent === '4 ITEMS');
    assert.deepEqual(consoleErrors, []);
  } finally {
    await closeApp(app);
  }
});

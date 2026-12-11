/* B10 acceptance: first run, pick the fixture folder, albums appear while scanning, search
   finds a track by an accented and a Japanese title, play from the album page; then the
   speed checks (50,000-row scroll, search keystroke on a 20,000-track library). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { launch, newProfile, closeApp } from './helpers.mjs';
import { makeLibrary } from '../../src/main/library/testlib.js';
import { makeFakeLibraryData } from '../../tools/fixtures/library-fake.mjs';

/** @param {import('playwright').Page} page @param {string} id @param {unknown} [args] */
const run = (page, id, args) => page.evaluate(([i, a]) => /** @type {any} */ (window).__stack.run(i, a), /** @type {[string, unknown]} */ ([id, args]));
/** @param {import('playwright').Page} page */
const state = (page) => page.evaluate(() => /** @type {any} */ (window).__stack.state());
/** Rows on screen: [type, first text] for each, in index order. @param {import('playwright').Page} page */
const rows = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('.lb-scroll [data-i]:not([hidden])')]
      .map((n) => /** @type {HTMLElement} */ (n))
      .sort((a, b) => Number(a.dataset.i) - Number(b.dataset.i))
      .map((n) => /** @type {[string, string]} */ ([n.dataset.type || '', n.textContent || ''])),
  );

test('first run: pick a folder, albums while scanning, accented and Japanese search, play from an album', { timeout: 240000 }, async () => {
  const profile = newProfile();
  const music = join(profile, 'Music');
  mkdirSync(music);
  await makeLibrary(music, 8000);
  const { app, page, consoleErrors } = await launch({ profile, firstRun: true });
  try {
    await page.waitForSelector('.firstrun button.on');
    /* the folder dialog is the system's; the command takes the path a pick would give */
    await page.evaluate(() => {
      const w = /** @type {any} */ (window);
      w.__samples = [];
      w.__sampler = setInterval(() => {
        const tiles = document.querySelectorAll('.lb-tile[data-type="album"], .lb-tile:not(.wait) b').length;
        w.__samples.push({ tiles, scanning: document.querySelector('.lb-status')?.textContent || '' });
      }, 50);
    });
    await run(page, 'firstrun.pick-folder', music);
    assert.equal(await page.locator('.firstrun').count(), 0, 'the first-run screen is gone');
    await page.waitForFunction(() => !!document.querySelector('.lb-status')?.textContent, null, { timeout: 60000 });
    await page.waitForFunction(() => document.querySelector('.lb-head .count')?.textContent === '800 ITEMS', null, { timeout: 120000 });
    const samples = await page.evaluate(() => (clearInterval(/** @type {any} */ (window).__sampler), /** @type {any} */ (window).__samples));
    console.log('samples', JSON.stringify(samples.filter((/** @type {any} */ s, /** @type {number} */ i) => i % 5 === 0)));
    assert.ok(samples.some((/** @type {any} */ s) => s.tiles > 0 && s.scanning), 'album tiles were on screen while the scan ran');

    for (const [q, want] of /** @type {[string, string][]} */ ([['straße', 'Straße'], ['夜明け', '夜明け'], ['cafe', 'Café']])) {
      await page.fill('.lb-q', q);
      await page.waitForFunction((x) => document.querySelector('.lb-head h2')?.textContent?.includes(x), q);
      await page.waitForFunction(() => document.querySelector('.lb-scroll [data-type="track"]'));
      const r = await rows(page);
      assert.ok(r.some(([type, text]) => type === 'track' && text.includes(want)), `search "${q}" finds a track titled with ${want}`);
    }
    await page.fill('.lb-q', '');
    /* the scan's last refresh lands before the clicks */
    await page.waitForFunction(() => !document.querySelector('.lb-status')?.textContent);
    await page.waitForTimeout(800);
    await run(page, 'library.show', 'albums');
    await page.waitForSelector('.lb-tile[data-type="album"]');
    await page.locator('.lb-tile[data-i="1"]').dblclick();
    await page.waitForSelector('.lb-head.page');
    await page.waitForSelector('.lb-scroll [data-type="track"][data-i="2"]');
    /* testkit files hold tags, not real audio: each track ends or errors at once and the album
       runs on, so the first track the engine started is what the double-click chose */
    await page.evaluate(() => {
      const w = /** @type {any} */ (window);
      /* only after the double-click's queue: anything already playing is not counted */
      w.__stack.engine.events.on('queue', () => (w.__armed = true));
      w.__stack.engine.events.on('track', (/** @type {any} */ e) => w.__armed && (w.__first ??= { id: e.track.id, index: e.index }));
    });
    /* a refresh redraws every row into reused elements, so the element that showed row 2
       can show row 7 a moment later, and a locator's click follows the element. Read row 2's
       place and track in one step and double-click that place, the way a pointer does. */
    const { id, x, y } = await page.evaluate(() => {
      const r = /** @type {HTMLElement} */ (document.querySelector('.lb-scroll [data-type="track"][data-i="2"]'));
      const b = r.getBoundingClientRect();
      return { id: r.dataset.id, x: b.x + b.width / 2, y: b.y + b.height / 2 };
    });
    await page.mouse.dblclick(x, y);
    await page.waitForFunction(() => !!(/** @type {any} */ (window).__first), null, { polling: 100 });
    const first = await page.evaluate(() => /** @type {any} */ (window).__first);
    const s = await state(page);
    assert.equal(s.face.queue, 10, 'the album is the queue');
    assert.equal(String(first.id), id, 'the double-clicked track plays');
    assert.equal(first.index, 2, 'from its place in the album');
    await page.waitForFunction(() => {
      const cur = /** @type {any} */ (window).__stack.state().face.current;
      return !!document.querySelector(`.lb-scroll [data-id="${cur}"].now`);
    }, null, { polling: 100 });
    assert.deepEqual(consoleErrors, []);
  } finally {
    await closeApp(app);
  }
});

test('speed: a search keystroke answers under 50 ms on 20,000 tracks; 50,000 rows scroll inside a frame', { timeout: 300000 }, async () => {
  const profile = newProfile();
  const music = join(profile, 'Music');
  mkdirSync(music);
  await makeLibrary(music, 20000);
  const { app, page, consoleErrors } = await launch({ profile });
  try {
    /* 20,000 tracks in the database: keystroke to results on screen */
    assert.equal(await run(page, 'library.add-folder', music), true);
    await page.evaluate(() => /** @type {any} */ (window).stack.library.call('scan'));
    /* measured at rest: the face's shelf reloads the whole library after a scan */
    await page.waitForFunction(() => /** @type {any} */ (window).__stack.state().face.discs === 20000, null, { timeout: 60000 });
    await page.waitForTimeout(3000);
    const search = await page.evaluate(async () => {
      const L = /** @type {any} */ (document.querySelector('.lb')).stackLibrary;
      const words = ['n', 'ni', 'nig', 'nigh', 'night', 'night ', 'night c', 'night ca', 'night caf', 'night café', 'r', 'rí', 'río', 'río 1', 'río 12', 's', 'さ', 'サク', 'サクラ', 'サクラ 1'];
      const round = async () => {
        const ms = [];
        for (let k = 0; k < 3; k++)
          for (const w of words) {
            const t0 = performance.now();
            await /** @type {any} */ (window).__stack.run('library.search', w);
            L.view.drawNow();
            void document.body.offsetHeight;
            ms.push(performance.now() - t0);
          }
        return { p95: [...ms].sort((a, b) => a - b)[Math.floor(ms.length * 0.95)], max: Math.max(...ms) };
      };
      /* one untimed pass warms the code and the database; then the best of three rounds,
         so a burst of CI noise in one round does not fail it, while a real slowdown,
         which slows every round, still does */
      await round();
      const rounds = [await round(), await round(), await round()];
      const best = rounds.reduce((a, b) => (b.p95 < a.p95 ? b : a));
      return { ...best, rounds: rounds.map((r) => Math.round(r.p95 * 10) / 10), total: L.view.total() };
    });
    console.log('search', JSON.stringify(search));
    assert.ok(search.total > 0, 'the last search found tracks');
    assert.ok(search.p95 < 50, `search keystroke p95 ${search.p95.toFixed(1)} ms`);
    /* 50,000 rows: the fixture library through the same screen */
    assert.equal(await run(page, 'legacy.load-fake-library', makeFakeLibraryData(50000)), 50000);
    await run(page, 'library.show', 'tracks');
    await page.waitForFunction(() => document.querySelector('.lb-head .count')?.textContent === '50,000 ITEMS' || document.querySelector('.lb-head .count')?.textContent === '50000 ITEMS');
    const scroll = await page.evaluate(async () => {
      const L = /** @type {any} */ (document.querySelector('.lb')).stackLibrary;
      const sc = L.view.scroller;
      const step = Math.ceil((50000 * 28) / 600);
      const work = [];
      const gaps = [];
      let last = performance.now();
      for (let f = 0; f < 600; f++) {
        await new Promise((r) => requestAnimationFrame(r));
        const t0 = performance.now();
        gaps.push(t0 - last);
        last = t0;
        sc.scrollTop += step;
        L.view.drawNow();
        void sc.getBoundingClientRect().height;
        void document.body.offsetHeight;
        work.push(performance.now() - t0);
      }
      const p95 = (/** @type {number[]} */ a) => [...a].sort((x, y) => x - y)[Math.floor(a.length * 0.95)];
      return { workP95: p95(work), gapP95: p95(gaps), end: sc.scrollTop, rows: document.querySelectorAll('.lb-scroll .lb-row:not([hidden])').length };
    });
    console.log('scroll', JSON.stringify(scroll));
    assert.ok(scroll.end > 49000 * 28, 'scrolled to the end');
    assert.ok(scroll.rows < 80, `only the rows on screen exist (${scroll.rows})`);
    assert.ok(scroll.workP95 < 16.7, `frame work p95 ${scroll.workP95.toFixed(2)} ms`);

    assert.deepEqual(consoleErrors, []);
  } finally {
    await closeApp(app);
  }
});

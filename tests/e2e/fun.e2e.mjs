/* B26 fun: typing GAMES puts five generated game discs on the rack and plays one; big-screen
   mode shows the song and its play button pauses; interface sounds blip only when on; the
   record shop shelf shows a spine per album. FUN_SHOTS=<dir> saves screenshots. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { launch, newProfile, closeApp } from './helpers.mjs';
import { makeLibrary } from '../../src/main/library/testlib.js';

/** @param {import('playwright').Page} page @param {string} id @param {unknown} [args] */
const run = (page, id, args) => page.evaluate(([i, a]) => /** @type {any} */ (window).__stack.run(i, a), /** @type {[string, unknown]} */ ([id, args]));
const fun = (/** @type {import('playwright').Page} */ page) => page.evaluate(() => /** @type {any} */ (window).__stack.fun());
const SHOTS = process.env.FUN_SHOTS || '';

test('game discs, big screen, interface sounds, record shop shelf', { timeout: 180000 }, async () => {
  const profile = newProfile();
  const music = join(profile, 'Music');
  mkdirSync(music);
  await makeLibrary(music, 30);
  const { app, page, consoleErrors } = await launch({ profile });
  try {
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1280, 720));
    await page.evaluate(() => /** @type {any} */ (window).__stack.layout);
    /* the secret word */
    await page.locator('body').click({ position: { x: 5, y: 700 } });
    for (const k of 'games') await page.keyboard.press(k);
    await page.waitForFunction(() => /** @type {any} */ (window).__stack.fun().games === 1);
    await page.waitForFunction(() => /** @type {any} */ (window).__stack.engine.state() === 'playing', null, { timeout: 15000 });
    const cur = await page.evaluate(() => /** @type {any} */ (window).__stack.engine.current()?.title || /** @type {any} */ (window).__stack.engine.current()?.path);
    assert.match(String(cur), /Game Disc 1/);
    if (SHOTS) await page.screenshot({ path: join(SHOTS, 'game-discs.png') });

    /* big screen: the song, and its button pauses */
    await run(page, 'fun.big-screen');
    await page.locator('.fn-big').waitFor();
    assert.match((await page.locator('.fn-big-title').textContent()) || '', /Game Disc 1/);
    if (SHOTS) await page.screenshot({ path: join(SHOTS, 'big-screen.png') });
    await page.locator('.fn-big-btn.on').click();
    await page.waitForFunction(() => /** @type {any} */ (window).__stack.engine.state() !== 'playing');
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('.fn-big').count(), 0);

    /* sounds: silent when off, a blip when on */
    const before = (await fun(page)).sounds;
    await run(page, 'player.toggle');
    assert.equal((await fun(page)).sounds, before);
    await run(page, 'fun.sounds');
    await run(page, 'player.toggle');
    assert.ok((await fun(page)).sounds > before, 'a blip');
    await run(page, 'fun.sounds');

    /* the record shop */
    await run(page, 'library.add-folder', music);
    await page.waitForFunction(async () => (await /** @type {any} */ (window).stack.library.call('albums', { limit: 5 })).total === 3, null, { timeout: 30000 });
    await run(page, 'face.show-library');
    await run(page, 'fun.shelf');
    await page.locator('.fn-spine').first().waitFor();
    assert.equal(await page.locator('.fn-spine').count(), 3);
    await page.locator('.fn-spine').first().hover();
    if (SHOTS) await page.screenshot({ path: join(SHOTS, 'record-shop.png') });
    const album = await page.locator('.fn-spine').first().textContent();
    await page.locator('.fn-spine').first().click();
    await page.waitForFunction((x) => document.querySelector('.lb-head h2')?.textContent === x, album);
    assert.equal(await page.locator('.fn-shop').count(), 0);
    assert.deepEqual(consoleErrors, []);
  } finally {
    await closeApp(app);
  }
});

/* B11: keys and the palette. Play is rebound to K in Settings > Keys (a conflict shows on
   the way), the binding survives a restart through keys.json, and Ctrl+K finds an album
   by part of its name and plays it. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { launch, newProfile } from './helpers.mjs';
import { makeFakeLibraryData } from '../../tools/fixtures/library-fake.mjs';

/** @param {import('playwright').Page} page */
const state = (page) => page.evaluate(() => /** @type {any} */ (window).__stack.state());
/** @param {import('playwright').Page} page @param {string} id @param {unknown} [args] */
const run = (page, id, args) =>
  page.evaluate(([i, a]) => /** @type {any} */ (window).__stack.run(i, a), [id, args]);
/** @param {import('playwright').Page} page @param {(s: any) => boolean} fn */
async function until(page, fn, ms = 5000) {
  const t0 = Date.now();
  for (;;) {
    const s = await state(page);
    if (fn(s)) return s;
    if (Date.now() - t0 > ms) throw new Error(`timed out; last state ${JSON.stringify(s)}`);
    await page.waitForTimeout(50);
  }
}
/** A shelf with a folder open, so play has something to play. @param {import('playwright').Page} page */
async function shelf(page) {
  const data = makeFakeLibraryData(60);
  await run(page, 'legacy.load-fake-library', data);
  await run(
    page,
    'face.open-folder',
    data.tracks[0].path.split('/').slice(-2, -1)[0].toUpperCase(),
  );
  await page.locator('canvas.hificv').focus();
  return data;
}
/** Records `key` as player.toggle's key in the open editor. @param {import('playwright').Page} page @param {string} key */
async function record(page, key) {
  await page
    .locator('tr[data-id="player.toggle"] td.keys-keys button[data-cmd="keys.record"]')
    .click();
  await page.locator('tr[data-id="player.toggle"] .keys-rec').waitFor();
  await page.keyboard.press(key);
  await page
    .locator('tr[data-id="player.toggle"] td.keys-keys kbd', { hasText: key.replace(/^Key/, '') })
    .waitFor();
}

test('play rebound to K in Settings > Keys: conflict shown, works, survives restart', async () => {
  const profile = newProfile();
  let { app, page, consoleErrors } = await launch({ profile });
  try {
    await shelf(page);
    await page.keyboard.press('Control+Comma');
    await page.locator('.keys-editor:not([hidden])').waitFor();
    /* the dialog's plain keys stay in the dialog: Tab moves its focus, 3 is no EQ preset */
    const eq0 = (await state(page)).face.eq.join();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Digit3');
    await page.waitForTimeout(200);
    const s0 = await state(page);
    assert.equal(s0.face.tab, 'player', 'Tab behind the editor does not switch tabs');
    assert.equal(s0.face.eq.join(), eq0, '3 behind the editor is no preset');
    await page.locator('.keys-editor:not([hidden])').waitFor();

    await record(page, 'KeyN'); /* N is next's key: both rows warn */
    await page.locator('tr[data-id="player.toggle"] .keys-conflict').waitFor();
    assert.match(await page.locator('tr[data-id="player.next"] .keys-conflict').innerText(), /N/);

    await record(page, 'KeyK');
    assert.equal(await page.locator('.keys-conflict').count(), 0, 'the conflict clears');
    assert.equal(
      await page.locator('tr[data-id="player.toggle"] button[data-cmd="keys.reset"]').count(),
      1,
    );
    await page.keyboard.press('Escape');
    await page.locator('.keys-editor').waitFor({ state: 'hidden' });

    await page.locator('canvas.hificv').focus();
    await page.keyboard.press('Space'); /* no longer play */
    await page.waitForTimeout(300);
    assert.equal((await state(page)).engine !== 'playing', true);
    await page.keyboard.press('KeyK');
    await until(page, (s) => s.engine === 'playing');
    await page.keyboard.press('KeyK');
    await until(page, (s) => s.engine === 'paused');

    const file = JSON.parse(readFileSync(join(profile, 'keys.json'), 'utf8'));
    assert.deepEqual(file.keys['player.toggle'], ['K']);
    assert.deepEqual(consoleErrors, []);
    await app.close();

    ({ app, page, consoleErrors } = await launch({ profile }));
    await shelf(page);
    await page.keyboard.press('KeyK');
    await until(page, (s) => s.engine === 'playing');

    /* reset one puts Space back */
    await run(page, 'keys.reset', 'player.toggle');
    await page.locator('canvas.hificv').focus();
    await page.keyboard.press('Space');
    await until(page, (s) => s.engine === 'paused');
    assert.deepEqual(consoleErrors, []);
  } finally {
    await app.close();
  }
});

test('Ctrl+K, part of an album name, Enter plays it; it is first next time', async () => {
  const { app, page, consoleErrors } = await launch();
  try {
    const data = makeFakeLibraryData(120);
    await run(page, 'legacy.load-fake-library', data);
    /* an album whose name no other album's contains, typed without its last letter */
    const titles = [...new Set(data.tracks.map((t) => t.album))];
    const album = titles.find(
      (a) => a.length > 6 && titles.every((b) => b === a || !b.includes(a.slice(0, -1))),
    );
    assert.ok(album, 'the fixture has a distinct album');
    const query = /** @type {string} */ (album).slice(0, -1);
    const artist = /** @type {any} */ (data.tracks.find((t) => t.album === album)).artist;

    await page.locator('canvas.hificv').focus();
    await page.keyboard.press('Control+KeyK');
    await page.locator('.palette:not([hidden]) .palette-input').waitFor();
    await page.keyboard.type(query);
    await page.locator('.palette-list li[aria-selected="true"][data-key^="album:"]').waitFor();
    await page.keyboard.press('Enter');
    const s = await until(page, (x) => x.engine === 'playing');
    const now = /** @type {any} */ (data.tracks.find((t) => t.id === s.face.current));
    assert.equal(now.album, album);
    assert.equal(now.artist, artist);
    assert.equal(now.trackNo, 1, 'from the top of the album');
    assert.equal(await page.locator('.palette').isHidden(), true);

    await page.keyboard.press('Control+KeyK');
    const first = page.locator('.palette-list li').first();
    assert.match(String(await first.getAttribute('data-key')), /^album:/, 'recent first');
    await page.keyboard.press('Escape');
    await page.locator('.palette').waitFor({ state: 'hidden' });
    assert.deepEqual(consoleErrors, []);
  } finally {
    await app.close();
  }
});

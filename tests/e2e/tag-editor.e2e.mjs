/* B26: the batch tag editor on generated files: preview, write real tags into FLAC and MP3
   (an Ogg is listed and skipped), the library shows them after its rescan, one Undo puts the
   files back byte for byte. TAGS_SHOTS=<dir> saves the preview. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { launch, newProfile, closeApp } from './helpers.mjs';
import { flac, mp3, id3v2, txt } from '../../src/shared/tags/testkit.js';
import { ogg } from '../../src/shared/tags/testkit-more.js';

/** @param {import('playwright').Page} page @param {string} id @param {unknown} [args] */
const run = (page, id, args) => page.evaluate(([i, a]) => /** @type {any} */ (window).__stack.run(i, a), /** @type {[string, unknown]} */ ([id, args]));
/** @param {import('playwright').Page} page @param {string} m @param {unknown[]} args */
const call = (page, m, ...args) => page.evaluate(([mm, a]) => /** @type {any} */ (window).stack.library.call(mm, ...a), /** @type {[string, unknown[]]} */ ([m, args]));
const SHOTS = process.env.TAGS_SHOTS || '';

test('batch tag editor: preview, write, undo', { timeout: 180000 }, async () => {
  const profile = newProfile();
  const dir = join(profile, 'Music', 'Album');
  mkdirSync(dir, { recursive: true });
  const files = [join(dir, '01 One.flac'), join(dir, '02 Two.mp3'), join(dir, '03 Three.ogg')];
  writeFileSync(files[0], flac({ comments: { TITLE: 'One', ARTIST: 'Cobalt', ALBUM: 'Draft' }, samples: 44100 * 30 }));
  writeFileSync(files[1], mp3({ id3: id3v2([['TIT2', txt('Two')], ['TPE1', txt('Cobalt')], ['TALB', txt('Draft')]]), frames: 30 }));
  writeFileSync(files[2], ogg({ comments: { TITLE: 'Three', ARTIST: 'Cobalt', ALBUM: 'Draft' }, granule: 44100 * 20 }));
  const before = files.map((f) => readFileSync(f));
  const { app, page, consoleErrors } = await launch({ profile });
  try {
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1280, 720));
    await run(page, 'face.show-library');
    await run(page, 'library.add-folder', join(profile, 'Music'));
    for (let i = 0; i < 120 && (await call(page, 'tracks', { limit: 1 })).total < 3; i++) await page.waitForTimeout(250);
    const ids = /** @type {any[]} */ ((await call(page, 'tracks', { limit: 10, sort: 'title' })).items).map((x) => x.id);
    await run(page, 'tags.edit-files', { ids, change: { album: 'Harbour Lights', year: '2026', trackNo: '#/#' } });
    await page.locator('.te-preview').waitFor();
    const text = (await page.locator('.te-preview').textContent()) || '';
    assert.match(text, /2 files change/);
    assert.match(text, /1 file is a format not written yet/);
    assert.match(text, /Draft → Harbour Lights/);
    if (SHOTS) await page.screenshot({ path: join(SHOTS, 'tag-preview.png') });
    await run(page, 'tags.preview-write');
    await page.waitForFunction(() => /** @type {any} */ (window).__stack.tagEditor().last);
    assert.equal((await page.evaluate(() => /** @type {any} */ (window).__stack.tagEditor().last)).written, 2);
    await page.waitForFunction(async () => (await /** @type {any} */ (window).stack.library.call('tracks', { limit: 10 })).items.filter((/** @type {any} */ x) => x.album === 'Harbour Lights').length === 2, null, { timeout: 20000 });
    assert.notDeepEqual(readFileSync(files[0]), before[0]);
    assert.deepEqual(readFileSync(files[2]), before[2], 'the Ogg is untouched');

    await run(page, 'library.undo');
    await page.waitForFunction(async () => (await /** @type {any} */ (window).stack.library.call('tracks', { limit: 10 })).items.every((/** @type {any} */ x) => x.album === 'Draft'), null, { timeout: 20000 });
    files.forEach((f, i) => assert.deepEqual(readFileSync(f), before[i], `${f} back byte for byte`));
    assert.deepEqual(consoleErrors, []);
  } finally {
    await closeApp(app);
  }
});

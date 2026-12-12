/* B26: library tools on a generated library: a copied file shows as a duplicate with the
   older copy to keep, an album without a cover gets one from its Scans/ folder (kept over a
   rescan), liner notes are written and paged, the album menu offers them. TOOLS_SHOTS=<dir>
   saves screenshots of the pages. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, copyFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { launch, newProfile, closeApp } from './helpers.mjs';
import { makeLibrary } from '../../src/main/library/testlib.js';

/** @param {import('playwright').Page} page @param {string} id @param {unknown} [args] */
const run = (page, id, args) => page.evaluate(([i, a]) => /** @type {any} */ (window).__stack.run(i, a), /** @type {[string, unknown]} */ ([id, args]));
/** @param {import('playwright').Page} page @param {string} m @param {unknown[]} args */
const call = (page, m, ...args) => page.evaluate(([mm, a]) => /** @type {any} */ (window).stack.library.call(mm, ...a), /** @type {[string, unknown[]]} */ ([m, args]));
const SHOTS = process.env.TOOLS_SHOTS || '';
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8cfc0f01f0005000201a5b0c1a50000000049454e44ae426082', 'hex');

test('duplicates, covers, liner notes', { timeout: 180000 }, async () => {
  const profile = newProfile();
  const music = join(profile, 'Music');
  mkdirSync(music);
  await makeLibrary(music, 30);
  const a0 = join(music, 'Artist 0', 'Album 0');
  const flac = readdirSync(a0).find((f) => f.endsWith('.flac')) || '';
  mkdirSync(join(music, 'Copies'));
  copyFileSync(join(a0, flac), join(music, 'Copies', flac));
  const a2 = join(music, 'Artist 0', 'Album 2');
  mkdirSync(join(a2, 'Scans'));
  writeFileSync(join(a2, 'Scans', 'front.png'), PNG);
  const { app, page, consoleErrors } = await launch({ profile });
  try {
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1280, 720));
    await run(page, 'face.show-library');
    await run(page, 'library.add-folder', music);
    for (let i = 0; i < 240 && (await call(page, 'tracks', { limit: 1 })).total < 31; i++) await page.waitForTimeout(250);
    await page.waitForFunction(() => !document.querySelector('.lb-status')?.textContent);

    /* the Tools section in the sidebar */
    await page.locator('.lb-side .lb-src[data-place="dupes"]').waitFor({ timeout: 5000 });
    await run(page, 'tools.dupes');
    await page.locator('.tl-group').first().waitFor({ timeout: 5000 });
    assert.equal(await page.locator('.tl-group').count(), 1);
    assert.equal(await page.locator('.tl-group .tl-row').count(), 2);
    assert.match(await page.locator('.tl-row.best .path').textContent() || '', /Album 0/, 'the older copy is kept');
    if (SHOTS) await page.screenshot({ path: join(SHOTS, 'dupes.png') });
    await run(page, 'tools.label-dupes');
    await page.waitForFunction(async () => (await /** @type {any} */ (window).stack.library.call('facets', 'label')).some((/** @type {any} */ f) => f.name === 'duplicate'));

    /* covers: Album 2 has none; its Scans/front.png becomes the cover */
    await run(page, 'tools.covers');
    await page.locator('.tl-group', { hasText: 'Vol 2' }).waitFor({ timeout: 5000 });
    const missing = /** @type {any[]} */ (await call(page, 'toolNoCovers'));
    const al2 = missing.find((x) => / Vol 2$/.test(x.title));
    assert.ok(al2, 'Album 2 is listed');
    await run(page, 'tools.cover-find', al2.id);
    await page.locator('.tl-pick', { hasText: 'Scans/front.png' }).waitFor({ timeout: 5000 });
    if (SHOTS) await page.screenshot({ path: join(SHOTS, 'covers.png') });
    await page.locator('.tl-pick', { hasText: 'Scans/front.png' }).click();
    await page.waitForFunction(async (id) => !(await /** @type {any} */ (window).stack.library.call('toolNoCovers')).some((/** @type {any} */ x) => x.id === id), al2.id);
    await run(page, 'library.rescan');
    await page.waitForTimeout(1500);
    const after = /** @type {any[]} */ ((await call(page, 'albums', { limit: 50 })).items).find((x) => x.id === al2.id);
    assert.ok(after?.coverId, 'the chosen cover stays after a rescan');

    /* liner notes: written, saved, paged; the album menu offers them */
    await run(page, 'tools.liner-notes', al2.id);
    await page.locator('.tl-booklet').waitFor();
    await run(page, 'tools.notes-edit');
    const long = Array.from({ length: 4 }, (_, i) => `Side ${i + 1}. ` + 'Recorded in one take on a rainy night. '.repeat(20)).join('\n\n');
    await page.locator('.tl-text').fill(long);
    await run(page, 'tools.notes-save');
    await page.locator('.tl-page').waitFor();
    assert.ok((await page.locator('.tl-bar').textContent())?.includes('1 / 4'), 'four pages');
    await page.keyboard.press('ArrowRight');
    assert.ok((await page.locator('.tl-bar').textContent())?.includes('2 / 4'));
    if (SHOTS) await page.screenshot({ path: join(SHOTS, 'booklet.png') });
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('.tl-booklet').count(), 0);
    assert.match(await call(page, 'toolNotes', al2.id), /^Side 1\./);

    /* on this day: nothing a year ago in a fresh profile, and the page says so by being empty */
    await run(page, 'tools.on-this-day');
    await page.waitForFunction(() => document.querySelector('.lb-head .count')?.textContent === '0 ITEMS');
    assert.deepEqual(consoleErrors, []);
  } finally {
    await closeApp(app);
  }
});

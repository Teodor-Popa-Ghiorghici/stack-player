/* B24 About and Help: both open from commands (F1 for help), show the version and every
   bundled component, the FFmpeg notice with its source offer and the licence text, the
   help topics and a shortcut table read from the registry; Escape closes; axe is clean. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { launch, closeApp, ROOT } from './helpers.mjs';
import { COMPONENTS } from '../../src/shared/about/components.js';
import { axe } from '../../tools/observe/lib/axe.mjs';
import { TOPICS } from '../../src/shared/help/topics.js';

const VERSION = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).version;

test('about page: version, components, notice, licence text, Escape', { timeout: 90000 }, async () => {
  const { app, page, consoleErrors } = await launch();
  try {
    await page.evaluate(() => /** @type {any} */ (window).__stack.run('about.open'));
    const box = page.locator('.about-page:not([hidden]) .page-box');
    await box.waitFor({ timeout: 10000 });
    assert.match(String(await box.textContent()), new RegExp(`Version ${VERSION.replace(/\./g, '\\.')}`));
    assert.equal(await page.locator('.about-page tbody tr:has(code)').count(), COMPONENTS.length);
    assert.match(String(await box.textContent()), /ffmpeg-7\.1\.1\.tar\.xz/);
    assert.match(String(await box.textContent()), /vendor\/ffmpeg\/build\.sh/);
    for (const row of ['FFmpeg', 'Electron']) {
      const btn = page.locator('.about-page button', { hasText: `Show the licence text of ${row}` });
      await btn.click();
      const pre = page.locator('.about-page pre').filter({ hasText: /\S/ }).first();
      await pre.waitFor({ timeout: 5000 });
      await page.waitForFunction(() => [...document.querySelectorAll('.about-page pre')].some((p) => !(/** @type {HTMLElement} */ (p)).hidden && (p.textContent || '').length > 50));
      const text = String(await pre.textContent());
      assert.ok(text.length > 200, `${row} licence text has content (${text.length} chars)`);
      assert.doesNotMatch(text, /could not be read/, row);
      await page.locator('.about-page button', { hasText: `Hide the licence text of ${row}` }).click();
    }
    assert.deepEqual((await axe(page)).bad, [], 'axe: about page');
    await page.keyboard.press('Escape');
    await page.locator('.about-page').waitFor({ state: 'hidden' });
    assert.deepEqual(consoleErrors, []);
  } finally {
    await closeApp(app);
  }
});

test('help page: F1, every topic, shortcuts from the registry, Escape', { timeout: 90000 }, async () => {
  const { app, page, consoleErrors } = await launch();
  try {
    const box = page.locator('.help-page:not([hidden]) .page-box');
    /* the keymap loads keys.json after boot; a person cannot press F1 that early, a spec can: press until it takes */
    for (let i = 0; i < 12 && !(await box.isVisible()); i++) {
      await page.keyboard.press('F1');
      await box.waitFor({ timeout: 1500 }).catch(() => {});
    }
    await box.waitFor({ timeout: 5000 });
    for (const t of TOPICS) assert.equal(await page.locator(`.help-page [id="help-${t.id}"]`).count(), 1, t.id);
    assert.ok((await page.locator('.help-page kbd').count()) > 10, 'shortcuts are listed');
    assert.ok(await page.locator('.help-page kbd', { hasText: 'F1' }).count(), 'F1 is in its own list');
    assert.doesNotMatch(String(await box.textContent()), /topic\.|help:/, 'no raw keys on the page');
    assert.deepEqual((await axe(page)).bad, [], 'axe: help page');
    await page.keyboard.press('Escape');
    await page.locator('.help-page').waitFor({ state: 'hidden' });
    assert.deepEqual(consoleErrors, []);
  } finally {
    await closeApp(app);
  }
});

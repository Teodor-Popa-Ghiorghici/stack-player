/* B14: languages and personal labels. A chin button and a face button are renamed with
   right-click > Rename, the app restarts, the language changes to Romanian: the renames
   stay, everything else is Romanian, labels.json holds them. Reset puts a word back. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { launch, newProfile } from './helpers.mjs';

/** @param {import('playwright').Page} page @param {string} id @param {unknown} [args] */
const run = (page, id, args) => page.evaluate(([i, a]) => /** @type {any} */ (window).__stack.run(i, a), [id, args]);
/** @param {import('playwright').Page} page */
const faceLabels = (page) => page.evaluate(() => /** @type {any} */ (window).__stack.faceLabels());
/** The face's word for a key, once it reads `want` (when given). @param {import('playwright').Page} page @param {string} key @param {string} [want] */
async function faceText(page, key, want) {
  /** @type {any} */
  let l = null;
  for (let i = 0; i < 60; i++) {
    l = (await faceLabels(page)).find((/** @type {any} */ x) => x.key === key);
    if (l && (want == null || l.text === want)) return l;
    await page.waitForTimeout(50);
  }
  throw new Error(`${key} drawn as ${l?.text}, not ${want}`);
}
/** @param {import('playwright').Page} page */
const loadBtn = (page) => page.locator('.appbtn[data-label-key="face:chin.load"]');

test('rename a button, restart, switch language: the rename persists', async () => {
  const profile = newProfile();
  let { app, page, consoleErrors } = await launch({ profile });
  try {
    await page.waitForFunction(() => document.querySelector('.appbtn')?.textContent === 'LOAD');
    /* a DOM button: right-click > Rename */
    await loadBtn(page).click({ button: 'right' });
    await page.locator('.lbl-menu .lbl-item', { hasText: 'RENAME' }).click();
    await page.locator('.lbl-field').fill('FETCH');
    await page.locator('.lbl-field').press('Enter');
    await page.waitForFunction(() => document.querySelector('.appbtn')?.textContent === 'FETCH');
    /* a face button drawn on the canvas: right-click where it is drawn */
    const shf = await faceText(page, 'face:btn.shuffle');
    assert.equal(shf.text, 'SHF');
    const box = /** @type {any} */ (await page.locator('canvas.hificv').boundingBox());
    await page.mouse.click(box.x + ((shf.x + shf.bw / 2) * box.width) / 480, box.y + ((shf.y + shf.bh / 2) * box.height) / 386, { button: 'right' });
    await page.locator('.lbl-menu .lbl-item', { hasText: 'RENAME' }).click();
    await page.locator('.lbl-field').fill('MIX');
    await page.locator('.lbl-field').press('Enter');
    await faceText(page, 'face:btn.shuffle', 'MIX');
    assert.deepEqual(consoleErrors, []);
  } finally {
    await app.close();
  }
  const file = JSON.parse(readFileSync(join(profile, 'labels.json'), 'utf8'));
  assert.deepEqual(file.labels, { 'face:chin.load': 'FETCH', 'face:btn.shuffle': 'MIX' });

  ({ app, page, consoleErrors } = await launch({ profile }));
  try {
    await page.waitForFunction(() => document.querySelector('.appbtn')?.textContent === 'FETCH');
    await run(page, 'labels.set-language', 'ro');
    await page.waitForFunction(() => document.documentElement.lang === 'ro');
    assert.equal(await loadBtn(page).textContent(), 'FETCH', 'the rename wins in Romanian too');
    await faceText(page, 'face:btn.shuffle', 'MIX');
    await faceText(page, 'face:btn.fade', 'TRANZ');
    assert.equal(await page.locator('.sttab[data-tab="library"]').textContent(), 'BIBLIOTECĂ', 'relabelled without a restart');
    assert.match((await page.locator('.godword').textContent()) || '', /REDARE/);
    /* reset one: back to the Romanian original */
    await loadBtn(page).click({ button: 'right' });
    await page.locator('.lbl-menu .lbl-item', { hasText: 'ORIGINAL' }).click();
    await page.waitForFunction(() => document.querySelector('.appbtn')?.textContent === 'ÎNCARCĂ');
    assert.deepEqual(consoleErrors, []);
  } finally {
    await app.close();
  }
  const after = JSON.parse(readFileSync(join(profile, 'labels.json'), 'utf8'));
  assert.deepEqual(after.labels, { 'face:btn.shuffle': 'MIX' });
});

test('right-to-left pseudo-locale mirrors the page; the face keeps its shape', async () => {
  const { app, page } = await launch();
  try {
    await run(page, 'labels.set-language', 'ar-XB');
    await page.waitForFunction(() => document.documentElement.dir === 'rtl');
    const dirs = await page.evaluate(() => [getComputedStyle(document.querySelector('.appbar') || document.body).direction, getComputedStyle(document.querySelector('canvas.hificv') || document.body).direction]);
    assert.deepEqual(dirs, ['rtl', 'ltr']);
    await run(page, 'labels.set-language', 'en');
    await page.waitForFunction(() => document.documentElement.dir === 'ltr');
  } finally {
    await app.close();
  }
});

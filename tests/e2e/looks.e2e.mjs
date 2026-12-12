/* B26 looks: the time-of-day schedule wears the dark theme at night and gives back the
   user's own afterwards; the birthday wears its theme and says so; fonts per role reach the
   page; a classic .wsz and a .stacktheme dropped in the community folder appear in the
   theme list. LOOKS_SHOTS=<dir> saves the .wsz theme worn. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { launch, newProfile, closeApp, ROOT } from './helpers.mjs';
import { writeZip } from '../../src/shared/theme/zip.js';
import { packTheme } from '../../src/shared/theme/pack.js';

/** @param {import('playwright').Page} page @param {string} expr */
const ev = (page, expr) => page.evaluate(/** @type {any} */ (new Function(`const h = window.__stack, s = h.settings; return (async () => (${expr}))();`)));
const SHOTS = process.env.LOOKS_SHOTS || '';
const te = new TextEncoder();
const hhmm = (/** @type {number} */ m) => `${String(Math.floor(((m + 1440) % 1440) / 60)).padStart(2, '0')}:${String(((m + 1440) % 1440) % 60).padStart(2, '0')}`;

test('looks: schedule, birthday, fonts, community folder with .wsz and .stacktheme', { timeout: 120000 }, async () => {
  const profile = newProfile();
  const { app, page, consoleErrors } = await launch({ profile });
  try {
    await ev(page, 'h.theme');
    await page.waitForFunction(() => /** @type {any} */ (window).__stack.looks().community);
    assert.equal(await ev(page, 's.get("theme.id")'), 'holytron-rack');

    /* by time of day: make it night now */
    const now = new Date();
    const t = now.getHours() * 60 + now.getMinutes();
    await ev(page, `(s.set("looks.dayStart", "${hhmm(t + 60)}"), s.set("looks.nightStart", "${hhmm(t - 60)}"), s.set("looks.mode", "time"))`);
    await page.waitForFunction(() => /** @type {any} */ (window).__stack.settings.get('theme.id') === 'studio-dark');
    assert.equal((await ev(page, 'h.looks()')).why, 'time');
    await ev(page, 's.set("looks.mode", "off")');
    await page.waitForFunction(() => /** @type {any} */ (window).__stack.settings.get('theme.id') === 'holytron-rack');

    /* birthday today */
    const md = `${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    await ev(page, `s.set("looks.birthday", "${md}")`);
    await page.waitForFunction(() => /** @type {any} */ (window).__stack.settings.get('theme.id') === 'sixteen-colours');
    assert.equal((await ev(page, 'h.looks()')).birthday, true);
    await ev(page, 's.set("looks.birthday", "")');
    await page.waitForFunction(() => /** @type {any} */ (window).__stack.settings.get('theme.id') === 'holytron-rack');

    /* fonts per role */
    await ev(page, 's.set("looks.fonts", { ui: "Georgia", overlay: "", lyrics: "Courier New" })');
    await page.waitForFunction(() => getComputedStyle(document.documentElement).getPropertyValue('--font-ui').includes('Georgia'));

    /* the community folder: a classic skin and a theme file */
    const dir = (await ev(page, 'h.looks()')).community;
    const pledit = '[Text]\r\nNormal=#00FF00\r\nCurrent=#FFFFFF\r\nNormalBG=#000000\r\nSelectedBG=#0000C6\r\n';
    const vis = Array.from({ length: 24 }, (_, i) => `${Math.min(255, i * 11)},${255 - i * 9},${40 + i * 5}, // ${i}`).join('\r\n');
    writeFileSync(join(dir, 'Green Machine.wsz'), writeZip([{ name: 'main.bmp', bytes: new Uint8Array(54) }, { name: 'pledit.txt', bytes: te.encode(pledit) }, { name: 'viscolor.txt', bytes: te.encode(vis) }]));
    const st = JSON.parse(readFileSync(join(ROOT, 'themes', 'glass', 'theme.json'), 'utf8'));
    writeFileSync(join(dir, 'friend.stacktheme'), packTheme(te.encode(JSON.stringify({ ...st, id: 'friends-glass', name: 'Friend Glass' }))));
    await page.waitForFunction(() => /** @type {any} */ (window).__stack.looks().added.length >= 2, null, { timeout: 10000 });
    const added = (await ev(page, 'h.looks()')).added.sort();
    assert.deepEqual(added, ['friends-glass', 'wsz-green-machine']);
    await ev(page, 'h.run("theme.set", "wsz-green-machine")');
    if (SHOTS) await page.screenshot({ path: join(SHOTS, 'wsz-theme.png') });
    assert.deepEqual(consoleErrors, []);
  } finally {
    await closeApp(app);
  }
});

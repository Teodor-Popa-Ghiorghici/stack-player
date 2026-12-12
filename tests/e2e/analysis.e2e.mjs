/* B26: the Analysis window on a generated album: live loudness reads -20 LUFS (less the volume
   knob) for a -20 dBFS tone, the goniometer and spectrogram draw, "Analyse album" gives DR per track
   and for the album. ANALYSIS_SHOTS=<dir> saves a screenshot. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { launch, newProfile, closeApp } from './helpers.mjs';
import { encodeWav } from '../../tools/listen/lib/wav.mjs';

/** @param {import('playwright').Page} page @param {string} id @param {unknown} [args] */
const run = (page, id, args) => page.evaluate(([i, a]) => /** @type {any} */ (window).__stack.run(i, a), /** @type {[string, unknown]} */ ([id, args]));
/** @param {import('playwright').Page} page @param {string} m @param {unknown[]} args */
const call = (page, m, ...args) => page.evaluate(([mm, a]) => /** @type {any} */ (window).stack.library.call(mm, ...a), /** @type {[string, unknown[]]} */ ([m, args]));
const SHOTS = process.env.ANALYSIS_SHOTS || '';

/** A 1 kHz tone with a slow wobble between channels, so the goniometer has width. */
function tone(sec, rate = 44100) {
  const a = Math.pow(10, -20 / 20);
  const L = new Float32Array(rate * sec).map((_, i) => a * Math.sin((2 * Math.PI * 1000 * i) / rate));
  const R = new Float32Array(rate * sec).map((_, i) => a * Math.sin((2 * Math.PI * 1000 * i) / rate + 0.6 * Math.sin(i / rate)));
  return encodeWav({ sampleRate: rate, channels: [L, R] }, 'f32');
}

test('analysis window: live loudness, goniometer, spectrogram, album DR', { timeout: 180000 }, async () => {
  const profile = newProfile();
  const dir = join(profile, 'Music', 'Tones');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, '01 Tone.wav'), tone(30));
  writeFileSync(join(dir, '02 Tone.wav'), tone(10));
  const { app, page, consoleErrors } = await launch({ profile });
  try {
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1280, 720));
    await run(page, 'library.add-folder', join(profile, 'Music'));
    for (let i = 0; i < 120 && (await call(page, 'tracks', { limit: 1 })).total < 2; i++) await page.waitForTimeout(250);
    const first = /** @type {any} */ ((await call(page, 'tracks', { limit: 5, sort: 'album' })).items[0]);
    await page.evaluate(async (tr) => {
      const e = /** @type {any} */ (window).__stack.engine;
      e.queue.set([tr], 0);
      await e.play();
    }, first);
    await page.waitForFunction(() => /** @type {any} */ (window).__stack.engine.clock() > 0.5, null, { timeout: 15000 });
    await run(page, 'analysis.show');
    await page.locator('.an').waitFor();
    await page.waitForFunction(() => /** @type {any} */ (window).__stack.analysis().last?.s > -40, null, { timeout: 10000 });
    await page.waitForTimeout(3500);
    const live = await page.evaluate(() => /** @type {any} */ (window).__stack.analysis().last);
    /* the meters hear the master, after the volume knob */
    const vol = await page.evaluate(() => /** @type {any} */ (window).__stack.engine.params().vol);
    const want = -20 + 20 * Math.log10(vol);
    assert.ok(Math.abs(live.s - want) < 1, `short-term ${live.s}, want ${want}`);
    assert.ok(live.corr > 0.5 && live.corr <= 1, `corr ${live.corr}`);
    await run(page, 'analysis.album');
    await page.waitForFunction(() => /Album DR/.test(document.querySelector('.an-report')?.textContent || ''), null, { timeout: 30000 });
    const report = (await page.locator('.an-report').textContent()) || '';
    assert.match(report, /Album DR 0/);
    assert.match(report, /^2\. DR 0/m);
    if (SHOTS) await page.screenshot({ path: join(SHOTS, 'analysis.png') });
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('.an').count(), 0);
    assert.deepEqual(consoleErrors, []);
  } finally {
    await closeApp(app);
  }
});

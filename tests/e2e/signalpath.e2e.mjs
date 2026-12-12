/* B20 signal path: the panel lists every stage; in Shared it is amber and names what
   processes the sound; the one-click toggle asks for Bit-perfect, which either plays
   natively (green) or falls back to Shared with the reason shown (no sound card on CI);
   switching the EQ on turns it amber with the EQ named, and the route goes Shared. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launch, closeApp } from './helpers.mjs';
import { musicWav } from './helpers/music.mjs';

/** @param {import('playwright').Page} page @param {string} expr */
const run = (page, expr) => page.evaluate(/** @type {any} */ (new Function(`const h = window.__stack, e = h.engine, s = h.settings; return (async () => (${expr}))();`)));
const verdict = (/** @type {import('playwright').Page} */ page) => page.locator('.sp-ovl .sp-verdict').textContent();

test('signal path panel: amber names the stage, bit-perfect toggle, EQ turns it amber', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'stack-sp-'));
  const wav = join(dir, 'tone.wav');
  writeFileSync(wav, musicWav(30));
  const { app, page, consoleErrors } = await launch({ env: { STACK_AUDIO_SINK: 'none' } });
  try {
    await page.waitForFunction(() => /** @type {any} */ (window).__stack?.output && /** @type {any} */ (window).__stack.run, null, { timeout: 15000 });
    await page.evaluate(async (p) => {
      const e = /** @type {any} */ (window).__stack.engine;
      await e.queue.set([{ id: 'sp-1', path: p, title: 'tone', artist: '', album: '', duration: 30 }], 0);
      await e.play();
    }, wav);
    await run(page, 'h.run("output.signal-path")');
    await page.waitForSelector('.sp-ovl:not([hidden]) .sp-row[data-id="out"]', { timeout: 10000 });

    /* Shared: Web Audio always processes (float mixing at the least), and says so */
    assert.equal(await page.locator('.sp-ovl .sp').getAttribute('data-state'), 'processed');
    assert.match(String(await verdict(page)), /Output/);
    assert.equal(await page.locator('.sp-ovl .sp-row[data-id="out"]').getAttribute('data-tone'), 'processed');
    assert.equal(await page.locator('.sp-ovl .sp-btn[data-mode="shared"]').getAttribute('aria-pressed'), 'true');

    /* one click: Bit-perfect. Native plays (green), or the device is refused and the reason shows */
    await run(page, 'h.run("output.exclusive")');
    assert.equal(await run(page, 's.get("output.mode")'), 'bitperfect');
    await page.waitForFunction(() => {
      const o = /** @type {any} */ (window).__stack.output.hook();
      return o.native || o.why;
    }, null, { timeout: 10000 });
    const hook = await run(page, 'h.output.hook()');
    if (hook.native) {
      await page.waitForSelector('.sp-ovl .sp[data-state="pure"]', { timeout: 5000 });
      assert.match(String(await verdict(page)), /Bit-perfect/);
    } else {
      await page.waitForSelector('.sp-ovl .sp-why:not([hidden])', { timeout: 5000 });
      assert.ok(String(await page.locator('.sp-ovl .sp-why').textContent()).length > 5);
      assert.ok(['missing', 'busy', 'format', 'open', 'exit', 'device-lost'].includes(hook.why), hook.why);
      await page.waitForFunction(() => /** @type {any} */ (window).__stack.engine.state() === 'playing', null, { timeout: 5000 });
    }

    /* the EQ on: amber, named; the route is Shared whatever the device did */
    await run(page, 's.set("eq.profiles", { sp: { name: "SP", preamp: -3, auto: false, bands: [{ type: "peaking", freq: 1000, q: 1, gain: 3 }] } })');
    await run(page, 's.set("eq.profile", "sp")');
    await run(page, 's.set("eq.on", true)');
    await page.waitForFunction(() => /\bParametric EQ\b/.test(document.querySelector('.sp-ovl .sp-verdict')?.textContent || ''), null, { timeout: 5000 });
    assert.equal(await page.locator('.sp-ovl .sp').getAttribute('data-state'), 'processed');
    assert.equal(await page.locator('.sp-ovl .sp-row[data-id="peq"]').getAttribute('data-tone'), 'processed');
    await page.waitForFunction(() => !(/** @type {any} */ (window).__stack.output.hook().native), null, { timeout: 5000 });
    if (hook.available && !hook.fallen && hook.native) assert.equal((await run(page, 'h.output.hook()')).why, 'dsp');
    await page.waitForFunction(() => /** @type {any} */ (window).__stack.engine.state() === 'playing', null, { timeout: 5000 });

    /* back to Shared with one click; Escape closes the panel */
    await run(page, 'h.run("output.exclusive")');
    assert.equal(await run(page, 's.get("output.mode")'), 'shared');
    await page.keyboard.press('Escape');
    await page.waitForSelector('.sp-ovl[hidden]', { state: 'attached', timeout: 5000 });
    assert.deepEqual(consoleErrors, []);
  } finally {
    await closeApp(app);
  }
});

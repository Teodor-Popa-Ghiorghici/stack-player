/* B21: Now Playing, Theater, the visuals and the mini player, on a generated piece of
   music. Perf: every visual for 2.5 s in Theater at 1280 x 720 (fps logged; 60 is the
   aim, under 30 fails), and no frames at all when hidden, paused or frozen (CPU logged). NP_SHOTS=<dir>
   also saves a screenshot of every visual and disc style. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launch, closeApp } from './helpers.mjs';
import { musicWav } from './helpers/music.mjs';
import { STYLES } from '../../src/shared/visuals/styles.js';
import { DISCS } from '../../src/shared/nowplaying/disc.js';

const dir = mkdtempSync(join(tmpdir(), 'stack-np-e2e-'));
const song = join(dir, 'Harbour Lights.wav');
writeFileSync(song, musicWav(60));
writeFileSync(join(dir, 'Harbour Lights.lrc'), Array.from({ length: 30 }, (_, i) => `[00:${String(i * 2).padStart(2, '0')}.00]Lantern line ${i + 1}`).join('\n') + '\n');
const TRACK = { id: 'np-1', path: song, title: 'Harbour Lights', artist: 'Cobalt Harbour', album: 'Generated Tones', duration: 60, codec: 'wav', sampleRate: 44100, bitDepth: 16 };
const SHOTS = process.env.NP_SHOTS || '';
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

/** @param {import('playwright').Page} page @param {string} expr @param {any} [arg] */
const run = (page, expr, arg) => page.evaluate(/** @type {any} */ (new Function('a', `const h = window.__stack, e = h.engine; return (${expr});`)), arg);
const np = (/** @type {import('playwright').Page} */ page) => page.evaluate(() => /** @type {any} */ (window).__stack.nowplaying());
/** Whole-app CPU (all processes, % of one core) over `ms`. @param {import('playwright').ElectronApplication} app */
async function cpu(app, ms = 3000) {
  const sum = () => app.evaluate(({ app: a }) => a.getAppMetrics().reduce((s, m) => s + m.cpu.percentCPUUsage, 0));
  await sum();
  await new Promise((r) => setTimeout(r, ms));
  return Math.round((await sum()) * 10) / 10;
}
const shot = async (/** @type {import('playwright').Page} */ page, /** @type {string} */ name) => SHOTS && page.screenshot({ path: join(SHOTS, `${name}.png`) });

test('now playing, theater, visuals at 1280x720, discs, mini player', async () => {
  const { app, page, consoleErrors } = await launch();
  try {
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1280, 720));
    await run(page, 'h.layout');
    await run(page, 'h.settings.set("nowplaying.theaterFullscreen", false)');
    await run(page, 'e.queue.set([a], 0)', TRACK);
    await run(page, 'e.play()');
    await page.waitForFunction(() => /** @type {any} */ (window).__stack.engine.clock() > 0.5, null, { timeout: 15000 });

    /* the panel: words, badge, queue one click away */
    await run(page, 'h.run("nowplaying.show")');
    const card = page.locator('[data-panel="now-playing"] .np');
    await card.waitFor({ timeout: 5000 });
    assert.equal(await card.locator('.np-title').textContent(), 'Harbour Lights');
    assert.equal(await card.locator('.np-artist').textContent(), 'Cobalt Harbour');
    assert.equal(await card.locator('.np-badge').textContent(), 'WAV 16/44.1');
    await card.locator('.np-qbtn').click();
    await card.locator('.np-queue li').first().waitFor({ timeout: 3000 });
    assert.equal((await np(page)).queueOpen, true);
    await card.locator('.np-qbtn').click();
    assert.ok(await card.locator('.np-lyrics .lyr').count(), 'lyrics in the card');
    await shot(page, 'panel');

    /* Theater at 1280x720: every visual, fps logged */
    await run(page, 'h.run("nowplaying.theater")');
    await page.locator('.np-theater .np').waitFor({ timeout: 3000 });
    /** @type {Record<string, number>} */
    const fps = {};
    for (const s of STYLES) {
      await run(page, 'h.run("visuals.style", a)', s);
      await page.waitForTimeout(2600);
      const v = (await np(page)).visuals.find((/** @type {any} */ x) => x.w === 1280);
      assert.ok(v, `a 1280-wide visual in theater (${JSON.stringify((await np(page)).visuals)})`);
      assert.equal(v.style, s);
      fps[s] = Math.round(v.fps * 10) / 10;
      await shot(page, `theater-${s}`);
    }
    console.log(`B21 fps at 1280x720 (theater): ${JSON.stringify(fps)}`);
    for (const [s, f] of Object.entries(fps)) assert.ok(f >= 30, `${s} at ${f} fps`);

    /* zero cost: frozen, paused, hidden */
    const frames = async () => (await np(page)).visuals.reduce((/** @type {number} */ a, /** @type {any} */ v) => a + v.frames, 0);
    const still = async (/** @type {string} */ why) => {
      await page.waitForTimeout(300);
      const a = await frames();
      await page.waitForTimeout(1000);
      assert.equal(await frames(), a, `no visual frames while ${why}`);
    };
    await run(page, 'h.run("visuals.pause")');
    await still('the visual is paused');
    await run(page, 'h.run("visuals.pause")');
    await run(page, 'e.pause()');
    await still('the music is paused');
    await run(page, 'e.play()');
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].hide());
    await still('the window is hidden');
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].show());

    /* reduced motion: a few frames a second */
    await run(page, 'h.run("a11y.motion")');
    assert.ok(await page.evaluate(() => document.documentElement.classList.contains('a11y-reduce')));
    await page.waitForTimeout(2600);
    const calm = (await np(page)).visuals[0].fps;
    assert.ok(calm > 0 && calm <= 6, `reduced motion draws a few frames a second (${calm})`);
    await run(page, 'h.run("a11y.motion")');

    /* discs: each style, spinning while playing (none never spins); the theme's default */
    for (const d of DISCS) {
      await run(page, 'h.run("nowplaying.disc", a)', d);
      await page.waitForTimeout(400);
      const c = (await np(page)).cards.at(-1);
      assert.equal(c.disc, d);
      assert.equal(c.spinning, d !== 'none', `${d} spins while playing`);
      await shot(page, `disc-${d}`);
    }
    await run(page, 'h.run("nowplaying.disc", "theme")');
    await run(page, 'h.run("theme.set", "turntable-lounge")');
    await page.waitForFunction(() => /** @type {any} */ (window).__stack.nowplaying().themeDisc === 'vinyl', null, { timeout: 3000 });
    assert.equal((await np(page)).cards.at(-1).disc, 'vinyl');
    await run(page, 'h.run("theme.set", "holytron-rack")');

    /* Escape leaves Theater; the visual is gone with it */
    await page.locator('.np-theater').focus();
    await page.keyboard.press('Escape');
    await page.locator('.np-theater').waitFor({ state: 'detached', timeout: 2000 });
    assert.equal((await np(page)).theater, false);

    /* hidden: the visual's tab behind the queue's, music playing: no frames, and the
       app's CPU is the music's alone (compared with Theater's, logged) */
    await run(page, 'h.run("layout.tab", {path: [0, 1], i: 0})');
    await page.waitForFunction(() => /** @type {any} */ (window).__stack.nowplaying().visuals.some((/** @type {any} */ v) => v.running), null, { timeout: 8000 });
    const cpuShown = await cpu(app);
    await run(page, 'h.run("layout.tab", {path: [0, 1], i: 1})');
    await still('the visual is in a hidden tab');
    const cpuHidden = await cpu(app);
    await run(page, 'e.pause()');
    const cpuPaused = await cpu(app);
    await run(page, 'e.play()');
    /* logged, not asserted: CPU over 3 s on a shared CI runner is too noisy to compare; the
       frame count above is the proof that a hidden visual does no work */
    console.log(`B21 CPU (all processes, % of a core, 3 s): visual shown ${cpuShown}, visual hidden ${cpuHidden} (both playing), paused ${cpuPaused}`);

    /* the mini player */
    const [mini] = await Promise.all([app.waitForEvent('window', { timeout: 10000 }), run(page, 'h.run("mini.toggle")')]);
    await mini.waitForFunction(() => /** @type {any} */ (window).__mini?.().title === 'Harbour Lights', null, { timeout: 8000 });
    await mini.waitForFunction(() => /^Lantern line/.test(/** @type {any} */ (window).__mini().line), null, { timeout: 5000 });
    const onTop = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w.getTitle() !== '' && w.getSize()[0] < 600)?.isAlwaysOnTop());
    assert.equal(await onTop(), true);
    for (const [s, h] of /** @type {const} */ ([['s', 64], ['l', 232], ['m', 132]])) {
      await mini.locator(`button[data-cmd="mini.size-${s}"]`).click({ force: true }).catch(() => run(page, `h.run("mini.size-${s}")`));
      /* B23: a size change that has not landed after 2 s is asked for again (a loaded CI
         runner sometimes dropped one; main now re-applies too), and then given 6 s */
      const landed = await mini.waitForFunction((hh) => innerHeight === hh, h, { timeout: 2000 }).then(() => true, () => false);
      if (!landed) {
        await run(page, `h.run("mini.size-${s}")`);
        await mini.waitForFunction((hh) => innerHeight === hh, h, { timeout: 6000 });
      }
    }
    await mini.locator('button[data-cmd="mini.on-top"]').click();
    await page.waitForFunction(() => !(/** @type {any} */ (window).__stack.settings.get('nowplaying.miniOnTop')), null, { timeout: 3000 });
    assert.equal(await onTop(), false);
    await mini.locator('button[data-cmd="player.toggle"]').click();
    await page.waitForFunction(() => /** @type {any} */ (window).__stack.engine.state() === 'paused', null, { timeout: 3000 });
    await mini.waitForFunction(() => !(/** @type {any} */ (window).__mini().playing), null, { timeout: 3000 });
    if (SHOTS) await mini.screenshot({ path: join(SHOTS, 'mini-m.png') });
    await mini.locator('button[data-cmd="mini.toggle"]').click();
    await page.waitForFunction(() => !(/** @type {any} */ (window).__stack.nowplaying().mini.open), null, { timeout: 3000 });
    assert.equal(app.windows().length, 1);
    assert.deepEqual(consoleErrors.filter((e) => !/Autofill|DevTools/.test(e)), []);
  } finally {
    await closeApp(app);
  }
});

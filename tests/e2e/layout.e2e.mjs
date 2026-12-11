/* B19: layouts and edit mode. The G6 path: in the Hi-Fi Rack, drag the face's play button
   into the chin, rename it, point it at "next"; it survives a restart; Reset puts the
   original back (in its slot, with its own words and command). Then every preset is worn
   and its panels shown, quickly and without errors. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { launch, closeApp } from './helpers.mjs';
import { PRESET_IDS } from '../../src/shared/layout/presets.js';
import { treePanels } from '../../src/shared/layout/doc.js';
import { preset } from '../../src/shared/layout/presets.js';

const settle = (page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
const faceButtons = (page) => page.evaluate(async () => (await /** @type {any} */ (window).__stack.layout).face.buttons().map((/** @type {any} */ b) => b.id));
const chin = (page) => page.$$eval('.chindock .lay-btn', (els) => els.map((e) => [/** @type {HTMLElement} */ (e).dataset.button, e.textContent]));
const ran = (page) => page.evaluate(() => /** @type {any} */ (window).__stack.perf().commands.map((/** @type {any} */ c) => c.id));

test('layout: move, rename and repoint the play button; restart; reset', async () => {
  let { app, page, profile, consoleErrors } = await launch();
  try {
    await page.evaluate(() => /** @type {any} */ (window).__stack.layout);
    await settle(page);
    assert.deepEqual(await chin(page), [['load', 'LOAD'], ['save', 'SAVE'], ['flat', 'FLAT']]);
    assert.ok((await faceButtons(page)).includes('play'));

    /* the wrench, then drag the play button off the face into the chin, before SAVE */
    await page.click('.em-wrench');
    await page.waitForSelector('.em-slot[data-button="play"]');
    await page.dragAndDrop('.em-slot[data-button="play"]', '.chindock .lay-btn[data-button="save"]', { targetPosition: { x: 2, y: 5 } });
    await page.waitForSelector('.chindock .lay-btn[data-button="play"]');
    assert.deepEqual((await chin(page)).map((c) => c[0]), ['load', 'play', 'save', 'flat']);
    await settle(page);
    assert.ok(!(await faceButtons(page)).includes('play'), 'its slot on the face is empty');

    /* select it, rename it, point it at next */
    await page.click('.chindock .lay-btn[data-button="play"]');
    await page.waitForSelector('[data-testid="em-inspector"][data-button="play"]');
    await page.fill('[data-testid="em-label"]', 'GO');
    await page.press('[data-testid="em-label"]', 'Enter');
    await page.selectOption('[data-testid="em-cmd"] ', 'player.next');
    await page.waitForFunction(() => document.querySelector('.chindock .lay-btn[data-button="play"]')?.getAttribute('data-cmd') === 'player.next');
    await page.click('[data-testid="em-done"]');
    assert.deepEqual((await chin(page))[1], ['play', 'GO']);

    /* out of edit mode a press runs next */
    await page.click('.chindock .lay-btn[data-button="play"]');
    await page.waitForFunction(() => /** @type {any} */ (window).__stack.perf().commands.some((/** @type {any} */ c) => c.id === 'player.next'));
    const layoutJson = JSON.parse(readFileSync(join(profile, 'layout.json'), 'utf8'));
    assert.equal(layoutJson.docs['hifi-rack'].buttons.play.cmd, 'player.next');
    assert.equal(JSON.parse(readFileSync(join(profile, 'labels.json'), 'utf8')).labels['face:btn.play'], 'GO');

    /* a restart keeps all of it */
    await closeApp(app);
    ({ app, page, consoleErrors } = await launch({ profile }));
    await page.evaluate(() => /** @type {any} */ (window).__stack.layout);
    await settle(page);
    assert.deepEqual((await chin(page))[1], ['play', 'GO']);
    assert.ok(!(await faceButtons(page)).includes('play'));
    await page.click('.chindock .lay-btn[data-button="play"]');
    await page.waitForFunction(() => /** @type {any} */ (window).__stack.perf().commands.some((/** @type {any} */ c) => c.id === 'player.next'));
    assert.ok(!(await ran(page)).includes('player.toggle'));

    /* Reset brings the original back: in its slot, its own words, play/pause */
    await page.click('.em-wrench');
    await page.click('.chindock .lay-btn[data-button="play"]');
    await page.click('[data-testid="em-reset"]');
    await page.waitForFunction(() => !document.querySelector('.chindock .lay-btn[data-button="play"]'));
    await page.click('[data-testid="em-done"]');
    await settle(page);
    assert.deepEqual(await chin(page), [['load', 'LOAD'], ['save', 'SAVE'], ['flat', 'FLAT']]);
    assert.ok((await faceButtons(page)).includes('play'));
    const word = await page.evaluate(() => /** @type {any} */ (window).__stack.faceLabels().find((/** @type {any} */ l) => l.key === 'face:btn.play')?.text);
    assert.equal(word, '>');
    const doc = await page.evaluate(async () => (await /** @type {any} */ (window).__stack.layout).store.current());
    assert.deepEqual(doc, preset('hifi-rack'), 'the layout is the preset again');
    assert.deepEqual(consoleErrors, []);
  } finally {
    await closeApp(app);
  }
});

test('layout: every preset shows its panels, fast; undo and reset all', async () => {
  const { app, page, consoleErrors } = await launch();
  try {
    await page.evaluate(() => /** @type {any} */ (window).__stack.layout);
    /** @type {Record<string, number>} */
    const times = {};
    /* a warm-up round first: the first show of the library panel lays out the library screen
       itself (cold, ~290 ms on Windows CI); the switch is measured on the second round */
    for (const round of [0, 1])
    for (const id of [...PRESET_IDS.slice(1), PRESET_IDS[0]]) {
      times[id] = await page.evaluate(async (id) => {
        const t0 = performance.now();
        await /** @type {any} */ (window).__stack.run('layout.preset', id);
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        return Math.round(performance.now() - t0);
      }, id);
      const want = treePanels(/** @type {any} */ (preset(id)).root);
      const shown = await page.$$eval('.lay-panel', (els) => els.map((e) => /** @type {HTMLElement} */ (e).dataset.panel || ''));
      if (id === 'hifi-rack') assert.deepEqual(shown, []);
      else for (const p of shown) assert.ok(want.includes(p), `${id}: ${p}`);
      if (id !== 'hifi-rack') assert.ok(shown.length >= 2, `${id} shows panels`);
      if (!round) delete times[id];
    }
    for (const [id, ms] of Object.entries(times)) assert.ok(ms < 100, `${id} took ${ms} ms`);
    console.log('preset ms', JSON.stringify(times));

    /* a toolbar button outside the rack runs its command */
    await page.evaluate(() => /** @type {any} */ (window).__stack.run('layout.preset', 'minimal'));
    await page.click('.lay .lay-btn[data-button="next"]');
    await page.waitForFunction(() => /** @type {any} */ (window).__stack.perf().commands.some((/** @type {any} */ c) => c.id === 'player.next'));

    /* a right-click runs the button's right-click command, or offers to rename it */
    await page.evaluate(() => /** @type {any} */ (window).__stack.run('layout.set', { id: 'next', patch: { alt: 'player.stop' } }));
    await page.click('.lay .lay-btn[data-button="next"]', { button: 'right' });
    await page.waitForFunction(() => /** @type {any} */ (window).__stack.perf().commands.some((/** @type {any} */ c) => c.id === 'player.stop'));
    await page.click('.lay .lay-btn[data-button="play"]', { button: 'right' });
    await page.waitForFunction(() => /** @type {any} */ (window).__stack.perf().commands.some((/** @type {any} */ c) => c.id === 'labels.menu'));
    await page.keyboard.press('Escape');

    /* edits: hide, undo, redo, reset all */
    const items = () => page.evaluate(async () => (await /** @type {any} */ (window).__stack.layout).store.current().bars.main.items);
    await page.evaluate(() => /** @type {any} */ (window).__stack.run('layout.hide', 'prev'));
    assert.deepEqual(await items(), ['play', 'next']);
    await page.evaluate(() => /** @type {any} */ (window).__stack.run('layout.undo'));
    assert.deepEqual(await items(), ['prev', 'play', 'next']);
    await page.evaluate(() => /** @type {any} */ (window).__stack.run('layout.redo'));
    assert.deepEqual(await items(), ['play', 'next']);
    await page.evaluate(() => /** @type {any} */ (window).__stack.run('layout.reset-all'));
    assert.deepEqual(await items(), ['prev', 'play', 'next']);
    await page.evaluate(() => /** @type {any} */ (window).__stack.run('layout.preset', 'hifi-rack'));
    assert.deepEqual(consoleErrors, []);
  } finally {
    await closeApp(app);
  }
});
